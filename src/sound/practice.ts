/**
 * Somebody who practices: a short tune, one place in it that is hard, and another try.
 *
 * Nobody performs here. Whoever stands outside should hear that a person is in there who cannot do
 * it yet. The tune is made up for this project.
 */

import type { RandomStream } from '../core/random.ts';

/** Semitones above the lowest string that is used, and beats. */
const TUNE: readonly (readonly [semitones: number, beats: number])[] = [
  [0, 1],
  [7, 1],
  [10, 1],
  [12, 2],
  [10, 1],
  [7, 1],
  [8, 1],
  [3, 3],
  [5, 1],
  [7, 1],
  [2, 1],
  [3, 1],
  [-2, 1],
  [0, 4],
];
/** Where the hand has to jump. */
const HARD = [3, 7, 10];
const BEAT_SECONDS = 0.46;
/** Notes are handed over so long before they sound. */
const AHEAD_SECONDS = 0.3;

export interface Note {
  semitones: number;
  /** Decibels below the usual one. */
  softer: number;
  inSeconds: number;
}

export class Practice {
  private at = 0;
  private due: number | null = null;
  private slower = 1;
  /** Tries that the hard place has cost so far. */
  private missed = 0;

  private readonly random: RandomStream;

  constructor(random: RandomStream) {
    this.random = random;
  }

  stop(): void {
    this.due = null;
    this.at = 0;
  }

  /** Notes that begin within the next moment. */
  next(seconds: number): Note[] {
    const { random } = this;
    this.due ??= seconds + random.between(1, 3);
    const notes: Note[] = [];
    while (this.due < seconds + AHEAD_SECONDS) {
      const inSeconds = Math.max(0, this.due - seconds);
      const [semitones, beats] = TUNE[this.at]!;
      const beat = BEAT_SECONDS * this.slower;
      if (HARD.includes(this.at) && this.missed < 2 && random.chance(0.42)) {
        // A wrong note, a pause to look, and back by a few.
        const wrong = semitones + random.pick([-1, 1, 2]);
        notes.push({ semitones: wrong, softer: random.between(1, 4), inSeconds });
        this.missed += 1;
        this.at = Math.max(0, this.at - random.integer(2, 4));
        this.slower = Math.min(1.35, this.slower + 0.1);
        this.due += random.between(1.1, 2.4);
        continue;
      }
      notes.push({ semitones, softer: random.between(0, 3), inSeconds });
      this.at += 1;
      this.due += beats * beat * random.between(0.94, 1.08);
      if (this.at < TUNE.length) continue;
      this.at = 0;
      this.missed = 0;
      this.slower = Math.max(1, this.slower - 0.12);
      this.due += random.between(3, 8);
    }
    return notes;
  }
}
