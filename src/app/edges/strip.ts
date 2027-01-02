/**
 * A century as a line, and the lights of everybody who lived in it above that line.
 *
 * It has no size of its own. `lay` says how it lies once it has come to rest, and `place` says where
 * it is now and how far the lights have come up. So the same line can lie in a small key, unfold in
 * a pane, and grow over the whole width of the picture. The lights are laid out once, for their full
 * size. On the way there, the finished picture is stretched, which costs nothing.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { clamp, lerp, smoothstep } from '../../core/math.ts';
import { make, svg } from '../dom.ts';
import { Spring } from '../frost/spring.ts';
import { Lamps, sidesOf, type Light } from '../lights/lamps.ts';
import { dayOfComing } from '../lights/places.ts';
import { endOf, lastDayOf, type TimelineContent } from '../timeline.ts';
import { mark, say } from './parts.ts';
import { HAS_FINGERS } from './room.ts';

/** Where the line lies, in pixels from the lower left corner of whatever holds the strip. */
export interface Frame {
  /** Where the first day and the last one stand. */
  readonly first: number;
  readonly last: number;
  /** Height of the line. */
  readonly line: number;
}

/**
 * The way of the line from one frame to another. It stretches to both sides at once, so the years in
 * its first third hardly move under a hand. Its beginning waits for a moment, until the line has
 * risen over the words of its own row, and on the way back it comes down last.
 */
export function between(from: Frame, to: Frame, share: number): Frame {
  return {
    first: lerp(from.first, to.first, Math.max(0, (share - WAITS) / (1 - WAITS))),
    last: lerp(from.last, to.last, share),
    line: lerp(from.line, to.line, smoothstep(0, RISES, share)),
  };
}

/** What somebody points at. A light and a told moment say by themselves which day is meant. */
export interface Meant {
  readonly day: number;
  readonly told: TimelineContent['marks'][number] | null;
  readonly light: Light | null;
}

/** Shares of the way: until the line has risen, and until its beginning moves. */
const RISES = 0.3;
const WAITS = 0.12;
/** Room between the line and the lowest light, and around the highest one, in pixels. */
const LIFT = 7;
const GLOW = 2;
/** Distance to a mark, and to a light, within which the pointer means it. */
const NEAR_A_MARK = HAS_FINGERS ? 12 : 4;
const NEAR_A_LIGHT = 6;
/** Where the name of a future begins after the last day that is known, and room for it. */
const BEFORE_NAME = 12;
const NAME = 110;
/** Height above the line up to which the pointer means the line, and nobody's light. */
const LINE_REACH = 7;
/** What the mark of an earlier end says. */
const BEFORE = 'Before the change, nobody was left from here on';
/** How far the lights around one that is pointed at step back, in pixels. */
const HUSH = 22;
/** Share of the way of the lights from which on somebody can point at them. */
const UP = 0.9;
/** Another future leaves the line here, as in the sign of the tool that asks for it. */
const FORK = 'M-1 0C4 0 3 6.5 8 6.5H14';

export class Strip {
  readonly node: HTMLElement;
  private readonly canvas = make('canvas');
  private readonly lamps: Lamps;
  /** The names of two futures, each behind its own lights. */
  private readonly names = [make('span'), make('span')] as const;
  private readonly future = svg('rect', { class: 'future', height: 2 });
  private readonly known = svg('rect', { class: 'known', height: 2 });
  private readonly lived = svg('rect', { class: 'lived', height: 2 });
  private readonly marks = svg('g', { class: 'marks' });
  /** Where the colony before a change came to its end. */
  private readonly earlier = svg('rect', { class: 'earlier', width: 1.5, height: 13 });
  private earlierEnd: number | null = null;
  private readonly fork = svg('path', { class: 'fork', d: FORK });
  private readonly point = svg('circle', { class: 'point', r: 4 });
  private readonly aim = svg('rect', { class: 'aim', width: 1 });
  private readonly one = svg('circle', { class: 'one', r: 2.8 });

  private content: TimelineContent | null = null;
  private lastDay = 1;
  /** Day on which nobody is left in any of the futures, or null while somebody is. */
  private end: number | null = null;
  private day = 0;
  private seen = 0;
  private meant: Meant | null = null;

  private frame: Frame = { first: 0, last: 1, line: 0 };
  /** Where it lies once it has come to rest, and the most that the lights may take in height. */
  private settled: Frame = { first: 0, last: 1, line: 0 };
  private most = 0;
  /** How far the lights have come up, from 0 to 1. */
  private bloom = 0;
  /** Height that the known lights take. A crowd that grows lifts itself off the line slowly. */
  private readonly crowd = new Spring(0);
  /** What the lights are laid out for. */
  private laid: { content: TimelineContent; width: number; height: number } | null = null;

  constructor(isCalm: boolean) {
    this.lamps = new Lamps(this.canvas, { isCalm });
    const picture = svg('svg', { width: 1, height: 1 });
    picture.append(
      this.future,
      this.known,
      this.lived,
      this.marks,
      this.earlier,
      this.fork,
      this.aim,
      this.point,
      this.one,
    );
    this.node = make(
      'div',
      { class: 'strip', attributes: { 'aria-hidden': 'true' } },
      this.canvas,
      picture as unknown as HTMLElement,
      ...this.names,
    );
    this.mean(null);
  }

  /** Another colony, or two futures of it with their names. */
  show(
    content: TimelineContent,
    day: number,
    seen: number,
    [first, second]: readonly [string, string] = ['', ''],
  ): void {
    const { state, years, other, today, marks, earlier } = content;
    this.earlierEnd = earlier ? endOf(earlier) : null;
    this.content = content;
    this.lastDay = Math.max(
      1,
      today ??
        Math.max(years * DAYS_PER_YEAR, lastDayOf(state), other ? lastDayOf(other.state) : 0),
    );
    const ends = [state, ...(other ? [other.state] : [])].map(endOf);
    this.end = ends.reduce((a, b) => (a === null || b === null ? null : Math.max(a, b)));
    say(this.names[0], other ? first : '');
    say(this.names[1], other ? second : '');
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

  /** Share of the line that has been seen. */
  get share(): number {
    return clamp(this.seen / this.lastDay, 0, 1);
  }

  /** Lays the lights out for where the line comes to rest, and for the most height they may take. */
  lay(settled: Frame, most: number): void {
    const { content, lamps, canvas, laid } = this;
    this.settled = settled;
    this.most = most;
    if (!content) return;
    const { before, after } = sidesOf(most);
    const width = Math.round(before + settled.last - settled.first + after);
    if (laid?.content === content && laid.width === width && laid.height === most) return;
    this.laid = { content, width, height: most };
    if (laid?.content !== content)
      lamps.show(
        [content.state, ...(content.other ? [content.other.state] : [])].map(
          ({ people }) => people,
        ),
        { lastDay: this.lastDay, day: this.day, seen: this.seen },
      );
    if (laid?.width !== width || laid.height !== most) lamps.resize(width, most);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${most}px`;
    this.crowd.jump(this.crowdHeight);
    this.draw();
  }

  /** Height of the known lights with the room under them. A young colony needs little of it. */
  get rise(): number {
    return LIFT + this.crowdHeight;
  }

  /** In whole steps, so that not every newcomer changes the glass around it. */
  private get crowdHeight(): number {
    const { most, lamps, content } = this;
    const own = 2 * Math.ceil(lamps.spread + GLOW);
    return Math.min(most, content?.other ? most / 2 + own : own);
  }

  place(frame: Frame, bloom: number): void {
    this.frame = frame;
    this.bloom = bloom;
    // Once the lights are there, they tell more than the line, and it steps back.
    this.node.style.setProperty('--bloom', bloom.toFixed(3));
    this.draw();
  }

  /** Where it lies, for another strip that takes over from this one. */
  get placed(): { frame: Frame; bloom: number } {
    return { frame: this.frame, bloom: this.bloom };
  }

  /** Lets time pass for the lights. */
  advance(seconds: number): void {
    if (this.bloom <= 0) return;
    this.lamps.advance(seconds);
    if (this.crowd.advance(seconds, 0.05)) this.draw();
  }

  // -------------------------------------------------------------------------
  // Pointing

  /**
   * What a point of the strip means, in pixels from its lower left corner. An open strip is
   * read as it comes to rest, so a hand that stands still means the same year all the while.
   */
  meaningOf(x: number, y: number, isOpen: boolean): Meant {
    const { content, seen } = this;
    const { first, last, line } = isOpen ? this.settled : this.frame;
    const awayFrom = (day: number): number =>
      isOpen ? Math.abs(this.settledX(day) - x) : Infinity;
    const isNear = (day: number): boolean => awayFrom(day) <= NEAR_A_MARK;
    const { earlierEnd } = this;
    // The colony before a change has been lived, so its end is no secret, whatever this one does.
    const before =
      earlierEnd !== null && isNear(earlierEnd) ? { day: earlierEnd, text: BEFORE } : null;
    const [nearest] = (content?.marks ?? [])
      .filter(({ day }) => day <= seen && isNear(day))
      .sort((a, b) => awayFrom(a.day) - awayFrom(b.day));
    const told = nearest ?? before;
    const light = y > line + LINE_REACH ? this.lightAt(x, y) : null;
    if (light && content) {
      const state = light.future === 1 ? content.other!.state : content.state;
      return { day: dayOfComing(state.people[light.person]!), told: null, light };
    }
    const day = told?.day ?? clamp((x - first) / (last - first), 0, 1) * this.lastDay;
    return { day, told, light: null };
  }

  private lightAt(x: number, y: number): Light | null {
    // As long as the lights are on their way, nobody could hit one.
    if (this.bloom < UP) return null;
    const { x: left, y: bottom } = this.corner;
    return this.lamps.nearest(x - left, bottom + this.most - y, NEAR_A_LIGHT);
  }

  /** Marks what somebody points at: a light by itself, and any other day with a line. */
  mean(meant: Meant | null): void {
    this.meant = meant;
    this.drawMeant();
  }

  // -------------------------------------------------------------------------
  // Drawing

  private xOf(day: number): number {
    const { first, last } = this.frame;
    return lerp(first, last, Math.min(day, this.lastDay) / this.lastDay);
  }

  private settledX(day: number): number {
    const { first, last } = this.settled;
    return lerp(first, last, Math.min(day, this.lastDay) / this.lastDay);
  }

  /** What stays empty at the lower edge of the canvas, because so few people are known yet. */
  private get empty(): number {
    return (this.most - this.crowdHeight) / 2;
  }

  /** The lower left corner of the canvas once the lights are up. */
  private get corner(): { x: number; y: number } {
    const { first, line } = this.settled;
    return { x: first - sidesOf(this.most).before, y: line + LIFT - this.empty };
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
    const fork = content.other?.day ?? Infinity;
    this.fork.toggleAttribute('hidden', fork > seen);
    if (fork <= seen)
      mark(this.fork, 'transform', `translate(${this.xOf(fork).toFixed(1)} ${(-line).toFixed(1)})`);
    const { earlierEnd } = this;
    this.earlier.toggleAttribute('hidden', earlierEnd === null);
    if (earlierEnd !== null) {
      mark(this.earlier, 'x', (this.xOf(earlierEnd) - 0.75).toFixed(1));
      mark(this.earlier, 'y', (-line - 6.5).toFixed(1));
    }
    [...this.marks.children].forEach((node, i) => {
      const told = content.marks[i]!.day;
      // Where the line parts, the fork says that something happened.
      node.toggleAttribute('hidden', told > seen || Math.abs(told - fork) < DAYS_PER_YEAR / 2);
      mark(node, 'x', (this.xOf(told) - 0.75).toFixed(1));
      mark(node, 'y', (-line - 3.5).toFixed(1));
    });
    this.drawLights();
    this.drawMeant();
  }

  private drawLights(): void {
    const { canvas, lamps, bloom, day, seen, laid, crowd } = this;
    canvas.hidden = bloom <= 0;
    if (canvas.hidden || !laid) return;
    if (seen > lamps.seen) lamps.move(seen);
    if (day !== lamps.day) lamps.move(day);
    const { crowdHeight } = this;
    crowd.aim(crowdHeight);
    const { before, after } = sidesOf(laid.height);
    const { first, last, line } = this.frame;
    const stretch = (last - first) / (laid.width - before - after);
    // The lights grow out of the line, so whatever holds them never cuts them off.
    const height = bloom * Math.min(1, crowd.value / crowdHeight);
    const left = first - before * stretch;
    const bottom = line + (LIFT - this.empty) * height;
    canvas.style.transform = `translate(${left.toFixed(1)}px, ${(-bottom).toFixed(1)}px) scale(${stretch.toFixed(4)}, ${height.toFixed(4)})`;
    canvas.style.opacity = smoothstep(0, 0.6, bloom).toFixed(3);
    if (this.content?.other) this.drawNames(bottom, height);
  }

  /** The names go before the lights of the years to come, and leave when no room is left there. */
  private drawNames(bottom: number, height: number): void {
    const x = this.xOf(this.seen) + BEFORE_NAME;
    const room = smoothstep(0, 24, this.frame.last - NAME - x) * smoothstep(0.7, 1, this.bloom);
    this.names.forEach(({ style }, i) => {
      const y = bottom + ((this.most * (1.5 - i)) / 2) * height;
      style.transform = `translate(${x.toFixed(1)}px, ${(-y).toFixed(1)}px) translate(0, -50%)`;
      style.opacity = room.toFixed(3);
    });
  }

  private drawMeant(): void {
    const { meant, canvas, lamps } = this;
    const isUp = meant !== null && this.bloom >= UP;
    const light = isUp ? meant.light : null;
    this.one.toggleAttribute('hidden', !light);
    this.aim.toggleAttribute('hidden', !isUp || light !== null);
    if (light) {
      const { x, y } = lamps.placeOf(light);
      const { x: left, y: bottom } = this.corner;
      mark(this.one, 'cx', (left + x).toFixed(1));
      mark(this.one, 'cy', (y - bottom - this.most).toFixed(1));
      canvas.style.maskImage = `radial-gradient(${HUSH}px at ${x.toFixed(1)}px ${y.toFixed(1)}px, rgb(0 0 0 / 0.3) 45%, #000)`;
      return;
    }
    if (canvas.style.maskImage) canvas.style.maskImage = '';
    if (!isUp) return;
    const height = this.rise - GLOW;
    mark(this.aim, 'x', (this.settledX(meant.day) - 0.5).toFixed(1));
    mark(this.aim, 'y', (-this.settled.line - height).toFixed(1));
    mark(this.aim, 'height', (height + 4).toFixed(1));
  }
}
