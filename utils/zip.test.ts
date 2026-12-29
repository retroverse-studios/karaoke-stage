import { describe, it, expect, vi, afterEach } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { listZip } from './zip';
import { scanZips } from './folderImport';

interface Item { name: string | Uint8Array; data?: string; method?: number; flags?: number; claimedSize?: number }

/** Write a ZIP by hand, so the tests can also make faulty ones */
function makeZip(items: Item[], { before = '', comment = '' } = {}): Uint8Array {
  const text = (s: string) => new Uint8Array(Buffer.from(s));
  const parts: Uint8Array[] = [text(before)];
  const list: Uint8Array[] = [];
  let offset = 0;
  for (const { name, data = 'x', method = 8, flags = 0, claimedSize } of items) {
    const nameBytes = typeof name === 'string' ? text(name) : name;
    const raw = text(data);
    const packed = method === 8 ? new Uint8Array(deflateRawSync(raw)) : raw;
    // An extra field in the file header only, as Mac ZIPs have
    const extra = new Uint8Array(6);
    const fields = (v: DataView, at: number) => {
      v.setUint16(at, flags, true);
      v.setUint16(at + 2, method, true);
      v.setUint32(at + 12, packed.length, true);
      v.setUint32(at + 16, claimedSize ?? raw.length, true);
      v.setUint16(at + 20, nameBytes.length, true);
    };
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    fields(header, 6);
    header.setUint16(28, extra.length, true);
    const record = new DataView(new ArrayBuffer(46));
    record.setUint32(0, 0x02014b50, true);
    fields(record, 8);
    record.setUint32(42, offset, true);
    parts.push(new Uint8Array(header.buffer), nameBytes, extra, packed);
    list.push(new Uint8Array(record.buffer), nameBytes);
    offset += 30 + nameBytes.length + extra.length + packed.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(10, items.length, true);
  end.setUint32(12, list.reduce((n, p) => n + p.length, 0), true);
  end.setUint32(16, offset, true);
  end.setUint16(20, comment.length, true);
  return new Uint8Array(Buffer.concat([...parts, ...list, new Uint8Array(end.buffer), text(comment)]));
}

const blob = (bytes: Uint8Array) => new Blob([bytes as BlobPart]);
const all = () => true;

describe('listZip', () => {
  it('reads stored and compressed files, past a prefix and a comment', async () => {
    const lyrics = '[00:01.00]La la la '.repeat(50);
    const zip = blob(makeZip([
      { name: 'Carols/' },
      { name: 'Carols/Hello.mp3', data: 'sound', method: 0 },
      { name: 'Carols\\Hello.lrc', data: lyrics },
      { name: 'notes.txt' },
    ], { before: 'prefix', comment: 'made by hand' }));
    const entries = await listZip(zip, p => !p.endsWith('.txt'));
    expect(entries.map(e => e.path)).toEqual(['Carols/Hello.mp3', 'Carols/Hello.lrc']);
    expect(await (await entries[0].read()).text()).toBe('sound');
    expect(await (await entries[1].read()).text()).toBe(lyrics);
  });

  it('reads accented names in UTF-8 and in the older Windows encoding', async () => {
    const zip = blob(makeZip([{ name: 'Beyoncé.mp3' }, { name: new Uint8Array([0x4e, 0x6f, 0xeb, 0x6c]) }]));
    expect((await listZip(zip, all)).map(e => e.path)).toEqual(['Beyoncé.mp3', 'Noël']);
  });

  it('refuses what it cannot use, and says why', async () => {
    await expect(listZip(blob(new Uint8Array(0)), all)).rejects.toThrow('damaged');
    await expect(listZip(new Blob(['not a zip, but longer than an end record']), all)).rejects.toThrow('damaged');
    const good = makeZip([{ name: 'a.mp3' }, { name: 'b.mp3' }]);
    await expect(listZip(blob(good.slice(0, -30)), all)).rejects.toThrow('damaged');
    await expect(listZip(blob(good.slice(40)), all)).rejects.toThrow('damaged');
    await expect(listZip(blob(makeZip([{ name: 'a.mp3', flags: 1 }])), all)).rejects.toThrow('password');
    const large = makeZip([{ name: 'a.mp3' }]);
    new DataView(large.buffer).setUint32(large.length - 6, 0xffffffff, true);
    await expect(listZip(blob(large), all)).rejects.toThrow('too large');
  });

  it('fails on a file with the wrong size or an unknown compression', async () => {
    const [short, odd] = await listZip(blob(makeZip([
      { name: 'a.mp3', claimedSize: 99 }, { name: 'b.mp3', method: 6 },
    ])), all);
    await expect(short.read()).rejects.toThrow('damaged');
    await expect(odd.read()).rejects.toThrow('compression');
  });

  it('stops unpacking a file that holds more than it says, or says it is enormous', async () => {
    const [bomb, huge] = await listZip(blob(makeZip([
      { name: 'a.mp3', data: '0'.repeat(20e6), claimedSize: 1000 }, { name: 'b.mp3', claimedSize: 4e9 },
    ])), all);
    let chunks = 0;
    const Unpacker = DecompressionStream;
    vi.stubGlobal('DecompressionStream', class {
      constructor(format: CompressionFormat) {
        const count = new TransformStream({ transform(chunk, c) { chunks++; c.enqueue(chunk); } });
        const unpacker = new Unpacker(format);
        return { writable: unpacker.writable, readable: unpacker.readable.pipeThrough(count) };
      }
    });
    await expect(bomb.read()).rejects.toThrow('damaged');
    vi.unstubAllGlobals();
    expect(chunks).toBeLessThan(10);
    await expect(huge.read()).rejects.toThrow('too large');
  });
});

describe('scanZips', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const file = (name: string, bytes: Uint8Array) => new File([bytes as BlobPart], name);

  it('pairs within each ZIP, titles a generic file after its ZIP, and reports one that will not open', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await scanZips([
      file('Pack.zip', makeZip([
        { name: 'Hello.mp3', method: 0 }, { name: 'Hello.lrc' },
        { name: 'More/Jolene.mp3' }, { name: 'More/Jolene.cdg' },
        { name: '__MACOSX/._Hello.mp3' }, { name: '__MACOSX/._Hello.lrc' },
        { name: 'Split.mp3' },
      ])),
      file('Silent Night.ZIP', makeZip([{ name: 'track01.mp3' }, { name: 'track01.cdg' }])),
      file('Other.zip', makeZip([{ name: 'Split.cdg' }])),
      file('Broken.zip', new Uint8Array(100)),
    ]);
    expect(r.pairs.map(p => p.name)).toEqual(['Hello', 'Jolene', 'Silent Night']);
    expect(r.pairs[0].mp3File.type).toBe('audio/mpeg');
    expect(r.failedZips).toEqual(["Broken.zip: it is damaged or isn't a ZIP"]);
    expect(r.unreadable).toBe(0);
  });

  it('keeps the vocals and melody of a karaoke pack', async () => {
    const r = await scanZips([file('Pack.zip', makeZip([
      { name: 'Hello.mp3', method: 0 }, { name: 'Hello.lrc' }, { name: 'Hello.vocals.mp3', method: 0, data: 'voice' },
      { name: 'Hello.melody.json', data: '{"format":"karaoke-melody","version":1,"step":0.02,"midi":[62.5]}' },
      { name: 'other.json' },
    ]))]);
    expect(r.pairs).toHaveLength(1);
    expect(await r.pairs[0].vocalsFile!.text()).toBe('voice');
    expect([...r.pairs[0].melody!.midi]).toEqual([62.5]);
  });

  it('leaves out a song it cannot unpack and keeps the others', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await scanZips([file('Pack.zip', makeZip([
      { name: 'Bad.mp3', claimedSize: 5 }, { name: 'Bad.cdg' }, { name: 'Good.mp3' }, { name: 'Good.cdg' },
    ]))]);
    expect(r.pairs.map(p => p.name)).toEqual(['Good']);
    expect(r.unreadable).toBe(1);
  });
});
