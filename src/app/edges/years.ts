/**
 * The lower left corner: time. A century is one short line. What has been lived is bright, told
 * moments are marks on it, and what is still to come stays dark, because nobody knows it.
 *
 * While somebody points at the line, the glass rises and shows how many people lived when, and what
 * happened there. The keys and the line below stay where they are.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { clamp } from '../../core/math.ts';
import { make, svg } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import type { Pane } from '../frost/pane.ts';
import { SPEEDS } from '../play/play-face.ts';
import { lastDayOf, peopleInWords, populationOn, type TimelineContent } from '../timeline.ts';
import type { Visit } from '../visit.ts';
import { icon } from '../frost/icons.ts';
import { key, mark, say, show } from './parts.ts';
import { PastLine } from './past-line.ts';
import { EDGE, type Room } from './room.ts';

/** Size of the line, in pixels, and the room at both of its ends for the point on it. */
const WIDTH = 176;
const HEIGHT = 28;
const END = 6;
const REACH = WIDTH - 2 * END;
/** Distance to a mark, in pixels, within which the pointer means the mark. */
const NEAR = 4;
/** The glass has to rise further here than words are high, so they wait longer for it. */
const AFTER_THE_GLASS = 0.72;
const SPEED_NAMES = ['Slow', 'Fast', 'Very fast'] as const;

export class Years {
  readonly pane: Pane;
  private readonly visit: Visit;
  private readonly bar: HTMLElement;
  private readonly playKey: HTMLButtonElement;
  private readonly speeds: HTMLButtonElement[];
  private readonly year = make('b');
  private readonly slider: HTMLInputElement;
  private readonly lived = svg('rect', { class: 'lived', x: END, y: HEIGHT / 2 - 1, height: 2 });
  private readonly marks = svg('g', { class: 'marks' });
  private readonly point = svg('circle', { class: 'point', cy: HEIGHT / 2, r: 4 });
  private readonly aim = svg('rect', { class: 'aim', y: 7, width: 1, height: HEIGHT - 14 });
  private readonly rise: HTMLElement;
  /** What stands over the line comes after the glass has risen, and the told moment after that. */
  private readonly rising: Fade;
  private readonly telling: Fade;
  private readonly people = new PastLine({ width: REACH + 3, height: 32 });
  private readonly when = make('b');
  private readonly many = make('span', { class: 'quiet' });
  private readonly what = make('p', { class: 'told' });

  private content: TimelineContent | null = null;
  private lastDay = 1;
  /** The latest day that has been lived. What comes after stays unknown. */
  private seen = 0;
  /** The day that the pointer means, while it is on the line. */
  private meant: number | null = null;
  private written = '';

  constructor(room: Room, visit: Visit) {
    this.visit = visit;
    this.playKey = key({
      class: 'play',
      sign: icon('play', 16),
      name: 'Let the years pass',
      letter: 'Space',
      act: () => visit.togglePlay(),
    });
    this.playKey.append(icon('pause', 16));
    this.speeds = SPEEDS.map((_, i) =>
      key({
        class: 'speed',
        sign: angle(),
        name: SPEED_NAMES[i]!,
        letter: String(i + 1),
        act: () => this.go(i),
      }),
    );
    this.slider = make('input', {
      attributes: { type: 'range', min: '0', max: '1000', step: '1', 'aria-label': 'Year' },
    });
    const picture = svg('svg', { width: WIDTH, height: HEIGHT, 'aria-hidden': 'true' });
    picture.append(
      svg('rect', { class: 'century', x: END, y: HEIGHT / 2 - 1, width: REACH, height: 2 }),
      this.lived,
      this.marks,
      this.aim,
      this.point,
    );
    const line = make(
      'div',
      { class: 'years-line' },
      picture as unknown as HTMLElement,
      this.slider,
    );
    this.rise = make(
      'div',
      { class: 'years-rise', attributes: { 'aria-hidden': 'true' } },
      this.what,
      make(
        'div',
        {},
        make('p', {}, this.when, make('br'), this.many),
        this.people.node as unknown as HTMLElement,
      ),
    );
    this.bar = make(
      'div',
      { class: 'years' },
      this.rise,
      make(
        'div',
        { class: 'bar' },
        this.playKey,
        make('div', { class: 'speeds', attributes: { role: 'group' } }, ...this.speeds),
        make('span', { class: 'year' }, 'Year ', this.year),
        line,
      ),
    );
    this.rising = room.fade(this.rise, AFTER_THE_GLASS);
    this.telling = room.fade(this.what, AFTER_THE_GLASS);
    this.pane = room.pane('piece');
    this.pane.node.setAttribute('role', 'group');
    this.pane.node.setAttribute('aria-label', 'Time');
    this.pane.fill(this.bar);
    this.takePointer();
  }

  settle(): void {
    if (this.content) this.pane.stand(this.place);
  }

  private get place(): { left: number; top: number; x: number; y: number } {
    return { left: EDGE, top: innerHeight - EDGE, x: 0, y: 1 };
  }

  /** Lets the years pass at one of the speeds. */
  go(speed: number): void {
    const { visit } = this;
    visit.speed = SPEEDS[speed]!;
    if (!visit.playing && visit.run) visit.togglePlay();
    else this.writeSpeed();
  }

  private writeSpeed(): void {
    const { speed, playing } = this.visit;
    this.bar.classList.toggle('playing', playing);
    mark(this.playKey, 'data-tip', playing ? 'Stop the years' : 'Let the years pass');
    mark(this.playKey, 'aria-label', playing ? 'Stop the years' : 'Let the years pass');
    this.speeds.forEach((one, i) => {
      one.classList.toggle('on', SPEEDS[i]! <= speed);
      mark(one, 'aria-pressed', String(SPEEDS[i] === speed));
    });
  }

  /** Shows the years of a colony up to a day, or goes away while nobody lives here. */
  write(content: TimelineContent | null, day: number, origin: Element | null): void {
    if (content !== this.content) this.begin(content, origin);
    this.writeSpeed();
    if (!content) return;
    this.seen = Math.max(this.seen, day);
    const written = [day, this.seen, this.meant, content.other?.day].join();
    if (written === this.written) return;
    this.written = written;
    const x = this.placeOf(day);
    say(this.year, String(Math.floor(day / DAYS_PER_YEAR)));
    this.lived.setAttribute('width', Math.max(0, x - END).toFixed(1));
    this.point.setAttribute('cx', x.toFixed(1));
    this.slider.value = String(Math.round((day / this.lastDay) * 1000));
    const words = `Year ${Math.floor(day / DAYS_PER_YEAR)}, ${peopleInWords(content.state, day)}`;
    mark(this.slider, 'aria-valuetext', words);
    [...this.marks.children].forEach((node, i) => {
      node.toggleAttribute('hidden', content.marks[i]!.day > this.seen);
    });
    this.writeMeant();
  }

  private begin(content: TimelineContent | null, origin: Element | null): void {
    this.content = content;
    this.written = '';
    this.meant = null;
    if (!content) {
      this.lift(false);
      this.pane.vanish();
      return;
    }
    const { state, years, other, today, seen = 0, marks } = content;
    this.seen = seen;
    this.lastDay = Math.max(
      1,
      today ??
        Math.max(years * DAYS_PER_YEAR, lastDayOf(state), other ? lastDayOf(other.state) : 0),
    );
    this.marks.replaceChildren(
      ...marks.map(({ day }) =>
        svg('rect', { x: this.placeOf(day) - 0.75, y: HEIGHT / 2 - 3.5, width: 1.5, height: 7 }),
      ),
    );
    if (this.pane.isOpen) return;
    if (origin) {
      const { left, top, width, height } = origin.getBoundingClientRect();
      this.pane.open({ x: left + width / 2, y: top + height / 2, width, height }, this.place);
    } else this.pane.stand(this.place);
  }

  private placeOf(day: number): number {
    return END + (Math.min(day, this.lastDay) / this.lastDay) * REACH;
  }

  // -------------------------------------------------------------------------
  // Pointing at a year

  private takePointer(): void {
    const { slider, visit } = this;
    const dayAt = (clientX: number): number => {
      const { left } = slider.getBoundingClientRect();
      const x = clientX - left;
      const near = this.content?.marks.find(
        ({ day }) => day <= this.seen && Math.abs(this.placeOf(day) - x) <= NEAR,
      );
      return near?.day ?? clamp((x - END) / REACH, 0, 1) * this.lastDay;
    };
    const mean = (day: number | null): void => {
      this.meant = day;
      this.writeMeant();
      this.lift(day !== null);
    };
    let pulls = false;
    slider.addEventListener('pointerdown', (event) => {
      // The line itself says which year is meant, to the very mark. The browser would jump past it.
      event.preventDefault();
      pulls = true;
      slider.setPointerCapture(event.pointerId);
      mean(dayAt(event.clientX));
      visit.jumpTo(dayAt(event.clientX));
    });
    slider.addEventListener('pointermove', (event) => {
      const day = dayAt(event.clientX);
      if (day !== this.meant) mean(day);
      if (pulls) visit.jumpTo(day);
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      slider.addEventListener(end, () => (pulls = false));
    slider.addEventListener('pointerleave', () => mean(null));
    slider.addEventListener('blur', () => mean(null));
    slider.addEventListener('keydown', (event) => {
      const years = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
      const pages = { PageDown: -10, PageUp: 10 }[event.key];
      const way = years ?? pages;
      if (way === undefined) return;
      event.preventDefault();
      visit.jumpTo(visit.day + way * DAYS_PER_YEAR);
      mean(visit.day);
    });
  }

  /** The glass rises as far as there is something to tell, and further for a told moment. */
  private lift(isUp: boolean): void {
    if (isUp) this.rising.come();
    else this.rising.go();
    const height = isUp ? `${this.rise.offsetHeight}px` : '0px';
    if (this.bar.style.paddingTop === height) return;
    this.bar.style.paddingTop = height;
    this.pane.measure();
  }

  /** What is known of the year that the pointer means. */
  private writeMeant(): void {
    const { meant, content, seen } = this;
    this.aim.toggleAttribute('hidden', meant === null);
    if (meant === null || !content) return;
    const { state, other, marks } = content;
    this.aim.setAttribute('x', (this.placeOf(meant) - 0.5).toFixed(1));
    const past = (one: typeof state, from = 0): { day: number; value: number }[] =>
      one.history
        .filter((sample) => sample.day >= from && sample.day <= seen)
        .map((sample) => ({ day: sample.day, value: sample.population }));
    this.people.show(
      [{ day: 0, value: populationOn(state, 0) }, ...past(state)],
      other ? past(other.state, other.day) : [],
      { until: this.lastDay },
    );
    const told = marks.find(({ day }) => day === meant && day <= seen);
    say(this.when, `Year ${Math.floor(meant / DAYS_PER_YEAR)}`);
    say(this.many, meant > seen ? 'Nobody knows' : peopleInWords(state, meant));
    show(this.what, told !== undefined);
    if (told) {
      say(this.what, told.text);
      this.telling.come();
    } else this.telling.go();
  }
}

/** One of the three small angles that say how fast the years pass. */
function angle(): SVGSVGElement {
  const node = svg('svg', { width: 7, height: 10, viewBox: '0 0 7 10', 'aria-hidden': 'true' });
  node.append(svg('path', { d: 'M1.9 2.2 4.9 5 1.9 7.8' }));
  return node;
}
