
import { ThemeConfig } from './types';

export const THEMES: Record<string, ThemeConfig> = {
  christmas: {
    id: 'christmas',
    name: 'Christmas',
    emoji: '🎄',
    primaryHex: '#dc2626',
    accentHex: '#10b981',
    bgGradient: 'from-slate-950 via-red-950/20 to-slate-950',
    particleType: 'snow',
    font: 'font-holiday',
    terminology: {
      brand: 'Merry Karaoke',
      tagline: 'Professional Christmas Karaoke',
      emptyTitle: 'The Sleigh is Empty!',
      emptySubtitle: 'Upload some carols to start the party!'
    }
  },
  easter: {
    id: 'easter',
    name: 'Easter',
    emoji: '🐰',
    primaryHex: '#c084fc',
    accentHex: '#facc15',
    bgGradient: 'from-slate-950 via-purple-900/20 to-slate-950',
    particleType: 'egg',
    font: 'font-sans',
    terminology: {
      brand: 'EasterEchoes',
      tagline: 'Springtime Singing & Joy',
      emptyTitle: 'No Eggs in the Basket!',
      emptySubtitle: 'Upload your favorite Easter tracks!'
    }
  },
  birthday: {
    id: 'birthday',
    name: 'Birthday',
    emoji: '🎂',
    primaryHex: '#3b82f6',
    accentHex: '#ec4899',
    bgGradient: 'from-slate-950 via-blue-900/20 to-slate-950',
    particleType: 'confetti',
    font: 'font-sans',
    terminology: {
      brand: 'PartyPitch',
      tagline: 'Make a Wish & Sing Along',
      emptyTitle: 'No Presents Yet!',
      emptySubtitle: 'Upload your party anthems to begin!'
    }
  },
  party: {
    id: 'party',
    name: 'Neon Party',
    emoji: '🕺',
    primaryHex: '#c026d3',
    accentHex: '#22d3ee',
    bgGradient: 'from-slate-950 via-fuchsia-950/40 to-slate-950',
    particleType: 'bubble',
    font: 'font-sans',
    terminology: {
      brand: 'NightVibe',
      tagline: 'Neon Nights & Karaoke Lights',
      emptyTitle: 'The Floor is Empty!',
      emptySubtitle: 'Get the party started with some uploads!'
    }
  },
  halloween: {
    id: 'halloween',
    name: 'Halloween',
    emoji: '🎃',
    primaryHex: '#f97316',
    accentHex: '#9333ea',
    bgGradient: 'from-slate-950 via-orange-950/30 to-slate-950',
    particleType: 'bat',
    font: 'font-sans',
    terminology: {
      brand: 'SpookyTunes',
      tagline: 'Frighteningly Good Karaoke',
      emptyTitle: 'The Crypt is Empty!',
      emptySubtitle: 'Upload some monster hits!'
    }
  },
  love: {
    id: 'love',
    name: 'Romance',
    emoji: '💕',
    primaryHex: '#f43f5e',
    accentHex: '#f9a8d4',
    bgGradient: 'from-slate-950 via-rose-950/30 to-slate-950',
    particleType: 'heart',
    font: 'font-sans',
    terminology: {
      brand: 'LoveSongs',
      tagline: 'Sing Your Heart Out',
      emptyTitle: 'No Love Songs Yet!',
      emptySubtitle: 'Upload your favorite love songs!'
    }
  },
  kids: {
    id: 'kids',
    name: 'Kids',
    emoji: '✨',
    primaryHex: '#0ea5e9',
    accentHex: '#facc15',
    bgGradient: 'from-slate-950 via-sky-950/30 to-slate-950',
    particleType: 'sparkle',
    font: 'font-sans',
    terminology: {
      brand: 'Kids Karaoke',
      tagline: 'Family Fun Karaoke',
      emptyTitle: 'No Songs Yet!',
      emptySubtitle: 'Upload some fun songs for everyone!'
    }
  },
  classic: {
    id: 'classic',
    name: 'All Songs',
    emoji: '🎤',
    primaryHex: '#d97706',
    accentHex: '#94a3b8',
    bgGradient: 'from-slate-950 via-amber-950/10 to-slate-950',
    particleType: 'star',
    font: 'font-sans',
    terminology: {
      brand: 'Karaoke Stage',
      tagline: 'Your Songs, Your Stage',
      emptyTitle: 'No Songs Yet!',
      emptySubtitle: 'Add an MP3 with its CDG or LRC file to begin.'
    }
  }
};
