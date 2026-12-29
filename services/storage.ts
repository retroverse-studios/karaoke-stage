/**
 * Storage Service Interface
 * 
 * Abstracts the underlying storage mechanism (IndexedDB, SQLite, filesystem, etc.)
 * to allow easy swapping for different platforms (web, Electron, Tauri).
 */

import { Song, ThemeId, LyricsFormat } from '../types';
import type { Melody } from '../utils/melody';
import type { SongDetails } from '../utils/songDetails';

/** What came from the song's files */
export interface SongContent {
  duration: number;
  audioBlob: Blob;
  lyricsFormat: LyricsFormat;
  lyricsData: Uint8Array | string;
  /** The lead vocals on their own. When present, audioBlob has none */
  vocalsBlob?: Blob;
  melody?: Melody;
}

/** What the user can change about a song */
export interface SongInfo extends SongDetails {
  title: string;
  themeIds: ThemeId[];
  favourite: boolean;
}

/** What the library lists about a song. None of its files, so reading them all is quick */
export interface SongMetadata extends SongInfo {
  id: string;
  duration: number;
  isCustom: boolean;
  lyricsFormat: LyricsFormat;
  hasVocals: boolean;
  hasMelody: boolean;
}

/** Song data ready for playback (with URLs and binary data) */
export interface PlayableSong extends Song {
  audioUrl: string;
}

/** Interface for storage implementations */
export interface StorageService {
  /** List every song, without its files */
  getAllSongs(): Promise<SongMetadata[]>;
  
  /** Get a single song with full data for playback */
  getSongForPlayback(id: string): Promise<PlayableSong | null>;
  
  /** Save a new song */
  saveSong(info: Omit<SongInfo, 'favourite'>, content: SongContent): Promise<SongMetadata>;
  
  /** Replace what came from the song's files; everything else about it stays */
  updateSongContent(id: string, content: SongContent): Promise<SongMetadata>;

  /** Change some songs: only what is given, with undefined to clear it. All are changed, or none */
  updateSongInfo(ids: string[], change: Partial<SongInfo>): Promise<void>;

  /** Delete a song */
  deleteSong(id: string): Promise<void>;
}
