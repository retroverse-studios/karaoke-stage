import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongContent, StorageService } from './storage';

const DB = 'MerryMelodiesDB_v1';
const done = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const content = (more: Partial<SongContent> = {}): SongContent => ({
  duration: 0,
  audioBlob: new Blob(['music']),
  lyricsFormat: 'lrc',
  lyricsData: '[00:01.00]La',
  ...more
});
const info = { title: 'Daisy Bell', themeIds: ['love' as const], style: 'musicals' as const, year: 1892 };

/** The library as version 1.2.0 and earlier stored it: whole songs in one store */
async function oldLibrary(songs: object[]): Promise<IDBDatabase> {
  const request = indexedDB.open(DB, 1);
  request.onupgradeneeded = () => request.result.createObjectStore('songs', { keyPath: 'id' });
  const db = await done(request);
  const store = db.transaction('songs', 'readwrite').objectStore('songs');
  for (const song of songs) await done(store.put(song));
  return db;
}

/** As when the page is opened: nothing remembered from before */
async function openApp(): Promise<StorageService> {
  vi.resetModules();
  return (await import('./IndexedDBStorage')).indexedDBStorage;
}

beforeEach(() => { globalThis.indexedDB = new IDBFactory(); });
afterEach(() => { vi.restoreAllMocks(); });

describe('a new library', () => {
  it('starts empty, and keeps a song, its files and its changes', async () => {
    const app = await openApp();
    expect(await app.getAllSongs()).toEqual([]);
    const { id } = await app.saveSong(info, content({ vocalsBlob: new Blob(['voice']) }));
    await app.updateSongInfo([id], { favourite: true, year: undefined });

    const again = await openApp();
    const [song] = await again.getAllSongs();
    expect(song).toMatchObject({ id, title: 'Daisy Bell', favourite: true, style: 'musicals', hasVocals: true, hasMelody: false });
    expect(song.year).toBeUndefined();
    const playable = await again.getSongForPlayback(id);
    expect(playable).toMatchObject({ title: 'Daisy Bell', lyricsData: '[00:01.00]La' });
    expect(playable?.audioUrl).toMatch(/^blob:/);
  });

  it('replaces the files of a song and leaves the rest', async () => {
    const app = await openApp();
    const { id } = await app.saveSong(info, content({ vocalsBlob: new Blob(['voice']) }));
    const melody = { step: 1, midi: new Float32Array([60]) };
    expect(await app.updateSongContent(id, content({ melody }))).toMatchObject({ title: 'Daisy Bell', hasVocals: false, hasMelody: true });
    expect((await app.getSongForPlayback(id))?.vocalsBlob).toBeUndefined();
  });

  it('changes several songs, and passes over one that is gone', async () => {
    const app = await openApp();
    const [a, b] = [await app.saveSong(info, content()), await app.saveSong({ ...info, title: 'B' }, content())];
    await app.deleteSong(a.id);
    await app.updateSongInfo([a.id, b.id], { style: 'folk' });
    expect((await app.getAllSongs()).map(s => [s.title, s.style])).toEqual([['B', 'folk']]);
    expect(await app.getSongForPlayback(a.id)).toBeNull();
    await expect(app.updateSongContent(a.id, content())).rejects.toThrow('no longer in the library');
  });
});

describe('a library from an older version', () => {
  it('lists every song as before, and still plays it', async () => {
    const cdg = new Uint8Array([9, 1, 2]);
    (await oldLibrary([
      { id: 'a', isCustom: true, favourite: true, ...info, ...content({ vocalsBlob: new Blob(['voice']) }) },
      // From the first versions: one category, and CDG data under another name
      { id: 'b', title: 'Old', themeId: 'kids', audioBlob: new Blob(['x']), cdgData: cdg },
      { id: 'c', title: 'Oldest', audioBlob: new Blob(['x']), cdgData: cdg }
    ])).close();

    const app = await openApp();
    expect(await app.getAllSongs()).toMatchObject([
      { id: 'a', ...info, favourite: true, lyricsFormat: 'lrc', hasVocals: true },
      { id: 'b', title: 'Old', themeIds: ['kids'], favourite: false, lyricsFormat: 'cdg', duration: 0 },
      { id: 'c', title: 'Oldest', themeIds: ['christmas'] }
    ]);
    expect((await app.getSongForPlayback('b'))?.lyricsData).toEqual(cdg);

    // A change made since then counts, not what the old record still says
    await app.updateSongInfo(['a'], { title: 'Renamed' });
    expect((await (await openApp()).getSongForPlayback('a'))?.title).toBe('Renamed');
  });

  it('says so when another tab still has it open, and works once that is closed', async () => {
    const otherTab = await oldLibrary([{ id: 'a', ...info, ...content() }]);
    const app = await openApp();
    await expect(app.getAllSongs()).rejects.toThrow('open in another tab');
    otherTab.close();
    await vi.waitFor(async () => expect(await app.getAllSongs()).toHaveLength(1));
  });
});

describe('a lost connection', () => {
  it('is opened again, and nothing is saved twice', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const opened: IDBDatabase[] = [];
    const open = indexedDB.open.bind(indexedDB);
    vi.spyOn(indexedDB, 'open').mockImplementation((...args) => {
      const request = open(...args);
      request.addEventListener('success', () => opened.push(request.result));
      return request;
    });
    const app = await openApp();
    await app.saveSong(info, content());
    opened[0].close();
    await app.saveSong({ ...info, title: 'Second' }, content());
    expect((await app.getAllSongs()).map(s => s.title).sort()).toEqual(['Daisy Bell', 'Second']);
    expect(opened).toHaveLength(2);
  });
});
