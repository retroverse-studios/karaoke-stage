/**
 * IndexedDB Storage Implementation
 * 
 * Implements the StorageService interface using IndexedDB for web browsers.
 */

import { ThemeId } from '../types';
import { 
  StorageService, 
  StoredSong, 
  SongContent,
  SongMetadata, 
  PlayableSong,
  generateSongId 
} from './storage';

// Note: Keeping legacy DB name for backwards compatibility with existing installations
const DB_NAME = 'MerryMelodiesDB_v1';
const STORE_NAME = 'songs';

/** What the library lists about a stored song. Older records lack some fields */
function metadataOf(s: StoredSong): SongMetadata {
  return {
    id: s.id,
    title: s.title,
    duration: s.duration || 0,
    isCustom: s.isCustom ?? true,
    themeIds: s.themeIds || (s.themeId ? [s.themeId] : ['christmas']),
    lyricsFormat: s.lyricsFormat || 'cdg',
    hasVocals: !!s.vocalsBlob,
    hasMelody: !!s.melody,
  };
}

/** IndexedDB implementation of StorageService */
class IndexedDBStorage implements StorageService {
  private db: IDBDatabase | null = null;

  async initialize(): Promise<void> {
    if (this.db) return;

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };
      
      request.onerror = () => reject(request.error);
    });
  }

  private getDB(): IDBDatabase {
    if (!this.db) {
      throw new Error('Database not initialized. Call initialize() first.');
    }
    return this.db;
  }

  async getAllSongs(): Promise<SongMetadata[]> {
    const db = this.getDB();
    
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.getAll();

      request.onsuccess = () => {
        resolve(request.result.map(metadataOf));
      };

      request.onerror = () => reject(request.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  async getSongForPlayback(id: string): Promise<PlayableSong | null> {
    const db = this.getDB();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(id);

      request.onsuccess = () => {
        const s = request.result as (StoredSong & { audioBlob?: Blob }) | undefined;
        if (!s) {
          resolve(null);
          return;
        }

        resolve({
          ...metadataOf(s as StoredSong),
          audioUrl: s.audioBlob ? URL.createObjectURL(s.audioBlob) : '',
          audioBlob: s.audioBlob,
          vocalsBlob: s.vocalsBlob,
          melody: s.melody,
          lyricsData: s.lyricsData || s.cdgData,  // Support legacy cdgData field
          cdgData: s.cdgData,  // Keep for backwards compatibility
        });
      };

      request.onerror = () => reject(request.error);
    });
  }

  async saveSong(songData: Omit<StoredSong, 'id'> & { id?: string }): Promise<SongMetadata> {
    const db = this.getDB();
    const id = songData.id || generateSongId();

    // Only lyricsData is written; the legacy cdgData field is read-side
    // fallback only — persisting both would store every CDG file twice
    const persistentData: StoredSong = {
      ...songData,
      id,
      cdgData: undefined,
    };

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      store.put(persistentData);

      transaction.oncomplete = () => resolve(metadataOf(persistentData));

      transaction.onerror = () => reject(transaction.error ?? new DOMException('The browser cancelled the save', 'AbortError'));
      // Quota errors abort the transaction at commit without a request error
      transaction.onabort = () => reject(transaction.error ?? new DOMException('The browser cancelled the save', 'AbortError'));
    });
  }

  async updateSongContent(id: string, content: SongContent): Promise<SongMetadata> {
    const db = this.getDB();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(id);
      let updated: StoredSong | undefined;

      request.onsuccess = () => {
        if (!request.result) return;
        updated = {
          ...request.result as StoredSong,
          // Named, so that a file the new content lacks doesn't linger
          vocalsBlob: undefined,
          melody: undefined,
          cdgData: undefined,
          ...content,
        };
        store.put(updated);
      };

      transaction.oncomplete = () => updated
        ? resolve(metadataOf(updated))
        : reject(new Error('The song is no longer in the library'));
      transaction.onerror = () => reject(transaction.error ?? new DOMException('The browser cancelled the save', 'AbortError'));
      // Quota errors abort the transaction at commit without a request error
      transaction.onabort = () => reject(transaction.error ?? new DOMException('The browser cancelled the save', 'AbortError'));
    });
  }

  async updateSongTitle(id: string, title: string): Promise<void> {
    const db = this.getDB();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(id);

      request.onsuccess = () => {
        const song = request.result;
        if (song) {
          song.title = title;
          // Migrate legacy records that stored the CDG bytes twice
          if (song.lyricsData && song.cdgData) delete song.cdgData;
          store.put(song);
        }
      };

      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new DOMException('The browser cancelled the save', 'AbortError'));
      // Quota errors abort the transaction at commit without a request error
      transaction.onabort = () => reject(transaction.error ?? new DOMException('The browser cancelled the save', 'AbortError'));
    });
  }

  async updateSongCategories(id: string, themeIds: ThemeId[]): Promise<void> {
    const db = this.getDB();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(id);

      request.onsuccess = () => {
        const song = request.result;
        if (song) {
          song.themeIds = themeIds;
          // Clean up legacy fields
          delete song.themeId;
          if (song.lyricsData && song.cdgData) delete song.cdgData;
          store.put(song);
        }
      };

      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new DOMException('The browser cancelled the save', 'AbortError'));
      // Quota errors abort the transaction at commit without a request error
      transaction.onabort = () => reject(transaction.error ?? new DOMException('The browser cancelled the save', 'AbortError'));
    });
  }

  async deleteSong(id: string): Promise<void> {
    const db = this.getDB();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      store.delete(id);

      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new DOMException('The browser cancelled the save', 'AbortError'));
      // Quota errors abort the transaction at commit without a request error
      transaction.onabort = () => reject(transaction.error ?? new DOMException('The browser cancelled the save', 'AbortError'));
    });
  }
}

// Export a singleton instance
export const indexedDBStorage = new IndexedDBStorage();

// Also export the class for testing or multiple instances
export { IndexedDBStorage };
