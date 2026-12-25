/**
 * The song packs that come with the app: free songs, in ZIPs made by
 * tools/make_songs.py, which also writes the list. A pack is fetched only
 * when asked for, and the service worker leaves packs out of the files it
 * stores (vite.config.ts).
 */

import { ThemeId } from '../types';
import { scanZips, SongPair } from './folderImport';
import packs from './songPacks.json';

export interface SongPack {
  id: string;
  name: string;
  emoji: string;
  bytes: number;
  songs: { title: string; categories: ThemeId[] }[];
}

export const SONG_PACKS: SongPack[] = packs as SongPack[];

/** Throws when the pack can't be fetched or read */
export async function loadSongPack(pack: SongPack): Promise<SongPair[]> {
  const response = await fetch(`song-packs/${pack.id}.zip`);
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
  const { pairs, failedZips } = await scanZips([new File([await response.blob()], `${pack.id}.zip`)]);
  if (failedZips.length > 0) throw new Error(failedZips[0]);
  return pairs.map(pair => ({
    ...pair,
    suggestedCategories: pack.songs.find(song => song.title === pair.name)?.categories ?? []
  }));
}
