/**
 * UploadModal Component
 * 
 * Modal for uploading songs - supports folder, ZIP and single file upload.
 */

import React, { useState, useRef, useEffect } from 'react';
import { ThemeId, ThemeConfig } from '../types';
import { pickAndScanFolder, pickAndScanZips, importSongPairs, isFolderPickerSupported, ImportProgress, ImportResult, SaveOutcome, SongPair, SongUpdates } from '../utils/folderImport';
import { isQuotaError, QUOTA_MESSAGE } from '../utils/storageHealth';
import { showAlert, showConfirm } from '../utils/dialogs';
import { songTitleFromFile } from '../utils/songTitle';
import { readSongTags } from '../utils/id3';
import type { SongDetails } from '../utils/songDetails';
import SongDetailsFields from './SongDetailsFields';

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBulkImport: (song: SongPair) => Promise<SaveOutcome>;
  /** Give a song already in the library the files of a new copy */
  onUpdateSong: (song: SongPair) => Promise<void>;
  /** Go to the songs that come with the app */
  onBrowseFreeSongs: () => void;
  allThemes: Record<string, ThemeConfig>;
  activeTheme: ThemeConfig;
  currentThemeId: ThemeId;
  isDark: boolean;
}

/** Offer the new files to songs that are already in the library */
function confirmUpdates(songs: SongPair[]): Promise<boolean> {
  const one = songs.length === 1;
  const names = songs.slice(0, 5).map(s => s.name).join('\n');
  const more = songs.length > 5 ? `\nand ${songs.length - 5} more` : '';
  const extras = [
    songs.some(s => s.vocalsFile) && 'a vocal volume slider',
    songs.some(s => s.melody) && 'melody scoring'
  ].filter(Boolean).join(' and ');
  return showConfirm(
    `${one ? 'This song is' : `These ${songs.length} songs are`} already in your library, but the new files add ${extras}:\n${names}${more}\n\n`
    + `Update ${one ? 'it' : 'them'}? This replaces the music and lyrics too. Titles and categories stay.`,
    'Update'
  );
}

const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  onClose,
  onBulkImport,
  onUpdateSong,
  onBrowseFreeSongs,
  allThemes,
  activeTheme,
  currentThemeId,
  isDark
}) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<{ audio?: File; lyrics?: File }>({});
  const [uploadTitle, setUploadTitle] = useState('');
  // null until the user picks: then the category being browsed applies
  const [uploadCategories, setUploadCategories] = useState<ThemeId[] | null>(null);
  const [uploadDetails, setUploadDetails] = useState<SongDetails>({});
  
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  const audioFileRef = useRef<HTMLInputElement>(null);
  const lyricsFileRef = useRef<HTMLInputElement>(null);

  const handleClose = () => {
    setUploadTitle('');
    setUploadCategories(null);
    setUploadDetails({});
    setStagedFiles({});
    setImportProgress(null);
    setImportResult(null);
    onClose();
  };

  // Close on Escape while open
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const effectiveCategories = uploadCategories
    ?? (currentThemeId === 'classic' ? [] : [currentThemeId]);

  const handleFileChange = async (type: 'audio' | 'lyrics') => {
    const file = type === 'audio'
      ? audioFileRef.current?.files?.[0]
      : lyricsFileRef.current?.files?.[0];
    
    if (file) {
      setStagedFiles(prev => ({ ...prev, [type]: file }));
      // Auto-fill title from audio filename if not already set
      if (type === 'audio' && !uploadTitle) {
        setUploadTitle(songTitleFromFile(file.name));
      }
      if (type === 'audio') setUploadDetails(await readSongTags(file));
    }
  };

  const handleFileUpload = async () => {
    const { audio, lyrics } = stagedFiles;
    if (!audio || !lyrics) {
      void showAlert("Missing files!");
      return;
    }

    setIsProcessing(true);
    try {
      const title = uploadTitle.trim() || songTitleFromFile(audio.name);

      // Call parent's bulk import which handles storage
      const outcome = await onBulkImport({
        name: title,
        mp3File: audio,
        lyricsFile: lyrics,
        suggestedCategories: effectiveCategories,
        details: uploadDetails
      });

      if (outcome === 'added') {
        setStagedFiles({});
        setUploadTitle('');
        setIsProcessing(false);
        handleClose();
      } else {
        void showAlert(`"${title}" is already in your library. Change the title to add it as a separate song.`);
        setIsProcessing(false);
      }
    } catch (err) {
      console.error('Failed to save song', err);
      void showAlert(isQuotaError(err)
        ? QUOTA_MESSAGE
        : `Couldn't save the song: ${err instanceof Error ? err.message : String(err)}`);
      setIsProcessing(false);
    }
  };

  const handleBulkImport = async (source: 'folder' | 'ZIP') => {
    setImportResult(null);

    try {
      // Step 1: Scan for mp3+cdg/lrc pairs
      const { pairs, depthLimited, unreadable, failedZips } = source === 'ZIP'
        ? await pickAndScanZips(setImportProgress)
        : { ...await pickAndScanFolder(setImportProgress), failedZips: [] };
      if (failedZips.length > 0) {
        const more = failedZips.length - 5;
        await showAlert(`Couldn't open:\n${failedZips.slice(0, 5).join('\n')}${more > 0 ? `\nand ${more} more` : ''}`);
      }
      if (depthLimited) {
        await showAlert('Note: folders nested deeper than 5 levels were not scanned. Import those folders directly to include their songs.');
      }

      if (unreadable > 0) {
        await showAlert(`Note: ${unreadable} ${unreadable === 1 ? 'file or folder' : 'files or folders'} couldn't be read and will be left out.`);
      }

      if (pairs.length === 0) {
        // A ZIP that wouldn't open has already been explained
        if (failedZips.length === 0) {
          void showAlert(`No MP3+CDG or MP3+LRC pairs found in the selected ${source}.`);
        }
        setImportProgress(null);
        return;
      }

      // Step 2: Import the pairs
      const updates: SongUpdates = { confirm: confirmUpdates, save: onUpdateSong };
      const result = await importSongPairs(pairs, onBulkImport, updates, setImportProgress);

      setImportResult(result);
      setImportProgress(null);
    } catch (err: any) {
      // User cancelled the picker
      if (err.name === 'AbortError') {
        setImportProgress(null);
        return;
      }
      console.error("Import failed", err);
      void showAlert(`Import failed: ${err.message}`);
      setImportProgress(null);
    }
  };

  const themes = Object.values(allThemes) as ThemeConfig[];

  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center p-6 bg-black/90 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add Songs"
        className={`rounded-[2.5rem] p-8 max-w-lg w-full relative max-h-[90vh] overflow-y-auto ${
        isDark ? 'bg-slate-900 border border-white/10' : 'bg-white border border-gray-200'
      }`}>
        <button
          onClick={handleClose}
          autoFocus
          aria-label="Close"
          className={`absolute top-6 right-6 text-2xl ${
            isDark ? 'opacity-50 hover:opacity-100' : 'text-gray-400 hover:text-gray-600'
          }`}
        >
          x
        </button>
        
        <h2 className={`text-3xl ${activeTheme.font} text-center mb-6 ${
          isDark ? 'text-white' : 'text-gray-900'
        }`}>
          Add Songs
        </h2>
        
        {!importProgress && (
          <button
            onClick={() => { handleClose(); onBrowseFreeSongs(); }}
            className={`w-full py-3 mb-6 rounded-2xl border font-bold ${
              isDark ? 'bg-white/5 border-white/10 hover:bg-white/10 text-white' : 'bg-gray-50 border-gray-200 hover:bg-gray-100 text-gray-900'
            }`}
          >
            🎵 Browse free songs
          </button>
        )}

        {/* Folder and ZIP Import Section */}
        <div className={`p-4 rounded-2xl border mb-6 ${
          isDark ? 'bg-purple-900/20 border-purple-500/30' : 'bg-purple-50 border-purple-200'
        }`}>
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-purple-600 flex items-center justify-center">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
              </svg>
            </div>
            <div>
              <h3 className={`font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>
                Import a Folder or ZIP
              </h3>
              <p className={`text-xs ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                Finds every MP3 with a matching CDG or LRC file
              </p>
            </div>
          </div>
          
          {/* Progress indicator */}
          {importProgress && (
            <div className="mb-3">
              <div className={`text-sm mb-2 ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
                {importProgress.phase === 'scanning' && `Scanning... Found ${importProgress.found} songs`}
                {importProgress.phase === 'importing' && `Importing ${importProgress.imported + 1} of ${importProgress.total}...`}
                {importProgress.phase === 'done' && 'Done!'}
              </div>
              {importProgress.currentFile && (
                <div className={`text-xs truncate ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
                  {importProgress.currentFile}
                </div>
              )}
              <div className={`h-2 rounded-full mt-2 overflow-hidden ${isDark ? 'bg-white/10' : 'bg-gray-200'}`}>
                <div 
                  className="h-full bg-purple-600 transition-all duration-300"
                  style={{ 
                    width: importProgress.total > 0
                      ? `${(importProgress.imported / importProgress.total) * 100}%`
                      : '0%' 
                  }}
                />
              </div>
            </div>
          )}

          {/* Import result summary */}
          {importResult && (
            <div className={`p-3 rounded-xl mb-3 ${isDark ? 'bg-green-900/30' : 'bg-green-100'}`}>
              <div className={`font-semibold mb-1 ${isDark ? 'text-green-400' : 'text-green-700'}`}>
                {importResult.stoppedForQuota ? 'Import Stopped' : 'Import Complete!'}
              </div>
              <div className={`text-sm space-y-1 ${isDark ? 'text-green-300/80' : 'text-green-600'}`}>
                <div>{importResult.imported} songs imported</div>
                <div>
                  {importResult.categorized} auto-categorized, {importResult.uncategorized}{' '}
                  {currentThemeId === 'classic' ? 'without a category (see All Songs)' : `added to ${activeTheme.name}`}
                </div>
                {importResult.updated > 0 && (
                  <div>{importResult.updated} already in your library (updated)</div>
                )}
                {importResult.duplicates > 0 && (
                  <div className="text-yellow-500">{importResult.duplicates} already in your library (skipped)</div>
                )}
                {importResult.stoppedForQuota && (
                  <div className="text-red-400 font-semibold">{QUOTA_MESSAGE}</div>
                )}
                {importResult.errors.length > 0 && (
                  <div className="text-red-400">
                    {importResult.errors.length} couldn't be saved:
                    <ul className="list-disc ml-5 text-xs">
                      {importResult.errors.slice(0, 5).map((e, i) => <li key={i} className="break-words">{e}</li>)}
                      {importResult.errors.length > 5 && <li>and {importResult.errors.length - 5} more</li>}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}

          {importProgress ? (
            <button disabled className="w-full py-3 rounded-xl font-bold bg-purple-600/50 text-white/50 cursor-not-allowed">
              Importing...
            </button>
          ) : (
            <div className="flex gap-3">
              <button
                onClick={() => handleBulkImport('folder')}
                disabled={!isFolderPickerSupported()}
                className="flex-1 py-3 rounded-xl font-bold transition-all bg-purple-600 enabled:hover:bg-purple-500 text-white disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Select Folder
              </button>
              <button
                onClick={() => handleBulkImport('ZIP')}
                className="flex-1 py-3 rounded-xl font-bold transition-all bg-purple-600 hover:bg-purple-500 text-white"
              >
                Select ZIP
              </button>
            </div>
          )}

          {!isFolderPickerSupported() && (
            <p className="text-xs text-yellow-500 mt-2 text-center">
              This browser can't open folders. Choose a ZIP, or add songs one at a time below.
            </p>
          )}
        </div>

        {/* Divider */}
        <div className="flex items-center gap-4 mb-6">
          <div className={`flex-1 h-px ${isDark ? 'bg-white/10' : 'bg-gray-200'}`}></div>
          <span className={`text-xs uppercase tracking-wider ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
            or add single song
          </span>
          <div className={`flex-1 h-px ${isDark ? 'bg-white/10' : 'bg-gray-200'}`}></div>
        </div>
        
        {/* Single file upload */}
        <div className="space-y-4 mb-6">
          <div className={`p-4 rounded-2xl border ${isDark ? 'bg-white/5 border-white/10' : 'bg-gray-50 border-gray-200'}`}>
            <p className={`text-[10px] uppercase tracking-tighter mb-2 ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
              1. Backing Track (MP3)
            </p>
            <input 
              type="file" 
              accept=".mp3" 
              ref={audioFileRef} 
              onChange={() => handleFileChange('audio')} 
              className="text-xs w-full" 
            />
          </div>
          
          <div className={`p-4 rounded-2xl border ${isDark ? 'bg-white/5 border-white/10' : 'bg-gray-50 border-gray-200'}`}>
            <p className={`text-[10px] uppercase tracking-tighter mb-2 ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
              2. Lyrics File (CDG or LRC)
            </p>
            <input
              type="file"
              accept=".cdg,.lrc"
              ref={lyricsFileRef}
              onChange={() => handleFileChange('lyrics')}
              className="text-xs w-full"
            />
          </div>
          
          <div className={`p-4 rounded-2xl border ${isDark ? 'bg-white/5 border-white/10' : 'bg-gray-50 border-gray-200'}`}>
            <p className={`text-[10px] uppercase tracking-tighter mb-2 ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
              3. Song Title
            </p>
            <input 
              type="text" 
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="Enter song title..."
              className={`w-full rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 ${
                isDark 
                  ? 'bg-black/40 border border-white/10 focus:ring-white/20 text-white' 
                  : 'bg-white border border-gray-200 focus:ring-gray-300 text-gray-900'
              }`}
            />
          </div>
          
          <div className={`p-4 rounded-2xl border ${isDark ? 'bg-white/5 border-white/10' : 'bg-gray-50 border-gray-200'}`}>
            <p className={`text-[10px] uppercase tracking-tighter mb-2 ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
              4. Categories (optional)
            </p>
            <div className="flex flex-wrap gap-2">
              {themes.filter(t => t.id !== 'classic').map(t => {
                const isSelected = effectiveCategories.includes(t.id as ThemeId);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setUploadCategories(isSelected
                        ? effectiveCategories.filter(id => id !== t.id)
                        : [...effectiveCategories, t.id as ThemeId]);
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 text-white ${
                      isSelected ? 'ring-2 ring-white' : 'opacity-60 hover:opacity-100'
                    }`}
                    style={{ 
                      backgroundColor: isSelected ? t.primaryHex : `${t.primaryHex}40`
                    }}
                  >
                    {isSelected && (
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                    {t.emoji} {t.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={`p-4 rounded-2xl border ${isDark ? 'bg-white/5 border-white/10' : 'bg-gray-50 border-gray-200'}`}>
            <p className={`text-[10px] uppercase tracking-tighter mb-2 ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
              5. Style and Year (optional)
            </p>
            <SongDetailsFields
              details={uploadDetails}
              onChange={(change) => setUploadDetails(prev => ({ ...prev, ...change }))}
              isDark={isDark}
            />
          </div>
        </div>

        <button
          disabled={isProcessing || !stagedFiles.audio || !stagedFiles.lyrics}
          onClick={handleFileUpload}
          className={`w-full py-4 rounded-2xl font-bold disabled:opacity-20 ${
            isDark ? 'bg-white text-black' : 'bg-gray-900 text-white'
          }`}
        >
          {isProcessing ? 'Processing...' : 'Add to Collection'}
        </button>
      </div>
    </div>
  );
};

export default UploadModal;
