import { readFileSync } from 'fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { THEMES } from '../constants';
import { readLyrics } from '../formats';
import { STYLES } from './songDetails';
import { loadSongPack, SONG_PACKS } from './songPacks';

const serve = (answer: (url: string) => Response) =>
  vi.stubGlobal('fetch', async (url: string) => answer(url));

describe('song packs', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(SONG_PACKS)('$name holds the songs the list says', async (pack) => {
    const file = readFileSync(`public/song-packs/${pack.id}.zip`);
    expect(file.length).toBe(pack.bytes);
    serve(url => {
      expect(url).toBe(`song-packs/${pack.id}.zip`);
      return new Response(file);
    });
    const songs = await loadSongPack(pack);
    expect(songs.map(s => s.name).sort()).toEqual(pack.songs.map(s => s.title).sort());
    for (const song of songs) {
      expect(song.mp3File.size).toBeGreaterThan(100_000);
      expect(readLyrics('lrc', new Uint8Array(await song.lyricsFile.arrayBuffer()))).toBeTruthy();
      expect(song.melody).toBeDefined();
      expect(song.details?.year).toBe(pack.songs.find(s => s.title === song.name)?.year);
    }
  });

  it('has no title twice, only categories and styles the app has, and a year for every song', () => {
    const songs = SONG_PACKS.flatMap(pack => pack.songs);
    expect(new Set(songs.map(s => s.title.toLowerCase())).size).toBe(songs.length);
    for (const id of songs.flatMap(s => s.categories)) expect(THEMES).toHaveProperty(id);
    for (const { style } of songs) if (style) expect(STYLES).toHaveProperty(style);
    expect(songs.filter(s => !Number.isInteger(s.year))).toEqual([]);
  });

  it('throws when a pack is missing, or the server sends a page in its place', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    serve(() => new Response('', { status: 404 }));
    await expect(loadSongPack(SONG_PACKS[0])).rejects.toThrow('404');
    serve(() => new Response('<!doctype html><title>Karaoke Stage</title>'));
    await expect(loadSongPack(SONG_PACKS[0])).rejects.toThrow();
  });
});
