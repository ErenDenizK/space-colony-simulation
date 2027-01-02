/**
 * The small past of a thing as one line: a point where something came, and a gap where it was
 * broken or lost somebody. It is thinner than the line of years and has no end to pull at, so that
 * nobody takes it for a control. Whoever rests on a mark reads at once what it was, and a click
 * goes to that day.
 */

import { svg, make } from '../dom.ts';
import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import type { PastMark, ThingPast } from '../play/past-of.ts';
import { say } from './parts.ts';

const HEIGHT = 16;
const MIDDLE = HEIGHT / 2;
/** Between the words and the line, in pixels. */
const APART = 8;
/** What is shorter than this looks like a fault, so it goes into what is beside it, in pixels. */
const LEAST = 4;
/** Width of a mark under the mouse, in pixels. */
const REACH = 9;
/** Radius of a point. */
const POINT = 1.75;

type Span = [from: number, to: number];

export class ThingLine {
  readonly node: HTMLElement;
  private readonly picture = svg('svg', { height: HEIGHT });
  private readonly when = make('span');
  private readonly goTo: (day: number) => void;
  private written = '';

  constructor(goTo: (day: number) => void) {
    this.goTo = goTo;
    this.picture.setAttribute('role', 'img');
    this.node = make('div', { class: 'thing-line' }, this.when, this.picture);
  }

  /**
   * `own` is the day on which the visitor stepped in here, which takes the color of a tool. Has to
   * run while the line is in the page, because it takes the room that the words leave.
   */
  write(past: ThingPast, own: number | null, isSomebody: boolean): void {
    const written = JSON.stringify([past, own, innerWidth]);
    if (written === this.written) return;
    this.written = written;
    const { from, until, isOver, marks, start } = past;
    const [first, last] = [from, until].map((day) => Math.floor(day / DAYS_PER_YEAR));
    // Somebody can have lived longer than this line, on the planet that they came from.
    const over = `${isSomebody ? 'Here year' : 'Year'} ${first} to ${last}`;
    say(this.when, isOver ? over : `Since year ${first}`);
    const width = Math.max(40, this.node.offsetWidth - this.when.offsetWidth - APART);
    const at = (day: number): number =>
      POINT + ((width - 2 * POINT) * (day - from)) / Math.max(1, until - from);
    this.picture.setAttribute('width', String(width));
    this.picture.setAttribute('viewBox', `0 0 ${width} ${HEIGHT}`);
    this.picture.setAttribute('aria-label', [start, ...marks.map(({ words }) => words)].join('. '));

    const ends: Span = [at(from), at(until)];
    const lost = marks.filter(({ kind }) => kind === 'loss');
    const gaps = joined(
      lost.map(({ day, until: over = day }): Span => [at(day), at(over)]),
      ends,
    );
    const came = marks.filter(({ kind }) => kind === 'gain').map(({ day }) => at(day));
    this.picture.replaceChildren(
      svg('path', { class: 'was', d: strokeOf([ends]) }),
      svg('path', { class: 'lasts', d: strokeOf(between(gaps, ends)) }),
      ...came.filter((x, i) => i === 0 || x - came[i - 1]! >= LEAST).map((x) => pointAt(x, 'came')),
      ...(own !== null && own <= until ? [pointAt(at(own), 'own')] : []),
      ...marks.map((mark) => this.markAt(mark, (at(mark.day) + at(mark.until ?? mark.day)) / 2)),
    );
  }

  private markAt({ day, words }: PastMark, x: number): SVGElement {
    const node = svg('rect', { x: x - REACH / 2, y: 0, width: REACH, height: HEIGHT });
    node.dataset['tip'] = words;
    node.addEventListener('click', () => this.goTo(day));
    return node;
  }
}

/** Gaps that can be seen, and none so close to the next one or to an end that a crumb is left. */
export function joined(gaps: readonly Span[], [begin, end]: Span): Span[] {
  const all: Span[] = [];
  const wide = gaps.map(([from, to]): Span => {
    const more = Math.max(0, LEAST - (to - from)) / 2;
    return [from - more, to + more];
  });
  for (const [from, to] of wide.sort(([a], [b]) => a - b)) {
    const last = all.at(-1);
    if (last && from - last[1] < LEAST) last[1] = Math.max(last[1], to);
    else all.push([from - begin < LEAST ? begin : from, to]);
  }
  const last = all.at(-1);
  if (last && end - last[1] < LEAST) last[1] = end;
  return all;
}

/** What is left of a line between its gaps. */
export function between(gaps: readonly Span[], [begin, end]: Span): Span[] {
  const pieces: Span[] = [];
  let x = begin;
  for (const [from, to] of gaps) {
    if (from > x) pieces.push([x, from]);
    x = to;
  }
  return x < end ? [...pieces, [x, end]] : pieces;
}

const strokeOf = (pieces: readonly Span[]): string =>
  pieces.map(([from, to]) => `M${from.toFixed(1)} ${MIDDLE}H${to.toFixed(1)}`).join('');

const pointAt = (x: number, name: string): SVGElement =>
  svg('circle', { class: name, cx: x.toFixed(1), cy: MIDDLE, r: POINT });
