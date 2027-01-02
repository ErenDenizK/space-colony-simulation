/**
 * The key that turns sound on. At every visit it is off, and only the click or the letter of whoever
 * is there begins it. Until then, nothing of `src/sound/` is loaded.
 */

import type { Moment } from '../../sound/moment.ts';
import type { Sound } from '../../sound/sound.ts';
import { icon } from '../frost/icons.ts';
import { key, mark } from './parts.ts';

export class SoundKey {
  readonly node: HTMLButtonElement;
  private readonly heard: () => Moment | null;
  private isWanted = false;
  private sound: Sound | null = null;
  private isLoading = false;

  /** `heard` says what there is to hear now. */
  constructor(heard: () => Moment | null) {
    this.heard = heard;
    this.node = key({
      class: 'sound-key',
      sign: 'sound',
      name: 'Sound',
      letter: 'M',
      act: () => this.toggle(),
    });
    this.node.append(icon('silence', 16));
    mark(this.node, 'aria-pressed', 'false');
  }

  /** Has to run inside of a click or a key, because browsers let only those begin sound. */
  toggle(): void {
    this.want(!this.isWanted);
    if (this.sound) this.sound.set(this.isWanted);
    else if (!this.isLoading) void this.load();
  }

  private want(isWanted: boolean): void {
    this.isWanted = isWanted;
    mark(this.node, 'aria-pressed', String(isWanted));
  }

  /** Up to its first `await`, this still runs inside of the click. */
  private async load(): Promise<void> {
    this.isLoading = true;
    let context: AudioContext | null = null;
    try {
      context = new AudioContext({ latencyHint: 'playback' });
      const made = await import('../../sound/sound.ts');
      this.sound = new made.Sound(context, () => this.want(false));
      // Whoever has changed their mind meanwhile hears nothing, and the context goes to sleep.
      this.sound.set(this.isWanted);
    } catch (error) {
      console.error(error);
      this.want(false);
      void context?.close();
    }
    this.isLoading = false;
  }

  /**
   * Runs after every picture, and as often while the picture stands still. A page that nobody sees
   * gets no pictures, so there it rests.
   */
  advance(): void {
    if (this.isWanted) this.sound?.hear(this.heard);
  }
}
