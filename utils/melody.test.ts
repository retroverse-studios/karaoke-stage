import { describe, it, expect } from 'vitest';
import { parseMelody, melodyDifference } from './melody';

const file = (changes: object = {}) =>
  JSON.stringify({ format: 'karaoke-melody', version: 1, step: 0.1, midi: [null, 60, 60.5], ...changes });
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

describe('parseMelody', () => {
  it('reads the pitches, with gaps where nothing is sung', () => {
    const melody = parseMelody(file())!;
    expect(melody.step).toBe(0.1);
    expect([...melody.midi]).toEqual([NaN, 60, 60.5]);
  });

  it('refuses what it does not know, as if there were no file', () => {
    for (const bad of [
      'not json', 'null', '[]', file({ format: 'midi' }), file({ version: 2 }), file({ step: 0 }), file({ step: '1' }),
      file({ midi: 'la' }), file({ midi: [60, 'la'] }), file({ midi: [] }), file({ midi: [null, null] }),
    ]) expect(parseMelody(bad), bad).toBeNull();
  });
});

describe('melodyDifference', () => {
  // Ten steps of silence, ten of C4, ten of E4, ten of silence, at 0.02 s
  const melody = parseMelody(file({ step: 0.02, midi: [null, 60, 64, null].flatMap(note => Array(10).fill(note)) }))!;
  const at = (time: number, midi: number) => melodyDifference(melody, time, hz(midi));

  it('measures semitones, sharp above and flat below, in any octave', () => {
    expect(at(0.3, 60)).toBeCloseTo(0);
    expect(at(0.3, 61)).toBeCloseTo(1);
    expect(at(0.3, 59)).toBeCloseTo(-1);
    expect(at(0.3, 48)).toBeCloseTo(0);
    expect(at(0.3, 73)).toBeCloseTo(1);
  });

  it('has nothing to score where nothing is sung', () => {
    expect(at(0.1, 60)).toBeNull();
    expect(at(99, 60)).toBeNull();
  });

  it('allows for a late microphone, but not for more than 0.2 s', () => {
    expect(at(0.54, 60)).toBeCloseTo(0);  // C4 ended 0.16 s ago
    expect(at(0.6, 60)).toBeCloseTo(-4);  // and here, 0.22 s ago
    expect(at(0.7, 64)).toBeCloseTo(0);   // still held as the singer stops
    expect(at(0.3, 64)).toBeCloseTo(4);   // E4 hasn't come yet
  });
});
