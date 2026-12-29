/** Craters of a very small planet: those of the large picture that are wider than a pixel or two. */

import { smoothstep } from '../../core/math.ts';
import {
  LARGEST,
  REACH,
  SIDES,
  floorOf,
  profile,
  profileSlope,
  rounded,
  worn,
  type Crater,
} from '../../view/craters.ts';
import { Noise } from '../../view/noise.ts';
import type { Terrain, Vector } from '../../view/terrain.ts';
import { lookAt, type Eye, type Place } from './globe-eye.ts';

/** Radius of the smallest crater that is drawn, in pixels. */
const SMALLEST = 1.35;
/** Craters are drawn this much deeper than they are, or the small ones would be gray on gray. */
const DEEPER = 1.5;
/** So many of them are one piece of work, and so many places in which there may be one. */
const CRATERS_IN_PIECE = 40;
const PLACES_IN_PIECE = 4000;

/**
 * Four numbers for each pixel of a square picture: the slope that craters add, along the planet's
 * axes, and how much brighter their fresh ground is. Null where air or water has left none.
 */
export function* cratersUnder(
  terrain: Terrain,
  eye: Eye,
  pixels: number,
  radius: number,
): Generator<void, Float32Array | null> {
  if (terrain.craters.numbers.shares[0] <= 0.02) return null;
  const slopes = new Float32Array(pixels * pixels * 4);
  const found = yield* facing(terrain, eye, radius);
  for (const [i, crater] of found.entries()) {
    if (i % CRATERS_IN_PIECE === 0) yield;
    stamp(crater, terrain, eye, pixels, radius, slopes);
  }
  return slopes;
}

/** Craters on this side of the planet. A young one wipes out the older ones below it, so it comes last. */
function* facing(
  { craters, look }: Terrain,
  { toward }: Eye,
  radius: number,
): Generator<void, Crater[]> {
  const found: Crater[] = [];
  let asked = 0;
  const least = (SMALLEST * look.radius) / radius;
  for (const [layer, side] of SIDES.entries()) {
    if ((LARGEST * look.radius) / side < least) break;
    for (let face = 0; face < 6; face += 1)
      for (let i = 0; i < side * side; i += 1) {
        if ((asked += 1) % PLACES_IN_PIECE === 0) yield;
        const crater = craters.at(layer, face, i % side, Math.floor(i / side));
        if (!crater || crater.radius < least) continue;
        const { direction: d } = crater;
        if (d[0] * toward[0] + d[1] * toward[1] + d[2] * toward[2] > 0) found.push(crater);
      }
  }
  return found.sort((a, b) => b.age * b.radius - a.age * a.radius);
}

function stamp(
  { direction, radius: meters, age }: Crater,
  { craters: { numbers }, look }: Terrain,
  eye: Eye,
  pixels: number,
  radius: number,
  slopes: Float32Array,
): void {
  const size = (meters / look.radius) * radius;
  const across = (a: Vector): number =>
    a[0] * direction[0] + a[1] * direction[1] + a[2] * direction[2];
  const middle = pixels / 2;
  const column = middle + across(eye.right) * radius;
  const row = middle - across(eye.up) * radius;
  const reach = REACH * size + 1;
  const floor = floorOf(meters, numbers);
  // An edge sharper than a pixel would break into steps.
  const round = Math.max(rounded(age), 0.6 / size);
  // The smallest come in little by little, or they would be single dark pixels.
  const deep = DEEPER * worn(age) * smoothstep(SMALLEST * 0.7, SMALLEST * 1.8, size);
  const wide = smoothstep(1.1, 2.4, meters / numbers.flatter) * (1 - age);
  const [firstRow, lastRow] = [
    Math.max(Math.floor(row - reach), 0),
    Math.min(row + reach, pixels - 1),
  ];
  const [first, last] = [
    Math.max(Math.floor(column - reach), 0),
    Math.min(column + reach, pixels - 1),
  ];
  const d: Place = [0, 0, 0];
  for (let r = firstRow; r <= lastRow; r += 1)
    for (let c = first; c <= last; c += 1) {
      const x = (c + 0.5 - middle) / radius;
      const y = (middle - r - 0.5) / radius;
      if (x * x + y * y > 1.05) continue;
      lookAt(eye, x, y, d);
      const vx = d[0] - direction[0];
      const vy = d[1] - direction[1];
      const vz = d[2] - direction[2];
      const away = Math.sqrt(vx * vx + vy * vy + vz * vz);
      const far = (away * look.radius) / meters;
      if (far >= REACH) continue;
      profile(far, floor, round, wide);
      const slope = (deep * profileSlope()) / Math.max(away, 1e-6);
      const left = 1 - smoothstep(REACH, 1, far);
      const at = (r * pixels + c) * 4;
      slopes[at] = slopes[at]! * left + slope * vx;
      slopes[at + 1] = slopes[at + 1]! * left + slope * vy;
      slopes[at + 2] = slopes[at + 2]! * left + slope * vz;
      const young = (1 - age) * (1 - age) * smoothstep(1.5, 0.9, far);
      slopes[at + 3] = slopes[at + 3]! * left + 0.22 * young;
    }
}

/** Bright dust that the youngest craters have thrown over dark, old ground, from 0 to 1. */
export function raysOf(terrain: Terrain): ((d: Vector) => number) | null {
  const young = terrain.craters.withRays();
  if (young.length === 0) return null;
  const noise = new Noise(terrain.look.key, 'globe-rays');
  const evenly = (value: number): number => smoothstep(-0.6, 0.6, value);
  return (d) => {
    let bright = 0;
    for (const [i, { direction, radius }] of young.entries()) {
      const vx = d[0] - direction[0];
      const vy = d[1] - direction[1];
      const vz = d[2] - direction[2];
      const away = Math.sqrt(vx * vx + vy * vy + vz * vz);
      const r = (away * terrain.look.radius) / radius;
      if (r > 16) continue;
      const k = 3.6 / Math.max(away, 1e-4);
      const ray = evenly(
        noise.value(vx * k + i * 1.5, vy * k, vz * k) +
          0.5 * noise.value(vx * k * 2 + i, vy * k * 2, vz * k * 2),
      );
      const fine = evenly(noise.value(vx * k * 4 + i, vy * k * 4, vz * k * 4));
      const far = 3 + 13 * ray * ray;
      const streak =
        smoothstep(0.5, 0.75, ray * 0.55 + fine * 0.45) * smoothstep(far, 0.2 * far, r);
      bright = Math.max(bright, streak, 0.8 * smoothstep(3.7, 1.5, r));
    }
    return bright;
  };
}
