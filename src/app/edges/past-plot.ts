/**
 * The past of one reading, large enough to touch. One point stands on it at the shown day. It runs
 * along the line to wherever somebody points, and back again. A click goes to that day.
 *
 * When another reading takes its place, the old line bends into the new one.
 */

import { clamp } from '../../core/math.ts';
import { make, svg } from '../dom.ts';
import { OPENING, Spring, type Feel } from '../frost/spring.ts';
import { rangeOf, valueAt, type Past } from './past-line.ts';

/** Room for the point at both ends of the line, in pixels. */
const END = 3;
/** The point follows the pointer closely, and comes back at its ease. */
const TO_POINTER: Feel = { seconds: 0.14, damping: 1 };
const BACK: Feel = { seconds: 0.4, damping: 1 };

/** A line as one height for each pixel of its width, so that it can bend into any other. */
class Curve {
  readonly faint = svg('path', { class: 'past-line' });
  readonly bright = svg('path', { class: 'past-line' });
  readonly ground = svg('path', { class: 'past-ground' });
  readonly point = svg('circle', { class: 'past-end', r: 2.4 });
  private from: number[] = [];
  private to: number[] = [];
  private now: number[] = [];

  /** Where it goes from here. `flows` bends it there. A line on its way goes on from where it is. */
  aim(heights: number[], flows: boolean, isOnItsWay: boolean): void {
    if (flows && this.now.length > 0) this.from = this.now;
    else if (!isOnItsWay || this.from.length === 0) this.from = heights;
    this.to = heights;
  }

  bend(way: number, left: number, bottom: number): void {
    this.now = this.to.map((goal, i) => this.from[i]! + (goal - this.from[i]!) * way);
    const path = this.now
      .map((y, i) => `${i === 0 ? 'M' : 'L'}${left + i} ${y.toFixed(1)}`)
      .join('');
    this.faint.setAttribute('d', path);
    this.bright.setAttribute('d', path);
    this.ground.setAttribute('d', path && `${path}V${bottom}H${left}Z`);
  }

  /** Puts its point at a place of its width. */
  stand(x: number, left: number): void {
    const y = this.now[clamp(Math.round(x - left), 0, this.now.length - 1)];
    this.point.toggleAttribute('hidden', y === undefined);
    if (y === undefined) return;
    this.point.setAttribute('cx', x.toFixed(1));
    this.point.setAttribute('cy', y.toFixed(1));
  }
}

export interface PlotLook {
  readonly width: number;
  readonly height: number;
  /** Somebody points at a day, or at none any more. */
  readonly mean: (day: number | null) => void;
  readonly goTo: (day: number) => void;
}

export class PastPlot {
  readonly node: HTMLElement;
  private readonly look: PlotLook;
  private readonly own = new Curve();
  private readonly other = new Curve();
  private readonly aim = svg('rect', { class: 'past-aim', y: 0, width: 1 });
  /** Cuts off the bright line behind the point. */
  private readonly lived = svg('svg', {});
  private readonly x = new Spring(END, BACK);
  private readonly way = new Spring(1);
  private last = 1;
  private today = END;
  private meant: number | null = null;
  private past: Past = [];
  private otherPast: Past = [];

  constructor(look: PlotLook) {
    this.look = look;
    const { width, height } = look;
    const { own, other, lived, aim } = this;
    aim.setAttribute('height', String(height));
    lived.setAttribute('height', String(height));
    for (const path of [other.faint, other.bright]) path.classList.add('other');
    other.point.classList.add('other');
    lived.append(own.ground, own.bright, other.bright);
    const faint = svg('g', { class: 'past-rest' });
    faint.append(own.faint, other.faint);
    const picture = svg('svg', { class: 'past', width, height, viewBox: `0 0 ${width} ${height}` });
    picture.append(faint, aim, lived, other.point, own.point);
    this.node = make(
      'div',
      { class: 'past-plot', attributes: { 'aria-hidden': 'true' } },
      picture as unknown as HTMLElement,
    );
    this.takePointer();
  }

  /** Shows a past, and its place on the shown day. `flows` bends the old line into the new one. */
  show(past: Past, other: Past, day: number, least: number, flows: boolean): void {
    this.last = Math.max(1, past.at(-1)?.day ?? 1);
    const today = this.placeOf(day);
    if (past !== this.past || other !== this.otherPast) {
      this.past = past;
      this.otherPast = other;
      const range = rangeOf([past, other], least);
      this.own.aim(this.heightsOf(past, range), flows, !this.way.rests);
      this.other.aim(this.heightsOf(other, range), flows, !this.way.rests);
      if (flows) this.way.jump(0);
      this.way.aim(1, OPENING);
      this.bend();
    }
    if (today !== this.today || !flows) {
      this.today = today;
      if (this.meant === null) this.x.aim(today, BACK);
      if (!flows && this.meant === null) this.x.jump(today);
      this.stand();
    }
  }

  advance(seconds: number): void {
    const bends = this.way.advance(seconds, 0.002);
    if (bends) this.bend();
    if (this.x.advance(seconds, 0.05) || bends) this.stand();
  }

  private get reach(): number {
    return this.look.width - 2 * END;
  }

  private placeOf(day: number): number {
    return END + clamp(day / this.last, 0, 1) * this.reach;
  }

  private heightsOf(past: Past, [low, high]: readonly [number, number]): number[] {
    if (past.length < 2) return [];
    const { height } = this.look;
    return Array.from({ length: this.reach + 1 }, (_, i) => {
      const share = (valueAt(past, (i / this.reach) * this.last) - low) / (high - low);
      return height - 1 - share * (height - 1 - END);
    });
  }

  private bend(): void {
    for (const curve of [this.own, this.other]) curve.bend(this.way.value, END, this.look.height);
  }

  private stand(): void {
    const x = this.x.value;
    this.lived.setAttribute('width', Math.max(0, x).toFixed(1));
    this.aim.setAttribute('x', (x - 0.5).toFixed(1));
    this.own.stand(x, END);
    this.other.stand(x, END);
  }

  private takePointer(): void {
    const { node, look } = this;
    const dayAt = ({ clientX }: MouseEvent): number => {
      const x = clientX - node.getBoundingClientRect().left;
      return clamp((x - END) / this.reach, 0, 1) * this.last;
    };
    node.addEventListener('pointermove', (event) => {
      this.meant = dayAt(event);
      node.classList.add('meant');
      this.x.aim(this.placeOf(this.meant), TO_POINTER);
      look.mean(this.meant);
    });
    node.addEventListener('pointerleave', () => {
      this.meant = null;
      node.classList.remove('meant');
      this.x.aim(this.today, BACK);
      look.mean(null);
    });
    node.addEventListener('click', (event) => look.goTo(dayAt(event)));
  }
}
