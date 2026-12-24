/**
 * Counts a singer's streak in units of time, not animation frames, so it
 * means the same on a 60 Hz and a 120 Hz display.
 */

/** What one analysis frame heard. "quiet": singer or backing has no clear pitch. */
export type PitchFrame = 'hit' | 'miss' | 'quiet';

/** Time in tune that counts as one note */
export const NOTE_MS = 500;
/** Time off pitch that ends a streak; shorter slips are detection flicker */
export const MISS_GRACE_MS = 300;
/** Longest step counted, so a stalled or hidden tab can't add notes */
const MAX_STEP_MS = 100;

export class StreakCounter {
  notes = 0;
  best = 0;
  private hitMs = 0;
  private missMs = 0;

  /** Returns true when this frame completed a note. Quiet frames change nothing. */
  update(frame: PitchFrame, elapsedMs: number): boolean {
    const step = Math.min(MAX_STEP_MS, Math.max(0, elapsedMs));
    if (frame === 'miss') {
      this.missMs += step;
      if (this.missMs >= MISS_GRACE_MS) {
        this.notes = 0;
        this.hitMs = 0;
      }
      return false;
    }
    if (frame === 'quiet') return false;

    this.missMs = 0;
    this.hitMs += step;
    if (this.hitMs < NOTE_MS) return false;
    this.hitMs -= NOTE_MS;
    this.notes++;
    this.best = Math.max(this.best, this.notes);
    return true;
  }

  reset(): void {
    this.notes = 0;
    this.best = 0;
    this.hitMs = 0;
    this.missMs = 0;
  }
}
