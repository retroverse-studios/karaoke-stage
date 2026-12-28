/**
 * EditSongsBar Component
 *
 * Shown at the foot of the library while several songs are being selected,
 * to give them all a style, a year or both.
 */

import React, { useState } from 'react';
import { SongDetails } from '../utils/songDetails';
import SongDetailsFields from './SongDetailsFields';

interface EditSongsBarProps {
  /** How many songs are shown, and how many of those are selected */
  shown: number;
  selected: number;
  onSelectAll: () => void;
  onSelectNone: () => void;
  /** Gives false if the change couldn't be saved */
  onApply: (details: SongDetails) => Promise<boolean>;
  onDone: () => void;
  isDark: boolean;
}

const songCount = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;

const EditSongsBar: React.FC<EditSongsBarProps> = ({
  shown, selected, onSelectAll, onSelectNone, onApply, onDone, isDark
}) => {
  const [details, setDetails] = useState<SongDetails>({});
  const [isSaving, setIsSaving] = useState(false);
  const [changed, setChanged] = useState(0);

  const all = shown > 0 && selected === shown;
  const nothingToDo = selected === 0 || (details.style === undefined && details.year === undefined);

  const apply = async () => {
    setIsSaving(true);
    try {
      // Only what was filled in: an empty field leaves the songs' own
      const saved = await onApply(Object.fromEntries(Object.entries(details).filter(([, value]) => value !== undefined)));
      if (saved) {
        setChanged(selected);
        setDetails({});
      }
    } finally {
      setIsSaving(false);
    }
  };

  const quiet = isDark ? 'bg-white/10 enabled:hover:bg-white/20' : 'bg-gray-200 enabled:hover:bg-gray-300';

  return (
    <div
      role="region"
      aria-label="Edit several songs"
      className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-3xl p-4 rounded-2xl border shadow-2xl flex flex-col sm:flex-row sm:items-center gap-3 ${
        isDark ? 'bg-slate-900 border-white/20 text-white' : 'bg-white border-gray-300 text-gray-900'
      }`}
    >
      <div className="flex items-center gap-3 sm:flex-1">
        <p role="status" className="flex-1 text-sm font-bold">
          {selected > 0 ? `${songCount(selected)} selected`
            : changed > 0 ? `${songCount(changed)} changed`
            : 'Click the songs to change'}
        </p>
        <button
          onClick={all ? onSelectNone : onSelectAll}
          disabled={shown === 0 || isSaving}
          className={`h-11 px-4 rounded-xl text-sm font-bold disabled:opacity-50 ${quiet}`}
        >
          {all ? 'Select none' : `Select all ${shown}`}
        </button>
      </div>
      <SongDetailsFields
        details={details}
        onChange={(change) => setDetails(prev => ({ ...prev, ...change }))}
        noStyle="Same style"
        isDark={isDark}
      />
      <div className="flex gap-3">
        <button
          onClick={apply}
          disabled={nothingToDo || isSaving}
          className="flex-1 h-11 px-4 rounded-xl text-sm font-bold text-white bg-purple-600 enabled:hover:bg-purple-500 disabled:opacity-50"
        >
          {isSaving ? 'Saving…' : 'Apply'}
        </button>
        <button
          onClick={onDone}
          disabled={isSaving}
          className={`flex-1 h-11 px-4 rounded-xl text-sm font-bold disabled:opacity-50 ${quiet}`}
        >
          Done
        </button>
      </div>
    </div>
  );
};

export default EditSongsBar;
