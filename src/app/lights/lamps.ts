/**
 * The lights of everybody who ever lived in a colony, on one canvas of any size.
 *
 * It needs a canvas and nothing else, so it can stand wherever a century has to be seen:
 *
 * ```ts
 * const lamps = new Lamps(canvas);
 * lamps.resize(320, 28); // whenever the canvas gets another size
 * lamps.show([state.people], { lastDay: 36_500 }); // or two futures, one above the other
 * lamps.move(9_000); // whenever the day changes
 * lamps.advance(1 / 60); // in every frame, and only this draws
 * lamps.nearest(120, 14); // { person: 211, future: 0 }
 * ```
 *
 * All distances are pixels of the page, from the upper left corner of the canvas. If the lights do
 * not fit, they stand closer together and are drawn smaller.
 */

import { clamp } from '../../core/math.ts';
import { LightField, type LampKind } from './light-field.ts';
import { dayOfComing, placeLights, shareOf, type Life, type Place } from './places.ts';

/** Somebody who lives here, and somebody who has been here, in the colors of `lights.css`. */
const WINDOW: LampKind = { core: 0.95, glow: 2.6, haze: 0.1, shine: [2.3, 1.22, 0.48] };
const EMBER: LampKind = { core: 0.8, glow: 1, haze: 0, shine: [0.38, 0.47, 0.67] };
/** Whoever is known already and yet to come is an ember with this share of its light. */
const TO_COME = 1 / 3;

/** Distance between two lights that is wished for, and the same on a narrow canvas. */
const GAP = 3.4;
const NARROW_GAP = 2.7;
const NARROW_WIDTH = 700;
/**
 * Below this distance, lamps become smaller. A core of fewer pixels of the canvas than this could
 * fall between them, so from there on, lamps burn weaker instead, or a crowd would be plain white.
 */
const FULL_SIZE_GAP = NARROW_GAP;
const LEAST_CORE = 0.7;
/** Room before the first day, for the glow of the founders, and the least and most after the last. */
const BEFORE = 9;
const LEAST_AFTER = 10;
const MOST_AFTER = 34;

/** Seconds for a light to come on, and to go out. A life ends more slowly than it begins. */
const LIGHTING_SECONDS = 0.5;
const COOLING_SECONDS = 1.4;
/** More changes than this in one colony mean a jump through time, and nothing glows on. */
const JUMP = 500;
/**
 * Work for one frame, in pixels. In the fastest years of a large town, more than a thousand lights
 * are on their way at once. Then they take turns, and each makes fewer and larger steps.
 */
const FRAME_WORK = 60_000;

/** Somebody's light, by the number of the person and the future that they belong to. */
export interface Light {
  readonly person: number;
  readonly future: number;
}

export interface Span {
  /** The day at the right end. */
  readonly lastDay: number;
  /** The day to begin with. */
  readonly day?: number;
  /** The latest day that has been seen. Whoever came until then is known, and never dark. */
  readonly seen?: number;
}

/**
 * Room on a strip before its first day and after its last one. Nobody stands before the first day,
 * so only the glow of a light needs room there. After the last one, lights stray from their day,
 * and less so in a low strip.
 */
export function sidesOf(height: number): { before: number; after: number } {
  return { before: BEFORE, after: Math.min(MOST_AFTER, LEAST_AFTER + height / 5) };
}

/** People by number, in the order of a day of theirs. */
class Order {
  private readonly people: Uint32Array;
  private readonly days: Float64Array;

  constructor(days: Float64Array) {
    this.people = Uint32Array.from(days, (_, id) => id).sort(
      (a, b) => days[a]! - days[b]! || a - b,
    );
    this.days = days.slice().sort();
  }

  /** How many there are until the end of a day. */
  private countUntil(day: number): number {
    let [low, high] = [0, this.days.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.days[middle]! <= day) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  /** Those whose day comes after one day and not after another. */
  between(after: number, until: number): Uint32Array {
    return this.people.subarray(this.countUntil(after), this.countUntil(until));
  }
}

/** The lights of one colony. */
class Colony {
  readonly places: readonly Place[];
  /** The height on the canvas on which the first people stand. */
  readonly axis: number;
  private readonly came: Float64Array;
  private readonly left: Float64Array;
  private readonly comings: Order;
  private readonly leavings: Order;
  /** How far from the axis the lights reach once the first, the first two, and so on have come. */
  private readonly spreads: Float64Array;
  /** How strongly each window burns, and all embers. */
  private readonly strength: Float32Array;
  private readonly emberStrength: number;
  /** How far each window is lit, and how far each ember glows, from 0 to 1. */
  private readonly warmth: Float64Array;
  private readonly embers: Float64Array;
  /** 1 for those who are coming on or going out just now, and how many they are. */
  private readonly isChanging: Uint8Array;
  private changing = 0;
  /** The one whose turn it is to change next. */
  private next = 0;
  /** The second in which each of them was last drawn. */
  private readonly drawnAt: Float64Array;

  constructor(people: readonly Life[], places: readonly Place[], axis: number, strength: number) {
    this.places = places;
    this.axis = axis;
    this.came = Float64Array.from(people, dayOfComing);
    this.left = Float64Array.from(people, ({ end }) => end?.day ?? Infinity);
    this.comings = new Order(this.came);
    this.leavings = new Order(this.left);
    let spread = 0;
    this.spreads = Float64Array.from(this.comings.between(-Infinity, Infinity), (id) => {
      spread = Math.max(spread, Math.abs(places[id]!.y));
      return spread;
    });
    const ownStrength = ({ id }: Life): number => strength * (0.6 + 0.8 * shareOf(id, 'lamp'));
    this.strength = Float32Array.from(people, ownStrength);
    this.emberStrength = strength;
    this.warmth = new Float64Array(people.length);
    this.embers = new Float64Array(people.length);
    this.isChanging = new Uint8Array(people.length);
    this.drawnAt = new Float64Array(people.length);
  }

  /** Brings a light nearer to what it has to look like. Tells whether it is there. */
  private approach(
    field: LightField,
    id: number,
    day: number,
    seen: number,
    passed: number,
  ): boolean {
    const hasCome = this.came[id]! <= day;
    const isHere = hasCome && this.left[id]! > day;
    const warmth = isHere ? 1 : 0;
    const ember = isHere ? 0 : hasCome ? 1 : this.came[id]! <= seen ? TO_COME : 0;
    const step = passed / (isHere ? LIGHTING_SECONDS : COOLING_SECONDS);
    const [warm, cool] = [this.warmth[id]!, this.embers[id]!];
    const nextWarm = clamp(warmth, warm - step, warm + step);
    const nextCool = clamp(ember, cool - step, cool + step);
    this.warmth[id] = nextWarm;
    this.embers[id] = nextCool;
    const { x, y } = this.places[id]!;
    const { emberStrength } = this;
    const strength = this.strength[id]!;
    field.change(0, BEFORE + x, this.axis + y, warm * strength, nextWarm * strength);
    field.change(1, BEFORE + x, this.axis + y, cool * emberStrength, nextCool * emberStrength);
    return nextWarm === warmth && nextCool === ember;
  }

  /** Draws everyone on an empty field, as they are on a day. */
  draw(field: LightField, day: number, seen: number): void {
    this.changing = 0;
    this.isChanging.fill(0);
    this.warmth.fill(0);
    this.embers.fill(0);
    for (const id of this.comings.between(-Infinity, seen))
      this.approach(field, id, day, seen, Infinity);
  }

  /** How far from the axis the lights of those reach who came until a day. */
  spreadOn(day: number): number {
    return this.spreads[this.comings.between(-Infinity, day).length - 1] ?? 0;
  }

  /** Those whose light has to change between two days. Somebody can be in both lists. */
  changesBetween(one: number, other: number): Uint32Array[] {
    const [after, until] = [Math.min(one, other), Math.max(one, other)];
    return [this.comings.between(after, until), this.leavings.between(after, until)];
  }

  /** Lets lights begin to change, in the second `now`. */
  begin(changes: readonly Uint32Array[], now: number): void {
    for (const ids of changes)
      for (const id of ids) {
        if (this.isChanging[id]) continue;
        this.isChanging[id] = 1;
        this.drawnAt[id] = now;
        this.changing += 1;
      }
  }

  /** Lets lights change until the field has enough work. Tells whether some are on their way. */
  advance(field: LightField, day: number, seen: number, now: number, mostWork: number): boolean {
    const { isChanging, drawnAt } = this;
    for (let turns = this.changing; turns > 0 && field.work < mostWork; turns -= 1) {
      let id = isChanging.indexOf(1, this.next);
      if (id < 0) id = isChanging.indexOf(1);
      this.next = id + 1;
      const passed = now - drawnAt[id]!;
      drawnAt[id] = now;
      if (!this.approach(field, id, day, seen, passed)) continue;
      isChanging[id] = 0;
      this.changing -= 1;
    }
    return this.changing > 0;
  }

  /** The nearest light among those who came until a day, and the square of its distance. */
  nearest(x: number, y: number, day: number): [person: number, away: number] {
    let [best, least] = [-1, Infinity];
    for (const id of this.comings.between(-Infinity, day)) {
      const place = this.places[id]!;
      const away = (BEFORE + place.x - x) ** 2 + (this.axis + place.y - y) ** 2;
      if (away < least) [best, least] = [id, away];
    }
    return [best, least];
  }
}

export class Lamps {
  private readonly field: LightField;
  private readonly isCalm: boolean;
  private people: readonly (readonly Life[])[] = [];
  private colonies: Colony[] = [];
  private lastDay = 1;
  private shownDay = 0;
  private seenDay = 0;
  private width = 0;
  private height = 0;
  private density = 1;
  /** How large the lamps are drawn. */
  private lampSize = 1;
  /** Whether everybody has to be drawn anew, because nothing on the canvas is true any more. */
  private isNew = false;
  private seconds = 0;

  /** With `isCalm`, lights change at once, for people who do not want to see things move. */
  constructor(canvas: HTMLCanvasElement, { isCalm = false } = {}) {
    this.field = new LightField(canvas, [WINDOW, EMBER]);
    this.isCalm = isCalm;
  }

  /** The day that is shown, and the latest one that has been seen. */
  get day(): number {
    return this.shownDay;
  }

  get seen(): number {
    return this.seenDay;
  }

  /** Gives the canvas its size, and draws at once, because a canvas with a new size is empty. */
  resize(width: number, height: number, density = Math.min(2, devicePixelRatio)): void {
    this.width = width;
    this.height = height;
    this.density = density;
    this.lay();
    this.advance(0);
  }

  /** Shows a colony, or several futures of one, each on a strip of its own. */
  show(people: readonly (readonly Life[])[], { lastDay, day = 0, seen = day }: Span): void {
    this.people = people;
    this.lastDay = Math.max(1, lastDay);
    this.shownDay = day;
    this.seenDay = Math.max(day, seen);
    this.lay();
  }

  /** Gives every light its place. */
  private lay(): void {
    const { width, height, density, people } = this;
    this.isNew = width > 0 && height > 0;
    if (!this.isNew) {
      this.colonies = [];
      return;
    }
    const { gap, places } = placeLights(people, {
      pixelsPerDay: this.pixelsPerDay,
      left: 0,
      right: width - BEFORE,
      half: height / 2 / Math.max(1, people.length),
      gap: width < NARROW_WIDTH ? NARROW_GAP : GAP,
    });
    const size = Math.min(1, gap / FULL_SIZE_GAP);
    this.lampSize = Math.min(1, Math.max(size, LEAST_CORE / EMBER.core / density));
    this.colonies = people.map((one, i) => {
      const axis = (height * (i + 0.5)) / people.length;
      return new Colony(one, places[i]!, axis, size / this.lampSize);
    });
  }

  /** Goes to another day. The lights follow with `advance`, or at once if there are too many. */
  move(day: number): void {
    const changes = this.colonies.map((colony) => colony.changesBetween(this.shownDay, day));
    this.shownDay = day;
    this.seenDay = Math.max(this.seenDay, day);
    if (changes.some(([came, left]) => came!.length + left!.length > JUMP)) this.isNew = true;
    // In a calm strip, all the time that a light needs has passed already.
    const now = this.isCalm ? -Infinity : this.seconds;
    if (!this.isNew) this.colonies.forEach((colony, i) => colony.begin(changes[i]!, now));
  }

  /**
   * Lets time pass for the lights, and draws them. It costs nothing while none of them changes.
   * Tells whether some are still on their way.
   */
  advance(seconds: number): boolean {
    const { field, colonies, shownDay, seenDay } = this;
    this.seconds += seconds;
    let isOnTheWay = false;
    if (this.isNew) {
      field.reset(this.width, this.height, this.density, this.lampSize);
      for (const colony of colonies) colony.draw(field, shownDay, seenDay);
      this.isNew = false;
    } else
      colonies.forEach((colony, i) => {
        const mostWork = (FRAME_WORK * (i + 1)) / colonies.length;
        if (colony.advance(field, shownDay, seenDay, this.seconds, mostWork)) isOnTheWay = true;
      });
    field.draw();
    return isOnTheWay;
  }

  /** The light nearest to a point, if it is not farther away than `within`. */
  nearest(x: number, y: number, within = 7): Light | null {
    let light: Light | null = null;
    let least = within * within;
    this.colonies.forEach((colony, future) => {
      const [person, away] = colony.nearest(x, y, this.seenDay);
      if (away >= least) return;
      light = { person, future };
      least = away;
    });
    return light;
  }

  /** How far from their axis the known lights reach, in pixels. It tells nothing of later ones. */
  get spread(): number {
    return Math.max(0, ...this.colonies.map((colony) => colony.spreadOn(this.seenDay)));
  }

  /** Where somebody's light stands. */
  placeOf({ person, future }: Light): Place {
    const { places, axis } = this.colonies[future]!;
    const { x, y } = places[person]!;
    return { x: BEFORE + x, y: axis + y };
  }

  private get pixelsPerDay(): number {
    const { before, after } = sidesOf(this.height);
    return Math.max(1, this.width - before - after) / this.lastDay;
  }

  /** Where a day is, and which day is at a place. */
  xOf(day: number): number {
    return BEFORE + day * this.pixelsPerDay;
  }

  dayAt(x: number): number {
    return clamp((x - BEFORE) / this.pixelsPerDay, 0, this.lastDay);
  }
}
