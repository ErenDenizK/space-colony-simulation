/**
 * The large weather of a planet on one day. Whoever draws the whole planet gives it to the graphics card
 * (`shaders/weather-field.ts`), and whoever wants to know about a few places asks `normalAt` here: how
 * much of the sky is closed over a town, and what share of the planet lies under clouds. Both have to
 * say the same, so each line here has its line there, and a tool on a real card compares them.
 *
 * Places are directions from the center of the planet. They go along with the drift of the weather, so
 * hardly anything changes at a place from one minute to the next.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { PlanetParameters } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import {
  beltAt,
  beltsOf,
  courseOn,
  layersOn,
  lowsOn,
  type Course,
  type KnownStorm,
  type Layer,
  type Winds,
} from '../core/planet/weather-course.ts';
import { ARM, passedOver, spinOf, type Front } from '../core/planet/weather-systems.ts';
import { hashKey, type KeyPart } from '../core/random.ts';
import type { SiteFrame, Vector } from './terrain.ts';
import { normalOf } from './weather-ranks.ts';

/** Size of the swirls in the large weather, as parts of a radius, and how much each size weighs. */
export const SWIRLS = [
  { parts: 2.3, weight: 1 },
  { parts: 5.1, weight: 0.55 },
  { parts: 11.3, weight: 0.34 },
  { parts: 24, weight: 0.2 },
  { parts: 51, weight: 0.11 },
] as const;
/** Slow bends that all of them follow, and how far these reach along the belts and across them. */
export const BENDS = { parts: 2.1, wide: 0.28, high: 0.1 } as const;
/** How much earlier clouds form around a low, in a belt, and under a star that never moves. */
export const EARLY = { low: 0.3, belt: 0.16, star: 0.75 } as const;

/**
 * How a storm changes the sky. It never lays a shape on the weather. It only makes clouds more likely in
 * one place and less likely in another, over such wide borders that the usual swirls draw them. All of it
 * is drawn after pictures of lows over the oceans, not measured. Lengths are reaches of its front.
 */
export const STORM = {
  /** Size of the whirl of each of its lows. */
  radius: 0.8,
  /** Normal values above and below the one at which clouds begin, where it fills the sky and clears it. */
  fills: 1.55,
  clears: 1.2,
  /** Share of the usual weather that is left in its cloud, but no deeper gaps than this one, and in its gaps. */
  heaps: 0.5,
  deepest: -1.4,
  gaps: 0.65,
  /** Half the width of the cloud that stands along the way of its lows, and how soft its sides are. */
  wide: 0.42,
  soft: 0.42,
  /** Its middle lies so far toward the lows, and falls away from them with the square of the way. */
  beside: 0.12,
  bows: 0.06,
  /** How soft its ends are. */
  ends: 0.55,
  /** Parts between which the arm of a low begins and ends, and how far from the low it is gone. */
  arm: { begins: [-0.9, 0.35], ends: [0.6, 1.9], from: 1, to: 2.1 },
  /** How large the cloud around the middle of a low is, and how much there is of it. */
  middle: { from: 0.1, to: 0.7, share: 0.75 },
  /** How much of the gap behind an arm there is, and of the fair weather before it. */
  dry: 0.95,
  fair: 0.5,
  /** Shares of the sky under clouds between which a storm no longer opens gaps in them. */
  closed: { from: 0.7, to: 0.92 },
} as const;

/**
 * The storms that are known on a day, as weather that has a place. `luck` is the seed of the colony, and
 * another one has other weather.
 */
export function coursesOver(
  { key, parameters, winds }: WeatherKind,
  facts: PlanetFacts,
  luck: number,
  storms: readonly KnownStorm[],
  day: number,
): Course[] {
  const own = [...key, luck];
  return storms.flatMap((storm) => courseOn(own, parameters, facts, winds, storm, day) ?? []);
}

/** The twelve directions of Perlin's improved noise, padded to sixteen. */
export const GRADIENTS: readonly Vector[] = [
  [1, 1, 0],
  [-1, 1, 0],
  [1, -1, 0],
  [-1, -1, 0],
  [1, 0, 1],
  [-1, 0, 1],
  [1, 0, -1],
  [-1, 0, -1],
  [0, 1, 1],
  [0, -1, 1],
  [0, 1, -1],
  [0, -1, -1],
  [1, 1, 0],
  [-1, 1, 0],
  [0, -1, 1],
  [0, -1, -1],
];
const SLOPES = Float64Array.from(GRADIENTS.flat());

function corner(x: number, y: number, z: number, dx: number, dy: number, dz: number): number {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 12;
  const slope = (h & 15) * 3;
  return SLOPES[slope]! * dx + SLOPES[slope + 1]! * dy + SLOPES[slope + 2]! * dz;
}
const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Smooth noise from about -1 to 1 that never repeats, out of whole numbers that a card has as well. */
export function swirl(x: number, y: number, z: number): number {
  const a = Math.floor(x);
  const b = Math.floor(y);
  const c = Math.floor(z);
  const u = x - a;
  const v = y - b;
  const w = z - c;
  const s = ease(u);
  const t = ease(v);
  const plane = (k: 0 | 1): number =>
    lerp(
      lerp(corner(a, b, c + k, u, v, w - k), corner(a + 1, b, c + k, u - 1, v, w - k), s),
      lerp(
        corner(a, b + 1, c + k, u, v - 1, w - k),
        corner(a + 1, b + 1, c + k, u - 1, v - 1, w - k),
        s,
      ),
      t,
    );
  return lerp(plane(0), plane(1), ease(w));
}

/** What turns the air around itself, at a place that goes along with the drift. */
export interface Winding {
  at: Vector;
  radius: number;
  twists: readonly [number, number];
  /** How much of its own cloud there is. */
  strength: number;
}

/** Ranks of raw values, as normal values: the first of them, the step from one to the next, and all. */
export interface Ranks {
  lowest: number;
  step: number;
  normals: Float32Array<ArrayBuffer>;
}

/** What stays the same on a planet, whatever the day. */
export interface WeatherKind {
  key: readonly KeyPart[];
  parameters: PlanetParameters;
  winds: Winds;
  /** Where the town is, and which way its axes point, along the axes of the map. */
  frame: Pick<SiteFrame, 'east' | 'up' | 'south'>;
  /** Share of the sky under clouds. */
  coverage: number;
}

const direction = (latitude: number, longitude: number): Vector => [
  Math.cos(latitude) * Math.cos(longitude),
  Math.sin(latitude),
  Math.cos(latitude) * Math.sin(longitude),
];
const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** How far a storm can open the sky of a planet with so many clouds. Under a closed deck, it does not. */
export const opensUnder = (coverage: number): number =>
  1 - smoothstep(STORM.closed.from, STORM.closed.to, coverage);

/** Adds to the longitude of a direction. */
export function around([x, y, z]: Vector, longitude: number): Vector {
  const [s, c] = [Math.sin(longitude), Math.cos(longitude)];
  return [x * c - z * s, y, x * s + z * c];
}

export class WeatherField {
  readonly layers: readonly [Layer, Layer];
  /** Where in the noise each layer lies, so that no two are alike. */
  readonly shifts: readonly [Vector, Vector];
  readonly windings: readonly Winding[];
  readonly belts: number;
  readonly stretch: number;
  readonly isLocked: boolean;
  readonly winds: Winds;
  /** Directions of the town that go along with the drift, on this day. */
  readonly town: Pick<SiteFrame, 'east' | 'up' | 'south'>;
  readonly courses: readonly Course[];
  /** Normal value at which clouds begin. */
  readonly edge: number;
  /** How far a storm can open the sky. Under one that is closed all over, it is only deeper cloud. */
  readonly opens: number;
  private readonly ranks: Ranks | null;

  constructor(kind: WeatherKind, day: number, courses: readonly Course[], ranks: Ranks | null) {
    const { key, parameters, winds, frame, coverage } = kind;
    this.ranks = ranks;
    this.winds = winds;
    this.courses = courses;
    this.isLocked = parameters.tidallyLocked;
    this.belts = beltsOf(parameters);
    this.stretch = 1 + 1.1 * smoothstep(0.2, 1.6, spinOf(parameters));
    this.layers = layersOn(day);
    const shiftOf = ({ number }: Layer): Vector => {
      const at = (axis: number): number => (hashKey(...key, 'layer', number, axis) % 4096) / 8;
      return [at(0), at(1), at(2)];
    };
    this.shifts = [shiftOf(this.layers[0]), shiftOf(this.layers[1])];
    const back = -winds.drift * day;
    this.town = {
      east: around(frame.east, back),
      up: around(frame.up, back),
      south: around(frame.south, back),
    };
    this.edge = normalOf(1 - coverage);
    this.opens = opensUnder(coverage);
    this.windings = [
      ...lowsOn(key, parameters, winds, day).map(({ latitude, longitude, ...low }) => ({
        ...low,
        at: direction(latitude, longitude),
      })),
      ...courses.flatMap(({ front, way, lows }) =>
        lows.map(({ ahead, twists }) => ({
          at: this.placeOf(front, way, ahead, 1),
          radius: STORM.radius * front.reach,
          twists,
          strength: 0,
        })),
      ),
    ];
  }

  /** Direction of a place that lies so many reaches along the way of a front and toward its low. */
  private placeOf({ reach, turns }: Front, way: number, ahead: number, aside: number): Vector {
    const [s, c] = [Math.sin(way), Math.cos(way)];
    const x = reach * (ahead * s + turns * aside * c);
    const z = reach * (ahead * c - turns * aside * s);
    // On a map that keeps areas, angles and short ways around the town are true.
    const square = Math.min(x * x + z * z, 4);
    const share = Math.sqrt(1 - square / 4);
    const { east, up, south } = this.town;
    return [0, 1, 2].map(
      (axis) => east[axis]! * x * share + up[axis]! * (1 - square / 2) + south[axis]! * z * share,
    ) as unknown as Vector;
  }

  /**
   * How early clouds form at a place, in no unit: only the order of places counts. Swirls smaller than
   * `finest`, in radii of the planet, are left out.
   */
  rawAt(at: Vector, finest = 0): number {
    let early = this.isLocked
      ? EARLY.star * smoothstep(-0.1, 0.95, at[1])
      : EARLY.belt * this.belts * Math.cos(6 * Math.asin(clamp(at[1], -1, 1)));
    for (const { at: middle, radius, strength } of this.windings) {
      if (strength <= 0) continue;
      const away = (2 * (1 - dot(at, middle))) / (radius * radius);
      if (away < 5)
        early +=
          EARLY.low *
          strength *
          Math.exp(-away) *
          (1 - smoothstep(3.5, 5, away)) *
          smoothstep(0, 0.12, away);
    }
    return this.swirlsOf(at, 0, finest) + this.swirlsOf(at, 1, finest) + early;
  }

  /** What one of the layers adds: swirls, asked for where their air has come from. */
  private swirlsOf(at: Vector, which: 0 | 1, finest: number): number {
    const { weight, age } = this.layers[which];
    if (weight < 1e-4) return 0;
    let [x, y, z] = at;
    for (const { at: m, radius, twists } of this.windings) {
      const near = x * m[0] + y * m[1] + z * m[2];
      const away = (2 * (1 - near)) / (radius * radius);
      if (away >= 5) continue;
      // It fades to nothing before it ends, or a low would tear the clouds along its rim.
      const angle = twists[which] * Math.exp(-away) * (1 - smoothstep(3.5, 5, away));
      const s = Math.sin(angle);
      const c = Math.cos(angle);
      // Back around the middle of the low (Rodrigues).
      const k = near * (1 - c);
      const nx = x * c + (m[1] * z - m[2] * y) * s + m[0] * k;
      const ny = y * c + (m[2] * x - m[0] * z) * s + m[1] * k;
      const nz = z * c + (m[0] * y - m[1] * x) * s + m[2] * k;
      x = nx;
      y = ny;
      z = nz;
    }
    [x, y, z] = around([x, y, z], -beltAt(this.winds, Math.asin(clamp(y, -1, 1))) * age);
    const [a, b, c] = this.shifts[which];
    // Rotation draws weather out along its belts.
    y *= this.stretch;
    const { parts: bend, wide, high } = BENDS;
    const bx = swirl(x * bend + a, y * bend + b, z * bend + c);
    const bz = swirl(x * bend + a + 31, y * bend + b, z * bend + c + 17);
    x += bx * wide;
    y += bz * high;
    z += bz * wide;
    let sum = 0;
    for (const { parts, weight: share } of SWIRLS) {
      const left = 1 - smoothstep(0.5, 1, finest * parts);
      if (left > 0) sum += left * share * swirl(x * parts + a, y * parts + b, z * parts + c);
    }
    return weight * sum;
  }

  /** The same as a normal value, whose rank is a share of the sky, with the storm that is under way. */
  normalAt(at: Vector): number {
    const usual = rankIn(this.ranks!, this.rawAt(at));
    const { courses, edge } = this;
    if (courses.length === 0) return usual;
    let [fills, clears] = [0, 0];
    for (const course of courses) {
      const storm = this.stormAt(course, at);
      // Each storm that comes joins what others have left.
      fills = 1 - (1 - fills) * (1 - storm.fills);
      clears = 1 - (1 - clears) * (1 - storm.clears);
    }
    clears *= 1 - fills;
    const open = clears * this.opens;
    const cleared = lerp(usual, edge - STORM.clears + STORM.gaps * (usual - edge), open);
    return lerp(
      cleared,
      edge + STORM.fills + STORM.heaps * Math.max(usual - edge, STORM.deepest),
      fills,
    );
  }

  /** How far a storm fills the sky over a place, and how far it empties it. */
  private stormAt(
    { front, way, behind, ahead: before, strength, lows }: Course,
    at: Vector,
  ): { fills: number; clears: number } {
    const { east, up, south } = this.town;
    const rise = dot(at, up);
    if (rise < -0.5) return { fills: 0, clears: 0 };
    const wide = Math.sqrt(2 / (1 + rise)) / front.reach;
    const x = dot(at, east) * wide;
    const z = dot(at, south) * wide;
    const [s, c] = [Math.sin(way), Math.cos(way)];
    const ahead = x * s + z * c;
    const aside = front.turns * (x * c - z * s);
    // The cloud that stands along the way of the lows, for as long as the storm does.
    const { wide: half, soft, beside, bows, ends, arm, middle } = STORM;
    const from = Math.abs(aside - beside + bows * ahead * ahead);
    let fills =
      (1 - smoothstep(half - soft, half + soft, from)) *
      smoothstep(behind - ends, behind + ends, ahead) *
      (1 - smoothstep(before - ends, before + ends, ahead));
    let clears = 0;
    for (const low of lows) {
      if (low.strength <= 0) continue;
      const along = ahead - low.ahead;
      const away = Math.hypot(along, aside - 1);
      if (away >= ARM.ends.to) continue;
      const part = passedOver(front, along, aside, 0.5 * ARM.band);
      const armed =
        smoothstep(...arm.begins, part) *
        (1 - smoothstep(...arm.ends, part)) *
        (1 - smoothstep(arm.from, arm.to, away));
      // Around the middle all of it runs together.
      const core = middle.share * (1 - smoothstep(middle.from, middle.to, away));
      // What two of them do adds up softly, so no border shows where one takes over from the other.
      fills = 1 - (1 - fills) * (1 - low.strength * Math.max(armed, core));
      // Behind the arm, dry air sinks and winds into the low with it. Before it, the sky is fair.
      const dry =
        smoothstep(0.9, 1.9, part) *
        (1 - smoothstep(2.1, 3.3, part)) *
        smoothstep(0.1, 0.5, away) *
        (1 - smoothstep(1.2, 2.2, away));
      const fair =
        smoothstep(-1.9, -0.9, part) *
        (1 - smoothstep(-0.9, 0.1, part)) *
        smoothstep(0.3, 0.8, away) *
        (1 - smoothstep(1.4, 2.4, away));
      const gap = Math.max(STORM.dry * dry, STORM.fair * fair) * low.strength;
      clears = 1 - (1 - clears) * (1 - gap);
    }
    return { fills: fills * strength, clears: clears * strength };
  }
}

/** The normal value of a raw one, between those that are known. */
export function rankIn({ lowest, step, normals }: Ranks, raw: number): number {
  const place = clamp((raw - lowest) / step, 0, normals.length - 1.001);
  const before = Math.floor(place);
  return lerp(normals[before]!, normals[before + 1]!, place - before);
}

/** So many steps lie between the lowest and the highest raw value. */
const RANKS = 128;
/** Days that are looked at to learn the ranks, and places on each of them. */
const SAMPLED = { days: 14, apart: 23.7, places: 1100 };

/**
 * Learns the ranks of a planet from many days, each at places that are spread evenly. A single day may
 * then have a little more cloud or less, as in nature, and all of them together have the right share.
 */
export function ranksOf(kind: WeatherKind): Ranks {
  const raws: number[] = [];
  for (let i = 0; i < SAMPLED.days; i += 1) {
    const field = new WeatherField(kind, i * SAMPLED.apart, [], null);
    for (let k = 0; k < SAMPLED.places; k += 1) {
      const y = 1 - (2 * (k + 0.5)) / SAMPLED.places;
      raws.push(field.rawAt(direction(Math.asin(y), k * 2.39996)));
    }
  }
  const sorted = Float64Array.from(raws).sort();
  const lowest = sorted[0]! - 1e-6;
  const step = (sorted.at(-1)! + 1e-6 - lowest) / (RANKS - 1);
  let below = 0;
  const normals = Float32Array.from({ length: RANKS }, (_, i) => {
    while (below < sorted.length && sorted[below]! < lowest + i * step) below += 1;
    return normalOf(clamp(below / sorted.length, 0.0005, 0.9995));
  });
  return { lowest, step, normals };
}
