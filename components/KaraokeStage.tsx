
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Song, UserSettings, ThemeConfig } from '../types';
import { createRenderer, isGraphicsFormat, KaraokeRenderer, LyricsDisplay } from '../formats';
import { usePitchDetection } from '../hooks/usePitchDetection';
import { useWakeLock } from '../hooks/useWakeLock';
import { canDecodeAudio } from '../utils/audioCheck';
import { SongPlayer, TwoTrackPlayer } from '../utils/twoTrackPlayer';
import FullScreenButton from './FullScreenButton';
import PitchMeter from './PitchMeter';
import SingingSummary from './SingingSummary';

const FILE_ERROR = "This song's MP3 can't be played and may be damaged. Delete the song, then add it again from your original file.";
const OUTPUT_ERROR = "Your song is fine, but this sound output isn't working. Choose another output in your sound settings, then try again.";

/** Seconds without progress before a playing song counts as stuck. The file is local, so it never waits for a network */
const STUCK_AFTER = 8;

interface KaraokeStageProps {
  song: Song;
  settings: UserSettings;
  onExit: () => void;
  theme: ThemeConfig;
  /** Callback to trigger confetti burst */
  onConfetti?: () => void;
  onVocalVolumeChange: (volume: number) => void;
}

const KaraokeStage: React.FC<KaraokeStageProps> = ({ song, settings, onExit, theme, onConfetti, onVocalVolumeChange }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(song.duration || 0);
  const [error, setError] = useState<string | null>(null);
  const [lyrics, setLyrics] = useState<LyricsDisplay | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [showPitchMeter, setShowPitchMeter] = useState(true);
  
  // Songs with separate vocals play both tracks through a TwoTrackPlayer. If
  // either can't be read, the <audio> element plays the MP3 as for other songs
  const [vocalsFailed, setVocalsFailed] = useState(false);
  const hasVocals = !!song.vocalsBlob && !vocalsFailed;

  const audioRef = useRef<SongPlayer | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const rafRef = useRef<number | null>(null);
  const rendererRef = useRef<KaraokeRenderer | null>(null);
  const audioConnectedRef = useRef(false);
  const lastLyricsKeyRef = useRef('');
  const lastTimeUpdateRef = useRef(0);

  // Pitch detection hook
  const {
    pitch,
    stats,
    enableMic,
    disableMic,
    connectReferenceAudio,
    listenToReference,
    getAudioContext,
    setReferenceVolume,
    resetStats,
    onStreakConfetti,
  } = usePitchDetection(song.melody ? {
    melody: song.melody,
    getTime: () => audioRef.current && !audioRef.current.paused ? audioRef.current.currentTime : null
  } : null);

  // Register confetti callback
  useEffect(() => {
    if (onConfetti) {
      onStreakConfetti(onConfetti);
    }
  }, [onConfetti, onStreakConfetti]);

  // Determine if this song uses graphics (CDG) or text (LRC) format
  const isGraphics = isGraphicsFormat(song.lyricsFormat || 'cdg');

  // Initialize renderer when song changes
  useEffect(() => {
    const data = song.lyricsData;
    const format = song.lyricsFormat || 'cdg';
    
    if (data) {
      try {
        rendererRef.current = createRenderer(format, data);
      } catch (err) {
        console.error(`[KaraokeStage] Failed to initialize renderer:`, err);
        setError(`Failed to load ${format.toUpperCase()} data`);
      }
    }
    
    return () => {
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, [song.id, song.lyricsData, song.lyricsFormat]);

  useEffect(() => {
    if (!hasVocals || !song.audioBlob || !song.vocalsBlob) return;
    let cancelled = false;
    let player: TwoTrackPlayer | null = null;
    const decode = async (blob: Blob) => getAudioContext().decodeAudioData(await blob.arrayBuffer());

    Promise.all([decode(song.audioBlob), decode(song.vocalsBlob)]).then(([track, vocals]) => {
      if (cancelled) return;
      player = new TwoTrackPlayer(getAudioContext, track, vocals);
      player.addEventListener('play', () => setIsPlaying(true));
      player.addEventListener('pause', () => setIsPlaying(false));
      player.addEventListener('ended', handleSongEnd);
      audioRef.current = player;
      setDuration(player.duration);
      setIsReady(true);
    }).catch(err => {
      if (cancelled) return;
      console.warn("[KaraokeStage] Couldn't read both tracks", err);
      setVocalsFailed(true);
    });

    return () => {
      cancelled = true;
      player?.dispose();
      if (audioRef.current === player) audioRef.current = null;
    };
  }, [hasVocals, song.audioBlob, song.vocalsBlob, getAudioContext]);

  useEffect(() => {
    const player = audioRef.current;
    if (player instanceof TwoTrackPlayer) player.setVocalVolume(settings.vocalVolume / 100);
  }, [settings.vocalVolume, isReady]);

  // Connect audio element for pitch detection once the mic is on. A song with
  // a melody is scored against that, so it needs no connection.
  // Connecting eagerly would route playback through an AudioContext created
  // outside a user gesture, which autoplay policy may leave suspended — silencing the song.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !isReady || !pitch.micEnabled || song.melody) return;
    if (audio instanceof TwoTrackPlayer) {
      listenToReference(audio.songOutput);
    } else if (audio instanceof HTMLAudioElement && !audioConnectedRef.current) {
      audioConnectedRef.current = connectReferenceAudio(audio);
    }
  }, [isReady, pitch.micEnabled, song.melody, connectReferenceAudio, listenToReference]);

  // Apply the backing-track volume from settings. Once the song is routed
  // through the pitch detector the volume is set after it, because a quiet
  // backing track would otherwise be too faint to score against.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const volume = Math.min(1, Math.max(0, settings.backingVolume / 100));
    audio.volume = audioConnectedRef.current ? 1 : volume;
    setReferenceVolume(volume);
  }, [settings.backingVolume, isReady, pitch.micEnabled, setReferenceVolume]);

  const renderFrame = useCallback((time: number) => {
    const renderer = rendererRef.current;
    if (!renderer) return;

    const result = renderer.render(time);
    if (!result.hasContent) return;

    if (isGraphics && result.imageData) {
      // Graphics format (CDG) - render to canvas. putImageData is synchronous,
      // so frames can't land out of order and nothing is left for GC
      const canvas = canvasRef.current;
      if (!canvas) return;

      if (!ctxRef.current) {
        ctxRef.current = canvas.getContext('2d');
      }
      ctxRef.current?.putImageData(result.imageData, 0, 0);
    } else if (result.lyrics) {
      // Text format (LRC) — only push through React state when the visible
      // content changes, not on every animation frame
      const l = result.lyrics;
      const key = `${l.currentLine}|${l.currentWordIndex ?? -1}|${Math.round(l.lineProgress * 50)}`;
      if (key !== lastLyricsKeyRef.current) {
        lastLyricsKeyRef.current = key;
        setLyrics(l);
      }
    }
  }, [isGraphics]);

  const tick = useCallback(() => {
    if (!audioRef.current) return;
    const time = audioRef.current.currentTime;
    // The m:ss clock and progress bar don't need 60 Hz re-renders
    if (Math.abs(time - lastTimeUpdateRef.current) > 0.25) {
      lastTimeUpdateRef.current = time;
      setCurrentTime(time);
    }
    renderFrame(time);
    rafRef.current = requestAnimationFrame(tick);
  }, [renderFrame]);

  useEffect(() => {
    if (isPlaying) {
      rafRef.current = requestAnimationFrame(tick);
    } else {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    }
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, tick]);

  // isPlaying follows the audio element's own events, so it stays right when
  // a media key or the system pauses the song. A refused play() needs no
  // message: the "Tap to Start Show" prompt is still on screen, and a file
  // that can't be played reports through onError.
  const play = useCallback(() => {
    audioRef.current?.play().catch((e: Error) => console.warn('Playback did not start', e));
  }, []);

  const togglePlay = useCallback(() => {
    if (audioRef.current?.paused) play();
    else audioRef.current?.pause();
  }, [play]);

  useWakeLock(isPlaying);

  // The keys of any video player, from wherever the focus is. A button or
  // slider that has the focus keeps Space for itself
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || document.querySelector('dialog[open]')) return;
      if (e.key === ' ' && !error && !(e.target as Element).closest('button, input, [role]')) {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'Escape' && !document.fullscreenElement) {
        // In full screen, Escape is the browser's own key to leave that first
        onExit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, onExit, error]);

  // A sound output that fails gives the same media error as a bad file, so
  // look at the file itself before saying which it was
  const handlePlaybackFailure = useCallback(async () => {
    const fileIsGood = await canDecodeAudio(song.audioBlob);
    audioRef.current?.pause();
    setError(fileIsGood ? OUTPUT_ERROR : FILE_ERROR);
  }, [song.audioBlob]);

  // Some outputs fail without any error: the song says it is playing but the
  // time stands still. Hidden pages are left out, as they can be held back
  useEffect(() => {
    if (!isPlaying) return;
    let lastTime = -1;
    let stuckFor = 0;
    const timer = setInterval(() => {
      const audio = audioRef.current;
      if (!audio) return;
      stuckFor = audio.currentTime === lastTime && !document.hidden ? stuckFor + 1 : 0;
      lastTime = audio.currentTime;
      if (stuckFor === STUCK_AFTER) void handlePlaybackFailure();
    }, 1000);
    return () => clearInterval(timer);
  }, [isPlaying, handlePlaybackFailure]);

  const handleTryAgain = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setError(null);
    // load() makes the browser open the sound output afresh
    audio.load();
    audio.currentTime = lastTimeUpdateRef.current;
    play();
  };

  const seek = (time: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    // The duration state is 0 until loadedmetadata; fall back to the element's
    const max = duration || audio.duration || 0;
    const t = Math.max(0, Math.min(max, time));
    audio.currentTime = t;
    // Keep the display in sync when paused — the rAF loop isn't running then
    lastTimeUpdateRef.current = t;
    setCurrentTime(t);
    renderFrame(t);
  };

  const handleSongEnd = () => {
    setIsPlaying(false);
    setShowSummary(true);
  };

  const handleSingAgain = () => {
    setShowSummary(false);
    resetStats();
    if (audioRef.current) {
      audioRef.current.currentTime = 0;
      play();
    }
  };

  const handleMicToggle = async () => {
    if (pitch.micEnabled) {
      disableMic();
    } else {
      await enableMic();
    }
  };

  // Render lyrics for text-based formats (LRC)
  const renderLyricsDisplay = () => {
    if (!lyrics) {
      return (
        <div className="flex items-center justify-center h-full text-gray-500 text-[clamp(1rem,3cqw,1.5rem)]">
          Waiting for lyrics...
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center h-full px-8 text-center space-y-[clamp(0.5rem,2.5cqw,1.5rem)]">
        {/* Previous line (dimmed) */}
        {lyrics.previousLine && (
          <p className="text-[clamp(0.875rem,2.8cqw,1.5rem)] leading-tight text-gray-500 opacity-50 transition-all">
            {lyrics.previousLine}
          </p>
        )}
        
        {/* Current line (highlighted) */}
        <p 
          data-testid="current-lyric"
          className="text-[clamp(1.25rem,5.5cqw,3rem)] leading-tight font-bold text-white transition-all"
          style={{ 
            textShadow: `0 0 30px ${theme.primaryHex}, 0 0 60px ${theme.primaryHex}40`
          }}
        >
          {lyrics.words ? (
            // Word-by-word highlighting for enhanced LRC \u2014 the renderer's timed
            // segments may be syllables, so render those rather than re-splitting text
            lyrics.words.map((segment: string, i: number) => (
              <span
                key={i}
                className={i <= (lyrics.currentWordIndex ?? -1) ? 'opacity-100' : 'opacity-40'}
              >
                {segment}
              </span>
            ))
          ) : (
            lyrics.currentLine || '\u00A0' // Non-breaking space if empty
          )}
        </p>
        
        {/* Next line (preview) */}
        {lyrics.nextLine && (
          <p className="text-[clamp(0.875rem,2.5cqw,1.25rem)] leading-tight text-gray-400 opacity-70 transition-all">
            {lyrics.nextLine}
          </p>
        )}
        
        {/* Progress bar for current line */}
        <div className="w-64 h-1 bg-white/10 rounded-full overflow-hidden mt-4">
          <div 
            className="h-full transition-all duration-100"
            style={{ 
              width: `${lyrics.lineProgress * 100}%`,
              backgroundColor: theme.primaryHex 
            }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 bg-black z-[200] flex flex-col p-4 overflow-hidden select-none">
      {!hasVocals && (
        <audio
          ref={audioRef as React.RefObject<HTMLAudioElement | null>}
          src={song.audioUrl}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={handleSongEnd}
          onCanPlay={() => setIsReady(true)}
          onLoadedMetadata={(e: React.SyntheticEvent<HTMLAudioElement>) => setDuration(e.currentTarget.duration)}
          onError={handlePlaybackFailure}
        />
      )}

      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-2 mb-4 relative z-20 px-4">
        <div className="flex flex-1 min-w-48 items-center space-x-4">
          <div className={`w-3 h-3 shrink-0 rounded-full ${isPlaying ? 'bg-red-500 animate-pulse' : 'bg-gray-600'}`}></div>
          <div className="min-w-0">
            <h2 className="text-xl md:text-2xl font-bold text-white leading-tight truncate">{song.title}</h2>
            <p className="text-gray-400 text-[10px] font-mono uppercase tracking-widest">
              {theme.name} Studio Mode ({(song.lyricsFormat || 'cdg').toUpperCase()})
            </p>
          </div>
        </div>
        
        <div className="flex shrink-0 items-center space-x-3">
          {/* Mic toggle button */}
          <button 
            onClick={handleMicToggle}
            className={`px-4 py-2 rounded-full text-sm font-bold transition-all border ${
              pitch.micEnabled 
                ? 'bg-green-600 hover:bg-green-500 border-green-500 text-white' 
                : 'bg-white/10 hover:bg-white/20 border-white/10 text-white'
            }`}
            title={pitch.micEnabled ? 'Disable microphone' : 'Enable microphone for scoring'}
          >
            {pitch.micEnabled ? '🎤 Mic On' : '🎤 Enable Mic'}
          </button>
          
          {/* Pitch meter toggle */}
          {pitch.micEnabled && (
            <button 
              onClick={() => setShowPitchMeter(!showPitchMeter)}
              className={`px-4 py-2 rounded-full text-sm font-bold transition-all border ${
                showPitchMeter 
                  ? 'bg-white/20 border-white/20 text-white' 
                  : 'bg-white/10 hover:bg-white/20 border-white/10 text-gray-400'
              }`}
              title={showPitchMeter ? 'Hide pitch meter' : 'Show pitch meter'}
            >
              📊
            </button>
          )}
          
          {/* A phone has no room for it here; the library has one too */}
          <FullScreenButton className="hidden sm:flex w-9 h-9 bg-white/10 hover:bg-white/20 text-white rounded-full transition-all border border-white/10" />

          <button onClick={onExit} className="bg-white/10 hover:bg-white/20 text-white px-6 py-2 rounded-full text-sm font-bold transition-all border border-white/10">
            Exit Room
          </button>
        </div>
      </div>

      {/* Mic error banner */}
      {pitch.error && (
        <div className="relative z-20 self-center bg-red-600/90 text-white text-sm font-bold px-6 py-2 rounded-full mb-2">
          {pitch.error}
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center relative z-10">
        {/* A size container, so the screen can be as large as fits both the
            width and the height left over by the controls */}
        <div className="flex-1 min-h-0 w-full flex items-center justify-center [container-type:size]">
        <div
          onClick={togglePlay}
          role="button"
          tabIndex={0}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
            if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
              e.preventDefault();
              togglePlay();
            }
          }}
          style={{ width: 'min(100%, 64rem, calc(100cqh * 300 / 216))' }}
          className="@container relative w-full aspect-[300/216] bg-slate-900 rounded-3xl shadow-[0_0_80px_rgba(0,0,0,0.9)] border-4 border-slate-800 overflow-hidden cursor-pointer group"
        >
          {/* Graphics display (CDG) */}
          {isGraphics && (
            <canvas 
              ref={canvasRef} 
              width={300} 
              height={216} 
              className="w-full h-full" 
              style={{ imageRendering: 'pixelated' }} 
            />
          )}
          
          {/* Lyrics display (LRC) */}
          {!isGraphics && (
            <div className="w-full h-full bg-gradient-to-b from-slate-900 via-slate-800 to-slate-900">
              {renderLyricsDisplay()}
            </div>
          )}

          {!isReady && !error && (
            <div className="absolute inset-0 bg-black/90 flex flex-col items-center justify-center text-white">
              <div className="w-12 h-12 border-4 border-t-transparent rounded-full animate-spin mb-4" style={{ borderColor: `${theme.primaryHex} #00000000 #00000000 #00000000` }}></div>
              <p className="font-bold tracking-widest text-sm uppercase">Optimizing Stream...</p>
            </div>
          )}

          {isReady && !isPlaying && !error && (
            <div className="absolute inset-0 bg-black/40 flex flex-col items-center justify-center text-white backdrop-blur-[2px]">
              <div className="w-24 h-24 rounded-full flex items-center justify-center shadow-2xl transition-all group-hover:scale-110" style={{ backgroundColor: theme.primaryHex }}>
                <svg className="w-12 h-12 translate-x-1" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd"></path></svg>
              </div>
              <p className="mt-[clamp(0.75rem,3cqw,2rem)] font-bold text-[clamp(0.875rem,2.5cqw,1.25rem)] tracking-widest uppercase bg-black/60 px-[4cqw] py-[1.5cqw] rounded-full border border-white/10">Tap to Start Show</p>
            </div>
          )}

          {error && (
            <div role="alert" onClick={(e) => e.stopPropagation()} className="absolute inset-0 bg-red-950/95 flex flex-col items-center justify-center text-white p-[4cqw] text-center cursor-default">
              <p className="font-bold text-[clamp(0.875rem,3cqw,1.5rem)] short:text-xs mb-4 short:mb-2 max-w-2xl">{error}</p>
              <div className="flex flex-wrap justify-center gap-3 short:gap-2 short:text-xs">
                {error === OUTPUT_ERROR && (
                  <button onClick={handleTryAgain} className="bg-white text-red-950 px-8 py-3 short:px-3 short:py-1.5 rounded-full font-bold">Try Again</button>
                )}
                <button onClick={onExit} className={`px-8 py-3 short:px-3 short:py-1.5 rounded-full font-bold ${error === OUTPUT_ERROR ? 'bg-white/15 hover:bg-white/25' : 'bg-white text-red-950'}`}>Back to Library</button>
              </div>
            </div>
          )}
        </div>
        </div>

        {/* Pitch Meter - below the video */}
        {pitch.micEnabled && (
          <div className="w-full max-w-md mt-6 short:mt-2 shrink-0">
            <PitchMeter
              matchScore={pitch.matchScore}
              direction={pitch.direction}
              streak={pitch.streak}
              isListening={pitch.isListening}
              isVisible={showPitchMeter}
              isDark={true}
            />
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="max-w-4xl w-full mx-auto mt-6 short:mt-3 shrink-0 bg-slate-900/90 backdrop-blur-3xl p-6 short:px-6 short:py-3 rounded-[2.5rem] border border-white/10 shadow-2xl relative z-30">
        <div className="flex items-center space-x-6 mb-4 short:mb-1 px-2">
          <span className="text-[10px] font-mono text-gray-500 w-12 text-right">{Math.floor(currentTime / 60)}:{(Math.floor(currentTime % 60)).toString().padStart(2, '0')}</span>
          <div
            className="flex-1 h-3 bg-black/60 rounded-full overflow-hidden cursor-pointer"
            role="slider"
            tabIndex={0}
            aria-label="Seek"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            aria-valuetext={`${Math.floor(currentTime / 60)}:${(Math.floor(currentTime % 60)).toString().padStart(2, '0')}`}
            onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
              if (e.key === 'ArrowRight') { e.preventDefault(); seek(currentTime + 5); }
              if (e.key === 'ArrowLeft') { e.preventDefault(); seek(currentTime - 5); }
            }}
            onClick={(e: React.MouseEvent<HTMLDivElement>) => {
            const rect = e.currentTarget.getBoundingClientRect();
            seek(((e.clientX - rect.left) / rect.width) * duration);
          }}>
            <div className="h-full transition-all duration-100" style={{ width: `${(currentTime / (duration || 1)) * 100}%`, backgroundColor: theme.primaryHex }}></div>
          </div>
          <span className="text-[10px] font-mono text-gray-500 w-12">{Math.floor(duration / 60)}:{(Math.floor(duration % 60)).toString().padStart(2, '0')}</span>
        </div>

        <div className="relative">
        {/* Beside the buttons where there is room, above them on a phone */}
        {hasVocals && (
          <label className="flex items-center gap-3 mb-3 text-xs text-gray-300 sm:absolute sm:left-0 sm:top-1/2 sm:-translate-y-1/2 sm:mb-0 sm:w-32 md:w-44 sm:flex-col sm:items-stretch sm:gap-1">
            <span className="flex justify-between gap-2 shrink-0">
              Vocals <span className="font-mono text-gray-400">{settings.vocalVolume}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={settings.vocalVolume}
              onChange={(e) => onVocalVolumeChange(Number(e.target.value))}
              aria-label="Vocal volume"
              className="flex-1 min-w-0"
              style={{ accentColor: theme.primaryHex }}
            />
          </label>
        )}
        {vocalsFailed && !error && (
          <p className="mb-3 text-xs text-gray-400 text-center sm:absolute sm:left-0 sm:top-1/2 sm:-translate-y-1/2 sm:mb-0 sm:w-32 md:w-44 sm:text-left">
            The separate vocals can't be played, so their volume can't be changed.
          </p>
        )}
        {/* The mic can't tell the singer from the song coming out of the speakers */}
        {pitch.micEnabled && (song.melody || hasVocals) && (
          <p className="mb-3 text-xs text-gray-400 text-center sm:absolute sm:right-0 sm:top-1/2 sm:-translate-y-1/2 sm:mb-0 sm:w-32 md:w-44 sm:text-right">
            🎧 Wear headphones, or the mic may score the song instead of you.
          </p>
        )}
        <div className="flex justify-center items-center space-x-12">
          <button onClick={() => seek(currentTime - 10)} aria-label="Back 10 seconds" className="text-gray-400 hover:text-white transition-all transform hover:scale-125">
             <svg className="w-10 h-10" fill="currentColor" viewBox="0 0 20 20"><path d="M8.445 14.832A1 1 0 0010 14V6a1 1 0 00-1.555-.832l-6 4a1 1 0 000 1.664l6 4zM16.445 14.832A1 1 0 0018 14V6a1 1 0 00-1.555-.832l-6 4a1 1 0 000 1.664l6 4z"></path></svg>
          </button>
          
          <button onClick={error === OUTPUT_ERROR ? handleTryAgain : togglePlay} aria-label={isPlaying ? 'Pause song' : 'Play song'} className="w-24 h-24 short:w-14 short:h-14 rounded-full flex items-center justify-center text-white transition-all transform hover:scale-110 active:scale-95 shadow-2xl" style={{ backgroundColor: theme.primaryHex }}>
             {isPlaying ? <svg className="w-12 h-12 short:w-8 short:h-8" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd"></path></svg> : <svg className="w-12 h-12 short:w-8 short:h-8 translate-x-0.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd"></path></svg>}
          </button>

          <button onClick={() => seek(currentTime + 10)} aria-label="Forward 10 seconds" className="text-gray-400 hover:text-white transition-all transform hover:scale-125">
             <svg className="w-10 h-10" fill="currentColor" viewBox="0 0 20 20"><path d="M4.555 5.168A1 1 0 003 6v8a1 1 0 001.555.832l6-4a1 1 0 000-1.664l-6-4zM11.555 5.168A1 1 0 0010 6v8a1 1 0 001.555.832l6-4a1 1 0 000-1.664l-6-4z"></path></svg>
          </button>
        </div>
        </div>

        {/* Live score display when mic is enabled */}
        {pitch.micEnabled && stats.totalSamples > 0 && (
          <div className="text-center mt-4 short:mt-1 text-sm text-gray-400">
            Current Score: <span className="text-white font-bold">{stats.percentage}%</span>
            {stats.bestStreak > 5 && (
              <span className="ml-4">Best Streak: <span className="text-yellow-400 font-bold">{stats.bestStreak}</span> 🔥</span>
            )}
          </div>
        )}
      </div>

      {/* Summary modal */}
      {showSummary && (
        <SingingSummary
          percentage={stats.percentage}
          bestStreak={stats.bestStreak}
          totalSamples={stats.totalSamples}
          onSingAgain={handleSingAgain}
          onBack={onExit}
          primaryColor={theme.primaryHex}
          isDark={true}
        />
      )}
    </div>
  );
};

export default KaraokeStage;
