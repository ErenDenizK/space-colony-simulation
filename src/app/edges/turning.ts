/** One line of words that others replace. The old ones are gone before the new ones come. */

import { make } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import type { Room } from './room.ts';

/** What is so faint that nobody sees it go. */
const GONE = 0.03;
/** Seconds for which words have to stay the same until they are worth reading. */
const CALM = 0.25;

/** Lets one thing fade, and says once when the next one may come in its place. */
export class Turn {
  private next: (() => void) | null = null;

  after(fade: Fade, next: () => void): void {
    this.next = next;
    fade.go();
  }

  stay(fade: Fade): void {
    this.next = null;
    fade.come();
  }

  look(fade: Fade): void {
    const { next } = this;
    if (!next || fade.opacity > GONE) return;
    this.next = null;
    next();
  }
}

export class Turning {
  readonly node = make('p');
  private readonly fade: Fade;
  private readonly turn = new Turn();
  /** Runs once other words stand there, because they may need more room. */
  private readonly turned: () => void;
  private words = '';
  /** Seconds until they come, or null while nothing waits. */
  private wait: number | null = null;

  constructor(room: Room, turned: () => void) {
    this.turned = turned;
    this.fade = room.fade(this.node, 0);
  }

  /**
   * Says something else: at once, after the old words, or once nothing has changed for a moment.
   * The last is for years that pass, so that the words of each of them do not flicker by.
   */
  say(words: string, when: 'at once' | 'next' | 'calm'): void {
    if (words === this.words) return;
    this.words = words;
    this.wait = null;
    if (when === 'at once') this.write();
    else
      this.turn.after(this.fade, () => {
        this.wait ??= 0;
      });
    if (when === 'calm') this.wait = CALM;
  }

  private write(): void {
    const { node, words } = this;
    this.wait = null;
    if (node.textContent !== words) {
      node.textContent = words;
      this.turned();
    }
    if (words) this.turn.stay(this.fade);
  }

  advance(seconds: number): void {
    this.turn.look(this.fade);
    if (this.wait === null) return;
    this.wait -= seconds;
    if (this.wait <= 0 && this.fade.opacity <= GONE) this.write();
  }
}
