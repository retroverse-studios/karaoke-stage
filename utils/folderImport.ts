import { ThemeId } from '../types';
import { matchCategories } from './categoryMatcher';
import { isQuotaError } from './storageHealth';
import { songTitleFromFile } from './songTitle';

/** Outcome of saving one song: added, or skipped because the title exists. Real failures throw. */
export type SaveOutcome = 'added' | 'duplicate';

// File System Access API (WICG) — not yet in TypeScript's DOM lib
declare global {
  interface Window {
    showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  }
}

export interface SongPair {
  name: string;        // Song name (see songTitleFromFile)
  mp3File: File;
  lyricsFile: File;    // .cdg or .lrc
  suggestedCategories: ThemeId[];
}

export interface ImportProgress {
  phase: 'scanning' | 'importing' | 'done';
  scanned: number;
  found: number;
  imported: number;
  total: number;
  currentFile?: string;
}

export interface ImportResult {
  imported: number;
  /** Songs not imported for any reason (duplicates + errors + not attempted) */
  skipped: number;
  /** Songs skipped because a song with the same title is already in the library */
  duplicates: number;
  /** True when the import stopped early because storage was full */
  stoppedForQuota: boolean;
  categorized: number;
  uncategorized: number;
  errors: string[];
}

/**
 * Check if File System Access API is supported
 */
export function isFolderPickerSupported(): boolean {
  return 'showDirectoryPicker' in window;
}

/**
 * Recursively scan a directory for mp3+cdg pairs
 */
interface ScanState {
  /** Files looked at so far */
  scanned: number;
  /** Pairs found so far */
  found: number;
  /** True when a directory was skipped because of the depth limit */
  depthLimited: boolean;
  /** Songs' files and folders that couldn't be read */
  unreadable: number;
}

async function scanDirectory(
  dirHandle: FileSystemDirectoryHandle,
  pairs: SongPair[],
  state: ScanState,
  onProgress?: (state: ScanState) => void,
  depth: number = 0
): Promise<void> {
  const mp3Files: Map<string, File> = new Map();
  const cdgFiles: Map<string, File> = new Map();
  const lrcFiles: Map<string, File> = new Map();
  const subdirs: FileSystemDirectoryHandle[] = [];

  // First pass: collect files and subdirectories. One that can't be read is
  // counted and passed over, so it doesn't cost the user the whole import
  const entries: FileSystemHandle[] = [];
  try {
    for await (const entry of dirHandle.values()) entries.push(entry);
  } catch (err) {
    // The folder the user picked must open; ones inside it may not
    if (depth === 0) throw err;
    console.warn(`Couldn't read the folder ${dirHandle.name}`, err);
    state.unreadable++;
  }
  for (const entry of entries) {
    // Skip macOS AppleDouble sidecars and hidden files (common on exFAT
    // drives): '._Song.mp3' would otherwise pair into a junk song
    if (entry.name.startsWith('._') || entry.name.startsWith('.')) continue;
    if (entry.kind === 'file') {
      state.scanned++;
      const nameLower = entry.name.toLowerCase();
      const files = nameLower.endsWith('.mp3') ? mp3Files
        : nameLower.endsWith('.cdg') ? cdgFiles
        : nameLower.endsWith('.lrc') ? lrcFiles
        : null;
      if (!files) continue;
      try {
        files.set(nameLower.replace(/\.[^/.]+$/, ''), await (entry as FileSystemFileHandle).getFile());
      } catch (err) {
        console.warn(`Couldn't read ${entry.name}`, err);
        state.unreadable++;
      }
    } else if (entry.kind === 'directory') {
      subdirs.push(entry as FileSystemDirectoryHandle);
    }
  }

  // Match each MP3 with a lyrics file of the same base name (CDG preferred over LRC)
  const found: { mp3File: File; lyricsFile: File }[] = [];
  for (const [baseName, mp3File] of mp3Files) {
    const lyricsFile = cdgFiles.get(baseName) ?? lrcFiles.get(baseName);
    if (lyricsFile) {
      found.push({ mp3File, lyricsFile });
    }
  }

  for (const { mp3File, lyricsFile } of found) {
    // A subfolder holding a single pair may be named after the song, which
    // helps when the file itself is called something like track01.mp3
    const cleanName = songTitleFromFile(
      mp3File.name,
      depth > 0 && found.length === 1 ? dirHandle.name : undefined
    );

    pairs.push({
      name: cleanName,
      mp3File,
      lyricsFile,
      suggestedCategories: matchCategories(cleanName)
    });
    state.found = pairs.length;

    onProgress?.({ ...state });
  }

  // Recurse into subdirectories (limit depth to prevent infinite loops)
  if (depth < 5) {
    for (const subdir of subdirs) {
      await scanDirectory(subdir, pairs, state, onProgress, depth + 1);
    }
  } else if (subdirs.length > 0) {
    state.depthLimited = true;
  }
}

/**
 * Open folder picker and scan for karaoke files
 */
export async function pickAndScanFolder(
  onProgress?: (progress: ImportProgress) => void
): Promise<{ pairs: SongPair[]; depthLimited: boolean; unreadable: number }> {
  if (!window.showDirectoryPicker) {
    throw new Error('Folder picker not supported in this browser. Please use Chrome or Edge.');
  }

  // Show folder picker
  const dirHandle = await window.showDirectoryPicker({
    mode: 'read'
  });

  const pairs: SongPair[] = [];
  
  onProgress?.({
    phase: 'scanning',
    scanned: 0,
    found: 0,
    imported: 0,
    total: 0
  });

  const state: ScanState = { scanned: 0, found: 0, depthLimited: false, unreadable: 0 };
  await scanDirectory(dirHandle, pairs, state, (s) => {
    onProgress?.({
      phase: 'scanning',
      scanned: s.scanned,
      found: s.found,
      imported: 0,
      total: 0
    });
  });

  return { pairs, depthLimited: state.depthLimited, unreadable: state.unreadable };
}

/**
 * Import song pairs to IndexedDB
 */
export async function importSongPairs(
  pairs: SongPair[],
  saveSong: (name: string, mp3: File, lyrics: File, categories: ThemeId[]) => Promise<SaveOutcome>,
  onProgress?: (progress: ImportProgress) => void
): Promise<ImportResult> {
  const result: ImportResult = {
    imported: 0,
    skipped: 0,
    duplicates: 0,
    stoppedForQuota: false,
    categorized: 0,
    uncategorized: 0,
    errors: []
  };

  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i];
    
    onProgress?.({
      phase: 'importing',
      scanned: pairs.length,
      found: pairs.length,
      imported: i,
      total: pairs.length,
      currentFile: pair.name
    });

    try {
      const categories = pair.suggestedCategories;
      const outcome = await saveSong(pair.name, pair.mp3File, pair.lyricsFile, categories);

      if (outcome === 'added') {
        result.imported++;
        if (categories.length > 0) {
          result.categorized++;
        } else {
          result.uncategorized++;
        }
      } else {
        result.duplicates++;
        result.skipped++;
      }
    } catch (err) {
      if (isQuotaError(err)) {
        // Every later save would fail the same way: stop and report
        result.stoppedForQuota = true;
        result.skipped += pairs.length - i;
        break;
      }
      const msg = err instanceof Error ? err.message : String(err);
      result.errors.push(`${pair.name}: ${msg}`);
      result.skipped++;
    }
  }

  onProgress?.({
    phase: 'done',
    scanned: pairs.length,
    found: pairs.length,
    imported: result.imported,
    total: pairs.length
  });

  return result;
}
