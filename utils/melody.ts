/**
 * The melody file in a VoxSplit karaoke pack ("<Title>.melody.json"): the
 * pitch the lead singer sings, moment by moment, for scoring against.
 */

import { octaveFoldedDifference } from './pitchDetection';

export interface Melody {
  /** Seconds between pitches */
  step: number;
  /** MIDI note numbers with a decimal part; NaN where nothing is sung */
  midi: Float32Array;
}

/**
 * How far back to look for the note being sung. The microphone runs late:
 * by the sound output, the singer's reaction, the input and the analysis.
 */
const LOOK_BACK = 0.2;

/** Read a melody file. Anything unknown or malformed gives null, as if the file were absent */
export function parseMelody(text: string): Melody | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const { format, version, step, midi } = data as Record<string, unknown>;
  if (format !== 'karaoke-melody' || version !== 1) return null;
  if (typeof step !== 'number' || !(step > 0) || !Array.isArray(midi)) return null;
  if (!midi.every(note => note === null || typeof note === 'number')) return null;
  if (!midi.some(note => note !== null)) return null;
  return { step, midi: Float32Array.from(midi, note => note ?? NaN) };
}

/**
 * Semitones between the singer and the melody around a playback position:
 * the closest match within the last LOOK_BACK seconds, any octave.
 * Null when nothing is being sung there, so there is nothing to score.
 */
export function melodyDifference(melody: Melody, time: number, singerHz: number): number | null {
  const singer = 69 + 12 * Math.log2(singerHz / 440);
  const last = Math.min(melody.midi.length - 1, Math.round(time / melody.step));
  const first = Math.max(0, Math.round((time - LOOK_BACK) / melody.step));
  let closest: number | null = null;
  for (let i = first; i <= last; i++) {
    if (Number.isNaN(melody.midi[i])) continue;
    const difference = octaveFoldedDifference(singer - melody.midi[i]);
    if (closest === null || Math.abs(difference) < Math.abs(closest)) closest = difference;
  }
  return closest;
}
