/**
 * The only door between the page and what can be heard.
 *
 * ```ts
 * // On a click or a key, because browsers let only those begin sound:
 * const sound = new Sound(new AudioContext({ latencyHint: 'playback' }));
 * sound.set(true);
 * // After each picture:
 * sound.hear(() => view.heard());
 * ```
 *
 * It is off until somebody turns it on, fades whatever it does, and rests while nobody sees the page.
 * The context comes from outside, because the page makes it in the click and loads this file after it.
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

/** Lets a worker make the samples. */
function workshop(failed: () => void): { make: Maker; handOver: () => void } {
  const worker = new Worker(new URL('./maker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, (sample: Sample) => void>();
  const finished: Made[] = [];
  let id = 0;
  worker.onerror = failed;
  worker.onmessage = ({ data }: MessageEvent<Made>) => finished.push(data);
  return {
    make: (name, version) =>
      new Promise((resolve) => {
        id += 1;
        waiting.set(id, resolve);
        worker.postMessage({ id, name, version } satisfies Order);
      }),
    // Whoever gets a sample copies all of it, so no picture has to wait for more than one.
    handOver: () => {
      const made = finished.shift();
      if (!made) return;
      waiting.get(made.id)?.(made);
      waiting.delete(made.id);
    },
  };
}

export class Sound {
  /** Whether the visitor wants to hear something. */
  private wanted = false;
  private readonly context: AudioContext;
  private readonly player: Player;
  private readonly handOver: () => void;
  private listening = new Listening();
  /** The air of the world that was heard last. Another world has air of its own. */
  private air: Moment['world']['air'] | null = null;
  private last = -Infinity;
  private resting: ReturnType<typeof setTimeout> | null = null;

  /** `failed` is called when no sound can be made. Then it is off, and stays so. */
  constructor(context: AudioContext, failed: () => void = () => undefined) {
    const { make, handOver } = workshop(() => {
      this.set(false);
      failed();
    });
    this.context = context;
    this.handOver = handOver;
    this.player = new Player(context, context.destination, make);
    this.player.out.gain.value = 0;
    document.addEventListener('visibilitychange', this.look);
  }

  get on(): boolean {
    return this.wanted;
  }

  /** Turns sound on or off. */
  set(on: boolean): void {
    this.wanted = on;
    this.look();
  }

  /**
   * Takes in what there is to hear. Call it as often as pictures are drawn, and also while they
   * stand still. It asks for the moment only about ten times in a second, and never while it is off.
   */
  hear(now: () => Moment | null): void {
    const { context, player } = this;
    if (!this.plays || context.state !== 'running') return;
    this.handOver();
    const seconds = context.currentTime;
    if (seconds - this.last < STEP_SECONDS) return;
    const moment = now();
    if (!moment) return;
    this.last = seconds;
    // What an ear has got used to, and what it knows of, stays behind with the old world.
    if (this.air !== moment.world.air) this.listening = new Listening();
    this.air = moment.world.air;
    player.play(this.listening.hear(moment, seconds));
  }

  private get plays(): boolean {
    return this.wanted && !document.hidden;
  }

  /** Follows what the visitor wants and whether they see the page. */
  private readonly look = (): void => {
    const { context, player } = this;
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
