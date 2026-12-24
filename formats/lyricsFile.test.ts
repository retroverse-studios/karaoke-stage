import { describe, it, expect } from 'vitest';
import { decodeLyrics, readLyrics } from './lyricsFile';

const latin1 = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));

describe('decodeLyrics', () => {
  it('reads UTF-8, Windows-1252 and UTF-16', () => {
    expect(decodeLyrics(new TextEncoder().encode('Café'))).toBe('Café');
    expect(decodeLyrics(latin1('Caf\u00e9'))).toBe('Café');
    expect(decodeLyrics(Uint8Array.of(0xff, 0xfe, 0x43, 0x00, 0xe9, 0x00))).toBe('Cé');
  });
});

describe('readLyrics', () => {
  it('accepts timed lyrics and CDG data', () => {
    expect(readLyrics('lrc', latin1('[00:01.00]Hello'))).toBe('[00:01.00]Hello');
    expect(readLyrics('cdg', new Uint8Array(96))).toHaveLength(96);
  });

  it('refuses files that would never show anything', () => {
    expect(() => readLyrics('lrc', latin1('Hello\nno times'))).toThrow('no timed lines');
    expect(() => readLyrics('lrc', latin1('[00:01.00]\n[00:02.00]'))).toThrow('no timed lines');
    expect(() => readLyrics('cdg', new Uint8Array(0))).toThrow('empty');
  });
});
