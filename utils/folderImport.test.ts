import { describe, it, expect, vi, afterEach } from 'vitest';
import { importSongPairs, pickAndScanFolder, folderFromFiles, SongPair, SaveOutcome } from './folderImport';
import { isQuotaError } from './storageHealth';

const pair = (name: string): SongPair => ({
  name,
  mp3File: new File(['a'], `${name}.mp3`),
  lyricsFile: new File(['b'], `${name}.cdg`),
  suggestedCategories: name.includes('Xmas') ? ['christmas'] : [],
});

const quotaError = () => new DOMException('full', 'QuotaExceededError');

describe('importSongPairs', () => {
  it('counts added, duplicate and failed songs separately', async () => {
    const save = async (name: string): Promise<SaveOutcome> => {
      if (name === 'Dup') return 'duplicate';
      if (name === 'Bad') throw new Error('corrupt');
      return 'added';
    };
    const r = await importSongPairs([pair('Xmas One'), pair('Dup'), pair('Bad'), pair('Plain')], save);
    expect(r.imported).toBe(2);
    expect(r.categorized).toBe(1);
    expect(r.uncategorized).toBe(1);
    expect(r.duplicates).toBe(1);
    expect(r.errors).toEqual(['Bad: corrupt']);
    expect(r.skipped).toBe(2);
    expect(r.stoppedForQuota).toBe(false);
  });

  it('stops at the first full-storage error and counts the rest as skipped', async () => {
    let calls = 0;
    const save = async (): Promise<SaveOutcome> => {
      calls++;
      if (calls === 2) throw quotaError();
      return 'added';
    };
    const r = await importSongPairs([pair('A'), pair('B'), pair('C'), pair('D')], save);
    expect(calls).toBe(2);
    expect(r.imported).toBe(1);
    expect(r.stoppedForQuota).toBe(true);
    expect(r.skipped).toBe(3);
    expect(r.errors).toEqual([]);
  });
});

describe('pickAndScanFolder', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  const file = (name: string, readable = true) => ({
    kind: 'file', name,
    getFile: async () => {
      if (!readable) throw new DOMException('no', 'NotReadableError');
      return new File(['x'], name);
    },
  });
  const dir = (name: string, ...entries: unknown[]) => ({
    kind: 'directory', name, async *values() { yield* entries; },
  });
  const lockedDir = (name: string) => ({
    kind: 'directory', name,
    // eslint-disable-next-line require-yield
    async *values() { throw new DOMException('no', 'NotAllowedError'); },
  });
  const scan = (root: unknown) => {
    vi.stubGlobal('window', { showDirectoryPicker: async () => root });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    return pickAndScanFolder();
  };

  it('keeps going past files and folders it cannot read', async () => {
    const r = await scan(dir('Karaoke',
      file('Good.mp3'), file('Good.cdg'),
      file('Bad.mp3', false), file('Bad.cdg'),
      file('notes.txt', false),
      lockedDir('Locked'),
      dir('Adele', file('Hello.mp3'), file('Hello.lrc'))));
    expect(r.pairs.map(p => p.name)).toEqual(['Good', 'Hello']);
    expect(r.unreadable).toBe(2);
  });

  it('fails when the chosen folder itself cannot be read', async () => {
    await expect(scan(lockedDir('Karaoke'))).rejects.toThrow('no');
  });
});

describe('folderFromFiles', () => {
  const at = (path: string) => {
    const f = new File(['x'], path.split('/').pop()!);
    Object.defineProperty(f, 'webkitRelativePath', { value: path.includes('/') ? path : '' });
    return f;
  };
  const scan = async (...paths: string[]) => {
    vi.stubGlobal('window', { showDirectoryPicker: async () => folderFromFiles(paths.map(at)) });
    const r = await pickAndScanFolder();
    return { names: r.pairs.map(p => p.name), depthLimited: r.depthLimited };
  };
  afterEach(() => { vi.unstubAllGlobals(); });

  it('pairs within each folder, and names a lone generic file after its folder', async () => {
    const r = await scan(
      'Karaoke/Hello.mp3', 'Karaoke/Hello.lrc', 'Karaoke/._Hello.mp3', 'Karaoke/.trash/Old.mp3', 'Karaoke/.trash/Old.cdg',
      'Karaoke/A/Split.mp3', 'Karaoke/B/Split.cdg',
      'Karaoke/Disc/Silent Night/track01.mp3', 'Karaoke/Disc/Silent Night/track01.cdg');
    expect(r.names).toEqual(['Hello', 'Silent Night']);
    expect(r.depthLimited).toBe(false);
  });

  it('accepts files with no folder path, and reports folders that are too deep', async () => {
    expect((await scan('Hello.mp3', 'Hello.cdg')).names).toEqual(['Hello']);
    expect(await scan('K/1/2/3/4/5/6/x.mp3', 'K/1/2/3/4/5/6/x.cdg')).toEqual({ names: [], depthLimited: true });
  });
});

describe('isQuotaError', () => {
  it('recognises quota errors only', () => {
    expect(isQuotaError(quotaError())).toBe(true);
    expect(isQuotaError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true);
    expect(isQuotaError(new Error('other'))).toBe(false);
    expect(isQuotaError(null)).toBe(false);
  });
});
