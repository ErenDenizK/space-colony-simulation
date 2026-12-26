/** The past of a value as a small line, with a soft ground under it and a point where it ends. */

import { svg } from '../dom.ts';

/** Room above the line and at its end, so that the point is never cut, in pixels. */
const ROOM = 3;

export interface PastLook {
  readonly width: number;
  readonly height: number;
  /** Day at the right end. Without it, the line ends with its last value. */
  readonly until?: number;
  /** Whether the edges are what it has been, so that a tiny line still has a shape. */
  readonly fits?: boolean;
}

export type Past = readonly { readonly day: number; readonly value: number }[];

/** Values that hardly differ look calm, and not like a mountain. As a share of their size. */
const LEAST_SPAN = 0.2;

/**
 * What the lower and the upper edge stand for. Most values begin at nothing, and the upper edge is
 * at least `least`. Those below zero, such as a cold, have no such ground, so there the edges are
 * what they have been, and so they are where the line has to fit.
 */
export function rangeOf(
  pasts: readonly Past[],
  least = 0,
  fits = false,
): readonly [number, number] {
  let low = Infinity;
  let high = -Infinity;
  for (const past of pasts)
    for (const { value } of past) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
  if (low === Infinity || (low >= 0 && !fits)) return [0, Math.max(1e-6, least, high)];
  const missing = Math.max(0, LEAST_SPAN * Math.max(-low, high, 1e-6) - (high - low)) / 2;
  return [low - missing, high + missing];
}

/** A value between two that are known. */
export function valueAt(past: Past, day: number): number {
  const next = after(past, day);
  const a = past[Math.max(0, next - 1)]!;
  const b = past[Math.min(next, past.length - 1)]!;
  if (b.day <= a.day || day <= a.day) return a.value;
  return a.value + ((b.value - a.value) * (day - a.day)) / (b.day - a.day);
}

/** How many of the values are known up to a day. */
export function after(past: Past, day: number): number {
  let from = 0;
  let to = past.length;
  while (from < to) {
    const middle = (from + to) >> 1;
    if (past[middle]!.day <= day) from = middle + 1;
    else to = middle;
  }
  return from;
}

export class PastLine {
  readonly node: SVGSVGElement;
  private readonly ground = svg('path', { class: 'past-ground' });
  private readonly line = svg('path', { class: 'past-line' });
  private readonly other = svg('path', { class: 'past-line other' });
  private readonly end = svg('circle', { class: 'past-end', r: 1.8 });
  private readonly look: PastLook;
  private drawn = '';

  constructor(look: PastLook) {
    this.look = look;
    const { width, height } = look;
    this.node = svg('svg', { class: 'past', width, height, viewBox: `0 0 ${width} ${height}` });
    // The style may stretch it.
    this.node.setAttribute('preserveAspectRatio', 'none');
    this.node.setAttribute('aria-hidden', 'true');
    this.node.append(this.ground, this.line, this.other, this.end);
  }

  /** Draws the past of a value, and beside it the same value in another future. */
  show(past: Past, other: Past = [], look: Pick<PastLook, 'until' | 'fits'> = this.look): void {
    const { width, height } = this.look;
    const last = Math.max(1, look.until ?? past.at(-1)?.day ?? 1);
    // Many of them are asked for every picture, and hardly ever is there anything new.
    const ends = [past, other].flatMap((one) => [one.length, one[0]?.value, one.at(-1)?.value]);
    const shown = [...ends, last].join();
    if (shown === this.drawn) return;
    this.drawn = shown;
    const [low, high] = rangeOf([past, other], 0, look.fits);
    const reach = look.fits ? width : width - ROOM;
    const point = ({ day, value }: Past[number]): [number, number] => [
      (Math.min(day, last) / last) * reach,
      height - 1 - ((value - low) / (high - low)) * (height - 1 - ROOM),
    ];
    const path = (values: Past): string =>
      thinned(values, width)
        .map((one, i) => `${i === 0 ? 'M' : 'L'}${point(one).map(short).join(' ')}`)
        .join('');
    const drawn = path(past);
    this.line.setAttribute('d', drawn);
    this.other.setAttribute('d', path(other));
    const [x, y] = point(past.at(-1) ?? { day: 0, value: 0 });
    this.ground.setAttribute('d', drawn && `${drawn}V${height}H0Z`);
    this.end.setAttribute('cx', short(x));
    this.end.setAttribute('cy', short(y));
  }
}

const short = (value: number): string => value.toFixed(1);

/** Leaves out what would fall on the same pixel anyway. */
function thinned(past: Past, width: number): Past {
  const step = Math.max(1, Math.floor(past.length / width));
  return step === 1 ? past : past.filter((_, i) => i % step === 0 || i === past.length - 1);
}
