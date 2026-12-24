import { describe, it, expect } from 'vitest';
import { StreakCounter, PitchFrame } from './streak';

const run = (c: StreakCounter, frame: PitchFrame, ms: number, hz = 50) => {
  for (let i = 0; i < (ms * hz) / 1000; i++) c.update(frame, 1000 / hz);
};

describe('StreakCounter', () => {
  it('counts the same notes at different frame rates', () => {
    const slow = new StreakCounter();
    const fast = new StreakCounter();
    run(slow, 'hit', 3100, 50);
    run(fast, 'hit', 3100, 125);
    expect(slow.notes).toBe(6);
    expect(fast.notes).toBe(6);
  });

  it('forgives a short slip but ends the streak on a long one', () => {
    const c = new StreakCounter();
    run(c, 'hit', 2100);
    run(c, 'miss', 200);
    expect(c.notes).toBe(4);
    run(c, 'hit', 100);
    run(c, 'miss', 400);
    expect(c.notes).toBe(0);
    expect(c.best).toBe(4);
  });

  it('holds the streak through quiet passages', () => {
    const c = new StreakCounter();
    run(c, 'hit', 1100);
    run(c, 'quiet', 5000);
    expect(c.notes).toBe(2);
  });

  it('does not count time lost to a stalled tab', () => {
    const c = new StreakCounter();
    c.update('hit', 60000);
    expect(c.notes).toBe(0);
  });
});
