import { ThemeId } from '../types';
import { matchCategories } from './categoryMatcher';
import { isQuotaError } from './storageHealth';
import { songTitleFromFile } from './songTitle';
import { listZip } from './zip';
import { Melody, parseMelody } from './melody';
import type { SongDetails } from './songDetails';

/**
 * Outcome of saving one song: added, or skipped because the title exists.
 * "updatable" is a duplicate with vocals or a melody that the stored song
 * lacks. Real failures throw.
 */
export type SaveOutcome = 'added' | 'duplicate' | 'updatable';

// File System Access API (WICG) — not yet in TypeScript's DOM lib
declare global {
  interface Window {
    showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<ScanFolder>;
  }
}

export interface SongPair {
  name: string;        // Song name (see songTitleFromFile)
  mp3File: File;
  lyricsFile: File;    // .cdg or .lrc
  vocalsFile?: File;   // The lead vocals, when the MP3 has none
  melody?: Melody;     // What the lead sings, for scoring
  suggestedCategories: ThemeId[];
  details?: SongDetails; // Style and year. Without it, the MP3's tags are used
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
  /** Songs already in the library that were given the new files */
  updated: number;
  /** True when the import stopped early because storage was full */
  stoppedForQuota: boolean;
  categorized: number;
  uncategorized: number;
  errors: string[];
}

/**
 * Chrome and Edge open a folder with showDirectoryPicker. Safari, Firefox and
 * the Mac app don't have it, but can choose a folder through a file input.
 */
export function isFolderPickerSupported(): boolean {
  return 'showDirectoryPicker' in window || 'webkitdirectory' in HTMLInputElement.prototype;
}

/** The parts of a FileSystemDirectoryHandle that scanning uses */
interface ScanFolder {
  kind: 'directory';
  name: string;
  values(): AsyncIterable<ScanEntry> | Iterable<ScanEntry>;
}
type ScanEntry = ScanFolder | { kind: 'file'; name: string; getFile(): Promise<File> };

/** Build a folder from a flat list of files, each with the folders it sits in */
function buildFolder(
  name: string,
  files: { folders: string[]; name: string; getFile(): Promise<File> }[]
): ScanFolder {
  const makeFolder = (name: string) => {
    const entries: ScanEntry[] = [];
    return { kind: 'directory' as const, name, entries, values: () => entries };
  };
  const root = makeFolder(name);
  const made = new Map([['', root]]);
  for (const file of files) {
    let parent = root;
    let path = '';
    for (const part of file.folders) {
      path += `/${part}`;
      let folder = made.get(path);
      if (!folder) {
        folder = makeFolder(part);
        made.set(path, folder);
        parent.entries.push(folder);
      }
      parent = folder;
    }
    parent.entries.push({ kind: 'file', name: file.name, getFile: file.getFile });
  }
  return root;
}

/** Rebuild the chosen folder from a file input's flat list ("Folder/Sub/Song.mp3") */
export function folderFromFiles(files: File[]): ScanFolder {
  return buildFolder('', files.map(file => ({
    // The first part is the chosen folder itself. There is no path at all
    // when the browser could only offer a choice of files
    folders: file.webkitRelativePath.split('/').slice(1, -1),
    name: file.name,
    getFile: async () => file
  })));
}

/** Open a ZIP as a folder with the ZIP's name, so a lone "track01.mp3" is titled after the ZIP */
async function folderFromZip(zip: File): Promise<ScanFolder> {
  const entries = await listZip(zip, path => /\.(mp3|cdg|lrc|melody\.json)$/i.test(path));
  return buildFolder(zip.name.replace(/\.zip$/i, ''), entries.map(entry => {
    const folders = entry.path.split('/').filter(Boolean);
    const name = folders.pop()!;
    const type = /\.mp3$/i.test(name) ? 'audio/mpeg' : '';
    return { folders, name, getFile: async () => new File([await entry.read()], name, { type }) };
  }));
}

/** Ask for files. Rejects with AbortError on cancel, as showDirectoryPicker does */
function pickFiles(options: { webkitdirectory?: boolean; accept?: string }): Promise<File[]> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    Object.assign(input, options, { type: 'file', multiple: true, hidden: true });
    input.addEventListener('change', () => {
      input.remove();
      resolve(Array.from(input.files ?? []));
    });
    input.addEventListener('cancel', () => {
      input.remove();
      reject(new DOMException('Nothing was chosen', 'AbortError'));
    });
    // WebKit can drop an input that isn't in the page before it answers
    document.body.append(input);
    input.click();
  });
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

/** Ending of the vocals' file name, before ".mp3" */
const VOCALS = '.vocals';

/** A melody that can't be used is left out: the song plays without it */
async function readMelody(file: File | undefined): Promise<Melody | undefined> {
  if (!file) return undefined;
  const melody = parseMelody(await file.text().catch(() => ''));
  if (!melody) console.warn(`Couldn't use ${file.name}`);
  return melody ?? undefined;
}

async function scanDirectory(
  dirHandle: ScanFolder,
  pairs: SongPair[],
  state: ScanState,
  onProgress?: (state: ScanState) => void,
  depth: number = 0
): Promise<void> {
  const mp3Files: Map<string, File> = new Map();
  const cdgFiles: Map<string, File> = new Map();
  const lrcFiles: Map<string, File> = new Map();
  const melodyFiles: Map<string, File> = new Map();
  const subdirs: ScanFolder[] = [];

  // First pass: collect files and subdirectories. One that can't be read is
  // counted and passed over, so it doesn't cost the user the whole import
  const entries: ScanEntry[] = [];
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
        : nameLower.endsWith('.melody.json') ? melodyFiles
        : null;
      if (!files) continue;
      try {
        files.set(nameLower.replace(/(\.melody)?\.[^/.]+$/, ''), await entry.getFile());
      } catch (err) {
        console.warn(`Couldn't read ${entry.name}`, err);
        state.unreadable++;
      }
    } else {
      subdirs.push(entry);
    }
  }

  // Match each MP3 with a lyrics file of the same base name (CDG preferred over LRC)
  const found: Pick<SongPair, 'mp3File' | 'lyricsFile' | 'vocalsFile' | 'melody'>[] = [];
  for (const [baseName, mp3File] of mp3Files) {
    // "Song.vocals.mp3" belongs to "Song.mp3" and is never a song itself
    if (baseName.endsWith(VOCALS) && mp3Files.has(baseName.slice(0, -VOCALS.length))) continue;
    const lyricsFile = cdgFiles.get(baseName) ?? lrcFiles.get(baseName);
    if (lyricsFile) {
      found.push({
        mp3File,
        lyricsFile,
        vocalsFile: mp3Files.get(baseName + VOCALS),
        melody: await readMelody(melodyFiles.get(baseName))
      });
    }
  }

  for (const files of found) {
    // A subfolder holding a single pair may be named after the song, which
    // helps when the file itself is called something like track01.mp3
    const cleanName = songTitleFromFile(
      files.mp3File.name,
      depth > 0 && found.length === 1 ? dirHandle.name : undefined
    );

    pairs.push({
      name: cleanName,
      ...files,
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

export interface ScanResult {
  pairs: SongPair[];
  depthLimited: boolean;
  unreadable: number;
}

/**
 * Open folder picker and scan for karaoke files
 */
export async function pickAndScanFolder(
  onProgress?: (progress: ImportProgress) => void
): Promise<ScanResult> {
  const folder = window.showDirectoryPicker
    ? await window.showDirectoryPicker({ mode: 'read' })
    : folderFromFiles(await pickFiles({ webkitdirectory: true }));
  return scanForPairs(folder, onProgress);
}

/**
 * Choose one or more ZIP files and scan them for karaoke files
 */
export async function pickAndScanZips(
  onProgress?: (progress: ImportProgress) => void
): Promise<ScanResult & { failedZips: string[] }> {
  return scanZips(await pickFiles({ accept: '.zip,application/zip' }), onProgress);
}

/** Scan ZIPs for karaoke files. One that can't be opened is reported, and the rest still scanned */
export async function scanZips(
  zips: File[],
  onProgress?: (progress: ImportProgress) => void
): Promise<ScanResult & { failedZips: string[] }> {
  const folders: ScanFolder[] = [];
  const failedZips: string[] = [];
  for (const zip of zips) {
    try {
      folders.push(await folderFromZip(zip));
    } catch (err) {
      console.warn(`Couldn't open ${zip.name}`, err);
      failedZips.push(`${zip.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const result = await scanForPairs({ kind: 'directory', name: '', values: () => folders }, onProgress);
  return { ...result, failedZips };
}

async function scanForPairs(
  folder: ScanFolder,
  onProgress?: (progress: ImportProgress) => void
): Promise<ScanResult> {
  const pairs: SongPair[] = [];
  const state: ScanState = { scanned: 0, found: 0, depthLimited: false, unreadable: 0 };
  const report = (s: ScanState) => onProgress?.({
    phase: 'scanning',
    scanned: s.scanned,
    found: s.found,
    imported: 0,
    total: 0
  });
  report(state);
  await scanDirectory(folder, pairs, state, report);
  return { pairs, depthLimited: state.depthLimited, unreadable: state.unreadable };
}

/** How to deal with songs whose stored copy lacks some of the new files */
export interface SongUpdates {
  /** Ask once, about all of them */
  confirm: (songs: SongPair[]) => Promise<boolean>;
  save: (song: SongPair) => Promise<void>;
}

/**
 * Import song pairs to IndexedDB
 */
export async function importSongPairs(
  pairs: SongPair[],
  saveSong: (song: SongPair) => Promise<SaveOutcome>,
  updates: SongUpdates,
  onProgress?: (progress: ImportProgress) => void
): Promise<ImportResult> {
  const result: ImportResult = {
    imported: 0,
    skipped: 0,
    duplicates: 0,
    updated: 0,
    stoppedForQuota: false,
    categorized: 0,
    uncategorized: 0,
    errors: []
  };

  const updatable: SongPair[] = [];

  /** Returns true when the import has to stop */
  const failed = (pair: SongPair, err: unknown): boolean => {
    // Every later save would fail the same way: stop and report
    result.stoppedForQuota = isQuotaError(err);
    if (!result.stoppedForQuota) {
      result.errors.push(`${pair.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
    return result.stoppedForQuota;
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
      const outcome = await saveSong(pair);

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
        if (outcome === 'updatable') updatable.push(pair);
      }
    } catch (err) {
      if (failed(pair, err)) {
        result.skipped += pairs.length - i;
        break;
      }
      result.skipped++;
    }
  }

  if (updatable.length > 0 && !result.stoppedForQuota && await updates.confirm(updatable)) {
    for (const pair of updatable) {
      try {
        await updates.save(pair);
        result.updated++;
        result.duplicates--;
        result.skipped--;
      } catch (err) {
        if (failed(pair, err)) break;
        // Listed as an error, so not as a plain duplicate too
        result.duplicates--;
      }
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
