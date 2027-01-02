/**
 * The same town without one of its events: a second line of people beside the first, and what it
 * says in one sentence.
 *
 * Both lives follow the same luck up to the event and after it. Nothing here guesses. The second
 * line is lived by the rules in a worker, and a town that still lives is only compared up to the
 * day that somebody has seen, because nobody knows the rest.
 */

import { countOf } from '../core/colony/colony.ts';
import { DAYS_PER_YEAR, type Experiment } from '../core/colony/types.ts';
import type { Undoing } from '../core/colony/undo.ts';
import { peopleAt, type Count, type Line } from './line-of-people.ts';
import type { WithoutOrder, WithoutReply } from './without-worker.ts';

/** Why no line comes: something broke, or somebody has asked about something else. */
export type NoLine = 'broken' | 'left';

export interface GrowingLine extends Line {
  readonly isDone: boolean;
}

const startWorker = (): Worker =>
  new Worker(new URL('./without-worker.ts', import.meta.url), { type: 'module' });

const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);

/** Differences below this are not worth a word: one person, or 3 of 100. */
const isAsMany = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(1, b * 0.03);

/**
 * What the second line says. `until` is the last day that both lines may tell of, and `label` a
 * name for the second one, such as "Without the storm". A town that has not been seen to its last
 * day is only told of `isSoFar`.
 */
export function sayWithout(
  name: string,
  label: string,
  was: Line,
  now: Line,
  until: number,
  isSoFar = false,
): string {
  if (was.end && now.end) {
    const year = yearOf(now.end.day);
    // The years that stand on the page, so that whoever counts comes to the same number.
    const years = year - yearOf(was.end.day);
    if (years === 0) return `${label}, ${name} ends all the same, in year ${year}.`;
    const span = countOf(Math.abs(years), 'year');
    return years > 0
      ? `${label}, ${name} lives ${span} longer, until year ${year}.`
      : `${label}, ${name} ends ${span} sooner, in year ${year}.`;
  }
  const then = `in year ${yearOf(until)}${isSoFar ? ', as far as you have seen' : ''}`;
  if (now.end) return `${label}, ${name} ends in year ${yearOf(now.end.day)}.`;
  const people = peopleAt(now, until);
  if (was.end)
    return `${label}, ${name} does not end in year ${yearOf(was.end.day)}. ${countOf(people, 'person lives', 'people live')} there ${then}.`;
  const real = peopleAt(was, until);
  return isAsMany(people, real)
    ? `${label}, ${people === real ? '' : 'about '}as many people live there ${then}.`
    : `${label}, ${countOf(people, 'person lives', 'people live')} there and not ${real}, ${then}.`;
}

/** Lives a town again without one event after another, and remembers what came of each. */
export class SecondLives {
  private readonly experiment: Experiment;
  private readonly start: () => Worker;
  private readonly known = new Map<string, GrowingLine>();
  private worker: Worker | null = null;
  private stopLast: () => void = () => {};

  constructor(experiment: Experiment, start: () => Worker = startWorker) {
    this.experiment = experiment;
    this.start = start;
  }

  /**
   * Tells the second line again and again while it grows, or why none comes. Whoever asks for the
   * next one hears that they have left the last.
   */
  ask({ event }: Undoing, until: number, tell: (line: GrowingLine | NoLine) => void): void {
    this.stop();
    const key = `${event} ${until}`;
    const known = this.known.get(key);
    if (known) {
      tell(known);
      return;
    }
    const counts: Count[] = [];
    const worker = (this.worker ??= this.call());
    let isOver = false;
    const finish = (): void => {
      isOver = true;
      this.stopLast = () => {};
    };
    // Whoever is deep in a life hears nothing, so the worker goes, and the next question calls one.
    this.stopLast = () => {
      if (isOver) return;
      isOver = true;
      this.dismiss();
      tell('left');
    };
    worker.onmessage = ({ data }: MessageEvent<WithoutReply>) => {
      if (data.kind === 'error') {
        console.error(data.message);
        finish();
        tell('broken');
        return;
      }
      counts.push(...data.counts);
      const line = { counts, end: data.end, isDone: data.isDone };
      if (data.isDone) {
        this.known.set(key, line);
        finish();
      }
      tell(line);
    };
    worker.onerror = ({ message }) => {
      console.error(message || 'The worker did not start.');
      this.dismiss();
      tell('broken');
    };
    worker.postMessage({ kind: 'without', event, until } satisfies WithoutOrder);
  }

  /** Stops whatever is being lived. What is known stays. */
  stop(): void {
    this.stopLast();
    this.stopLast = () => {};
  }

  /** Lets go of everything, because another town is shown. */
  dismiss(): void {
    this.worker?.terminate();
    this.worker = null;
  }

  private call(): Worker {
    const worker = this.start();
    worker.postMessage({ kind: 'past', experiment: this.experiment } satisfies WithoutOrder);
    return worker;
  }
}
