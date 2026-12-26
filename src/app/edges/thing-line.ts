/**
 * The small past of a thing as one line, read like the line of years: a point where something came,
 * a gap where it was broken or lost somebody, and a point at its end as long as it lasts. Whoever
 * rests on a mark reads what it was, and a click goes to that day.
 */

import { svg, make } from '../dom.ts';
import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import type { PastMark, ThingPast } from '../play/past-of.ts';
import { say, show } from './parts.ts';

/** Width of the line with and without a year behind it, and its height, in pixels. */
const WIDTH = 146;
const BESIDE_YEAR = 104;
const HEIGHT = 16;
const MIDDLE = HEIGHT / 2;
/** A gap that lasted for a day is still to be seen, in pixels. */
const LEAST_GAP = 3;
/** Width of a mark under the mouse, in pixels. */
const REACH = 9;
/** Radius of a point. */
const POINT = 2;

export class ThingLine {
  readonly node: HTMLElement;
  private readonly picture = svg('svg', { height: HEIGHT });
  private readonly start = make('span');
  private readonly end = make('span');
  private readonly goTo: (day: number) => void;
  private written = '';

  constructor(goTo: (day: number) => void) {
    this.goTo = goTo;
    this.picture.setAttribute('role', 'img');
    this.node = make('div', { class: 'thing-line' }, this.start, this.picture, this.end);
  }

  /** `own` is the day on which the visitor stepped in here, which takes the color of a tool. */
  write(past: ThingPast, own: number | null): void {
    const { from, until, isOver, marks, start } = past;
    const yearOf = (day: number): string => `Year ${Math.floor(day / DAYS_PER_YEAR)}`;
    say(this.start, yearOf(from));
    this.start.dataset['tip'] = start;
    say(this.end, yearOf(until));
    show(this.end, isOver);
    const width = isOver ? BESIDE_YEAR : WIDTH;
    const at = (day: number): number =>
      POINT + ((width - 2 * POINT) * (day - from)) / Math.max(1, until - from);
    const written = JSON.stringify([past, own]);
    if (written === this.written) return;
    this.written = written;
    this.picture.setAttribute('width', String(width));
    this.picture.setAttribute('viewBox', `0 0 ${width} ${HEIGHT}`);
    this.picture.setAttribute('aria-label', [start, ...marks.map(({ words }) => words)].join('. '));

    const gaps = marks
      .filter(({ kind }) => kind === 'loss')
      .map(({ day, until: over = day }): [number, number] => {
        const more = Math.max(0, LEAST_GAP - (at(over) - at(day))) / 2;
        return [at(day) - more, at(over) + more];
      })
      .sort(([a], [b]) => a - b);
    let [path, x] = ['', at(from)];
    for (const [begin, end] of [...gaps, [at(until), at(until)] as const]) {
      if (begin > x) path += `M${x.toFixed(1)} ${MIDDLE}H${begin.toFixed(1)}`;
      x = Math.max(x, end);
    }
    const isBroken = marks.some((one) => one.kind === 'loss' && one.until === until && !isOver);
    this.picture.replaceChildren(
      svg('path', { class: 'was', d: `M${at(from)} ${MIDDLE}H${at(until)}` }),
      svg('path', { class: 'lasts', d: path }),
      ...marks.filter(({ kind }) => kind === 'gain').map(({ day }) => pointAt(at(day), 'came')),
      ...(own !== null && own <= until ? [pointAt(at(own), 'own')] : []),
      ...(isOver ? [] : [pointAt(at(until), isBroken ? 'now broken' : 'now')]),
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

const pointAt = (x: number, name: string): SVGElement =>
  svg('circle', { class: name, cx: x.toFixed(1), cy: MIDDLE, r: POINT });
