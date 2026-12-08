import { describe, it, expect } from 'vitest';
import { importSongPairs, SongPair, SaveOutcome } from './folderImport';
import { isQuotaError } from './storageHealth';

const pair = (name: string): SongPair => ({
  name,
  mp3File: new File(['a'], `${name}.mp3`),
  lyricsFile: new File(['b'], `${name}.cdg`),
  suggestedCategories: name.includes('Xmas') ? ['christmas'] : [],
});

const quotaError = () => new DOMException('full', 'QuotaExceededError');

describe('importSongPairs', () => {
  it('counts added, duplicate and failed songs separately', async () => {
    const save = async (name: string): Promise<SaveOutcome> => {
      if (name === 'Dup') return 'duplicate';
      if (name === 'Bad') throw new Error('corrupt');
      return 'added';
    };
    const r = await importSongPairs([pair('Xmas One'), pair('Dup'), pair('Bad'), pair('Plain')], save);
    expect(r.imported).toBe(2);
    expect(r.categorized).toBe(1);
    expect(r.uncategorized).toBe(1);
    expect(r.duplicates).toBe(1);
    expect(r.errors).toEqual(['Bad: corrupt']);
    expect(r.skipped).toBe(2);
    expect(r.stoppedForQuota).toBe(false);
  });

  it('stops at the first full-storage error and counts the rest as skipped', async () => {
    let calls = 0;
    const save = async (): Promise<SaveOutcome> => {
      calls++;
      if (calls === 2) throw quotaError();
      return 'added';
    };
    const r = await importSongPairs([pair('A'), pair('B'), pair('C'), pair('D')], save);
    expect(calls).toBe(2);
    expect(r.imported).toBe(1);
    expect(r.stoppedForQuota).toBe(true);
    expect(r.skipped).toBe(3);
    expect(r.errors).toEqual([]);
  });
});

describe('isQuotaError', () => {
  it('recognises quota errors only', () => {
    expect(isQuotaError(quotaError())).toBe(true);
    expect(isQuotaError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true);
    expect(isQuotaError(new Error('other'))).toBe(false);
    expect(isQuotaError(null)).toBe(false);
  });
});
