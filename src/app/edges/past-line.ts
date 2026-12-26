/** The past of a value as a small line, with a soft ground under it and a point where it ends. */

import { svg } from '../dom.ts';

/** Room above the line and at its end, so that the point is never cut, in pixels. */
const ROOM = 3;

export interface PastLook {
  readonly width: number;
  readonly height: number;
  /** Day at the right end. Without it, the line ends with its last value. */
  readonly until?: number;
  /** The value at the upper edge. Without it, the highest one of the past. */
  readonly most?: number;
}

export type Past = readonly { readonly day: number; readonly value: number }[];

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
    this.node.setAttribute('aria-hidden', 'true');
    this.node.append(this.ground, this.line, this.other, this.end);
  }

  /** Draws the past of a value, and beside it the same value in another future. */
  show(past: Past, other: Past = [], look: Pick<PastLook, 'until' | 'most'> = this.look): void {
    const { width, height } = this.look;
    const last = Math.max(1, look.until ?? past.at(-1)?.day ?? 1);
    const most = Math.max(1e-6, look.most ?? highest(past, other));
    const point = ({ day, value }: Past[number]): [number, number] => [
      (Math.min(day, last) / last) * (width - ROOM),
      height - 1 - (value / most) * (height - 1 - ROOM),
    ];
    const path = (values: Past): string =>
      thinned(values, width)
        .map((one, i) => `${i === 0 ? 'M' : 'L'}${point(one).map(short).join(' ')}`)
        .join('');
    const drawn = path(past);
    const otherDrawn = path(other);
    if (drawn + otherDrawn === this.drawn) return;
    this.drawn = drawn + otherDrawn;
    this.line.setAttribute('d', drawn);
    this.other.setAttribute('d', otherDrawn);
    const [x, y] = point(past.at(-1) ?? { day: 0, value: 0 });
    this.ground.setAttribute('d', drawn && `${drawn}V${height}H0Z`);
    this.end.setAttribute('cx', short(x));
    this.end.setAttribute('cy', short(y));
  }
}

const short = (value: number): string => value.toFixed(1);

const highest = (...pasts: Past[]): number =>
  Math.max(0, ...pasts.flatMap((past) => past.map(({ value }) => value)));

/** Leaves out what would fall on the same pixel anyway. */
function thinned(past: Past, width: number): Past {
  const step = Math.max(1, Math.floor(past.length / width));
  return step === 1 ? past : past.filter((_, i) => i % step === 0 || i === past.length - 1);
}
