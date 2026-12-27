/**
 * A year, and what is said about it. Both are read as one statement, so they change together: the
 * year that belongs to some words stays until nobody can read them any more, and only then the
 * year that is shown comes back.
 */

import { make } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import type { Known } from './meaning.ts';
import { say } from './parts.ts';
import type { Room } from './room.ts';

/** Height of one line of words, in pixels. Two of them have to keep off the edge of the glass. */
const LINE_HEIGHT = 14;

export class Sentence {
  /** The two parts stand in one row, but whoever holds them decides where. */
  readonly year: HTMLElement;
  readonly words: HTMLElement;
  private readonly number = make('b');
  private readonly who = make('b');
  private readonly rest = make('span');
  private readonly both = make('span', {}, this.who, ' ', this.rest);
  private readonly fade: Fade;
  private shown = '';
  /** Whether something is said, and whether the year still belongs to it. */
  private isTold = false;
  private isHeld = false;

  constructor(room: Room) {
    this.year = make('p', { class: 'year' }, 'Year ', this.number);
    this.words = make('p', { class: 'told' }, this.both);
    this.fade = room.fade(this.words, 0);
  }

  /** Whether some of its words can still be read. */
  get isSeen(): boolean {
    return this.isTold || this.fade.opacity > 0;
  }

  /** The year that is shown. It waits while something is said about another one. */
  show(year: number): void {
    this.shown = String(year);
    if (!this.isHeld) say(this.number, this.shown);
  }

  tell({ year, who, words }: Known): void {
    this.isTold = true;
    this.isHeld = true;
    this.fade.come();
    say(this.number, year);
    say(this.who, who);
    say(this.rest, words);
    this.words.classList.toggle('long', this.both.offsetHeight > LINE_HEIGHT);
  }

  stop(): void {
    if (!this.isTold) return;
    this.isTold = false;
    this.fade.go();
  }

  /** Runs for every picture, after the fades. */
  advance(): void {
    if (!this.isHeld || this.isSeen) return;
    this.isHeld = false;
    say(this.number, this.shown);
  }
}
