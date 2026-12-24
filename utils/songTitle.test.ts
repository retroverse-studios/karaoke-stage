import { describe, it, expect } from 'vitest';
import { songTitleFromFile } from './songTitle';

describe('songTitleFromFile', () => {
  it.each([
    ['Prince - 1999.mp3', 'Prince - 1999'],
    ['Taylor Swift - 22.mp3', 'Taylor Swift - 22'],
    ['Jingle Bells - 01.mp3', 'Jingle Bells'],
    ['Mr. Brightside.mp3', 'Mr. Brightside'],
  ])('reads %s as %s', (file, title) => {
    expect(songTitleFromFile(file)).toBe(title);
  });

  it('keeps the song name when the folder is named after the artist', () => {
    expect(songTitleFromFile('Hello.mp3', 'Adele')).toBe('Hello');
  });

  it.each(['track01.mp3', 'Track 1.mp3', 'audio.mp3', '01.mp3', 'karaoke.mp3'])(
    'uses the folder name for the generic file name %s', (file) => {
      expect(songTitleFromFile(file, 'Jingle Bells')).toBe('Jingle Bells');
    });

  it('keeps both parts when the file name is a bare number', () => {
    expect(songTitleFromFile('1999.mp3', 'Prince')).toBe('Prince - 1999');
  });
});
