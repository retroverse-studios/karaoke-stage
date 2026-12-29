/**
 * Karaoke Stage - Main Application
 * 
 * A web-based karaoke player with themed categories and CDG+MP3 support.
 */

import React, { useState, useMemo, useRef, useCallback, useEffect, useSyncExternalStore } from 'react';
import Atmosphere, { AtmosphereRef } from './components/Atmosphere';
import SongCard from './components/SongCard';
import KaraokeStage from './components/KaraokeStage';
import SettingsModal from './components/SettingsModal';
import UploadModal from './components/UploadModal';
import SongPacksModal from './components/SongPacksModal';
import EditSongsBar from './components/EditSongsBar';
import ErrorBoundary from './components/ErrorBoundary';
import DialogHost from './components/DialogHost';
import FullScreenButton from './components/FullScreenButton';
import { ThemeId, ThemeConfig } from './types';
import { SongMetadata } from './services';
import { useSettings } from './hooks/useSettings';
import { useSongLibrary } from './hooks/useSongLibrary';
import { SaveOutcome, SongPair } from './utils/folderImport';
import { readSongTags } from './utils/id3';
import { eraName, eraOf, SongDetails, StyleId, STYLES } from './utils/songDetails';
import { requestPersistentStorage } from './utils/storageHealth';
import { isUpdateReady, subscribeUpdateReady } from './utils/offline';

/** Filter for songs whose style, or year, nobody has filled in */
const NOT_SET = 'none';

// Much quicker than localeCompare, which sets one of these up for every pair
const byTitle = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;

const titleKey = (title: string) => title.trim().toLowerCase();

const App: React.FC = () => {
  // Use extracted hooks
  const {
    settings,
    setSettings,
    allThemes,
    activeTheme,
    visibleThemes,
    isDark,
    changeTheme
  } = useSettings();

  const {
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
  } = useSongLibrary();

  // Local UI state
  const [searchTerm, setSearchTerm] = useState('');
  const [favouritesChosen, setFavouritesChosen] = useState(false);
  // '' for any, NOT_SET, or a style's id or era
  const [chosenStyle, setChosenStyle] = useState('');
  const [chosenEra, setChosenEra] = useState('');
  // The songs selected to change together, or null when not doing that
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showSongPacks, setShowSongPacks] = useState(false);
  const closeSongPacks = useCallback(() => setShowSongPacks(false), []);
  const updateReady = useSyncExternalStore(subscribeUpdateReady, isUpdateReady);
  
  // Ref for atmosphere to trigger confetti bursts
  const atmosphereRef = useRef<AtmosphereRef>(null);
  
  const triggerConfetti = useCallback(() => {
    atmosphereRef.current?.triggerConfettiBurst();
  }, []);

  // With the last star gone there is nothing to show, and no button for it
  const hasFavourites = songs.some(s => s.favourite);
  const onlyFavourites = favouritesChosen && hasFavourites;
  useEffect(() => {
    // Or the next star given would bring the filter back unasked
    if (!hasFavourites) setFavouritesChosen(false);
  }, [hasFavourites]);

  // The filters offer only what the library holds, so they are not there at
  // all until a song has a style or a year
  const styleOptions = useMemo(() => {
    const used = new Set(songs.map(s => s.style));
    const names = (Object.keys(STYLES) as StyleId[]).filter(id => used.has(id)).map(id => [id, STYLES[id]]);
    return names.length > 0 && used.has(undefined) ? [...names, [NOT_SET, 'No style set']] : names;
  }, [songs]);
  const eraOptions = useMemo(() => {
    const used = new Set(songs.map(s => s.year === undefined ? undefined : eraOf(s.year)));
    const names = [...used].filter(era => era !== undefined).sort((a, b) => a - b).map(era => [String(era), eraName(era)]);
    return names.length > 0 && used.has(undefined) ? [...names, [NOT_SET, 'No year set']] : names;
  }, [songs]);
  // One that no song has any more is no longer offered, so it can't stay chosen
  const styleFilter = styleOptions.some(([value]) => value === chosenStyle) ? chosenStyle : '';
  const eraFilter = eraOptions.some(([value]) => value === chosenEra) ? chosenEra : '';
  useEffect(() => {
    if (chosenStyle !== styleFilter) setChosenStyle('');
    if (chosenEra !== eraFilter) setChosenEra('');
  }, [chosenStyle, styleFilter, chosenEra, eraFilter]);

  const clearFilters = () => {
    setFavouritesChosen(false);
    setChosenStyle('');
    setChosenEra('');
  };

  const chooseCategory = (id: ThemeId) => {
    setFavouritesChosen(false);
    changeTheme(id);
  };
  // Starred songs from every category, so with the look of All Songs
  const chooseFavourites = () => {
    changeTheme('classic');
    setFavouritesChosen(true);
  };

  // Filter songs by search, by theme or star, and by style and era
  const filteredSongs = useMemo(() => {
    return songs.filter(song => {
      const matchesSearch = song.title.toLowerCase().includes(searchTerm.toLowerCase());
      const songThemeIds = song.themeIds || [];
      const matchesTheme = settings.themeId === 'classic' || songThemeIds.includes(settings.themeId);
      const matchesStyle = !styleFilter || (song.style ?? NOT_SET) === styleFilter;
      const matchesEra = !eraFilter || (song.year === undefined ? NOT_SET : String(eraOf(song.year))) === eraFilter;
      return matchesSearch && matchesTheme && matchesStyle && matchesEra && (!onlyFavourites || song.favourite);
    }).sort((a, b) => byTitle(a.title, b.title));
  }, [searchTerm, songs, settings.themeId, onlyFavourites, styleFilter, eraFilter]);

  // Only songs in view count as selected, so none is changed unseen
  const selectedShown = selectedIds ? filteredSongs.filter(s => selectedIds.includes(s.id)) : [];
  // These two stay the same function, or every card would be drawn again each time
  const toggleSelected = useCallback((id: string) =>
    setSelectedIds(ids => ids && (ids.includes(id) ? ids.filter(other => other !== id) : [...ids, id])), []);
  const changeOneSongsDetails = useCallback((id: string, details: SongDetails) =>
    changeSongDetails([id], details), [changeSongDetails]);

  // Existing songs by title, ignoring case, for duplicate detection during
  // import. A ref (updated on every songs change) because a bulk import loop
  // would otherwise read the stale `songs` state captured at its start.
  const knownSongsRef = useRef<Map<string, SongMetadata>>(new Map());
  useEffect(() => {
    knownSongsRef.current = new Map(songs.map(s => [titleKey(s.title), s]));
  }, [songs]);

  // Saves a song, whichever way it comes in. Duplicates (same
  // title, case-insensitive) are reported, not saved; storage failures throw
  // so callers can tell a full disk from an existing song.
  const saveSong = async (song: SongPair, themeIds: ThemeId[]): Promise<SaveOutcome> => {
    const known = knownSongsRef.current.get(titleKey(song.name));
    if (known) {
      // An update replaces all the files, so it mustn't lose one either
      const adds = (song.vocalsFile && !known.hasVocals) || (song.melody && !known.hasMelody);
      const loses = (known.hasVocals && !song.vocalsFile) || (known.hasMelody && !song.melody);
      return adds && !loses ? 'updatable' : 'duplicate';
    }
    const added = await addSong({
      title: song.name,
      audioFile: song.mp3File,
      lyricsFile: song.lyricsFile,
      vocalsFile: song.vocalsFile,
      melody: song.melody,
      themeIds,
      ...(song.details ?? await readSongTags(song.mp3File))
    });
    knownSongsRef.current.set(titleKey(song.name), added);
    // A new song should be seen, whatever its style and year, and has no star
    clearFilters();
    // The library now holds data worth keeping: ask the browser not to evict it
    void requestPersistentStorage();
    return 'added';
  };

  // The user's own songs. With nothing suggested, use the category being
  // browsed. "All Songs" is not a category, so from there the song stays
  // uncategorized
  const handleBulkImport = (song: SongPair): Promise<SaveOutcome> =>
    saveSong(song, song.suggestedCategories.length > 0 || settings.themeId === 'classic'
      ? song.suggestedCategories
      : [settings.themeId]);

  // Files from one recording belong together: the MP3 beside a vocals file
  // has no lead vocal, and a melody follows its own MP3. So replace them all
  const handleUpdateSong = async (song: SongPair): Promise<void> => {
    const known = knownSongsRef.current.get(titleKey(song.name));
    if (!known) return;
    const updated = await updateSongFiles(known.id, {
      audioFile: song.mp3File,
      lyricsFile: song.lyricsFile,
      vocalsFile: song.vocalsFile,
      melody: song.melody
    });
    knownSongsRef.current.set(titleKey(song.name), updated);
  };

  // Settings updates that delete a custom category must also strip that id
  // from every song and from the active theme, rather than leaving orphan references
  const handleUpdateSettings = useCallback((next: typeof settings) => {
    const removedIds = (settings.customCategories || [])
      .map(c => c.id)
      .filter(id => !(next.customCategories || []).some(c => c.id === id));

    let effective = next;
    for (const removedId of removedIds) {
      for (const song of songs) {
        if ((song.themeIds || []).includes(removedId as ThemeId)) {
          const kept = song.themeIds.filter(id => id !== removedId);
          void changeSongCategories(song.id, kept);
        }
      }
      if (effective.themeId === removedId) {
        effective = { ...effective, themeId: 'classic' };
      }
    }
    // Hiding the category being browsed would leave nothing highlighted in the bar
    if ((effective.hiddenCategories || []).includes(effective.themeId)) {
      effective = { ...effective, themeId: 'classic' };
    }
    setSettings(effective);
  }, [settings, songs, changeSongCategories, setSettings]);

  // Loading state
  if (isLoading) {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center font-holiday ${
        isDark ? 'bg-slate-950 text-white' : 'bg-gray-100 text-gray-900'
      }`}>
        <div className={`w-12 h-12 border-4 rounded-full animate-spin mb-4 ${
          isDark ? 'border-white/20 border-t-white' : 'border-gray-300 border-t-gray-600'
        }`}></div>
        <p>Opening the Music Library...</p>
      </div>
    );
  }

  return (
    <div className={`min-h-screen relative flex flex-col overflow-x-hidden ${
      isDark ? 'bg-slate-950 text-white' : 'bg-gray-100 text-gray-900'
    }`}>
      <Atmosphere ref={atmosphereRef} type={activeTheme.particleType} />
      <div className={`fixed inset-0 bg-gradient-to-b ${
        isDark ? activeTheme.bgGradient : 'from-gray-100 via-gray-50 to-gray-100'
      } pointer-events-none`}></div>

      {/* Out of reach of the Tab key while the player covers it */}
      <header inert={!!currentSong} className="relative z-10 px-6 pt-18 pb-12 text-center">
        <div className="absolute top-4 right-4 z-50 flex gap-2">
          <FullScreenButton className={`flex w-11 h-11 rounded-xl transition-all ${
            isDark ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-gray-200 hover:bg-gray-300 text-gray-700'
          }`} />
          <button
            onClick={() => setShowSettings(true)}
            className={`h-11 px-4 rounded-xl flex items-center gap-2 text-sm font-bold transition-all ${
              isDark ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-gray-200 hover:bg-gray-300 text-gray-700'
            }`}
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            Settings
          </button>
        </div>

        <h1 
          className={`text-[clamp(2.25rem,12vw,3.75rem)] leading-none md:text-7xl wrap-break-word ${activeTheme.font} font-bold mb-2`}
          style={{ color: activeTheme.primaryHex }}
        >
          {activeTheme.terminology.brand}
        </h1>
        <p className={`text-xl uppercase tracking-widest ${isDark ? 'opacity-60' : 'opacity-50'}`}>
          {activeTheme.terminology.tagline}
        </p>
      </header>

      <main className={`relative z-10 max-w-7xl mx-auto w-full px-6 flex-1 ${selectedIds ? 'pb-72 sm:pb-32' : 'pb-20'}`}>
        {!currentSong && (
          <ErrorBoundary
            title="Library Error"
            actionText="Reload"
            onAction={() => window.location.reload()}
            isDark={isDark}
          >
          <div className="space-y-10">
            {/* Theme selector and search */}
            <div className="flex flex-col gap-6">
              <div className="flex flex-wrap justify-center items-center gap-2">
                {visibleThemes.map((t: ThemeConfig) => {
                  const displayMode = settings.categoryDisplay || 'emoji';
                  return (
                    <button
                      key={t.id}
                      onClick={() => chooseCategory(t.id as ThemeId)}
                      title={t.name}
                      aria-pressed={!onlyFavourites && settings.themeId === t.id}
                      className={`flex items-center gap-2 px-4 py-2 rounded-full border transition-all text-sm font-bold ${
                        !onlyFavourites && settings.themeId === t.id
                          ? isDark ? 'border-white bg-white/20' : 'border-gray-800 bg-gray-800 text-white'
                          : isDark ? 'border-white/10 bg-black/40 text-gray-400 hover:border-white/30' : 'border-gray-300 bg-white text-gray-600 hover:border-gray-400'
                      }`}
                    >
                      {displayMode !== 'name' && <span className="text-3xl leading-none">{t.emoji}</span>}
                      {displayMode !== 'emoji' && <span>{t.name}</span>}
                    </button>
                  );
                })}
                {hasFavourites && (
                  <button
                    onClick={chooseFavourites}
                    title="Favourites"
                    aria-pressed={onlyFavourites}
                    className={`flex items-center gap-2 px-4 py-2 rounded-full border transition-all text-sm font-bold ${
                      onlyFavourites
                        ? isDark ? 'border-white bg-white/20' : 'border-gray-800 bg-gray-800 text-white'
                        : isDark ? 'border-white/10 bg-black/40 text-gray-400 hover:border-white/30' : 'border-gray-300 bg-white text-gray-600 hover:border-gray-400'
                    }`}
                  >
                    {settings.categoryDisplay !== 'name' && <span className="text-3xl leading-none">⭐</span>}
                    {settings.categoryDisplay !== 'emoji' && <span>Favourites</span>}
                  </button>
                )}
              </div>

              <div className={`backdrop-blur-xl rounded-3xl p-4 border flex flex-wrap gap-4 items-center ${
                isDark ? 'bg-white/5 border-white/10' : 'bg-white/80 border-gray-200'
              }`}>
                <input 
                  type="text"
                  placeholder="Find a track..."
                  value={searchTerm}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearchTerm(e.target.value)}
                  className={`w-full lg:w-auto lg:flex-1 rounded-2xl px-6 py-4 outline-none focus:ring-2 ${
                    isDark 
                      ? 'bg-black/40 border border-white/10 focus:ring-white/20 text-white placeholder-gray-500' 
                      : 'bg-gray-100 border border-gray-200 focus:ring-gray-300 text-gray-900 placeholder-gray-400'
                  }`}
                />
                {(styleOptions.length > 0 || eraOptions.length > 0) && (
                  <div className="flex gap-4 min-w-0 w-full sm:w-auto sm:flex-1 lg:flex-none">
                    {[
                      { name: 'Style', options: styleOptions, value: styleFilter, choose: setChosenStyle },
                      { name: 'Era', options: eraOptions, value: eraFilter, choose: setChosenEra }
                    ].map(({ name, options, value, choose }) => options.length > 0 && (
                      <select
                        key={name}
                        aria-label={name}
                        value={value}
                        onChange={(e) => choose(e.target.value)}
                        className={`flex-1 lg:flex-none lg:w-40 min-w-0 h-14 rounded-2xl px-4 outline-none focus:ring-2 border ${
                          isDark
                            ? `bg-slate-900 focus:ring-white/20 text-white ${value ? 'border-white' : 'border-white/10'}`
                            : `bg-gray-100 focus:ring-gray-300 text-gray-900 ${value ? 'border-gray-800' : 'border-gray-200'}`
                        }`}
                      >
                        <option value="">{name}: Any</option>
                        {options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                      </select>
                    ))}
                  </div>
                )}
                <div className="flex gap-4 w-full sm:w-auto sm:ml-auto">
                  {songs.length > 1 && (
                    <button
                      onClick={() => setSelectedIds(ids => ids ? null : [])}
                      aria-pressed={selectedIds !== null}
                      className={`flex-1 sm:flex-none h-14 px-4 sm:px-6 rounded-2xl font-bold whitespace-nowrap ${
                        isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-gray-200 hover:bg-gray-300 text-gray-700'
                      }`}
                    >
                      Edit several
                    </button>
                  )}
                  <button
                    onClick={() => setIsUploading(true)}
                    className="flex-1 sm:flex-none px-4 sm:px-8 py-4 whitespace-nowrap rounded-2xl font-bold transition-all active:scale-95 text-white"
                    style={{ backgroundColor: activeTheme.primaryHex }}
                  >
                    Add Song
                  </button>
                </div>
              </div>
            </div>

            {/* Song grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 empty:hidden">
              {filteredSongs.map((song: SongMetadata) => {
                const primaryTheme = allThemes[song.themeIds[0]] || activeTheme;
                return (
                  <SongCard 
                    key={song.id} 
                    song={song} 
                    onSelect={selectSong} 
                    onDelete={deleteSong}
                    onRename={renameSong}
                    onChangeCategories={changeSongCategories}
                    onSetFavourite={setSongFavourite}
                    onChangeDetails={changeOneSongsDetails}
                    selected={selectedIds?.includes(song.id)}
                    onToggleSelected={toggleSelected}
                    theme={primaryTheme}
                    allThemes={allThemes}
                    isDark={isDark}
                  />
                );
              })}
            </div>

            {/* Empty state */}
            {loadError ? (
              <div role="alert" className="text-center py-20">
                <p className="text-4xl mb-4">⚠️</p>
                <p className="font-bold mb-2">Your library couldn't be opened</p>
                <p className="mb-6 opacity-70">
                  Your songs have not been deleted. The reason given: {loadError}
                </p>
                <button
                  onClick={() => window.location.reload()}
                  className="px-6 py-2 rounded-xl font-bold text-white bg-purple-600 hover:bg-purple-500"
                >
                  Try Again
                </button>
              </div>
            ) : filteredSongs.length === 0 && (
              // Close to the search bar, so a phone shows the button without scrolling
              <div className={`text-center ${songs.length === 0 ? 'py-2' : 'py-20'}`}>
                <div className={isDark ? 'opacity-60' : 'opacity-70'}>
                  <p className="text-4xl mb-4">📭</p>
                  {searchTerm.trim() ? (
                    <p>No songs match "{searchTerm.trim()}".</p>
                  ) : styleFilter || eraFilter ? (
                    <p>No songs here have that style and era.</p>
                  ) : (
                    <>
                      <p className="font-bold mb-1">{activeTheme.terminology.emptyTitle}</p>
                      <p>{activeTheme.terminology.emptySubtitle}</p>
                    </>
                  )}
                </div>
                {(styleFilter || eraFilter) && (
                  <button
                    onClick={() => { setChosenStyle(''); setChosenEra(''); }}
                    className="mt-6 px-6 py-3 rounded-xl font-bold text-white bg-purple-600 hover:bg-purple-500"
                  >
                    Any style and era
                  </button>
                )}
                {songs.length === 0 && !searchTerm.trim() && (
                  <div className="mt-6">
                    <button
                      onClick={() => setShowSongPacks(true)}
                      className="px-6 py-3 rounded-xl font-bold text-white bg-purple-600 hover:bg-purple-500"
                    >
                      Browse free songs
                    </button>
                    <p className={`mt-3 text-sm ${isDark ? 'opacity-60' : 'opacity-70'}`}>
                      Carols, nursery rhymes, folk songs and more, ready to sing
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
          </ErrorBoundary>
        )}

        {/* Karaoke player - wrapped in error boundary to catch playback errors */}
        {currentSong && (
          <ErrorBoundary
            title="Playback Error"
            actionText="Back to Library"
            onAction={clearCurrentSong}
            isDark={isDark}
          >
            <KaraokeStage 
              song={currentSong} 
              settings={settings} 
              onExit={clearCurrentSong} 
              theme={activeTheme}
              onConfetti={triggerConfetti}
              onVocalVolumeChange={(vocalVolume) => setSettings(prev => ({ ...prev, vocalVolume }))}
            />
          </ErrorBoundary>
        )}
      </main>

      {selectedIds && !currentSong && (
        <EditSongsBar
          shown={filteredSongs.length}
          selected={selectedShown.length}
          onSelectAll={() => setSelectedIds(filteredSongs.map(s => s.id))}
          onSelectNone={() => setSelectedIds([])}
          onApply={async (details) => {
            const saved = await changeSongDetails(selectedShown.map(s => s.id), details);
            if (saved) setSelectedIds([]);
            return saved;
          }}
          onDone={() => setSelectedIds(null)}
          isDark={isDark}
        />
      )}

      {/* Kept out of the player, so it never interrupts a song */}
      {updateReady && !currentSong && !selectedIds && (
        <div role="status" className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] w-max max-w-[calc(100%-2rem)] flex items-center gap-4 pl-5 pr-2 py-2 rounded-2xl border shadow-2xl ${
          isDark ? 'bg-slate-900 border-white/20 text-white' : 'bg-white border-gray-300 text-gray-900'
        }`}>
          <span className="text-sm">A new version is ready.</span>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-xl text-sm font-bold text-white bg-purple-600 hover:bg-purple-500"
          >
            Reload
          </button>
        </div>
      )}

      {/* Upload Modal */}
      <UploadModal
        isOpen={isUploading}
        onClose={() => setIsUploading(false)}
        onBulkImport={handleBulkImport}
        onUpdateSong={handleUpdateSong}
        onBrowseFreeSongs={() => { setIsUploading(false); setShowSongPacks(true); }}
        allThemes={allThemes}
        activeTheme={activeTheme}
        currentThemeId={settings.themeId}
        isDark={isDark}
      />

      {/* Free songs. Each has its own categories, so the one being browsed doesn't count */}
      <SongPacksModal
        isOpen={showSongPacks}
        onClose={closeSongPacks}
        onImport={(song) => saveSong(song, song.suggestedCategories)}
        // They may not be in the category being browsed, so show every song
        onAdded={() => changeTheme('classic')}
        hasSong={(title) => songs.some(s => titleKey(s.title) === titleKey(title))}
        activeTheme={activeTheme}
        isDark={isDark}
      />

      {/* Settings Modal */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      <DialogHost isDark={isDark} />
    </div>
  );
};

export default App;
