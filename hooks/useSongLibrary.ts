/**
 * useSongLibrary Hook
 * 
 * Manages the song library: loading, CRUD operations, and filtering.
 * Abstracts all storage interactions for the song library.
 */

import { useState, useEffect, useCallback } from 'react';
import { Song, ThemeId } from '../types';
import { storage, SongMetadata, SongContent } from '../services';
import { detectFormat, readLyrics } from '../formats';
import { showAlert } from '../utils/dialogs';
import type { Melody } from '../utils/melody';
import type { SongDetails } from '../utils/songDetails';

/** A song's files, as chosen by the user */
export interface SongFiles {
  audioFile: File;
  lyricsFile: File;
  vocalsFile?: File;
  melody?: Melody;
}

/**
 * The file's bytes, apart from the file they came from. WebKit (Safari and
 * the Mac app) sometimes stores a whole ZIP in place of a song inside it.
 */
async function copyOf(file: File): Promise<Blob> {
  return new Blob([await file.arrayBuffer()], { type: file.type });
}

async function readContent(files: SongFiles): Promise<SongContent> {
  const format = detectFormat(files.lyricsFile.name);
  if (!format) {
    throw new Error(`Unsupported lyrics file: ${files.lyricsFile.name}`);
  }
  return {
    duration: 0,
    audioBlob: await copyOf(files.audioFile),
    lyricsFormat: format,
    lyricsData: readLyrics(format, new Uint8Array(await files.lyricsFile.arrayBuffer())),
    vocalsBlob: files.vocalsFile && await copyOf(files.vocalsFile),
    melody: files.melody,
  };
}

export interface UseSongLibraryReturn {
  /** All songs in the library (metadata only) */
  songs: SongMetadata[];
  /** Whether the library is loading */
  isLoading: boolean;
  /** Why the library couldn't be opened, or null */
  loadError: string | null;
  /** Currently playing song (full data) */
  currentSong: Song | null;
  /** Select a song for playback */
  selectSong: (song: SongMetadata) => Promise<void>;
  /** Clear the current song (exit playback) */
  clearCurrentSong: () => void;
  /** Delete a song */
  deleteSong: (id: string) => Promise<void>;
  /** Rename a song */
  renameSong: (id: string, newTitle: string) => Promise<void>;
  /** Change song categories */
  changeSongCategories: (id: string, themeIds: ThemeId[]) => Promise<void>;
  /** Star a song, or take its star away */
  setSongFavourite: (id: string, favourite: boolean) => Promise<void>;
  /** Change the style, year or both of some songs: only what is given. False if it couldn't be saved */
  changeSongDetails: (ids: string[], details: SongDetails) => Promise<boolean>;
  /** Add a new song (returns metadata) */
  addSong: (data: SongFiles & SongDetails & { title: string; themeIds: ThemeId[] }) => Promise<SongMetadata>;
  /** Replace a song's files; its title and categories stay */
  updateSongFiles: (id: string, files: SongFiles) => Promise<SongMetadata>;
}

export function useSongLibrary(): UseSongLibraryReturn {
  const [songs, setSongs] = useState<SongMetadata[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentSong, setCurrentSong] = useState<Song | null>(null);

  // Load library on mount
  useEffect(() => {
    const loadLibrary = async () => {
      try {
        await storage.initialize();
        const loadedSongs = await storage.getAllSongs();
        setSongs(loadedSongs);
      } catch (err) {
        console.error("Failed to load library", err);
        setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsLoading(false);
      }
    };
    loadLibrary();
  }, []);

  const selectSong = useCallback(async (song: SongMetadata) => {
    try {
      const fullSong = await storage.getSongForPlayback(song.id);
      if (fullSong) {
        setCurrentSong(fullSong);
      } else {
        void showAlert("Failed to load song data");
      }
    } catch (err) {
      console.error("Failed to load song for playback", err);
      void showAlert("Failed to load song data");
    }
  }, []);

  const clearCurrentSong = useCallback(() => {
    setCurrentSong(prev => {
      // Release the blob URL so the MP3 isn't pinned in memory for the session
      if (prev?.audioUrl) URL.revokeObjectURL(prev.audioUrl);
      return null;
    });
  }, []);

  // Optimistic updates are rolled back from storage when persistence fails,
  // so the UI never silently diverges from IndexedDB until the next reload
  const resyncAfterFailure = useCallback(async (action: string, err: unknown) => {
    console.error(`Failed to ${action}`, err);
    try {
      setSongs(await storage.getAllSongs());
    } catch { /* keep current UI state if even the reload fails */ }
    void showAlert(`Couldn't ${action}. Storage may be full or unavailable — your library was reloaded from disk.`);
  }, []);

  const deleteSong = useCallback(async (id: string) => {
    // Optimistic UI update
    setSongs(prev => prev.filter(s => s.id !== id));
    setCurrentSong(prev => {
      if (prev?.id !== id) return prev;
      if (prev.audioUrl) URL.revokeObjectURL(prev.audioUrl);
      return null;
    });

    // Persist to storage
    try {
      await storage.deleteSong(id);
    } catch (err) {
      await resyncAfterFailure('delete the song', err);
    }
  }, [resyncAfterFailure]);

  const renameSong = useCallback(async (id: string, newTitle: string) => {
    const trimmedTitle = newTitle.trim();
    if (!trimmedTitle) return;

    // Optimistic UI update
    setSongs(prev => prev.map(s => 
      s.id === id ? { ...s, title: trimmedTitle } : s
    ));

    // Persist to storage
    try {
      await storage.updateSongTitle(id, trimmedTitle);
    } catch (err) {
      await resyncAfterFailure('rename the song', err);
    }
  }, [resyncAfterFailure]);

  const changeSongCategories = useCallback(async (id: string, themeIds: ThemeId[]) => {
    // Optimistic UI update
    setSongs(prev => prev.map(s => 
      s.id === id ? { ...s, themeIds } : s
    ));

    // Persist to storage
    try {
      await storage.updateSongCategories(id, themeIds);
    } catch (err) {
      await resyncAfterFailure('change the song categories', err);
    }
  }, [resyncAfterFailure]);

  const setSongFavourite = useCallback(async (id: string, favourite: boolean) => {
    // Optimistic UI update
    setSongs(prev => prev.map(s => s.id === id ? { ...s, favourite } : s));

    // Persist to storage
    try {
      await storage.updateSongFavourite(id, favourite);
    } catch (err) {
      await resyncAfterFailure('change your favourites', err);
    }
  }, [resyncAfterFailure]);

  const changeSongDetails = useCallback(async (ids: string[], details: SongDetails) => {
    // Optimistic UI update
    setSongs(prev => prev.map(s => ids.includes(s.id) ? { ...s, ...details } : s));

    // Persist to storage, one song at a time: a change may copy the song's
    // files, and one transaction for all would hold every copy at once
    try {
      for (const id of ids) await storage.updateSongDetails(id, details);
      return true;
    } catch (err) {
      await resyncAfterFailure('change the style or year', err);
      return false;
    }
  }, [resyncAfterFailure]);

  const addSong = useCallback(async (
    data: SongFiles & SongDetails & { title: string; themeIds: ThemeId[] }
  ): Promise<SongMetadata> => {
    const metadata = await storage.saveSong({
      ...await readContent(data),
      title: data.title,
      isCustom: true,
      themeIds: data.themeIds,
      style: data.style,
      year: data.year
    });

    setSongs(prev => [metadata, ...prev]);
    return metadata;
  }, []);

  const updateSongFiles = useCallback(async (id: string, files: SongFiles): Promise<SongMetadata> => {
    const metadata = await storage.updateSongContent(id, await readContent(files));
    setSongs(prev => prev.map(s => s.id === id ? metadata : s));
    return metadata;
  }, []);

  return {
    songs,
    isLoading,
    loadError,
    currentSong,
    selectSong,
    clearCurrentSong,
    deleteSong,
    renameSong,
    changeSongCategories,
    setSongFavourite,
    changeSongDetails,
    addSong,
    updateSongFiles
  };
}
