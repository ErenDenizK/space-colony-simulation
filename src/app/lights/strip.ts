/**
 * The century as a strip of lights: one for every person who ever lived in the colony.
 *
 * A light burns while its person lives here, and cools to an ember when they are gone. How the
 * town fares can be seen without a number: the first lights go out one by one, the later ones
 * carry on, and when a colony dies, the whole strip goes dark.
 */

import { DAYS_PER_YEAR, type ColonyState } from '../../core/colony/types.ts';
import { make } from '../dom.ts';
import { lastDayOf, peopleInWords, type TimelineContent } from '../timeline.ts';
import { Lamps } from './lamps.ts';
import { dayOfComing } from './places.ts';

/** Distance in pixels within which the pointer means a light, or a mark. */
const NEAR = 7;

/** What the pointer means: a light, with the future that it belongs to, or a told moment. */
export type Meant =
  { kind: 'person'; person: number; future: number } | { kind: 'mark'; text: string; day: number };

export interface StripEvents {
  /** Somebody goes to a day. `meant` is what stood at the place where they pressed. */
  go(day: number, meant: Meant | null): void;
  /** The pointer has come to something, or left it. */
  look(meant: Meant | null, x: number): void;
}

export class Strip {
  readonly node: HTMLElement;
  private readonly canvas = make('canvas', {
    class: 'strip-lights',
    attributes: { 'aria-hidden': 'true' },
  });
  private readonly lamps: Lamps;
  private readonly decades = make('div', { class: 'strip-decades' });
  private readonly marks = make('div', { class: 'strip-marks' });
  private readonly year = make('span', { class: 'strip-year' });
  private readonly people = make('span', { class: 'strip-people' });
  private readonly caption = make('div', { class: 'strip-now' }, this.year, this.people);
  private readonly slider: HTMLInputElement;
  private readonly events: StripEvents;
  private futures: ColonyState[] = [];
  private content: TimelineContent | null = null;
  private lastDay = 1;
  private width = 0;
  private height = 0;
  private pressed = false;

  constructor(events: StripEvents, calm: boolean) {
    this.events = events;
    this.lamps = new Lamps(this.canvas, { isCalm: calm });
    this.slider = make('input', {
      class: 'strip-slider',
      attributes: { type: 'range', min: '0', max: '1000', step: '1', 'aria-label': 'Year' },
      on: {
        input: () => events.go((Number(this.slider.value) / 1000) * this.lastDay, null),
      },
    });
    this.node = make(
      'div',
      { class: 'strip' },
      this.decades,
      this.canvas,
      this.marks,
      this.caption,
      this.slider,
    );
    this.listen();
    new ResizeObserver(() => this.measure()).observe(this.node);
  }

  private listen(): void {
    const { node, events } = this;
    const at = (event: PointerEvent): [number, number] => {
      const box = node.getBoundingClientRect();
      return [event.clientX - box.left, event.clientY - box.top];
    };
    node.addEventListener('pointerdown', (event) => {
      if (!this.content) return;
      const [x, y] = at(event);
      this.pressed = true;
      node.setPointerCapture(event.pointerId);
      this.slider.focus({ preventScroll: true });
      const meant = this.meantAt(x, y);
      events.go(meant ? this.dayOf(meant) : this.lamps.dayAt(x), meant);
      event.preventDefault();
    });
    node.addEventListener('pointermove', (event) => {
      if (!this.content) return;
      const [x, y] = at(event);
      if (this.pressed) events.go(this.lamps.dayAt(x), null);
      else if (event.pointerType === 'mouse') events.look(this.meantAt(x, y), x);
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      node.addEventListener(end, () => (this.pressed = false));
    node.addEventListener('pointerleave', () => events.look(null, 0));
  }

  private dayOf(meant: Meant): number {
    if (meant.kind === 'mark') return meant.day;
    return dayOfComing(this.futures[meant.future]!.people[meant.person]!);
  }

  private meantAt(x: number, y: number): Meant | null {
    const { lamps } = this;
    const light = lamps.nearest(x, y, NEAR);
    if (light) return { kind: 'person', ...light };
    const away = (day: number): number => Math.abs(lamps.xOf(day) - x);
    const near = (this.content?.marks ?? [])
      .filter(({ day }) => day <= lamps.seen && away(day) < NEAR)
      .sort((a, b) => away(a.day) - away(b.day));
    return near[0] ? { kind: 'mark', text: near[0].text, day: near[0].day } : null;
  }

  /** Where the light of somebody stands in the window. */
  placeOfLight(light: Meant & { kind: 'person' }): { x: number; y: number } {
    const box = this.node.getBoundingClientRect();
    const { x, y } = this.lamps.placeOf(light);
    return { x: box.left + x, y: box.top + y };
  }

  /** Shows a colony, and with it another future of the same colony, if there is one. */
  show(content: TimelineContent): void {
    const { state, years, other, today, seen = 0 } = content;
    this.content = content;
    this.lastDay = Math.max(
      1,
      today ??
        Math.max(years * DAYS_PER_YEAR, lastDayOf(state), other ? lastDayOf(other.state) : 0),
    );
    this.node.classList.toggle('two', other !== undefined);
    this.slider.disabled = false;
    this.light([state, ...(other ? [other.state] : [])], 0, seen);
  }

  /** Lets only the embers of a colony stand, because its conditions have been changed. */
  showEarlier(state: ColonyState): void {
    this.content = null;
    this.slider.disabled = true;
    this.year.textContent = 'Before the change';
    this.people.textContent = '';
    this.light([state], this.lastDay, this.lastDay);
  }

  clear(): void {
    this.content = null;
    this.light([], 0, 0);
  }

  private light(futures: ColonyState[], day: number, seen: number): void {
    const { lastDay } = this;
    this.futures = futures;
    this.lamps.show(
      futures.map(({ people }) => people),
      { lastDay, day, seen },
    );
    this.mark();
  }

  private measure(): void {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.lamps.resize(width, height);
    this.mark();
  }

  /** Puts the decades and the told moments below the lights. */
  private mark(): void {
    const { width, lamps } = this;
    if (width === 0) return;
    const at = (day: number): HTMLElement => {
      const node = make('i');
      node.style.left = `${(lamps.xOf(day) / width) * 100}%`;
      return node;
    };
    const last = this.lastDay / DAYS_PER_YEAR;
    const count = Math.floor(last / 10 + 0.001) + 1;
    this.decades.replaceChildren(
      ...Array.from({ length: count }, (_, i) => at(i * 10 * DAYS_PER_YEAR)),
    );
    this.marks.replaceChildren(
      ...(this.content?.marks ?? []).map(({ day }) => {
        const node = at(day);
        node.dataset['day'] = String(day);
        return node;
      }),
    );
    this.write();
  }

  move(day: number): void {
    if (!this.content) return;
    this.lamps.move(day);
    if (this.width > 0) this.write();
  }

  /** The shown day and its people, in words. */
  get words(): string {
    return `${this.year.textContent}, ${this.people.textContent}`;
  }

  private write(): void {
    const { content, lamps } = this;
    const { day, seen } = lamps;
    const x = lamps.xOf(day);
    // The words ride below the last light, and stop at both ends.
    this.node.style.setProperty('--now', `${x}px`);
    this.node.classList.toggle('late', x > this.width * 0.7);
    for (const mark of this.marks.children)
      mark.classList.toggle('told', Number((mark as HTMLElement).dataset['day']) <= seen);
    if (!content) return;
    this.year.textContent = `Year ${Math.floor(day / DAYS_PER_YEAR)}`;
    const now = peopleInWords(content.state, day);
    const { other } = content;
    const then = other && day > other.day ? peopleInWords(other.state, day) : null;
    this.people.textContent = then === null ? now : `${now}, or ${then}`;
    this.slider.value = String(Math.round((day / this.lastDay) * 1000));
    this.slider.setAttribute('aria-valuetext', this.words);
  }

  /** Lets lights come on and go out. Costs nothing while none does. */
  advance(seconds: number): void {
    this.lamps.advance(seconds);
  }
}
