/**
 * The century as a strip of lights: one for every person who ever lived in the colony.
 *
 * A light burns while its person lives here, and cools to an ember when they are gone. How the
 * town fares can be seen without a number: the first lights go out one by one, the later ones
 * carry on, and when a colony dies, the whole strip goes dark.
 */

import { clamp } from '../../core/math.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../../core/colony/types.ts';
import { make } from '../dom.ts';
import { lastDayOf, peopleInWords, type TimelineContent } from '../timeline.ts';
import { LightField, type LampShape, type Shine } from './light-field.ts';
import { dayOfComing, placeLights, shareOf, type Place } from './places.ts';

const LAMP: LampShape = { core: 0.95, glow: 2.6, haze: 0.1 };
const EMBER: LampShape = { core: 0.8, glow: 1, haze: 0 };
/** Colors of light, as in `lights.css`: a window, an ember, and somebody who is yet to come. */
const WINDOW: Shine = [2.3, 1.22, 0.48];
const COOLED: Shine = [0.3, 0.37, 0.52];
const TO_COME: Shine = [0.1, 0.12, 0.17];

/** Seconds for a light to come on, and to go out. A life ends more slowly than it begins. */
const LIGHTING_SECONDS = 0.5;
const COOLING_SECONDS = 1.4;
/** With more changes at once than this, somebody has jumped through time, and nothing glows on. */
const JUMP = 500;
/** Distance in pixels within which the pointer means a light, or a mark. */
const NEAR = 7;
/** Room for the sizes of the lights: before the first day, and after the last one. */
const BEFORE = 10;
const AFTER = 34;

/** The lights of one future. */
class Lights {
  readonly state: ColonyState;
  places: Place[] = [];
  axis = 0;
  /** How far each light has come on, from 0 to 1, or -1 for whoever is yet to come. */
  private readonly levels: Float32Array;
  private readonly known: Uint8Array;
  private readonly strength: Float32Array;
  /** Those who are coming on or going out just now. */
  private readonly changing = new Set<number>();

  constructor(state: ColonyState) {
    this.state = state;
    this.levels = new Float32Array(state.people.length);
    this.known = new Uint8Array(state.people.length);
    this.strength = Float32Array.from(state.people, ({ id }) => 0.6 + 0.8 * shareOf(id, 'lamp'));
  }

  private aim(id: number, day: number): number {
    const person = this.state.people[id]!;
    return dayOfComing(person) <= day && (person.end === null || person.end.day > day) ? 1 : 0;
  }

  /** What is seen of somebody: nothing, somebody to come, or somebody who has been here. */
  private knownOn(id: number, day: number, seen: number): number {
    const came = dayOfComing(this.state.people[id]!);
    return came <= day ? 2 : came <= seen ? 1 : 0;
  }

  private lay(field: LightField, id: number, sign: 1 | -1): void {
    const place = this.places[id]!;
    const level = this.levels[id]!;
    const known = this.known[id]!;
    const x = BEFORE + place.x;
    const y = this.axis + place.y;
    if (level > 0) field.add(x, y, LAMP, WINDOW, sign * level * this.strength[id]!);
    if (known > 0 && level < 1)
      field.add(x, y, EMBER, known === 2 ? COOLED : TO_COME, sign * (1 - level));
  }

  /** Draws everyone anew, as they are on a day. */
  drawAll(field: LightField, day: number, seen: number): void {
    this.changing.clear();
    for (const { id } of this.state.people) {
      this.levels[id] = this.aim(id, day);
      this.known[id] = this.knownOn(id, day, seen);
      this.lay(field, id, 1);
    }
  }

  /** Counts whose light has to change between two days. */
  changesOn(day: number): number[] {
    const changes: number[] = [];
    for (const { id } of this.state.people)
      if (this.aim(id, day) !== this.levels[id]) changes.push(id);
    return changes;
  }

  /** Lets lights begin to change, and shows who is known by now. */
  turnTo(field: LightField, changes: readonly number[], day: number, seen: number): void {
    for (const id of changes) this.changing.add(id);
    for (const { id } of this.state.people) {
      const known = this.knownOn(id, day, seen);
      if (known === this.known[id]) continue;
      this.lay(field, id, -1);
      this.known[id] = known;
      this.lay(field, id, 1);
    }
  }

  /** Lets time pass for the lights that change. */
  advance(field: LightField, day: number, seconds: number): boolean {
    for (const id of this.changing) {
      const goal = this.aim(id, day);
      const level = this.levels[id]!;
      const next =
        goal > level
          ? Math.min(1, level + seconds / LIGHTING_SECONDS)
          : Math.max(0, level - seconds / COOLING_SECONDS);
      this.lay(field, id, -1);
      this.levels[id] = next;
      this.lay(field, id, 1);
      if (next === goal) this.changing.delete(id);
    }
    return this.changing.size > 0;
  }

  /** The one whose light is nearest to a point, among those who have come until a day. */
  nearest(x: number, y: number, day: number): number | null {
    let best: number | null = null;
    let least = NEAR * NEAR;
    for (const person of this.state.people) {
      if (dayOfComing(person) > day) continue;
      const place = this.places[person.id]!;
      const away = (BEFORE + place.x - x) ** 2 + (this.axis + place.y - y) ** 2;
      if (away >= least) continue;
      best = person.id;
      least = away;
    }
    return best;
  }
}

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
  private readonly field = new LightField(
    make('canvas', { class: 'strip-lights', attributes: { 'aria-hidden': 'true' } }),
  );
  private readonly decades = make('div', { class: 'strip-decades' });
  private readonly marks = make('div', { class: 'strip-marks' });
  private readonly year = make('span', { class: 'strip-year' });
  private readonly people = make('span', { class: 'strip-people' });
  private readonly caption = make('div', { class: 'strip-now' }, this.year, this.people);
  private readonly slider: HTMLInputElement;
  private readonly events: StripEvents;
  private futures: Lights[] = [];
  private content: TimelineContent | null = null;
  private lastDay = 1;
  private seen = 0;
  private day = 0;
  private width = 0;
  private height = 0;
  private pressed = false;
  readonly calm: boolean;

  constructor(events: StripEvents, calm: boolean) {
    this.events = events;
    this.calm = calm;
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
      this.field.canvas,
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
      events.go(meant ? this.dayOf(meant) : this.dayAt(x), meant);
      event.preventDefault();
    });
    node.addEventListener('pointermove', (event) => {
      if (!this.content) return;
      const [x, y] = at(event);
      if (this.pressed) events.go(this.dayAt(x), null);
      else if (event.pointerType === 'mouse') events.look(this.meantAt(x, y), x);
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      node.addEventListener(end, () => (this.pressed = false));
    node.addEventListener('pointerleave', () => events.look(null, 0));
  }

  private get pixelsPerDay(): number {
    return (this.width - BEFORE - AFTER) / this.lastDay;
  }

  private dayAt(x: number): number {
    return clamp((x - BEFORE) / this.pixelsPerDay, 0, this.lastDay);
  }

  private dayOf(meant: Meant): number {
    if (meant.kind === 'mark') return meant.day;
    return dayOfComing(this.futures[meant.future]!.state.people[meant.person]!);
  }

  private meantAt(x: number, y: number): Meant | null {
    const limit = Math.max(this.seen, this.day);
    for (const [future, lights] of this.futures.entries()) {
      const person = lights.nearest(x, y, limit);
      if (person !== null) return { kind: 'person', person, future };
    }
    const near = (this.content?.marks ?? [])
      .filter(({ day }) => day <= limit && Math.abs(this.placeOf(day) - x) < NEAR)
      .sort((a, b) => Math.abs(this.placeOf(a.day) - x) - Math.abs(this.placeOf(b.day) - x));
    return near[0] ? { kind: 'mark', text: near[0].text, day: near[0].day } : null;
  }

  /** Where the light of somebody stands in the window. */
  placeOfLight({ person, future }: Meant & { kind: 'person' }): { x: number; y: number } {
    const box = this.node.getBoundingClientRect();
    const lights = this.futures[future]!;
    const place = lights.places[person]!;
    return { x: box.left + BEFORE + place.x, y: box.top + lights.axis + place.y };
  }

  private placeOf(day: number): number {
    return BEFORE + day * this.pixelsPerDay;
  }

  /** Shows a colony, and with it another future of the same colony, if there is one. */
  show(content: TimelineContent): void {
    const { state, years, other, today, seen = 0 } = content;
    this.content = content;
    this.seen = seen;
    this.day = 0;
    this.lastDay = Math.max(
      1,
      today ??
        Math.max(years * DAYS_PER_YEAR, lastDayOf(state), other ? lastDayOf(other.state) : 0),
    );
    const before = this.futures;
    const lightsOf = (one: ColonyState): Lights =>
      before.find((lights) => lights.state === one) ?? new Lights(one);
    this.futures = [lightsOf(state), ...(other ? [lightsOf(other.state)] : [])];
    this.node.classList.toggle('two', other !== undefined);
    this.slider.disabled = false;
    this.lay();
  }

  /** Lets only the embers of a colony stand, because its conditions have been changed. */
  showEarlier(state: ColonyState): void {
    this.content = null;
    this.slider.disabled = true;
    this.futures = [this.futures.find((one) => one.state === state) ?? new Lights(state)];
    this.day = this.seen = this.lastDay;
    this.year.textContent = 'Before the change';
    this.people.textContent = '';
    this.lay();
  }

  clear(): void {
    this.content = null;
    this.futures = [];
    this.lay();
  }

  private measure(): void {
    const { width, height } = this.field.canvas.getBoundingClientRect();
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.lay();
  }

  /** Gives every light its place, and draws all of them. */
  private lay(): void {
    const { width, height, field, futures } = this;
    if (width === 0) return;
    field.resize(width, height, Math.min(2, devicePixelRatio));
    // A finger needs no larger lights, but a narrow strip has less room for them.
    const gap = width < 700 ? 2.7 : 3.4;
    futures.forEach((lights, i) => {
      lights.axis = (height * (i + 0.5)) / futures.length;
      lights.places = placeLights(lights.state, { pixelsPerDay: this.pixelsPerDay, gap });
    });
    const place = (day: number): string => `${(this.placeOf(day) / width) * 100}%`;
    const last = this.lastDay / DAYS_PER_YEAR;
    const count = Math.floor(last / 10 + 0.001) + 1;
    this.decades.replaceChildren(
      ...Array.from({ length: count }, (_, i) => {
        const node = make('i');
        node.style.left = place(i * 10 * DAYS_PER_YEAR);
        return node;
      }),
    );
    this.marks.replaceChildren(
      ...(this.content?.marks ?? []).map(({ day }) => {
        const node = make('i');
        node.style.left = place(day);
        node.dataset['day'] = String(day);
        return node;
      }),
    );
    this.drawAll();
    this.write();
  }

  private drawAll(): void {
    this.field.clear();
    for (const lights of this.futures) lights.drawAll(this.field, this.day, this.seen);
    this.field.draw();
  }

  move(day: number): void {
    if (!this.content || this.width === 0) return;
    this.day = day;
    this.seen = Math.max(this.seen, day);
    const changes = this.futures.map((lights) => lights.changesOn(day));
    if (this.calm || changes.reduce((sum, one) => sum + one.length, 0) > JUMP) this.drawAll();
    else
      this.futures.forEach((lights, i) =>
        lights.turnTo(this.field, changes[i]!, this.day, this.seen),
      );
    this.write();
  }

  /** The shown day and its people, in words. */
  get words(): string {
    return `${this.year.textContent}, ${this.people.textContent}`;
  }

  private write(): void {
    const { content, day } = this;
    const x = this.placeOf(day);
    // The words ride below the last light, and stop at both ends.
    this.node.style.setProperty('--now', `${x}px`);
    this.node.classList.toggle('late', x > this.width * 0.7);
    for (const mark of this.marks.children)
      mark.classList.toggle('told', Number((mark as HTMLElement).dataset['day']) <= this.seen);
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
    for (const lights of this.futures) lights.advance(this.field, this.day, seconds);
    this.field.draw();
  }
}
