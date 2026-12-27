/**
 * Where the clouds are: one map around the whole planet. `weather-map.ts` adds what is smaller.
 *
 * Fast rotation stretches clouds into bands and curls them into storms. A
 * planet that always faces its star gathers them on the hot side. The map
 * covers exactly the share of the sky that the parameters ask for.
 */

import type { PlanetParameters } from '../core/planet/parameters.ts';
import { lightThrough } from '../core/planet/physics.ts';
import { RandomStream } from '../core/random.ts';
import { clamp, smoothstep } from '../core/math.ts';
import type { Look } from './look.ts';
import { Noise } from './noise.ts';
import type { SiteFrame } from './terrain.ts';
import { evenness, normalOf } from './weather-ranks.ts';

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

interface Whirl {
  x: number;
  y: number;
  z: number;
  radius: number;
  twist: number;
}

const WIDTH = 1024;
const HEIGHT = 512;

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

/** How fast a planet turns, for its clouds: 1 is a day of 24 hours. */
const spinOf = ({ tidallyLocked, rotationHours }: PlanetParameters): number =>
  tidallyLocked ? 0.15 : clamp(24 / Math.max(rotationHours, 6), 0.05, 2.2);

/** Weight of the belts that a planet's rotation makes. */
const beltsOf = (parameters: PlanetParameters): number =>
  parameters.tidallyLocked ? 0 : smoothstep(0.1, 1, spinOf(parameters));

export function cloudFieldOf(look: Look, parameters: PlanetParameters): CloudField {
  const random = new RandomStream(look.key, 'clouds');
  const noise = new Noise(look.key, 'cloud-field');
  const bend = new Noise(look.key, 'cloud-bend');
  const locked = parameters.tidallyLocked;
  // Slow planets have wide, lazy patterns. Fast ones have narrow bands and many storms.
  const spin = spinOf(parameters);
  const belts = beltsOf(parameters);
  const stretch = 1 + 1.1 * smoothstep(0.2, 1.6, spin);
  const whirls: Whirl[] = [];
  const count = Math.round(4 + 9 * smoothstep(0.1, 1.6, spin));
  for (let i = 0; i < count; i += 1) {
    const latitude = random.between(0.25, 1.05) * (i % 2 === 0 ? 1 : -1);
    const longitude = random.between(0, Math.PI * 2);
    whirls.push({
      x: Math.cos(latitude) * Math.cos(longitude),
      y: Math.sin(latitude),
      z: Math.cos(latitude) * Math.sin(longitude),
      radius: random.between(0.16, 0.42),
      twist: random.between(1.6, 3.4) * (latitude > 0 ? 1 : -1),
    });
  }

  // Rotation draws weather out. Its small part keeps its size, so what one way loses the others gain.
  const even = 1 / Math.sqrt(stretch);

  return (latitude, longitude, finest = 0, origin) => {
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
    const px = x + bx * 0.28;
    const py = y * stretch + bz * 0.1;
    const pz = z + bz * 0.28;
    if (origin) {
      origin[0] = px * even;
      origin[1] = py * even;
      origin[2] = pz * even;
    }
    let value = noise.value(px * 2.3, py * 2.3, pz * 2.3);
    value += 0.55 * noise.value(px * 5.1 + 9, py * 5.1, pz * 5.1);
    value += 0.34 * noise.value(px * 11.3, py * 11.3 + 5, pz * 11.3);
    if (finest < 1 / 24) value += 0.2 * noise.value(px * 24, py * 24, pz * 24 + 3);
    if (finest < 1 / 51) value += 0.11 * noise.value(px * 51 + 2, py * 51, pz * 51);
    value += core;
    if (locked) value += 0.75 * smoothstep(-0.1, 0.95, pole);
    else value += 0.16 * Math.cos(latitude * 6) * belts;
    return value;
  };
}

export function buildCloudMap(
  look: Look,
  parameters: PlanetParameters,
  frame: SiteFrame,
): CloudMap | null {
  if (look.cloud.coverage <= 0.01) return null;
  const field = cloudFieldOf(look, parameters);
  const raw = new Float32Array(WIDTH * HEIGHT);
  const origins = new Float32Array(WIDTH * HEIGHT * 3);
  const origin: [number, number, number] = [0, 0, 0];
  for (let row = 0; row < HEIGHT; row += 1) {
    const latitude = ((row + 0.5) / HEIGHT - 0.5) * Math.PI;
    for (let column = 0; column < WIDTH; column += 1) {
      const longitude = ((column + 0.5) / WIDTH - 0.5) * Math.PI * 2;
      const at = row * WIDTH + column;
      raw[at] = field(latitude, longitude, 0, origin);
      origins.set(origin, at * 3);
    }
  }
  const data = spreadEvenly(raw);
  const turn = chooseTurn(data, look, frame, parameters.tidallyLocked);
  const even = evenness(normalOf(1 - look.cloud.coverage));
  return { width: WIDTH, height: HEIGHT, data, turn, origins, even };
}

/** Replaces values by their rank over the sphere, so that a threshold is a share of the sky. */
function spreadEvenly(raw: Float32Array): Float32Array<ArrayBuffer> {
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
  let sum = 0;
  for (let i = 0; i < bins; i += 1) {
    sum += weights[i]!;
    weights[i] = sum;
  }
  const data = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i += 1)
    data[i] = weights[Math.floor((raw[i]! - lowest) / step)]! / sum;
  return data;
}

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
