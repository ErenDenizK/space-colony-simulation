/**
 * The past of one reading. It is a tiny line beside a number, and the same line grows until it is
 * large enough to touch. One point stands on it at the shown day. It runs along the line to
 * wherever somebody points, and back again. A click goes to that day.
 *
 * When another reading takes its place, the old line bends into the new one.
 */

import { clamp, lerp } from '../../core/math.ts';
import { make, svg } from '../dom.ts';
import { OPENING, Spring, type Feel } from '../frost/spring.ts';
import { Curve, heightsOf, type Shape } from './past-curve.ts';
import { rangeOf, type Past } from './past-line.ts';

/** Room for the point above the line, in pixels. */
const ROOM = 3;
/** The point follows the pointer closely, and comes back at its ease. */
const TO_POINTER: Feel = { seconds: 0.14, damping: 1 };
const BACK: Feel = { seconds: 0.4, damping: 1 };

/** Where the tiny line stands, seen from the place of the large one. */
export interface Tiny {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PlotLook {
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
  private readonly picture = svg('svg', { class: 'past' });
  private readonly drawing = svg('g', {});
  private width = 0;
  private tiny: Tiny = { x: 0, y: 0, width: 0, height: 0 };
  private shape: Shape = { wide: 1, high: 1 };
  private readonly aim = svg('rect', { class: 'past-aim', y: 0, width: 1 });
  /** Cuts off the bright line behind the point. */
  private readonly lived = svg('svg', {});
  private readonly x = new Spring(0, BACK);
  private readonly way = new Spring(1);
  private last = 1;
  private today = 0;
  private meant: number | null = null;
  private past: Past = [];
  private otherPast: Past = [];

  constructor(look: PlotLook) {
    this.look = look;
    const { height } = look;
    const { own, other, lived, aim, picture, drawing } = this;
    aim.setAttribute('height', String(height));
    lived.setAttribute('height', String(height));
    for (const path of [other.faint, other.bright]) path.classList.add('other');
    other.point.classList.add('other');
    lived.append(own.ground, own.bright, other.bright);
    const faint = svg('g', { class: 'past-rest' });
    faint.append(own.faint, other.faint);
    drawing.append(faint, aim, lived);
    picture.append(drawing, other.point, own.point);
    this.node = make(
      'div',
      { class: 'past-plot', attributes: { 'aria-hidden': 'true' } },
      picture as unknown as HTMLElement,
    );
    this.takePointer();
  }

  /** Takes another width, for the next past that it shows. */
  fit(width: number, tiny: Tiny): void {
    this.width = width;
    this.tiny = tiny;
    this.past = [];
  }

  /**
   * Is as large as a share of its way from the tiny line, at 0, to the large one, at 1. It leaves
   * its row before it grows wide, and comes back the same way, so that it never crosses the number.
   */
  grow(share: number): void {
    const { width, tiny, look } = this;
    const sideways = share * share;
    const down = 1 - (1 - share) ** 2;
    const left = lerp(tiny.x, 0, sideways);
    const top = lerp(tiny.y, 0, down);
    const wide = lerp(tiny.width / width, 1, sideways);
    const high = lerp(tiny.height / look.height, 1, share);
    this.shape = { wide, high };
    // The picture is only as large as its line, so that everybody can tell where that is.
    const { picture, drawing } = this;
    picture.style.translate = `${left.toFixed(2)}px ${top.toFixed(2)}px`;
    picture.setAttribute('width', (width * wide).toFixed(2));
    picture.setAttribute('height', (look.height * high).toFixed(2));
    drawing.setAttribute('transform', `scale(${wide.toFixed(4)} ${high.toFixed(4)})`);
    this.stand();
  }

  /** Shows a past, and its place on the shown day. `flows` bends the old line into the new one. */
  show(past: Past, other: Past, day: number, least: number, flows: boolean): void {
    this.last = Math.max(1, past.at(-1)?.day ?? 1);
    const today = this.placeOf(day);
    if (past !== this.past || other !== this.otherPast) {
      this.past = past;
      this.otherPast = other;
      const range = rangeOf([past, other], least);
      const size = { width: this.width, height: this.look.height, room: ROOM };
      const isOnItsWay = !this.way.rests;
      this.own.aim(heightsOf(past, this.last, range, size), flows, isOnItsWay);
      this.other.aim(heightsOf(other, this.last, range, size), flows, isOnItsWay);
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

  private placeOf(day: number): number {
    return clamp(day / this.last, 0, 1) * this.width;
  }

  private bend(): void {
    for (const curve of [this.own, this.other]) curve.bend(this.way.value);
  }

  private stand(): void {
    const x = this.x.value;
    this.lived.setAttribute('width', Math.max(0, x).toFixed(1));
    this.aim.setAttribute('x', (x - 0.5).toFixed(1));
    this.own.stand(x, this.shape);
    this.other.stand(x, this.shape);
  }

  private takePointer(): void {
    const { node, look } = this;
    const dayAt = ({ clientX }: MouseEvent): number => {
      const x = clientX - node.getBoundingClientRect().left;
      return clamp(x / this.width, 0, 1) * this.last;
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
