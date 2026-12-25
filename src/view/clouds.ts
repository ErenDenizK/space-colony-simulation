/**
 * Where the clouds are: one map around the whole planet.
 *
 * Fast rotation stretches clouds into bands and curls them into storms. A
 * planet that always faces its star gathers them on the hot side. The map
 * covers exactly the share of the sky that the parameters ask for.
 */

import type { PlanetParameters } from '../core/planet/parameters.ts';
import { RandomStream } from '../core/random.ts';
import { clamp, smoothstep } from '../core/math.ts';
import type { Look } from './look.ts';
import { Noise } from './noise.ts';
import type { SiteFrame } from './terrain.ts';

export interface CloudMap {
  width: number;
  height: number;
  /** 0 is where clouds form last, 255 where they form first, with an even spread. */
  data: Uint8Array<ArrayBuffer>;
  /** Turns the map around the planet's axis, in radians. */
  turn: number;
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

export function buildCloudMap(
  look: Look,
  parameters: PlanetParameters,
  frame: SiteFrame,
): CloudMap | null {
  if (look.cloud.coverage <= 0.01) return null;
  const random = new RandomStream(look.key, 'clouds');
  const noise = new Noise(look.key, 'cloud-field');
  const bend = new Noise(look.key, 'cloud-bend');
  const locked = parameters.tidallyLocked;
  // Slow planets have wide, lazy patterns. Fast ones have narrow bands and many storms.
  const spin = locked ? 0.15 : clamp(24 / Math.max(parameters.rotationHours, 6), 0.05, 2.2);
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

  const raw = new Float32Array(WIDTH * HEIGHT);
  for (let row = 0; row < HEIGHT; row += 1) {
    const latitude = ((row + 0.5) / HEIGHT - 0.5) * Math.PI;
    const flat = Math.cos(latitude);
    for (let column = 0; column < WIDTH; column += 1) {
      const longitude = ((column + 0.5) / WIDTH - 0.5) * Math.PI * 2;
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
        const pull = Math.exp(-away / size);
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
      let value = noise.value(px * 2.3, py * 2.3, pz * 2.3);
      value += 0.55 * noise.value(px * 5.1 + 9, py * 5.1, pz * 5.1);
      value += 0.34 * noise.value(px * 11.3, py * 11.3 + 5, pz * 11.3);
      value += 0.2 * noise.value(px * 24, py * 24, pz * 24 + 3);
      value += 0.11 * noise.value(px * 51 + 2, py * 51, pz * 51);
      value += core;
      if (locked) value += 0.75 * smoothstep(-0.1, 0.95, pole);
      else value += 0.16 * Math.cos(latitude * 6) * smoothstep(0.1, 1, spin);
      raw[row * WIDTH + column] = value;
    }
  }
  const data = spreadEvenly(raw);
  return { width: WIDTH, height: HEIGHT, data, turn: chooseTurn(data, look, frame, locked) };
}

/** Replaces values by their rank over the sphere, so that a threshold is a share of the sky. */
function spreadEvenly(raw: Float32Array): Uint8Array<ArrayBuffer> {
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
  const data = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1)
    data[i] = Math.round((weights[Math.floor((raw[i]! - lowest) / step)]! / sum) * 255);
  return data;
}

/** Distances from a town, in radians, at which clouds may hide its coast. The last is 12 degrees. */
const COAST_RINGS = [0.045, 0.09, 0.13, 0.17, 0.21];
/** Share of that coast that clouds may cover and still leave its shape to be seen. */
const COAST_VEIL = 0.4;

/**
 * Picks the moment of the weather in which the settlement can be seen from
 * space, if this sky has gaps at all. Where the star never moves, its light
 * should find a gap too. By a sea, the coast around the town should be seen as well.
 */
function chooseTurn(data: Uint8Array, look: Look, frame: SiteFrame, locked: boolean): number {
  const edge = (1 - look.cloud.coverage) * 255;
  const latitude = Math.asin(clamp(frame.up[1], -1, 1));
  const longitude = Math.atan2(frame.up[2], frame.up[0]);
  const read = (lat: number, lon: number): number => {
    const row = clamp(Math.floor((lat / Math.PI + 0.5) * HEIGHT), 0, HEIGHT - 1);
    const column = Math.floor((lon / (Math.PI * 2) + 0.5) * WIDTH);
    return data[row * WIDTH + (((column % WIDTH) + WIDTH) % WIDTH)]!;
  };
  // The star of a locked planet stands over its pole. This is where its rays cross the clouds.
  const climb = (0.5 * (look.cloud.base + look.cloud.top)) / Math.max(frame.up[1], 0.12);
  const sunward = climb / look.radius;
  const moments: { turn: number; near: number; around: number; hidden: number }[] = [];
  const byCoast = look.sea.kind !== 'none';
  for (let i = 0; i < 90; i += 1) {
    const turn = (i / 90) * Math.PI * 2;
    let near = 0;
    let around = 0;
    let veiled = 0;
    for (let k = 0; k < 16; k += 1) {
      const angle = (k / 16) * Math.PI * 2;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const widen = 1 / Math.max(0.2, Math.cos(latitude));
      for (const r of [0, 0.045, 0.09]) {
        near += Math.max(0, read(latitude + s * r, longitude + turn + c * r * widen) - edge + 12);
      }
      if (byCoast)
        for (const r of COAST_RINGS)
          if (read(latitude + s * r, longitude + turn + c * r * widen) > edge) veiled += r;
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
    const share = veiled / (16 * COAST_RINGS.reduce((sum, r) => sum + r, 0));
    moments.push({ turn, near, around, hidden: Math.max(0, share - COAST_VEIL) });
  }
  // Of all the moments that are clear enough, the one with the most weather around the gap.
  const clear = Math.min(...moments.map(({ near }) => near)) + 420;
  const open = moments.filter(({ near }) => near <= clear);
  const least = Math.min(...open.map(({ hidden }) => hidden));
  return open
    .filter(({ hidden }) => hidden <= least)
    .reduce((best, moment) => (moment.around > best.around ? moment : best)).turn;
}
