/**
 * The only door between the page and what can be heard.
 *
 * ```ts
 * const sound = new Sound();
 * // On a click or a key, because browsers demand it:
 * sound.set(true);
 * // After each picture:
 * sound.hear(() => view.heard());
 * ```
 *
 * It is off until somebody turns it on, fades whatever it does, and rests while nobody sees the page.
 */

import { Listening } from './listening.ts';
import type { Made, Order } from './maker.ts';
import type { Moment } from './moment.ts';
import { Player, type Maker } from './player.ts';
import type { Sample } from './samples.ts';

/** Seconds between two looks at the moment. A gust takes longer than that. */
const STEP_SECONDS = 0.1;
/** Seconds in which everything fades in, and in which it fades out. */
const RISE_SECONDS = 1.2;
const FALL_SECONDS = 0.35;

/** Lets a worker make the samples. Without one, they are made here when they are needed. */
function workshop(): { make: Maker; close: () => void } {
  const worker = new Worker(new URL('./maker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, (sample: Sample) => void>();
  let id = 0;
  worker.onmessage = ({ data }: MessageEvent<Made>) => {
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  return {
    make: (name, version) =>
      new Promise((resolve) => {
        id += 1;
        waiting.set(id, resolve);
        worker.postMessage({ id, name, version } satisfies Order);
      }),
    close: () => worker.terminate(),
  };
}

export class Sound {
  /** Whether the visitor wants to hear something. */
  private wanted = false;
  private context: AudioContext | null = null;
  private player: Player | null = null;
  private readonly listening = new Listening();
  private last = -Infinity;
  private resting: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    document.addEventListener('visibilitychange', this.look);
  }

  get on(): boolean {
    return this.wanted;
  }

  /** Turns sound on or off. The first time, it has to follow a click, a tap, or a key. */
  set(on: boolean): void {
    this.wanted = on;
    if (on && !this.context) {
      this.context = new AudioContext({ latencyHint: 'playback' });
      this.player = new Player(this.context, this.context.destination, workshop().make);
      this.player.out.gain.value = 0;
    }
    this.look();
  }

  /**
   * Takes in what there is to hear. Call it as often as pictures are drawn. It asks for the moment
   * only about ten times in a second, and never while it is off.
   */
  hear(now: () => Moment | null): void {
    const { context, player } = this;
    if (!context || !player || !this.plays || context.state !== 'running') return;
    const seconds = context.currentTime;
    if (seconds - this.last < STEP_SECONDS) return;
    const moment = now();
    if (!moment) return;
    this.last = seconds;
    player.play(this.listening.hear(moment, seconds));
  }

  private get plays(): boolean {
    return this.wanted && !document.hidden;
  }

  /** Follows what the visitor wants and whether they see the page. */
  private readonly look = (): void => {
    const { context, player } = this;
    if (!context || !player) return;
    if (this.resting !== null) clearTimeout(this.resting);
    this.resting = null;
    const { gain } = player.out;
    if (this.plays) {
      void context.resume();
      gain.setTargetAtTime(1, context.currentTime, RISE_SECONDS / 3);
      return;
    }
    gain.setTargetAtTime(0, context.currentTime, FALL_SECONDS / 4);
    // A context that is asleep costs nothing.
    this.resting = setTimeout(() => void context.suspend(), FALL_SECONDS * 1000 + 100);
  };
}
