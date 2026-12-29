/**
 * IndexedDB Storage Implementation
 * 
 * Implements the StorageService interface using IndexedDB for web browsers.
 *
 * A song is kept as two records with the same id: its files in one store, and
 * what the library lists about it in another. Reading the list then doesn't
 * read every song's lyrics, which are over a megabyte each in CDG format.
 */

import { ThemeId } from '../types';
import type { PlayableSong, SongContent, SongInfo, SongMetadata, StorageService } from './storage';

// Note: Keeping legacy DB name for backwards compatibility with existing installations
const DB_NAME = 'MerryMelodiesDB_v1';
/** Version 1 had no list: each song was one record, with its files */
const DB_VERSION = 2;
const FILES = 'songs';
const LIST = 'list';

/** What a song's record in FILES holds. Songs saved by older versions have more fields */
interface StoredFiles extends SongContent {
  id: string;
}

/** A version 1 record, with the fields that even older versions used */
interface OldSong extends Omit<StoredFiles, 'lyricsFormat' | 'lyricsData'>, Partial<SongInfo> {
  title: string;
  isCustom?: boolean;
  lyricsFormat?: SongContent['lyricsFormat'];
  lyricsData?: SongContent['lyricsData'];
  cdgData?: Uint8Array;
  themeId?: ThemeId;
}

/** What the library lists that depends on the song's files */
const listedContent = (content: Omit<SongContent, 'lyricsData'>) => ({
  duration: content.duration,
  lyricsFormat: content.lyricsFormat,
  hasVocals: !!content.vocalsBlob,
  hasMelody: !!content.melody
});

function listOldSong(s: OldSong): SongMetadata {
  return {
    id: s.id,
    title: s.title,
    isCustom: s.isCustom ?? true,
    themeIds: s.themeIds || (s.themeId ? [s.themeId] : ['christmas']),
    favourite: s.favourite ?? false,
    style: s.style,
    year: s.year,
    ...listedContent({ ...s, duration: s.duration || 0, lyricsFormat: s.lyricsFormat || 'cdg' })
  };
}

/** Runs within the upgrade, so it is done in full or not at all. The songs themselves are only read */
function upgrade(db: IDBDatabase, transaction: IDBTransaction): void {
  if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES, { keyPath: 'id' });
  const list = db.createObjectStore(LIST, { keyPath: 'id' });
  // One song at a time: a library can be larger than the memory
  const request = transaction.objectStore(FILES).openCursor();
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) return;
    list.put(listOldSong(cursor.value));
    cursor.continue();
  };
}

const cancelled = () => new DOMException('The browser cancelled the save', 'AbortError');

/** Unique, and in the order that songs were added */
const newId = () => `song-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;

/** IndexedDB implementation of StorageService */
class IndexedDBStorage implements StorageService {
  private db: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => upgrade(request.result, request.transaction!);
      request.onblocked = () => reject(new Error(
        'Karaoke Stage is also open in another tab or window. Close that one, then try again.'
      ));
      request.onsuccess = () => {
        const db = request.result;
        // Step aside for a newer version of the app in another tab
        db.onversionchange = () => { db.close(); this.db = null; };
        db.onclose = () => { this.db = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(err => {
      // So that the next call tries again
      this.db = null;
      throw err;
    });
    return this.db;
  }

  /**
   * Do some work in one transaction, and wait until it is safely stored.
   * `work` returns a function that gives the result.
   */
  private async run<T>(
    mode: IDBTransactionMode,
    work: (list: IDBObjectStore, files: IDBObjectStore) => () => T
  ): Promise<T> {
    const attempt = async () => {
      const db = await this.open();
      return new Promise<T>((resolve, reject) => {
        const transaction = db.transaction([LIST, FILES], mode);
        const result = work(transaction.objectStore(LIST), transaction.objectStore(FILES));
        transaction.oncomplete = () => {
          try { resolve(result()); } catch (err) { reject(err); }
        };
        transaction.onerror = () => reject(transaction.error ?? cancelled());
        // Quota errors abort the transaction at commit without a request error
        transaction.onabort = () => reject(transaction.error ?? cancelled());
      });
    };
    try {
      return await attempt();
    } catch (err) {
      // Browsers can drop the connection, Safari above all after a page has
      // been in the background. Nothing was stored, so open it anew and repeat
      const name = (err as { name?: unknown } | null)?.name;
      if (name !== 'InvalidStateError' && name !== 'UnknownError') throw err;
      console.warn('The connection to the library was lost', err);
      this.db = null;
      return attempt();
    }
  }

  getAllSongs(): Promise<SongMetadata[]> {
    return this.run('readonly', list => {
      const request: IDBRequest<SongMetadata[]> = list.getAll();
      return () => request.result;
    });
  }

  getSongForPlayback(id: string): Promise<PlayableSong | null> {
    return this.run('readonly', (list, files) => {
      const listed: IDBRequest<SongMetadata | undefined> = list.get(id);
      const stored: IDBRequest<OldSong | undefined> = files.get(id);
      return () => {
        if (!listed.result || !stored.result) return null;
        const { audioBlob, vocalsBlob, melody, lyricsData, cdgData } = stored.result;
        return {
          ...listed.result,
          audioUrl: audioBlob ? URL.createObjectURL(audioBlob) : '',
          audioBlob,
          vocalsBlob,
          melody,
          lyricsData: lyricsData || cdgData
        };
      };
    });
  }

  saveSong(info: Omit<SongInfo, 'favourite'>, content: SongContent): Promise<SongMetadata> {
    const song: SongMetadata = {
      ...info,
      ...listedContent(content),
      id: newId(),
      favourite: false,
      isCustom: true
    };
    return this.run('readwrite', (list, files) => {
      files.put({ ...content, id: song.id } satisfies StoredFiles);
      list.put(song);
      return () => song;
    });
  }

  updateSongContent(id: string, content: SongContent): Promise<SongMetadata> {
    return this.run('readwrite', (list, files) => {
      let updated: SongMetadata | undefined;
      const request: IDBRequest<SongMetadata | undefined> = list.get(id);
      request.onsuccess = () => {
        if (!request.result) return;
        updated = { ...request.result, ...listedContent(content) };
        list.put(updated);
        files.put({ ...content, id } satisfies StoredFiles);
      };
      return () => {
        if (!updated) throw new Error('The song is no longer in the library');
        return updated;
      };
    });
  }

  updateSongInfo(ids: string[], change: Partial<SongInfo>): Promise<void> {
    return this.run('readwrite', list => {
      for (const id of ids) {
        const request: IDBRequest<SongMetadata | undefined> = list.get(id);
        request.onsuccess = () => {
          if (request.result) list.put({ ...request.result, ...change });
        };
      }
      return () => {};
    });
  }

  deleteSong(id: string): Promise<void> {
    return this.run('readwrite', (list, files) => {
      list.delete(id);
      files.delete(id);
      return () => {};
    });
  }
}

export const indexedDBStorage: StorageService = new IndexedDBStorage();
