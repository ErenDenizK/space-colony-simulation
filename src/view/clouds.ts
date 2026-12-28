/**
 * Where the clouds are: one map around the whole planet. `weather-map.ts` adds what is smaller.
 *
 * Fast rotation stretches clouds into bands and curls them into storms. A
 * planet that always faces its star gathers them on the hot side. The map
 * covers exactly the share of the sky that the parameters ask for.
 */

import type { PlanetParameters } from '../core/planet/parameters.ts';
import { lightThrough } from '../core/planet/physics.ts';
import {
  spinOf,
  standingPart,
  standsAt,
  whirlsOf,
  withinStorm,
  type Front,
  type Whirl,
} from '../core/planet/weather-systems.ts';
import { RandomStream } from '../core/random.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Look } from './look.ts';
import { Noise } from './noise.ts';
import type { SiteFrame, Vector } from './terrain.ts';
import { evenness, normalOf, rankOf } from './weather-ranks.ts';

export interface CloudMap {
  width: number;
  height: number;
  /** 0 is where clouds form last, 1 where they form first, with an even spread. */
  data: Float32Array<ArrayBuffer>;
  /** Turns the map around the planet's axis, in radians. */
  turn: number;
  /**
   * Where the weather of each place came from, before wind and storms carried it there: three numbers
   * in radii of the planet. Smaller weather that is asked for there goes along with the large one.
   */
  origins: Float32Array<ArrayBuffer>;
  /** What keeps ranks even once smaller weather is added. See `evenness`. */
  even: Float32Array<ArrayBuffer>;
  /** How values became ranks, so that a storm can come into this weather and leave the rest of it. */
  ranks: Ranks;
}

/** The ranks of evenly spread values, from the lowest on. */
interface Ranks {
  lowest: number;
  step: number;
  ranks: Float32Array<ArrayBuffer>;
}

/** Share of the light that the thickest cloud of every sky sends back. */
export const THICKEST = 0.8;
/** Drops throw most light nearly straight on, so only this share of their depth stops a beam. */
export const BEAM = 0.28;
/**
 * Height of the star, as a sine, at which clouds send back what the simulation says. There,
 * `lightThrough` has its simplest form: of all light, `d / (4 / 3 + d)` comes back, with
 * `d = SCATTERED * depth`.
 */
const USUAL_SINE = 2 / 3;
/** Share of the depth of a cloud that counts for light which it turns back. See `lightThrough`. */
const SCATTERED = 0.15;
/** Depth of a cloud that sends back half of the light. */
export const HALFWAY = 4 / 3 / SCATTERED;
/**
 * How much the depth of a cloud differs from one heap to the next hollow: the spread of its
 * logarithm. Real decks lie between 0.5 and 1. Without it, a white cloud is one flat sheet.
 */
export const UNEVEN = 0.7;
/**
 * Exponent that keeps the light of all heaps and hollows together the same. The share of light that
 * comes back is a logistic curve over the logarithm of the depth, and a normal spread flattens such
 * a curve by this factor (D. MacKay's approximation).
 */
export const UNEVEN_STEEPER = Math.sqrt(1 + (Math.PI / 8) * UNEVEN ** 2);
/** How much the tatters at a spot say about its depth, beside its place on the map. */
export const TATTERED = 0.55;
/**
 * How softly the light on a cloud ends where its surface turns away from the star. Clouds are rough,
 * so some of their lumps still face it there. See `litShare`.
 */
export const ROUGHNESS = 0.08;
/** Even in a sky that is thick everywhere, clouds begin thin. */
export const LEAST_GROWTH = 0.15;

/** Share of the light that a cloud sends back at a place in it. See `cloudDepthAt`. */
const sentBackAt = (place: number, growth: number): number =>
  THICKEST * Math.pow(clamp(place, 0, 1), growth);

/**
 * Optical depth at a place within the clouds: 0 at their edge, 1 where they are thickest, evenly
 * spread over all of them. `growth` comes from `cloudGrowth`. The light that comes back grows with
 * the place, and not the depth itself. So nowhere does a veil turn white from one step to the next.
 */
export function cloudDepthAt(place: number, growth: number): number {
  const back = sentBackAt(place, growth);
  return (HALFWAY * back) / (1 - back);
}

/**
 * Depth of a cloud in one of its heaps or hollows, where it is usually so deep. `uneven` is a normal
 * value. On average over all of them, a cloud sends back as much light as an even one.
 */
export function unevenDepth(depth: number, uneven: number): number {
  return HALFWAY * Math.pow(depth / HALFWAY, UNEVEN_STEEPER) * Math.exp(UNEVEN * uneven);
}

/**
 * How clouds grow from their edge to their core, so that all of them together send back as much
 * light as the simulation counts for them. It knows one depth for the whole sky. Above 1, wide veils
 * surround small cores, as in a sky with few clouds. Below 1, clouds are thick nearly everywhere and
 * thin out only around the gaps, as in an overcast sky.
 */
export function cloudGrowth({
  coverage,
  opticalDepth,
}: Pick<Look['cloud'], 'coverage' | 'opticalDepth'>): number {
  if (coverage <= 0) return 1;
  const wanted = (1 - lightThrough(0, coverage * opticalDepth, USUAL_SINE)) / coverage;
  // The mean of a power over evenly spread places is known: THICKEST / (1 + growth).
  return Math.max(THICKEST / Math.max(wanted, 1e-6) - 1, LEAST_GROWTH);
}

/**
 * Light that the surface of a cloud gets, next to one that faces the star. `facing` is how steeply it
 * rises away from the star: 0 on level tops, 1 on a side as steep as a roof.
 */
export function litShare(sine: number, facing: number): number {
  const leaning = Math.sqrt(Math.max(1 - sine * sine, 0));
  const falls = (sine + facing * leaning) / Math.sqrt(1 + facing * facing);
  return 0.5 * (falls + Math.sqrt(falls * falls + ROUGHNESS));
}

/** A whirl whose middle is a direction from the center of the planet. */
interface Winding extends Pick<Whirl, 'radius' | 'twist'> {
  x: number;
  y: number;
  z: number;
}

const windingOf = ({ latitude, longitude, radius, twist }: Whirl): Winding => ({
  x: Math.cos(latitude) * Math.cos(longitude),
  y: Math.sin(latitude),
  z: Math.cos(latitude) * Math.sin(longitude),
  radius,
  twist,
});

const WIDTH = 1024;
const HEIGHT = 512;
/** Swirls smaller than so many texels are left out, and those of twice that size are whole. */
const SHARPEST = 1.8;

/**
 * How early clouds form at a place, in no unit: only the order of places counts. `finest` leaves out
 * swirls that are smaller than this, in radii of the planet, for pictures that could not show them.
 * `origin` gets the place that the weather came from. See `CloudMap.origins`.
 */
export type CloudField = (
  latitude: number,
  longitude: number,
  finest?: number,
  origin?: [x: number, y: number, z: number],
) => number;

/** Weight of the belts that a planet's rotation makes. */
const beltsOf = (parameters: PlanetParameters): number =>
  parameters.tidallyLocked ? 0 : smoothstep(0.1, 1, spinOf(parameters));

/** Weather that storms and wind have carried to a place. */
interface Carried {
  /** Where it came from. */
  x: number;
  y: number;
  z: number;
  /** How much earlier than elsewhere clouds form here, because of a storm, a belt, or the star. */
  early: number;
}

/** The two halves of `CloudField`: what moves the weather about, and the weather itself. */
interface Weather {
  carry(latitude: number, longitude: number, to: Carried): void;
  /**
   * `finest` counts where the weather came from, so storms that squeeze it make swirls smaller.
   * `lost` is what the swirls that are left out would have added.
   */
  swirls(from: Carried, finest: number): { value: number; lost: number };
  /** What `CloudMap.origins` has to multiply origins by. */
  even: number;
}

/** Size of the swirls in the large weather, as parts of a radius, and how much each size weighs. */
const SWIRLS = [
  { parts: 2.3, weight: 1, shift: [0, 0, 0] },
  { parts: 5.1, weight: 0.55, shift: [9, 0, 0] },
  { parts: 11.3, weight: 0.34, shift: [0, 5, 0] },
  { parts: 24, weight: 0.2, shift: [0, 0, 3] },
  { parts: 51, weight: 0.11, shift: [2, 0, 0] },
] as const;

/** `more` is a whirl that a storm brings, beside those that belong to the planet. */
function weatherOf(look: Look, parameters: PlanetParameters, more?: Winding): Weather {
  const noise = new Noise(look.key, 'cloud-field');
  const bend = new Noise(look.key, 'cloud-bend');
  const locked = parameters.tidallyLocked;
  // Slow planets have wide, lazy patterns. Fast ones have narrow bands and many storms.
  const spin = spinOf(parameters);
  const belts = beltsOf(parameters);
  const stretch = 1 + 1.1 * smoothstep(0.2, 1.6, spin);
  const whirls = whirlsOf(new RandomStream(look.key, 'clouds'), parameters).map(windingOf);
  if (more) whirls.push(more);

  // Rotation draws weather out. Its small part keeps its size, so what one way loses the others gain.
  const even = 1 / Math.sqrt(stretch);

  // One object for all places, because there are half a million of them.
  const sum = { value: 0, lost: 0 };
  return {
    even,
    carry(latitude, longitude, to) {
      const flat = Math.cos(latitude);
      let x = flat * Math.cos(longitude);
      let y = Math.sin(latitude);
      let z = flat * Math.sin(longitude);
      const pole = y;
      let core = 0;
      for (const w of whirls) {
        const near = x * w.x + y * w.y + z * w.z;
        const away = 2 * (1 - near); // squared distance on the unit sphere
        const size = w.radius * w.radius;
        if (away > size * 5) continue;
        // It fades to nothing before it ends, or a storm would tear the clouds along its rim.
        const pull = Math.exp(-away / size) * (1 - smoothstep(3.5, 5, away / size));
        const angle = w.twist * pull;
        const s = Math.sin(angle);
        const c = Math.cos(angle);
        // Rotate around the middle of the storm (Rodrigues).
        const k = near * (1 - c);
        const nx = x * c + (w.y * z - w.z * y) * s + w.x * k;
        const ny = y * c + (w.z * x - w.x * z) * s + w.y * k;
        const nz = z * c + (w.x * y - w.y * x) * s + w.z * k;
        x = nx;
        y = ny;
        z = nz;
        core += 0.3 * pull * smoothstep(0, 0.12, away / size);
      }
      const bx = bend.value(x * 2.1, y * 2.1 * stretch, z * 2.1);
      const bz = bend.value(x * 2.1 + 31, y * 2.1 * stretch, z * 2.1 + 17);
      to.x = x + bx * 0.28;
      to.y = y * stretch + bz * 0.1;
      to.z = z + bz * 0.28;
      to.early =
        core +
        (locked ? 0.75 * smoothstep(-0.1, 0.95, pole) : 0.16 * Math.cos(latitude * 6) * belts);
    },
    swirls({ x, y, z }, finest) {
      sum.value = 0;
      sum.lost = 0;
      for (const { parts, weight, shift } of SWIRLS) {
        const all =
          weight * noise.value(x * parts + shift[0], y * parts + shift[1], z * parts + shift[2]);
        const left = 1 - smoothstep(0.5, 1, finest * parts);
        sum.value += left * all;
        sum.lost += (1 - left) * all;
      }
      return sum;
    },
  };
}

export function cloudFieldOf(look: Look, parameters: PlanetParameters): CloudField {
  const { carry, swirls, even } = weatherOf(look, parameters);
  const from: Carried = { x: 0, y: 0, z: 0, early: 0 };
  return (latitude, longitude, finest = 0, origin) => {
    carry(latitude, longitude, from);
    if (origin) {
      origin[0] = from.x * even;
      origin[1] = from.y * even;
      origin[2] = from.z * even;
    }
    return swirls(from, finest).value + from.early;
  };
}

export function buildCloudMap(
  look: Look,
  parameters: PlanetParameters,
  frame: SiteFrame,
): CloudMap | null {
  if (look.cloud.coverage <= 0.01) return null;
  const { carry, swirls, even } = weatherOf(look, parameters);
  const raw = new Float32Array(WIDTH * HEIGHT);
  const origins = new Float32Array(WIDTH * HEIGHT * 3);
  const whole = new Float32Array(WIDTH * HEIGHT);
  const from: Carried = { x: 0, y: 0, z: 0, early: 0 };
  for (let row = 0; row < HEIGHT; row += 1) {
    const latitude = ((row + 0.5) / HEIGHT - 0.5) * Math.PI;
    for (let column = 0; column < WIDTH; column += 1) {
      const longitude = ((column + 0.5) / WIDTH - 0.5) * Math.PI * 2;
      const at = row * WIDTH + column;
      carry(latitude, longitude, from);
      raw[at] = from.early;
      origins[at * 3] = from.x * even;
      origins[at * 3 + 1] = from.y * even;
      origins[at * 3 + 2] = from.z * even;
    }
  }
  for (let at = 0; at < raw.length; at += 1) {
    // Where a storm winds the weather tight, its small swirls fall between two texels. Drawn anyway,
    // they would leave rows of beads along its arms.
    const right = at % WIDTH < WIDTH - 1 ? at + 1 : at + 1 - WIDTH;
    const above = at < raw.length - WIDTH ? at + WIDTH : at - WIDTH;
    let [across, up, both] = [0, 0, 0];
    for (let axis = 0; axis < 3; axis += 1) {
      const here = origins[at * 3 + axis]!;
      const a = (origins[right * 3 + axis]! - here) / even;
      const b = (origins[above * 3 + axis]! - here) / even;
      across += a * a;
      up += b * b;
      both += a * b;
    }
    const texel = Math.sqrt((across + up + Math.hypot(across - up, 2 * both)) / 2);
    from.x = origins[at * 3]! / even;
    from.y = origins[at * 3 + 1]! / even;
    from.z = origins[at * 3 + 2]! / even;
    const { value, lost } = swirls(from, SHARPEST * texel);
    raw[at]! += value;
    whole[at] = raw[at]! + lost;
  }
  const ranks = ranksOf(raw);
  const data = ranked(raw, ranks);
  // The moment of the weather must not depend on how much of it the texels can show.
  const turn = chooseTurn(ranked(whole, ranksOf(whole)), look, frame, parameters.tidallyLocked);
  const lacks = evenness(normalOf(1 - look.cloud.coverage));
  return { width: WIDTH, height: HEIGHT, data, turn, origins, even: lacks, ranks };
}

/** Finds the rank of each value over the sphere, so that a threshold is a share of the sky. */
function ranksOf(raw: Float32Array): Ranks {
  const bins = 4096;
  let lowest = Infinity;
  let highest = -Infinity;
  for (const value of raw) {
    lowest = Math.min(lowest, value);
    highest = Math.max(highest, value);
  }
  const step = (highest - lowest) / (bins - 1) || 1;
  const weights = new Float64Array(bins);
  for (let row = 0; row < HEIGHT; row += 1) {
    const weight = Math.cos(((row + 0.5) / HEIGHT - 0.5) * Math.PI);
    for (let column = 0; column < WIDTH; column += 1) {
      const bin = Math.floor((raw[row * WIDTH + column]! - lowest) / step);
      weights[bin]! += weight;
    }
  }
  const ranks = new Float32Array(bins);
  let sum = 0;
  for (let i = 0; i < bins; i += 1) {
    sum += weights[i]!;
    weights[i] = sum;
  }
  for (let i = 0; i < bins; i += 1) ranks[i] = weights[i]! / sum;
  return { lowest, step, ranks };
}

const rankIn = ({ lowest, step, ranks }: Ranks, value: number): number =>
  ranks[clamp(Math.floor((value - lowest) / step), 0, ranks.length - 1)]!;

/** Replaces values by their ranks. */
const ranked = (raw: Float32Array<ArrayBuffer>, ranks: Ranks): Float32Array<ArrayBuffer> =>
  raw.map((value) => rankIn(ranks, value));

/**
 * Picks the moment of the weather in which the settlement can be seen from
 * space, if this sky has gaps at all. Where the star never moves, its light
 * should find a gap too.
 */
function chooseTurn(data: Float32Array, look: Look, frame: SiteFrame, locked: boolean): number {
  const edge = (1 - look.cloud.coverage) * 255;
  const latitude = Math.asin(clamp(frame.up[1], -1, 1));
  const longitude = Math.atan2(frame.up[2], frame.up[0]);
  const read = (lat: number, lon: number): number => {
    const row = clamp(Math.floor((lat / Math.PI + 0.5) * HEIGHT), 0, HEIGHT - 1);
    const column = Math.floor((lon / (Math.PI * 2) + 0.5) * WIDTH);
    return Math.round(data[row * WIDTH + (((column % WIDTH) + WIDTH) % WIDTH)]! * 255);
  };
  // The star of a locked planet stands over its pole. This is where its rays cross the clouds.
  const climb = (0.5 * (look.cloud.base + look.cloud.top)) / Math.max(frame.up[1], 0.12);
  const sunward = climb / look.radius;
  const moments: { turn: number; near: number; around: number }[] = [];
  for (let i = 0; i < 90; i += 1) {
    const turn = (i / 90) * Math.PI * 2;
    let near = 0;
    let around = 0;
    for (let k = 0; k < 16; k += 1) {
      const angle = (k / 16) * Math.PI * 2;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const widen = 1 / Math.max(0.2, Math.cos(latitude));
      for (const r of [0, 0.045, 0.09]) {
        near += Math.max(0, read(latitude + s * r, longitude + turn + c * r * widen) - edge + 12);
      }
      around += Math.min(
        40,
        Math.max(0, read(latitude + s * 0.3, longitude + turn + c * 0.3 * widen) - edge),
      );
    }
    if (locked && frame.up[1] > 0.05) {
      for (const aside of [-0.03, 0, 0.03]) {
        for (const r of [0.85, 1, 1.15]) {
          const veil = read(latitude + sunward * r, longitude + turn + aside) - edge;
          near += Math.max(0, veil + 12) * 4;
        }
      }
    }
    moments.push({ turn, near, around });
  }
  // Of all the moments that are clear enough, the one with the most weather around the gap.
  const clear = Math.min(...moments.map(({ near }) => near)) + 420;
  return moments
    .filter(({ near }) => near <= clear)
    .reduce((best, moment) => (moment.around > best.around ? moment : best)).turn;
}

/** Size of the whirl of a low, in reaches of its front, and how far it has turned the weather. */
const LOW = { radius: 0.62, twist: 2.6 };
/** Shares of the sky under clouds between which a storm no longer opens gaps in them. */
const CLOSED = { from: 0.7, to: 0.92 };
/** How far the weather shifts the border of a storm, in parts of its arm, so that it is no even line. */
const FRAYS = 0.2;
/**
 * Work that is done before others get their turn, counted in texels that a storm does not reach, and how
 * many of those one that it does reach is worth.
 */
const PIECE = 5_000;
const REACHED = 12;

/**
 * What a storm does to the weather at a place: how far it fills the sky, and how far it empties it.
 * `part` is that of the arm that stands over the town, and `away` the way to the low, in reaches.
 */
function stormAt(part: number, away: number): { fills: number; clears: number } {
  const reaches = withinStorm(away);
  // Around the middle all of it runs together.
  const middle = 1 - smoothstep(0.08, 0.3, away);
  // Behind the arm, dry air sinks and winds into the low with it. Before it, the sky is fair.
  const dry =
    smoothstep(1, 1.7, part) *
    (1 - smoothstep(2.1, 3.1, part)) *
    smoothstep(0.15, 0.4, away) *
    (1 - smoothstep(1.5, 2.4, away));
  const fair =
    smoothstep(-1.5, -0.8, part) * (1 - smoothstep(-0.7, 0, part)) * smoothstep(0.3, 0.7, away);
  const fills = reaches * Math.max(standsAt(part), middle);
  return { fills, clears: reaches * (1 - fills) * Math.max(dry, 0.8 * fair) };
}

/**
 * The same weather with a storm in it: a low, and the arm of cloud that stands over the town. `way` is
 * the angle around y toward which the wind blows there. Bands of rain are no part of it, see `withBand`
 * in `shaders/air.ts`. Everything beyond the reach of the storm stays as it is, to the bit. Yields after
 * every piece.
 */
export function* withFront(
  calm: CloudMap,
  look: Look,
  parameters: PlanetParameters,
  frame: SiteFrame,
  front: Front,
  way: number,
): Generator<void, CloudMap> {
  const { reach, turns, wound } = front;
  const [s, c] = [Math.sin(way), Math.cos(way)];
  // Places on a map around the town that keeps areas. Angles and short ways are true on it.
  const low = placeOnGlobe(frame, turns * reach * c, -turns * reach * s);
  const { carry, swirls, even } = weatherOf(look, parameters, {
    ...windingOf({
      latitude: Math.asin(clamp(low[1], -1, 1)),
      longitude: Math.atan2(low[2], low[0]) + calm.turn,
      radius: LOW.radius * reach,
      twist: -turns * wound * LOW.twist,
    }),
  });
  const data = calm.data.slice();
  yield;
  const origins = calm.origins.slice();
  const { coverage } = look.cloud;
  const edge = normalOf(1 - coverage);
  // Under a sky that is closed all over the planet, a storm is deeper cloud, and never a hole.
  const opens = 1 - smoothstep(CLOSED.from, CLOSED.to, coverage);
  const deep = Math.max(edge + 1.1, 0.8);
  const from: Carried = { x: 0, y: 0, z: 0, early: 0 };
  const { width, height } = calm;
  let done = 0;
  yield;
  for (let row = 0; row < height; row += 1) {
    const latitude = ((row + 0.5) / height - 0.5) * Math.PI;
    const flat = Math.cos(latitude);
    const y = Math.sin(latitude);
    for (let column = 0; column < width; column += 1) {
      done += 1;
      if (done >= PIECE) {
        done = 0;
        yield;
      }
      const longitude = ((column + 0.5) / width - 0.5) * Math.PI * 2;
      const [x, z] = [
        flat * Math.cos(longitude - calm.turn),
        flat * Math.sin(longitude - calm.turn),
      ];
      const along = ([a, b, d]: Vector): number => x * a + y * b + z * d;
      const up = along(frame.up);
      if (up < -0.9) continue;
      const wide = Math.sqrt(2 / (1 + up)) / reach;
      const [east, south] = [along(frame.east) * wide, along(frame.south) * wide];
      const ahead = east * s + south * c;
      const aside = turns * (east * c - south * s);
      const away = Math.hypot(ahead, aside - 1);
      // How far the weather of before gives way to that of the storm.
      const taken = withinStorm(away);
      if (taken <= 0) continue;
      done += REACHED;
      const at = row * width + column;
      carry(latitude, longitude, from);
      const place = [from.x * even, from.y * even, from.z * even];
      for (let axis = 0; axis < 3; axis += 1)
        origins[at * 3 + axis] = lerp(calm.origins[at * 3 + axis]!, place[axis]!, taken);
      const stormy = rankIn(calm.ranks, swirls(from, 0.02).value + from.early);
      const usual = normalOf(lerp(calm.data[at]!, stormy, taken));
      const heaped = clamp(usual, -1, 2);
      const { fills, clears } = stormAt(standingPart(front, ahead, aside) + FRAYS * heaped, away);
      const filled = lerp(usual, Math.max(usual, deep + 0.45 * heaped), fills);
      data[at] = rankOf(lerp(filled, edge - 1.1 + 0.4 * usual, clears * opens));
    }
  }
  return { ...calm, data, origins };
}

/**
 * Share of a star's light that gets past the clouds of a map on its way to a town, straight and from
 * just beside. `star` is its direction as the town sees it: east, up, and south. The border of the clouds
 * is that of `cloudBorder` in `shaders/air.ts`, without what is smaller than a texel.
 */
export function openToward(map: CloudMap, look: Look, frame: SiteFrame, star: Vector): number {
  const { base, top, coverage } = look.cloud;
  const { width, height, data, turn } = map;
  const along = look.radius * star[1];
  let open = 0;
  for (const rises of [base, (base + top) / 2, top]) {
    const far = look.radius + rises;
    const way = (Math.sqrt(along ** 2 + far ** 2 - look.radius ** 2) - along) / far;
    const [a, b, c] = [star[0] * way, star[1] * way + look.radius / far, star[2] * way];
    const [x, y, z] = [0, 1, 2].map(
      (axis) => frame.east[axis]! * a + frame.up[axis]! * b + frame.south[axis]! * c,
    ) as unknown as Vector;
    const column = Math.floor(((Math.atan2(z, x) + turn) / (Math.PI * 2) + 0.5) * width);
    const row = Math.floor((Math.asin(clamp(y, -1, 1)) / Math.PI + 0.5) * height);
    for (let v = -1; v <= 1; v += 1)
      for (let u = -1; u <= 1; u += 1) {
        const at = clamp(row + v, 0, height - 1) * width + ((column + u + width) % width);
        const border = (data[at]! - 1 + coverage + 0.06) / 0.46;
        open += (1 - smoothstep(0, 0.7, border)) / 27;
      }
  }
  return open;
}

/** Direction from the center of the planet to a place on such a map, with x and z in radii. */
function placeOnGlobe(frame: SiteFrame, x: number, z: number): Vector {
  const square = x * x + z * z;
  const share = Math.sqrt(Math.max(1 - square / 4, 0));
  const [a, b, c] = [x * share, 1 - square / 2, z * share];
  const { east, up, south } = frame;
  const along = (axis: 0 | 1 | 2): number => east[axis] * a + up[axis] * b + south[axis] * c;
  return [along(0), along(1), along(2)];
}
