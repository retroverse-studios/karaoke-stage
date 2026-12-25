/**
 * SongPacksModal Component
 *
 * The free songs that come with the app, in packs to add to the library.
 */

import React, { useEffect, useState } from 'react';
import { ThemeConfig } from '../types';
import { importSongPairs, SaveOutcome, SongPair } from '../utils/folderImport';
import { loadSongPack, SONG_PACKS, SongPack } from '../utils/songPacks';
import { QUOTA_MESSAGE } from '../utils/storageHealth';
import { showAlert } from '../utils/dialogs';

interface SongPacksModalProps {
  /** It stays mounted while closed, so songs being added carry on */
  isOpen: boolean;
  onClose: () => void;
  onImport: (song: SongPair) => Promise<SaveOutcome>;
  /** Called after a pack has added songs */
  onAdded: () => void;
  /** Whether a song with this title is in the library */
  hasSong: (title: string) => boolean;
  activeTheme: ThemeConfig;
  isDark: boolean;
}

const megabytes = (packs: SongPack[]) =>
  `${Math.ceil(packs.reduce((sum, pack) => sum + pack.bytes, 0) / 1e6)} MB`;

const SongPacksModal: React.FC<SongPacksModalProps> = ({
  isOpen,
  onClose,
  onImport,
  onAdded,
  hasSong,
  activeTheme,
  isDark
}) => {
  // The pack being added, or null
  const [adding, setAdding] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const missing = SONG_PACKS.filter(pack => !pack.songs.every(song => hasSong(song.title)));

  const add = async (packs: SongPack[]) => {
    try {
      for (const pack of packs) {
        setAdding(pack.id);
        const songs = await loadSongPack(pack);
        // Songs already in the library stay as they are
        const result = await importSongPairs(songs, onImport, { confirm: async () => false, save: async () => {} });
        if (result.imported > 0) onAdded();
        if (result.stoppedForQuota) {
          void showAlert(QUOTA_MESSAGE);
          return;
        }
        if (result.errors.length > 0) {
          await showAlert(`Some songs couldn't be added:\n${result.errors.slice(0, 5).join('\n')}`);
        }
      }
    } catch (err) {
      console.error("Couldn't load a song pack", err);
      void showAlert("The songs couldn't be loaded. Check your internet connection and try again.");
    } finally {
      setAdding(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center p-6 bg-black/90 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Free Songs"
        className={`rounded-[2.5rem] p-8 max-w-lg w-full relative max-h-[90vh] overflow-y-auto ${
          isDark ? 'bg-slate-900 border border-white/10 text-white' : 'bg-white border border-gray-200 text-gray-900'
        }`}
      >
        <button
          onClick={onClose}
          autoFocus
          aria-label="Close"
          className={`absolute top-6 right-6 text-2xl ${
            isDark ? 'opacity-50 hover:opacity-100' : 'text-gray-400 hover:text-gray-600'
          }`}
        >
          x
        </button>

        <h2 className={`text-3xl ${activeTheme.font} text-center mb-2`}>Free Songs</h2>
        <p className={`text-sm text-center mb-6 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
          Old favourites and a few new songs, with a guide tune to follow.
        </p>

        <button
          onClick={() => add(missing)}
          disabled={adding !== null || missing.length === 0}
          className="w-full py-3 mb-4 rounded-xl font-bold text-white bg-purple-600 enabled:hover:bg-purple-500 disabled:opacity-50"
        >
          {missing.length === 0 ? 'All added' : `Add all (${megabytes(missing)})`}
        </button>

        <ul className="space-y-2">
          {SONG_PACKS.map(pack => {
            const added = !missing.includes(pack);
            return (
              <li key={pack.id} className={`flex items-center gap-3 p-3 rounded-2xl border ${
                isDark ? 'bg-white/5 border-white/10' : 'bg-gray-50 border-gray-200'
              }`}>
                <span className="text-3xl leading-none" aria-hidden="true">{pack.emoji}</span>
                <div className="flex-1 min-w-0">
                  <h3 className="font-bold">{pack.name}</h3>
                  <p className={`text-xs ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                    {pack.songs.map(song => song.title).join(' · ')}
                  </p>
                </div>
                <button
                  onClick={() => add([pack])}
                  disabled={adding !== null || added}
                  aria-label={added ? `${pack.name} added` : `Add ${pack.name}`}
                  className={`shrink-0 w-20 py-2 rounded-xl text-sm font-bold ${
                    added
                      ? isDark ? 'text-green-400' : 'text-green-700'
                      : 'text-white bg-purple-600 enabled:hover:bg-purple-500 disabled:opacity-50'
                  }`}
                >
                  {added ? 'Added' : adding === pack.id ? 'Adding…' : (
                    <>Add<span className="block text-[10px] font-normal">{megabytes([pack])}</span></>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};

export default SongPacksModal;
