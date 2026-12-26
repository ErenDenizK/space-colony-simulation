/**
 * A century as a line, and the lights of everybody who lived in it above that line.
 *
 * It has no size of its own. `place` says where the first and the last day stand and how far the
 * lights have come up, so the same line can lie in a small key, unfold in a pane, and grow over the
 * whole width of the picture. The lights are laid out once, for their full size. On the way there,
 * the finished picture is stretched, which costs nothing.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { clamp, lerp, smoothstep } from '../../core/math.ts';
import { make, svg } from '../dom.ts';
import { Lamps, sidesOf, type Light } from '../lights/lamps.ts';
import { dayOfComing } from '../lights/places.ts';
import { endOf, lastDayOf, type TimelineContent } from '../timeline.ts';
import { mark } from './parts.ts';

/** Where the line lies, in pixels from the lower left corner of whatever holds the strip. */
export interface Frame {
  /** Where the first day and the last one stand. */
  readonly first: number;
  readonly last: number;
  /** Height of the line. */
  readonly line: number;
}

/** What somebody points at. A light and a told moment say by themselves which day is meant. */
export interface Meant {
  readonly day: number;
  readonly told: TimelineContent['marks'][number] | null;
  readonly light: Light | null;
}

/** Room between the line and the lights, in pixels. */
const LIFT = 5;
/** Distance to a mark, and to a light, within which the pointer means it. */
const NEAR_A_MARK = 4;
const NEAR_A_LIGHT = 6;
/** Height above the line up to which the pointer means the line, and nobody's light. */
const LINE_REACH = 8;

export class Strip {
  readonly node: HTMLElement;
  private readonly canvas = make('canvas');
  private readonly lamps: Lamps;
  private readonly future = svg('rect', { class: 'future', height: 2 });
  private readonly known = svg('rect', { class: 'known', height: 2 });
  private readonly lived = svg('rect', { class: 'lived', height: 2 });
  private readonly marks = svg('g', { class: 'marks' });
  private readonly point = svg('circle', { class: 'point', r: 4 });
  private readonly aim = svg('rect', { class: 'aim', width: 1 });
  private readonly ring = svg('circle', { class: 'ring', r: 4.5 });

  private content: TimelineContent | null = null;
  private lastDay = 1;
  /** Day on which nobody is left in any of the futures, or null while somebody is. */
  private end: number | null = null;
  private day = 0;
  private seen = 0;
  private meant: Meant | null = null;

  private frame: Frame = { first: 0, last: 1, line: 0 };
  /** How far the lights have come up, from 0 to 1. */
  private bloom = 0;
  /** The full size of the lights, and what they were laid out for. */
  private size = { width: 0, height: 0 };
  private laid: { content: TimelineContent; width: number; height: number } | null = null;

  constructor(isCalm: boolean) {
    this.lamps = new Lamps(this.canvas, { isCalm });
    const picture = svg('svg', { width: 1, height: 1 });
    picture.append(
      this.future,
      this.known,
      this.lived,
      this.marks,
      this.aim,
      this.point,
      this.ring,
    );
    this.node = make(
      'div',
      { class: 'strip', attributes: { 'aria-hidden': 'true' } },
      this.canvas,
      picture as unknown as HTMLElement,
    );
    this.mean(null);
  }

  /** Another colony, or another future of it. */
  show(content: TimelineContent, day: number, seen: number): void {
    const { state, years, other, today, marks } = content;
    this.content = content;
    this.lastDay = Math.max(
      1,
      today ??
        Math.max(years * DAYS_PER_YEAR, lastDayOf(state), other ? lastDayOf(other.state) : 0),
    );
    const ends = [state, ...(other ? [other.state] : [])].map(endOf);
    this.end = ends.reduce((a, b) => (a === null || b === null ? null : Math.max(a, b)));
    this.marks.replaceChildren(...marks.map(() => svg('rect', { width: 1.5, height: 7 })));
    this.day = day;
    this.seen = seen;
    this.mean(null);
    this.draw();
  }

  /** The latest day that has been seen. What comes after stays unknown. */
  write(day: number, seen: number): void {
    if (day === this.day && seen === this.seen) return;
    this.day = day;
    this.seen = seen;
    this.draw();
  }

  /** The size of the lights once they are all there: from the first day to the last, and upward. */
  lay(span: number, height: number): void {
    const { before, after } = sidesOf(height);
    this.size = { width: Math.round(before + span + after), height };
  }

  /** Height of the lights with the room under them. */
  get rise(): number {
    return this.size.height + LIFT;
  }

  place(frame: Frame, bloom: number): void {
    this.frame = frame;
    this.bloom = bloom;
    // Once the lights are there, they tell more than the line, and it steps back.
    this.node.style.setProperty('--bloom', clamp(bloom, 0, 1).toFixed(3));
    this.draw();
  }

  /** Where it lies, for another strip that takes over from this one. */
  get placed(): { frame: Frame; bloom: number } {
    return { frame: this.frame, bloom: this.bloom };
  }

  /** Lets time pass for the lights. */
  advance(seconds: number): void {
    if (this.bloom > 0) this.lamps.advance(seconds);
  }

  // -------------------------------------------------------------------------
  // Pointing

  /** What a point of the strip means, in pixels from its lower left corner. */
  meaningOf(x: number, y: number): Meant {
    const { content, seen, frame } = this;
    const { first, last, line } = frame;
    const told = content?.marks.find(
      ({ day }) => day <= seen && Math.abs(this.xOf(day) - x) <= NEAR_A_MARK,
    );
    const light = y > line + LINE_REACH ? this.lightAt(x, y) : null;
    if (light && content) {
      const state = light.future === 1 ? content.other!.state : content.state;
      return { day: dayOfComing(state.people[light.person]!), told: null, light };
    }
    const day = told?.day ?? clamp((x - first) / (last - first), 0, 1) * this.lastDay;
    return { day, told: told ?? null, light: null };
  }

  private lightAt(x: number, y: number): Light | null {
    // As long as the lights are on their way, nobody could hit one.
    if (this.bloom < 0.97) return null;
    return this.lamps.nearest(x - this.canvasLeft(1), this.canvasTop - y, NEAR_A_LIGHT);
  }

  /** Marks what somebody points at: a light with a ring, and any other day with a line. */
  mean(meant: Meant | null): void {
    this.meant = meant;
    this.aim.toggleAttribute('hidden', !meant || meant.light !== null);
    this.ring.toggleAttribute('hidden', !meant?.light);
    this.drawMeant();
  }

  // -------------------------------------------------------------------------
  // Drawing

  private xOf(day: number): number {
    const { first, last } = this.frame;
    return lerp(first, last, Math.min(day, this.lastDay) / this.lastDay);
  }

  private get canvasTop(): number {
    return this.frame.line + LIFT + this.size.height;
  }

  private canvasLeft(stretch: number): number {
    return this.frame.first - sidesOf(this.size.height).before * stretch;
  }

  private draw(): void {
    const { content, day, seen, end } = this;
    if (!content) return;
    const { first, last, line } = this.frame;
    const [now, known] = [this.xOf(day), this.xOf(seen)];
    const bar = (node: SVGElement, from: number, until: number): void => {
      mark(node, 'x', from.toFixed(1));
      mark(node, 'y', (-line - 1).toFixed(1));
      mark(node, 'width', Math.max(0, until - from).toFixed(1));
    };
    bar(this.lived, first, now);
    bar(this.known, first, known);
    // Once everybody is gone, no future is left, and the line ends.
    bar(this.future, known, end !== null && seen >= end ? known : last);
    mark(this.point, 'cx', now.toFixed(1));
    mark(this.point, 'cy', (-line).toFixed(1));
    [...this.marks.children].forEach((node, i) => {
      const told = content.marks[i]!.day;
      node.toggleAttribute('hidden', told > seen);
      mark(node, 'x', (this.xOf(told) - 0.75).toFixed(1));
      mark(node, 'y', (-line - 3.5).toFixed(1));
    });
    this.drawLights(content);
    this.drawMeant();
  }

  private drawLights(content: TimelineContent): void {
    const { canvas, lamps, bloom, day, seen, lastDay } = this;
    const { width, height } = this.size;
    canvas.hidden = bloom <= 0;
    if (canvas.hidden || width === 0) return;
    const { laid } = this;
    if (laid?.content !== content || laid.width !== width || laid.height !== height) {
      this.laid = { content, width, height };
      const futures = [content.state, ...(content.other ? [content.other.state] : [])];
      if (laid?.content !== content)
        lamps.show(
          futures.map(({ people }) => people),
          { lastDay, day, seen },
        );
      if (laid?.width !== width || laid.height !== height) lamps.resize(width, height);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    if (seen > lamps.seen) lamps.move(seen);
    if (day !== lamps.day) lamps.move(day);
    const { before, after } = sidesOf(height);
    const { first, last, line } = this.frame;
    const stretch = (last - first) / (width - before - after);
    const { style } = canvas;
    const left = this.canvasLeft(stretch).toFixed(1);
    style.transform = `translate(${left}px, ${(-line - LIFT * bloom).toFixed(1)}px) scale(${stretch.toFixed(4)}, ${lerp(0.12, 1, bloom).toFixed(4)})`;
    style.opacity = smoothstep(0.08, 0.8, bloom).toFixed(3);
  }

  private drawMeant(): void {
    const { meant, frame } = this;
    if (!meant) return;
    if (meant.light) {
      const { x, y } = this.lamps.placeOf(meant.light);
      mark(this.ring, 'cx', (this.canvasLeft(1) + x).toFixed(1));
      mark(this.ring, 'cy', (y - this.canvasTop).toFixed(1));
      return;
    }
    const height = 4 + this.rise * Math.max(0, this.bloom);
    mark(this.aim, 'x', (this.xOf(meant.day) - 0.5).toFixed(1));
    mark(this.aim, 'y', (-frame.line - height).toFixed(1));
    mark(this.aim, 'height', (height + 4).toFixed(1));
  }
}
