
export type ParticleType = 'snow' | 'confetti' | 'egg' | 'star' | 'bubble' | 'bat' | 'heart' | 'sparkle';

export type BuiltInThemeId = 'christmas' | 'easter' | 'birthday' | 'party' | 'halloween' | 'love' | 'kids' | 'classic';

// ThemeId can be a built-in or a custom category (prefixed with 'custom-')
export type ThemeId = BuiltInThemeId | `custom-${string}`;

export interface ThemeConfig {
  id: string;
  name: string;
  emoji: string;
  primaryHex: string; // Hex for inline styles
  accentHex: string;
  bgGradient: string;
  particleType: ParticleType;
  font: string;
  isCustom?: boolean;
  terminology: {
    brand: string;
    tagline: string;
    emptyTitle: string;
    emptySubtitle: string;
  };
}

export interface CustomCategory {
  id: string;
  name: string;
  emoji: string;
  primaryHex: string;
  particleType: ParticleType;
}

import type { KaraokeFormatType } from './formats/types';
import type { Melody } from './utils/melody';
import type { SongDetails } from './utils/songDetails';

/** Supported karaoke lyrics/graphics formats (alias of the formats module's type) */
export type LyricsFormat = KaraokeFormatType;

export interface Song extends SongDetails {
  id: string;
  title: string;
  duration: number;
  audioUrl?: string;        // Only set when loaded for playback
  audioBlob?: Blob;         // What audioUrl points to
  lyricsFormat: LyricsFormat;  // What format the lyrics/graphics are in
  lyricsData?: Uint8Array | string;  // CDG = Uint8Array, LRC = string (only set when loaded for playback)
  /** The lead vocals on their own. When present, audioBlob has none */
  vocalsBlob?: Blob;
  /** What the lead sings, to score against */
  melody?: Melody;
  isCustom: boolean;
  themeIds: ThemeId[];
  /** Starred by the user */
  favourite?: boolean;
  /** @deprecated Use themeIds instead */
  themeId?: ThemeId;
  /** @deprecated Use lyricsData instead */
  cdgData?: Uint8Array;
}

export type CategoryDisplayMode = 'emoji' | 'name' | 'both';

export interface UserSettings {
  themeId: ThemeId;
  backingVolume: number;
  /** Level of the separate vocals, in songs that have them (0-100) */
  vocalVolume: number;
  darkMode: boolean;
  categoryDisplay: CategoryDisplayMode;
  hiddenCategories: string[]; // Category IDs to hide from the bar
  customCategories: CustomCategory[];
}

