/** The past of a value as a line with one height for each pixel, so that it can bend into any other. */

import { clamp } from '../../core/math.ts';
import { svg } from '../dom.ts';
import { valueAt, type Past } from './past-line.ts';

/** The line itself, and the ground that is light: from its upper edge down to its lower one. */
interface Heights {
  readonly line: readonly number[];
  readonly upper: readonly number[];
  readonly lower: readonly number[];
}

/** Where a line is drawn, and how large, as shares of its full size. */
export interface Shape {
  readonly left: number;
  readonly top: number;
  readonly wide: number;
  readonly high: number;
}

const NOTHING: Heights = { line: [], upper: [], lower: [] };
/** What counts as a swing, as a share of the height, and how many of them nobody can follow. */
const SWING = 0.2;
const MANY = 40;

/** How often a line turns around after a real swing. */
function swingsIn(heights: readonly number[], least: number): number {
  let swings = 0;
  let way = 0;
  let turn = heights[0] ?? 0;
  for (const height of heights)
    if ((height - turn) * way >= 0 && way !== 0) turn = height;
    else if (Math.abs(height - turn) > least) {
      swings += 1;
      way = Math.sign(height - turn);
      turn = height;
    }
  return swings;
}

/** Works out the heights of a past in a picture of some size, whose edges stand for `range`. */
export function heightsOf(
  past: Past,
  last: number,
  [low, high]: readonly [number, number],
  { width, height, room }: { width: number; height: number; room: number },
): Heights {
  if (past.length < 2) return NOTHING;
  const line = Array.from({ length: width + 1 }, (_, i) => {
    const share = (valueAt(past, (i / width) * last) - low) / (high - low);
    return height - 1 - share * (height - 1 - room);
  });
  const swings = swingsIn(line, SWING * height);
  if (swings < MANY) return { line, upper: line, lower: line.map(() => height) };
  // Winters and summers of a century would be a thicket. The mean of a year stands for them, on the
  // ground of all that lies between the coldest and the warmest day.
  const half = Math.ceil(width / swings);
  const around = <T>(values: readonly number[], read: (some: readonly number[]) => T): T[] =>
    values.map((_, i) => read(values.slice(Math.max(0, i - half), i + half + 1)));
  const mean = (some: readonly number[]): number =>
    some.reduce((sum, one) => sum + one, 0) / some.length;
  return {
    line: around(around(line, mean), mean),
    upper: around(
      around(line, (some) => Math.min(...some)),
      mean,
    ),
    lower: around(
      around(line, (some) => Math.max(...some)),
      mean,
    ),
  };
}

const pathOf = (heights: readonly number[]): string =>
  heights.map((y, x) => `${x === 0 ? 'M' : 'L'}${x} ${y.toFixed(1)}`).join('');

export class Curve {
  readonly faint = svg('path', { class: 'past-line' });
  readonly bright = svg('path', { class: 'past-line' });
  readonly ground = svg('path', { class: 'past-ground' });
  readonly point = svg('circle', { class: 'past-end', r: 2.4 });
  private from = NOTHING;
  private to = NOTHING;
  private now = NOTHING;

  /** Where it goes from here. `flows` bends it there. A line on its way goes on from where it is. */
  aim(heights: Heights, flows: boolean, isOnItsWay: boolean): void {
    if (flows && this.now.line.length > 0) this.from = this.now;
    else if (!isOnItsWay || this.from.line.length === 0) this.from = heights;
    this.to = heights;
  }

  /** Bends it to a share of its way. */
  bend(way: number): void {
    const { from, to } = this;
    const between = (a: readonly number[], b: readonly number[]): number[] =>
      b.map((goal, i) => goal + ((a[i] ?? goal) - goal) * (1 - way));
    const line = between(from.line, to.line);
    const upper = between(from.upper, to.upper);
    const lower = between(from.lower, to.lower);
    this.now = { line, upper, lower };
    const path = pathOf(line);
    this.faint.setAttribute('d', path);
    this.bright.setAttribute('d', path);
    const back = lower.map((y, x) => `L${x} ${y.toFixed(1)}`).reverse();
    this.ground.setAttribute('d', path && `${pathOf(upper)}${back.join('')}Z`);
  }

  /** Puts its point at a place of its width. The point stays round, however small the line is. */
  stand(x: number, { left, top, wide, high }: Shape): void {
    const { line } = this.now;
    const y = line[clamp(Math.round(x), 0, line.length - 1)];
    this.point.toggleAttribute('hidden', y === undefined);
    if (y === undefined) return;
    this.point.setAttribute('cx', (left + x * wide).toFixed(1));
    this.point.setAttribute('cy', (top + y * high).toFixed(1));
  }
}
