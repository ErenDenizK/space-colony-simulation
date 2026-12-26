/**
 * A century as one thin line: where we are on it, and a mark for every moment that has been told.
 * It is also the way to another year. When a reading is touched, its past rises out of this line,
 * on the same years, so that a fall stands right above the moment that caused it.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { lerp } from '../../core/math.ts';
import { make, svg } from '../dom.ts';
import { OPENING, Spring, type Feel } from '../frost/spring.ts';
import { lastDayOf, type TimelineContent } from '../timeline.ts';
import type { Measure } from '../play/measures.ts';

/** Height of the past once it has risen, in pixels. */
export const RISEN = 46;
/** Free room above the highest value. */
const HEADROOM = 6;
/** One past becomes another without swinging over it, because it would show what never was. */
const MORPHING: Feel = { seconds: OPENING.seconds, damping: 1 };
/** Distance in pixels within which the pointer means a mark. */
const NEAR = 4;

export type Past = Measure['past'];

/** One line of values over the years. */
export interface Curve {
  readonly past: Past;
  /** How it went on after the shown day, as far as the visitor has seen it. */
  readonly after: Past;
  /** The same in another future. */
  readonly other: Past;
}

interface Mark {
  readonly day: number;
  readonly text: string;
}

export class Century {
  /** The past, over the line. */
  readonly chart = svg('svg', { class: 'past', 'aria-hidden': 'true' });
  readonly line: HTMLElement;
  private readonly lived = make('i', { class: 'lived' });
  private readonly knob = make('i', { class: 'knob' });
  private readonly marks = make('div', { class: 'marks' });
  private readonly area = svg('path', { class: 'area' });
  private readonly curve = svg('path', { class: 'curve' });
  private readonly after = svg('path', { class: 'after' });
  private readonly other = svg('path', { class: 'other' });
  private readonly here = svg('circle', { class: 'here', r: 2.5 });
  private width = 1;
  private day = 0;
  private lastDay = 1;
  private seen = 0;
  private told: readonly Mark[] = [];
  private shown = '';
  private name = '';
  /** What is drawn: the past, what came after it, and the other future, as shares of the height. */
  private parts: readonly Past[] = [];
  private heights: readonly (readonly number[])[] = [];
  /** Where each of these shares comes from, and how far it is on its way. */
  private from: readonly (readonly number[])[] = [];
  private readonly way = new Spring(1);
  private readonly calm: boolean;
  private pointed: Mark | null = null;

  constructor(
    calm: boolean,
    jump: (day: number) => void,
    point: (mark: Mark | null) => void,
    touch: () => void,
  ) {
    this.calm = calm;
    this.chart.append(this.area, this.after, this.other, this.curve, this.here);
    this.line = make(
      'div',
      {
        class: 'century',
        attributes: {
          role: 'slider',
          tabindex: '0',
          'aria-label': 'Year',
          'aria-valuemin': '0',
        },
      },
      make('i', { class: 'years' }),
      this.lived,
      this.marks,
      this.knob,
    );
    const dayAt = ({ clientX }: PointerEvent): number => {
      const { left } = this.line.getBoundingClientRect();
      const share = Math.max(0, Math.min(1, (clientX - left) / this.width));
      return this.markNear(share * this.width)?.day ?? share * this.lastDay;
    };
    const { line } = this;
    line.addEventListener('pointerdown', (event) => {
      line.setPointerCapture(event.pointerId);
      touch();
      jump(dayAt(event));
    });
    line.addEventListener('pointermove', (event) => {
      if (line.hasPointerCapture(event.pointerId)) jump(dayAt(event));
      const mark = this.markNear(event.clientX - line.getBoundingClientRect().left) ?? null;
      if (mark === this.pointed) return;
      this.pointed = mark;
      point(mark);
    });
    line.addEventListener('pointerleave', () => {
      if (this.pointed) point((this.pointed = null));
    });
    line.addEventListener('keydown', (event) => {
      const years = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[event.key];
      if (event.key === 'Home') jump(0);
      else if (event.key === 'End') jump(this.lastDay);
      else if (years) jump(this.day + years * DAYS_PER_YEAR);
      else return;
      touch();
      event.preventDefault();
    });
  }

  private x(day: number): number {
    return (Math.min(day, this.lastDay) / this.lastDay) * this.width;
  }

  private markNear(x: number): Mark | undefined {
    return this.told
      .filter(({ day }) => day <= this.seen)
      .map((mark) => ({ mark, away: Math.abs(this.x(mark.day) - x) }))
      .filter(({ away }) => away <= NEAR)
      .sort((a, b) => a.away - b.away)[0]?.mark;
  }

  /** The latest day that the visitor has seen. What comes after stays unknown. */
  get seenDay(): number {
    return this.seen;
  }

  /** Puts another colony, or another future, on the line. */
  show(content: TimelineContent, width: number): void {
    const { state, years, marks, other, today, seen = 0 } = content;
    this.width = width;
    this.lastDay = Math.max(
      1,
      today ??
        Math.max(years * DAYS_PER_YEAR, lastDayOf(state), other ? lastDayOf(other.state) : 0),
    );
    this.told = marks.filter(({ day }) => day > 0);
    this.seen = seen;
    this.shown = '';
    this.chart.setAttribute('viewBox', `0 0 ${width} ${RISEN}`);
    this.line.setAttribute('aria-valuemax', String(Math.floor(this.lastDay / DAYS_PER_YEAR)));
    this.marks.replaceChildren(
      ...this.told.map(({ day }) => {
        const mark = make('i');
        mark.style.left = `${Math.round(this.x(day))}px`;
        return mark;
      }),
    );
  }

  move(day: number): void {
    this.day = day;
    this.seen = Math.max(this.seen, day);
    const x = this.x(day).toFixed(1);
    this.lived.style.width = `${x}px`;
    this.knob.style.left = `${x}px`;
    this.line.setAttribute('aria-valuenow', String(Math.floor(day / DAYS_PER_YEAR)));
    this.told.forEach((mark, i) => {
      this.marks.children[i]!.classList.toggle('told', mark.day <= this.seen);
    });
  }

  /**
   * Shows the past of a reading over the line. Another reading grows out of the one before it, and
   * the first one out of the line itself.
   */
  draw(name: string, { past, after, other }: Curve): void {
    const parts = [past, after, other] as const;
    const most = Math.max(...parts.flat().map(({ value }) => value), 1e-9);
    const heights = parts.map((part) => part.map(({ value }) => Math.max(0, value) / most));
    const key = `${name} ${parts.map((part) => `${part.length} ${part.at(-1)?.day}`).join()} ${most}`;
    if (key === this.shown) return;
    this.shown = key;
    if (name !== this.name) {
      const isFirst = this.name === '';
      this.name = name;
      const before = isFirst ? [] : this.heights;
      const now = this.way.value;
      this.from = heights.map((part, i) =>
        part.length === before[i]?.length
          ? before[i].map((height, j) => lerp(this.from[i]?.[j] ?? 0, height, now))
          : part.map(() => 0),
      );
      this.way.jump(this.calm ? 1 : 0);
      this.way.aim(1, MORPHING);
    } else if (!this.way.rests && this.from.some((part, i) => part.length !== heights[i]!.length))
      this.way.jump(1);
    this.parts = parts;
    this.heights = heights;
    this.write();
  }

  /** Lets the next reading rise out of the line again. */
  clear(): void {
    this.name = '';
    this.shown = '';
  }

  /** Lets time pass. Returns whether the past still changes its form. */
  advance(seconds: number): boolean {
    if (!this.way.advance(seconds, 0.004)) return false;
    this.write();
    return true;
  }

  private write(): void {
    const { way, from, heights, parts } = this;
    const y = (part: number, i: number): number =>
      RISEN -
      0.75 -
      lerp(from[part]?.[i] ?? 0, heights[part]?.[i] ?? 0, way.value) * (RISEN - HEADROOM);
    const points = parts.map((part, k) =>
      part.map(({ day }, i) => `${this.x(day).toFixed(1)} ${y(k, i).toFixed(1)}`),
    );
    const [past = [], after = [], other = []] = points;
    const path = (line: readonly string[]): string => (line.length < 2 ? '' : `M${line.join('L')}`);
    const last = past.at(-1);
    this.curve.setAttribute('d', path(past));
    this.area.setAttribute(
      'd',
      past.length > 1 ? `${path(past)}V${RISEN}H${past[0]!.split(' ')[0]}Z` : '',
    );
    this.after.setAttribute('d', path(last ? [last, ...after] : after));
    this.other.setAttribute('d', path(other));
    this.here.style.display = last ? '' : 'none';
    if (!last) return;
    const [x, height] = last.split(' ') as [string, string];
    this.here.setAttribute('cx', x);
    this.here.setAttribute('cy', height);
  }
}
