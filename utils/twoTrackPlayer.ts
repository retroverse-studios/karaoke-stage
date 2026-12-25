/**
 * Plays a song and its separate vocals as one. Two <audio> elements drift
 * apart by a few milliseconds, which is audible, so both tracks are decoded
 * and started on the same tick of one AudioContext.
 */

/** The parts of an <audio> element the player screen uses */
export interface SongPlayer {
  currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  volume: number;
  play(): Promise<void>;
  pause(): void;
  /** Open the sound output afresh */
  load(): void;
}

interface Output {
  context: AudioContext;
  song: GainNode;
  vocals: GainNode;
  master: GainNode;
}

/** Sends the same "play", "pause" and "ended" events as an <audio> element */
export class TwoTrackPlayer extends EventTarget implements SongPlayer {
  private output: Output | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private playing = false;
  /** The context has started since it was last asked to, so a stop is the system's doing */
  private running = false;
  private closing: Promise<void> | null = null;
  /** Where in the song the sources started, and the context's time when they did */
  private offset = 0;
  private startedAt = 0;
  private songVolume = 1;
  private vocalVolume = 1;

  constructor(
    private readonly getContext: () => AudioContext,
    private readonly song: AudioBuffer,
    private readonly vocals: AudioBuffer
  ) {
    super();
  }

  get duration(): number {
    return this.song.duration;
  }

  get paused(): boolean {
    return !this.playing;
  }

  /** The position being heard, which trails the context by the output's own delay */
  get currentTime(): number {
    if (!this.output || this.sources.length === 0) return this.offset;
    const { context } = this.output;
    const heard = context.currentTime - (context.outputLatency || 0) - this.startedAt;
    return Math.min(this.duration, this.offset + Math.max(0, heard));
  }

  set currentTime(time: number) {
    this.stopSources();
    this.offset = Math.max(0, Math.min(this.duration, time));
    if (this.playing && !this.closing) this.startSources();
  }

  /** How loud the song and vocals play together (0-1) */
  get volume(): number {
    return this.songVolume;
  }

  set volume(volume: number) {
    this.songVolume = volume;
    if (this.output) this.fade(this.output.master, volume);
  }

  /** How loud the vocals are within the song (0-1). 1 gives back the original recording */
  setVocalVolume(volume: number): void {
    this.vocalVolume = volume;
    if (this.output) this.fade(this.output.vocals, volume);
  }

  /** The song without its vocals, at full volume, for listening in */
  get songOutput(): AudioNode {
    return this.connect().song;
  }

  async play(): Promise<void> {
    if (this.playing) return;
    if (this.offset >= this.duration) this.offset = 0;
    const { context } = this.connect();
    this.playing = true;
    this.dispatchEvent(new Event('play'));
    if (this.closing) {
      await this.closing;
      this.closing = null;
      if (!this.playing) return;
    }
    // A suspended context's time stands still, so the song waits with it
    this.startSources();
    await context.resume();
    this.running = true;
  }

  pause(): void {
    if (!this.playing) return;
    const heard = this.currentTime;
    this.playing = false;
    this.stopSources();
    this.offset = heard;
    this.dispatchEvent(new Event('pause'));
  }

  load(): void {
    this.pause();
    this.running = false;
    this.closing = this.output?.context.suspend() ?? null;
  }

  /** Stop for good */
  dispose(): void {
    this.playing = false;
    this.stopSources();
    this.output?.context.removeEventListener('statechange', this.onStateChange);
    this.output?.master.disconnect();
    this.output = null;
  }

  private connect(): Output {
    const context = this.getContext();
    if (this.output?.context === context) return this.output;
    this.output?.context.removeEventListener('statechange', this.onStateChange);
    const [song, vocals, master] = [context.createGain(), context.createGain(), context.createGain()];
    vocals.gain.value = this.vocalVolume;
    master.gain.value = this.songVolume;
    song.connect(master);
    vocals.connect(master);
    master.connect(context.destination);
    context.addEventListener('statechange', this.onStateChange);
    this.output = { context, song, vocals, master };
    return this.output;
  }

  private startSources(): void {
    const { context, song, vocals } = this.connect();
    this.startedAt = context.currentTime;
    this.sources = ([[this.song, song], [this.vocals, vocals]] as const).map(([buffer, out]) => {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(out);
      source.start(this.startedAt, this.offset);
      return source;
    });
    this.sources[0].onended = () => {
      this.playing = false;
      this.stopSources();
      this.offset = this.duration;
      this.dispatchEvent(new Event('pause'));
      this.dispatchEvent(new Event('ended'));
    };
  }

  private stopSources(): void {
    for (const source of this.sources) {
      // stop() also ends the source, which must not read as the song's end
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    this.sources = [];
  }

  /** The system can take the sound away, such as for a phone call */
  private onStateChange = () => {
    if (this.playing && this.running && this.output?.context.state !== 'running') this.pause();
  };

  /** A sudden change of level clicks */
  private fade(node: GainNode, volume: number): void {
    node.gain.setTargetAtTime(volume, node.context.currentTime, 0.02);
  }
}
