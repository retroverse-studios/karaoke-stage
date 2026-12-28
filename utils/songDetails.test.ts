import { describe, expect, it } from 'vitest';
import { eraName, eraOf, parseYear, styleFromGenre } from './songDetails';

describe('styleFromGenre', () => {
  it.each([
    ['Pop', 'pop'], ['K-Pop', 'pop'], ['Classic Rock', 'rock'], ['Heavy Metal', 'rock'], ['Country', 'country'],
    ['R&B', 'soul'], ['Rhythm and Blues', 'soul'], ['R&B/Soul', 'soul'], ['Hip-Hop', 'hiphop'], ['Hip Hop/Rap', 'hiphop'],
    ['Disco', 'dance'], ['Drum & Bass Club', 'dance'], ['Big Band', 'jazz'], ['Showtunes', 'musicals'], ['Musical', 'musicals'],
    ['Celtic', 'folk'], ['Christian & Gospel', 'hymns'],
    // The first word wins
    ['Folk-Rock', 'folk'], ['Pop/Rock', 'pop'], ['Rock/Pop', 'rock'], ['Country Rock', 'country']
  ])('%s is %s', (genre, style) => expect(styleFromGenre(genre)).toBe(style));

  it.each(['', 'Karaoke', 'Blues', 'Other', 'Classical', 'Therapy'])('"%s" has none', genre =>
    expect(styleFromGenre(genre)).toBeUndefined());
});

describe('years and eras', () => {
  it('reads a year or a date, and nothing else', () => {
    expect(parseYear('1984')).toBe(1984);
    expect(parseYear('1984-06-25T00:00')).toBe(1984);
    for (const text of ['', '84', '0000', '19845', '9999', 'c. 1984', '80s']) expect(parseYear(text)).toBeUndefined();
  });

  it('files years under decades from 1950', () => {
    expect([1603, 1949, 1950, 1984, 1999, 2000, 2019, 2026].map(year => eraName(eraOf(year))))
      .toEqual(['Before 1950', 'Before 1950', '50s', '80s', '90s', '2000s', '2010s', '2020s']);
  });
});
