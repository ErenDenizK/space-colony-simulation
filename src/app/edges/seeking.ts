/**
 * Brings the eye to a thing, and looks again once it is there. From far away nobody can say at which
 * hour's place somebody is, because the town only follows the hour while it can be seen. So whoever
 * was on the square when the eye began to fly may be at home when it arrives.
 */

import type { Play } from '../play/play.ts';
import { isSame, type Thing } from '../play/things.ts';

/** Flights that may follow the first one. Whoever still walks away then is left alone. */
const MORE = 2;
/** Seconds that the town gets to follow the hour once the eye has come to rest. */
const SETTLES = 0.4;

export class Seeking {
  private readonly play: Play;
  private sought: { readonly thing: Thing; left: number; rests: number } | null = null;

  constructor(play: Play) {
    this.play = play;
  }

  goTo(thing: Thing): void {
    this.play.choose(thing);
    this.play.goThere();
    this.sought = { thing, left: MORE, rests: 0 };
  }

  /** Runs for every picture. */
  advance(seconds: number): void {
    const { sought, play } = this;
    if (!sought) return;
    const { thing } = play;
    if (!thing || !isSame(thing, sought.thing)) {
      this.sought = null;
      return;
    }
    sought.rests = play.eye.isTravelling ? 0 : sought.rests + seconds;
    if (sought.rests < SETTLES) return;
    if (play.spot()?.isSeen || sought.left === 0) {
      this.sought = null;
      return;
    }
    sought.left -= 1;
    sought.rests = 0;
    play.goThere();
  }
}
