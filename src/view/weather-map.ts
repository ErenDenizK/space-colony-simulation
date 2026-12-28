/**
 * The weather of a planet in every size: one large map around it that the graphics card draws anew all
 * the time, a strip in each picture, so that the weather goes on while somebody looks.
 *
 * The map goes along with the wind. To move all clouds, a picture only turns it, and that costs nothing.
 * What changes for someone who goes along is slow: lows wind up and fade, and belts slide past each
 * other. So the map holds two moments side by side. One is shown while the card draws the next one, and
 * then the picture goes over to that. See `docs/decisions/0084-one-weather.md`.
 */

import {
  DataTexture,
  DataUtils,
  FloatType,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RawShaderMaterial,
  RedFormat,
  RGBAFormat,
  RepeatWrapping,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
} from 'three';
import { clamp, lerp, smoothstep, TAU } from '../core/math.ts';
import { courseOn, type Course, type KnownStorm } from '../core/planet/weather-course.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import type { CloudMap } from './clouds.ts';
import { SCREEN_VERTEX } from './shaders/passes.ts';
import {
  MOST_STORMS,
  MOST_STORM_LOWS,
  MOST_WINDINGS,
  WEATHER_FIELD_FRAGMENT,
} from './shaders/weather-field.ts';
import { WEATHER_MAP_FRAGMENT } from './shaders/weather-map.ts';
import type { Vector } from './terrain.ts';
import { around, WeatherField } from './weather-field.ts';
import { deckOf, meltedRank, rankOf } from './weather-ranks.ts';

/** The map is drawn in so many strips, so that a slow card never works on one task for long. */
export const STRIPS = 32;
/** The large weather is worked out in a small map first, in so many. */
const FIELD = { width: 1024, height: 512, strips: 4 };
const ALL_STRIPS = FIELD.strips + STRIPS;
/** Seconds in which a moment is drawn while another one is shown, and strips in a picture at most. */
const DRAWN_SECONDS = 0.8;
const MOST_STRIPS = 4;

/**
 * How far ahead of the clock the next moment lies. While days pass slowly, the picture reaches it as the
 * clock does. `seconds` is the usual way there. Within `days`, weather changes so little that nobody
 * sees two pictures in one. `least` days are worth a new map at all.
 */
const AHEAD = { seconds: 24, soonest: 1.6, days: 0.1, least: 0.004 };
/** Seconds in which the picture goes over to weather that does not follow from the one before. */
const MELTS_SECONDS = 1.5;
/**
 * A clock that leaps by so many days does not pass them. Nor does that of a page that has slept: it goes
 * on by `slept` days and more at once, and by so many `times` what its pace allows.
 */
const LEAPS = { days: 0.2, slept: 0.02, times: 10 };
/**
 * Radians by which the weather goes around the planet in a second at most. In years that race by, it
 * would spin. There, the picture keeps to this speed and melts from one weather into a later one.
 */
const MOST_TURN = 0.03;
/** While years race by, the clock comes in steps. Its pace is the mean over so many seconds. */
const PACE_SECONDS = 0.6;

/**
 * How much of the weather of one moment is still in another one, as measured on nine planets: nothing
 * after so many days, or so many radians away. Where the star never moves, a part of it always stays.
 */
const ALIKE = { days: 3.2, radians: 0.4, locked: 0.45 };

/** What the clock does: it stands, it goes on as fast as weather can follow, or days race by. */
export type Runs = 'stands' | 'lives' | 'races';

/** What the weather follows from. */
export interface WeatherMoment {
  /** Day of the colony, with its fraction. */
  day: number;
  /** Seconds since the last picture. */
  seconds: number;
  runs: Runs;
  /** The luck of the colony. Another one has other weather. */
  seed: number;
  /** What the record says about storms by a day. */
  stormsOn: (day: number) => readonly KnownStorm[];
}

/** One moment of the weather, in one half of the map. */
interface Held {
  half: 0 | 1;
  day: number;
  /** How far the map has been turned beside the place to which the wind would have brought it. */
  offset: number;
  field: WeatherField;
  seed: number;
  /** What else it follows from than the day, see `causesOn`. */
  causes: string;
  /** How many strips are drawn. */
  drawn: number;
}

/** Draws with a material, in one half of a target only if it says which. */
export type Drawing = (
  material: RawShaderMaterial,
  target: WebGLRenderTarget,
  half?: 0 | 1,
) => void;

const wrapped = (angle: number): number => angle - TAU * Math.round(angle / TAU);

export class WeatherMap {
  readonly materials: readonly [RawShaderMaterial, RawShaderMaterial];
  /** Share of the second half of the map in the picture, from 0 to 1, and how far the map is turned. */
  share = 0;
  turn = 0;
  /** How little both halves have to do with each other, in eighths. See `meltedRank`. */
  apart = 0;
  private clouds: CloudMap | null = null;
  private facts: PlanetFacts | null = null;
  private moment: WeatherMoment = {
    ...{ day: 0, seconds: 0, runs: 'stands', seed: 0 },
    stormsOn: () => [],
  };
  private shown: Held | null = null;
  private coming: Held | null = null;
  /** How far the picture has gone over to the moment that comes, and in how many seconds it does. */
  private gone = 0;
  private melts = MELTS_SECONDS;
  private isMelting = false;
  /** Days that pass in a second, and the seconds since the clock last went on. */
  private pace = 0;
  private waited = 0;
  private target: WebGLRenderTarget | null = null;
  private field: WebGLRenderTarget | null = null;
  private even: DataTexture | null = null;
  private ranks: DataTexture | null = null;
  /** For a clear sky, which nobody asks for its weather. */
  private readonly clear = new DataTexture(new Uint8Array(1), 1, 1, RedFormat);
  private readonly width: number;

  constructor(noise: IUniform, width: number) {
    this.width = width;
    this.clear.needsUpdate = true;
    const offset = { value: 0 };
    const edge = { value: 0 };
    const shifts = { value: [new Vector3(), new Vector3()] };
    const material = (
      fragmentShader: string,
      uniforms: Record<string, IUniform>,
    ): RawShaderMaterial =>
      new RawShaderMaterial({
        ...{ glslVersion: GLSL3, vertexShader: SCREEN_VERTEX, fragmentShader, uniforms },
        ...{ depthTest: false, depthWrite: false },
      });
    const many = <T>(length: number, one: () => T): T[] => Array.from({ length }, one);
    this.materials = [
      material(WEATHER_FIELD_FRAGMENT, {
        uOffset: offset,
        uEdge: edge,
        uShifts: shifts,
        uLocked: { value: 0 },
        uBelted: { value: 0 },
        uStretch: { value: 1 },
        uBelts: { value: new Vector2() },
        uLayers: { value: new Vector4() },
        uCount: { value: 0 },
        uWindings: { value: many(MOST_WINDINGS, () => new Vector4()) },
        uTwists: { value: many(MOST_WINDINGS, () => new Vector3()) },
        uRanks: { value: null },
        uRankAt: { value: new Vector2() },
        uTown: { value: many(3, () => new Vector3()) },
        uStorms: { value: 0 },
        uFront: { value: many(MOST_STORMS, () => new Vector4()) },
        uCourse: { value: many(MOST_STORMS, () => new Vector4()) },
        uStormCount: { value: 0 },
        uStormLows: { value: many(MOST_STORM_LOWS, () => new Vector3()) },
      }),
      material(WEATHER_MAP_FRAGMENT, {
        uOffset: offset,
        uEdge: edge,
        uShifts: shifts,
        uFirst: { value: null },
        uSecond: { value: null },
        uWeights: { value: new Vector2() },
        uNoise: noise,
        uRadius: { value: 1 },
        uEven: { value: null },
        uDeck: { value: 0 },
      }),
    ];
  }

  /** What the shaders read as `uCloudMap`. */
  get texture(): Texture {
    return this.target?.texture ?? this.clear;
  }

  /** Whether there is any weather to show. */
  get isDrawn(): boolean {
    return !this.clouds || (this.shown !== null && this.shown.drawn >= ALL_STRIPS);
  }

  /**
   * Whether somebody has to draw the next picture for the weather alone. What only goes on with the clock
   * can wait until the page moves its clock, so from space the page still rests between two moments.
   */
  get isChanging(): boolean {
    if (!this.clouds || this.isHeld) return false;
    return this.isDrawing || this.isMelting || (this.coming !== null && this.pace === 0);
  }

  /** Radians by which the wind turns the map in a second, at the pace of the clock. */
  get speed(): number {
    return this.clouds ? Math.min(Math.abs(this.drift * this.pace), MOST_TURN) : 0;
  }

  /** Begins with another planet, or with a clear sky. */
  setWorld(clouds: CloudMap | null, facts: PlanetFacts | null, radius: number): void {
    for (const one of [this.even, this.ranks, this.target, this.field]) one?.dispose();
    this.even = this.ranks = this.target = this.field = null;
    this.shown = this.coming = null;
    this.isMelting = false;
    this.clouds = clouds;
    this.facts = facts;
    this.pace = this.waited = 0;
    this.share = this.turn = 0;
    if (!clouds) return;
    const { kind, ranks, even } = clouds;
    this.even = evenTexture(even);
    this.ranks = new DataTexture(ranks.normals, ranks.normals.length, 1, RedFormat, FloatType);
    this.ranks.needsUpdate = true;
    this.target = this.largeTarget();
    this.field = fieldTarget();
    const [{ uniforms: small }, { uniforms: large }] = this.materials;
    small.uRanks!.value = this.ranks;
    (small.uRankAt!.value as Vector2).set(ranks.lowest, ranks.step);
    small.uLocked!.value = kind.parameters.tidallyLocked ? 1 : 0;
    large.uFirst!.value = this.field.textures[0];
    large.uSecond!.value = this.field.textures[1];
    large.uEven!.value = this.even;
    large.uRadius!.value = radius;
  }

  /** The graphics card has lost it. */
  forget(): void {
    if (this.coming && this.gone > 0.5) this.shown = this.coming;
    this.coming = null;
    this.isMelting = false;
    if (!this.shown) return;
    this.shown.drawn = 0;
    this.share = this.shown.half;
  }

  /** Shows the weather of a day at once, for a tool that draws single pictures. */
  leap(moment: WeatherMoment): void {
    this.moment = moment;
    if (!this.clouds) return;
    const { shown } = this;
    this.coming = null;
    this.isMelting = false;
    this.turn = this.blownBy(moment.day);
    if (!shown || shown.offset !== 0 || !this.fits(shown, moment.day))
      this.shown = this.hold(moment.day, 0, shown?.half ?? 0);
    this.share = this.shown!.half;
  }

  /** Lets the weather go on with the clock. Nothing leaps, whatever the clock does. */
  follow(moment: WeatherMoment): void {
    const before = this.moment;
    // A picture that only makes the last one finer shows the same moment.
    if (this.shown && moment.seconds <= 0) return;
    this.moment = moment;
    if (!this.clouds) return;
    if (!this.shown) {
      this.leap(moment);
      return;
    }
    const { day, seconds } = moment;
    const passed = day - before.day;
    const usual =
      this.pace > 0 ? Math.max(LEAPS.times * this.pace * seconds, LEAPS.slept) : Infinity;
    const leaps = moment.seed !== before.seed || passed < 0 || passed > Math.min(LEAPS.days, usual);
    this.measure(moment, passed, leaps);
    const most = MOST_TURN * seconds;
    if (moment.runs === 'lives' && !leaps) this.turn += clamp(-this.drift * passed, -most, most);
    else this.turn += clamp(-this.drift * this.pace * seconds, -most, most);
    this.turn = wrapped(this.turn);
    this.goOver(seconds);
    this.lookAhead();
    const { shown, coming } = this;
    const gone = this.isMelting ? smoothstep(0, 1, this.gone) : this.gone;
    this.share = coming ? lerp(shown.half, coming.half, gone) : shown.half;
    this.apart = coming ? Math.round(8 * (1 - this.likeness(shown, coming))) : 0;
  }

  /** Draws the next strips, or all that are left. */
  draw(draw: Drawing, strips = ALL_STRIPS): void {
    const { shown } = this;
    const held = shown && shown.drawn < ALL_STRIPS ? shown : this.coming;
    if (!held || held.drawn >= ALL_STRIPS) return;
    this.tell(held);
    for (let i = 0; i < strips && held.drawn < ALL_STRIPS; i += 1) this.drawStrip(held, draw);
  }

  /**
   * Draws one strip into the half of the map that nobody sees yet, for the card to learn it. Cards of Apple
   * build a program once more for other channels of an image, and the page would stop for that when the
   * first moment that comes is drawn.
   */
  rehearse(draw: Drawing): void {
    const { shown, coming } = this;
    if (!shown || coming || !this.isDrawn) return;
    this.drawStrip({ ...shown, half: shown.half === 0 ? 1 : 0, drawn: FIELD.strips }, draw);
  }

  /** Whether strips are left that `draw` would draw. */
  get isDrawing(): boolean {
    return [this.shown, this.coming].some((held) => held !== null && held.drawn < ALL_STRIPS);
  }

  /** So many strips keep up with pictures that take so long. */
  get stripsNow(): number {
    return clamp(Math.round((ALL_STRIPS * this.moment.seconds) / DRAWN_SECONDS), 1, MOST_STRIPS);
  }

  /** Rank of the weather that the picture shows in a direction from the middle of the planet. */
  rankAt(direction: Vector): number {
    const { shown, coming, gone } = this;
    if (!shown) return 0;
    const of = ({ field, offset }: Held): number =>
      rankOf(field.normalAt(around(direction, this.turn - offset)));
    if (!coming || gone <= 0) return of(shown);
    const share = this.isMelting ? smoothstep(0, 1, gone) : gone;
    return meltedRank(of(shown), of(coming), share, this.apart);
  }

  private get drift(): number {
    return this.clouds!.kind.winds.drift;
  }

  /** How far the wind has turned the map by a day. */
  private blownBy(day: number): number {
    return wrapped(-this.drift * day);
  }

  /** While the clock stands just before the moment that comes, the picture stands between two of them. */
  private get isHeld(): boolean {
    const { shown, coming, pace } = this;
    return (
      pace === 0 &&
      shown !== null &&
      coming !== null &&
      coming.drawn >= ALL_STRIPS &&
      !this.isMelting &&
      this.isNext(shown, coming) &&
      shown.day <= this.moment.day &&
      coming.day >= this.moment.day
    );
  }

  /** Finds out how many days pass in a second. */
  private measure({ runs, seconds }: WeatherMoment, passed: number, leaps: boolean): void {
    this.waited += seconds;
    if (runs === 'stands' || (runs === 'lives' && leaps)) this.pace = 0;
    else if (passed !== 0 && this.waited > 0) {
      const now = Math.max(passed, 0) / this.waited;
      const share = this.pace === 0 ? 1 : 1 - Math.exp(-this.waited / PACE_SECONDS);
      this.pace = lerp(this.pace, now, share);
    } else if (this.waited > PACE_SECONDS && runs === 'races') this.pace = 0;
    if (passed !== 0 || runs === 'stands') this.waited = 0;
  }

  /** Brings the picture on its way to the moment that comes. */
  private goOver(seconds: number): void {
    const { coming } = this;
    if (!coming || coming.drawn < ALL_STRIPS || this.isHeld) return;
    if (this.gone === 0) {
      const { shown, moment, pace } = this;
      const until = pace > 0 ? (coming.day - moment.day) / pace : 0;
      this.isMelting = !this.isNext(shown!, coming) || until < AHEAD.soonest / 4;
      this.melts = this.isMelting ? MELTS_SECONDS : until;
    } else if (this.pace === 0 && !this.isMelting) {
      // The clock leapt while the picture was between two moments.
      this.melts = Math.min(this.melts, MELTS_SECONDS);
    }
    this.gone += seconds / this.melts;
    if (this.gone < 1) return;
    this.shown = coming;
    this.coming = null;
    this.gone = 0;
    this.isMelting = false;
  }

  /** Asks for the next moment once there is room for it. */
  private lookAhead(): void {
    const { shown, coming, moment, pace } = this;
    let day = moment.day;
    let seconds = 0;
    if (pace > 0) {
      const usual = clamp(AHEAD.days / pace, AHEAD.soonest, AHEAD.seconds);
      seconds = Math.max(usual, AHEAD.least / pace);
      day += pace * seconds;
    }
    if (coming) {
      // What nobody has seen yet can still become another day.
      const isLate =
        pace > 0 ? coming.day < moment.day || !this.isTrue(coming) : !this.fits(coming, day);
      if (this.gone > 0 || this.isHeld || !isLate || coming.drawn >= ALL_STRIPS) return;
      if (pace === 0 && this.isNext(shown!, coming) && coming.day >= day) return;
    } else if (pace === 0 && this.fits(shown!, day)) return;
    // By then the map has turned on, and what is over the town has to be what the day says.
    const step = -this.drift * pace * seconds;
    const most = MOST_TURN * seconds;
    let offset = wrapped(this.turn + clamp(step, -most, most) - this.blownBy(day));
    if (Math.abs(wrapped(offset - shown!.offset)) < 1e-4) offset = shown!.offset;
    this.coming = this.hold(day, offset, shown!.half === 0 ? 1 : 0);
    this.gone = 0;
    this.isMelting = false;
  }

  private hold(day: number, offset: number, half: 0 | 1): Held {
    const { clouds, moment } = this;
    const { kind, ranks } = clouds!;
    const own = { ...kind, key: [...kind.key, moment.seed] };
    const field = new WeatherField(own, day, this.coursesOn(day), ranks);
    return { half, day, offset, field, seed: moment.seed, causes: this.causesOn(day), drawn: 0 };
  }

  /** The storms of the record on a day, as weather that has a place. */
  coursesOn(day: number): readonly Course[] {
    if (!this.clouds) return [];
    const { kind } = this.clouds;
    const { seed, stormsOn } = this.moment;
    const { parameters, winds } = kind;
    const key = [...kind.key, seed];
    return stormsOn(day).flatMap(
      (storm) => courseOn(key, parameters, this.facts!, winds, storm, day) ?? [],
    );
  }

  private causesOn(day: number): string {
    const { seed, stormsOn } = this.moment;
    return JSON.stringify([seed, stormsOn(day)]);
  }

  private fits(held: Held, day: number): boolean {
    return Math.abs(held.day - day) < 1e-5 && held.causes === this.causesOn(day);
  }

  /** Whether it is still the weather of its day. Another luck or another record makes it old. */
  private isTrue(held: Held): boolean {
    return held.causes === this.causesOn(held.day);
  }

  /** How much two moments have in common, from 0 to 1. */
  private likeness(a: Held, b: Held): number {
    const days = 1 - smoothstep(0, ALIKE.days, Math.abs(a.day - b.day));
    const place = 1 - smoothstep(0, ALIKE.radians, Math.abs(wrapped(a.offset - b.offset)));
    const least = this.clouds!.kind.parameters.tidallyLocked ? ALIKE.locked : 0;
    return a.seed === b.seed ? lerp(least, 1, days * place) : least;
  }

  /** Whether one moment becomes the other as days pass, so that a picture may stand between them. */
  private isNext(shown: Held, coming: Held): boolean {
    return isNear(shown, coming) && this.isTrue(shown) && this.isTrue(coming);
  }

  /** Tells the shaders about a moment. */
  private tell({ field, offset }: Held): void {
    const [{ uniforms: small }, { uniforms: large }] = this.materials;
    const { layers, windings, winds, town, courses } = field;
    small.uOffset!.value = offset;
    small.uEdge!.value = field.edge;
    (small.uShifts!.value as Vector3[]).forEach((shift, i) => shift.set(...field.shifts[i]!));
    small.uBelted!.value = field.belts;
    small.uStretch!.value = field.stretch;
    (small.uBelts!.value as Vector2).set(winds.belts, winds.belts * Math.cos(6 * winds.home));
    const [one, two] = layers;
    (small.uLayers!.value as Vector4).set(one.weight, one.age, two.weight, two.age);
    small.uCount!.value = Math.min(windings.length, MOST_WINDINGS);
    windings.slice(0, MOST_WINDINGS).forEach(({ at, radius, twists, strength }, i) => {
      (small.uWindings!.value as Vector4[])[i]!.set(...at, radius);
      (small.uTwists!.value as Vector3[])[i]!.set(...twists, strength);
    });
    const [east, up, south] = small.uTown!.value as [Vector3, Vector3, Vector3];
    east.set(...town.east);
    up.set(...town.up);
    south.set(...town.south);
    const storms = courses.slice(-MOST_STORMS);
    small.uStorms!.value = storms.length;
    storms.forEach(({ front, way, behind, ahead, strength }, i) => {
      (small.uFront!.value as Vector4[])[i]!.set(front.reach, front.turns, front.wound, strength);
      (small.uCourse!.value as Vector4[])[i]!.set(way, behind, ahead, field.opens);
    });
    const lows = storms.flatMap((storm, i) => storm.lows.map((low) => ({ ...low, i })));
    small.uStormCount!.value = Math.min(lows.length, MOST_STORM_LOWS);
    lows
      .slice(0, MOST_STORM_LOWS)
      .forEach((low, i) =>
        (small.uStormLows!.value as Vector3[])[i]!.set(low.ahead, low.strength, low.i),
      );
    (large.uWeights!.value as Vector2).set(one.weight, two.weight);
    large.uDeck!.value = deckOf(field.edge);
  }

  private drawStrip(held: Held, draw: Drawing): void {
    const [small, large] = this.materials;
    const { field, target } = this;
    if (held.drawn < FIELD.strips) {
      const rows = FIELD.height / FIELD.strips;
      field!.scissor.set(0, held.drawn * rows, FIELD.width, rows);
      held.drawn += 1;
      draw(small, field!);
      return;
    }
    const rows = target!.height / STRIPS;
    target!.scissor.set(0, (held.drawn - FIELD.strips) * rows, target!.width, rows);
    held.drawn += 1;
    // three.js makes the coarser copies after every picture, and only the last one needs them.
    target!.texture.generateMipmaps = held.drawn === ALL_STRIPS;
    draw(large, target!, held.half);
  }

  private largeTarget(): WebGLRenderTarget {
    const target = new WebGLRenderTarget(this.width, this.width / 2, {
      type: HalfFloatType,
      format: RGBAFormat,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      wrapS: RepeatWrapping,
      depthBuffer: false,
    });
    target.texture.name = 'weather map';
    target.scissorTest = true;
    return target;
  }
}

/** Whether hardly anything has changed from one moment to the other, beside the drift. */
const isNear = (a: Held, b: Held): boolean =>
  a.offset === b.offset && Math.abs(a.day - b.day) < 2 * AHEAD.days;

function fieldTarget(): WebGLRenderTarget {
  const target = new WebGLRenderTarget(FIELD.width, FIELD.height, {
    count: 2,
    type: FloatType,
    format: RGBAFormat,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: false,
  });
  for (const texture of target.textures) texture.name = 'large weather';
  target.scissorTest = true;
  return target;
}

function evenTexture(lacks: Float32Array): DataTexture {
  const halves = Uint16Array.from(lacks, (value) => DataUtils.toHalfFloat(value));
  const texture = new DataTexture(halves, halves.length, 1, RedFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 2;
  texture.needsUpdate = true;
  return texture;
}
