import { describe, it, expect } from 'vitest';
import { TwoTrackPlayer } from './twoTrackPlayer';

/** Enough of an AudioContext to follow what is started, when and where */
class FakeContext extends EventTarget {
  state = 'suspended';
  currentTime = 0;
  outputLatency = 0.05;
  destination = {};
  sources: { buffer: unknown; startedAt: number; offset: number; stopped: boolean; onended: (() => void) | null }[] = [];
  createGain() {
    return { context: this, gain: { value: 1, setTargetAtTime(v: number) { this.value = v; } }, connect() {}, disconnect() {} };
  }
  createBufferSource() {
    const source = {
      buffer: null, startedAt: -1, offset: -1, stopped: false, onended: null,
      connect() {}, disconnect() {},
      start(when: number, offset: number) { source.startedAt = when; source.offset = offset; },
      stop() { source.stopped = true; },
    };
    this.sources.push(source);
    return source;
  }
  async resume() { this.setState('running'); }
  async suspend() { this.setState('suspended'); }
  setState(state: string) {
    if (state === this.state) return;
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
  get live() { return this.sources.filter(s => !s.stopped).map(s => [s.buffer, s.startedAt, s.offset]); }
}

function setUp() {
  const context = new FakeContext();
  const [song, vocals] = [{ duration: 60 }, { duration: 60 }] as AudioBuffer[];
  const player = new TwoTrackPlayer(() => context as unknown as AudioContext, song, vocals);
  const events: string[] = [];
  for (const type of ['play', 'pause', 'ended']) player.addEventListener(type, () => events.push(type));
  return { context, song, vocals, player, events };
}

describe('TwoTrackPlayer', () => {
  it('starts, seeks and resumes both tracks on the same tick at the same place', async () => {
    const { context, song, vocals, player, events } = setUp();
    await player.play();
    expect(context.live).toEqual([[song, 0, 0], [vocals, 0, 0]]);

    context.currentTime = 10.05;
    expect(player.currentTime).toBeCloseTo(10);
    player.currentTime = 30;
    expect(context.live).toEqual([[song, 10.05, 30], [vocals, 10.05, 30]]);

    context.currentTime = 15.1;
    player.pause();
    expect(context.live).toEqual([]);
    expect(player.currentTime).toBeCloseTo(35);
    context.currentTime = 20;
    expect(player.currentTime).toBeCloseTo(35);

    await player.play();
    const [a, b] = context.live;
    expect(a.slice(1)).toEqual(b.slice(1));
    expect(a[2]).toBeCloseTo(35);
    expect(events).toEqual(['play', 'pause', 'play']);
  });

  it('ends like an audio element, and plays again from the top', async () => {
    const { context, player, events } = setUp();
    await player.play();
    context.sources[0].onended!();
    expect(player.paused).toBe(true);
    expect(player.currentTime).toBe(60);
    expect(events).toEqual(['play', 'pause', 'ended']);
    await player.play();
    expect(context.live.map(s => s[2])).toEqual([0, 0]);
  });

  it('pauses when the system takes the sound away, but not while reopening it', async () => {
    const { context, player } = setUp();
    await player.play();
    context.setState('interrupted');
    expect(player.paused).toBe(true);

    player.load();
    await player.play();
    expect(player.paused).toBe(false);
    expect(context.state).toBe('running');
    expect(context.live).toHaveLength(2);
  });
});
