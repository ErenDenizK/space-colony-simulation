/**
 * Reads a drawn picture and counts what makes a planet look like a photograph from space: how bright
 * sea, land, and clouds are beside each other, how much detail they have, and how wide the air is.
 */

import { inflateSync } from 'node:zlib';
import type { LabShot } from '../../src/app/lab.ts';
import type { Rgb } from '../../src/view/look.ts';

export interface Picture {
  width: number;
  height: number;
  /** Red, green, and blue of each pixel, row by row from the top, from 0 to 255. */
  codes: Uint8Array;
}

/** Left, top, width, and height of a part of a picture, in pixels. */
export type Area = readonly [left: number, top: number, width: number, height: number];

/**
 * Reads the PNGs that a canvas gives: 8 bits, with or without a fourth channel, not interlaced. See
 * https://www.w3.org/TR/png-3/ for the filters of the lines.
 */
export function readPng(file: Buffer): Picture {
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  const channels = { 2: 3, 6: 4 }[file[25]!];
  if (file[24] !== 8 || !channels || file[28] !== 0) throw new Error('Not a PNG from a canvas.');
  const parts: Buffer[] = [];
  for (let at = 8; at < file.length;) {
    const size = file.readUInt32BE(at);
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT')
      parts.push(file.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const line = width * channels;
  let above = new Uint8Array(line);
  const codes = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    const from = y * (line + 1);
    const filter = raw[from]!;
    const here = new Uint8Array(raw.subarray(from + 1, from + 1 + line));
    for (let i = 0; i < line; i += 1) {
      const a = i < channels ? 0 : here[i - channels]!;
      const b = above[i]!;
      const c = i < channels ? 0 : above[i - channels]!;
      if (filter === 1) here[i]! += a;
      else if (filter === 2) here[i]! += b;
      else if (filter === 3) here[i]! += (a + b) >> 1;
      else if (filter === 4) {
        const [da, db, dc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
        here[i]! += da <= db && da <= dc ? a : db <= dc ? b : c;
      }
    }
    for (let x = 0; x < width; x += 1)
      for (let c = 0; c < 3; c += 1) codes[(y * width + x) * 3 + c] = here[x * channels + c]!;
    above = here;
  }
  return { width, height, codes };
}

/** The same picture with one pixel for each square of `by` pixels, which hold its mean color. */
export function shrunk({ width, height, codes }: Picture, by: number): Picture {
  const [wide, high] = [Math.floor(width / by), Math.floor(height / by)];
  const small = new Uint8Array(wide * high * 3);
  for (let at = 0; at < small.length; at += 1) {
    const [x, y] = [Math.floor(at / 3) % wide, Math.floor(at / 3 / wide)];
    let sum = 0;
    for (let i = 0; i < by * by; i += 1)
      sum += codes[((y * by + Math.floor(i / by)) * width + x * by + (i % by)) * 3 + (at % 3)]!;
    small[at] = Math.round(sum / (by * by));
  }
  return { width: wide, height: high, codes: small };
}

export type Kind = 'sea' | 'land' | 'cloud';

/** What is darker than this is night or space. */
const LEAST_CODE = 24;

/** Wet lowland is nearly gray, but darker than a cloud and a little redder. */
const WET = { red: 1.13, light: 180 };

/**
 * Tells sea, land, and cloud apart by color. It holds for yellow land and white clouds under a
 * yellow star. Other worlds need areas that somebody has marked by hand.
 */
export function kindOf(red: number, green: number, blue: number): Kind | null {
  const most = Math.max(red, green, blue);
  if (most < LEAST_CODE) return null;
  if (blue > 1.35 * red) return 'sea';
  if (red > 1.28 * blue) return 'land';
  if (red > WET.red * blue && brightnessOf(red, green, blue) < WET.light) return 'land';
  const isPale = most - Math.min(red, green, blue) < 0.14 * most;
  return isPale && brightnessOf(red, green, blue) > 150 ? 'cloud' : null;
}

const brightnessOf = (red: number, green: number, blue: number): number =>
  0.2126 * red + 0.7152 * green + 0.0722 * blue;

export interface Counted {
  pixels: number;
  mean: Rgb;
  /** The middle value of each channel. */
  median: Rgb;
  /** Mean color of the darkest and of the brightest twentieth. */
  darkest: Rgb;
  brightest: Rgb;
  /** Mean change of the brightness between a pixel and the next one of the same kind, in codes. */
  change: number;
}

/**
 * Counts the pixels of one kind, or those that a rule picks, or all of an area. Gives null where
 * there are next to none.
 */
export function count(
  { width, height, codes }: Picture,
  which: Kind | ((red: number, green: number, blue: number) => boolean) | null,
  [left, top, wide, high]: Area = [0, 0, width, height],
): Counted | null {
  const chosen = new Uint8Array(width * height);
  const light = new Float32Array(width * height);
  const places: number[] = [];
  for (let y = top; y < Math.min(top + high, height); y += 1)
    for (let x = left; x < Math.min(left + wide, width); x += 1) {
      const at = y * width + x;
      const [r, g, b] = [codes[at * 3]!, codes[at * 3 + 1]!, codes[at * 3 + 2]!];
      if (typeof which === 'function' ? !which(r, g, b) : which && kindOf(r, g, b) !== which)
        continue;
      chosen[at] = 1;
      light[at] = brightnessOf(r, g, b);
      places.push(at);
    }
  if (places.length < 100) return null;
  let sum = 0;
  let pairs = 0;
  for (const at of places)
    for (const next of [at + 1, at + width]) {
      if (next >= chosen.length || !chosen[next] || (next === at + 1 && next % width === 0))
        continue;
      sum += Math.abs(light[next]! - light[at]!);
      pairs += 1;
    }
  places.sort((a, b) => light[a]! - light[b]!);
  const few = Math.ceil(places.length / 20);
  const channel = (c: number): number[] => places.map((at) => codes[at * 3 + c]!);
  const mean = (some: readonly number[]): Rgb =>
    [0, 1, 2].map(
      (c) => some.reduce((total, at) => total + codes[at * 3 + c]!, 0) / some.length,
    ) as unknown as Rgb;
  return {
    pixels: places.length,
    mean: mean(places),
    median: [0, 1, 2].map((c) => middle(channel(c))) as unknown as Rgb,
    darkest: mean(places.slice(0, few)),
    brightest: mean(places.slice(-few)),
    change: sum / Math.max(pairs, 1),
  };
}

function middle(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[values.length >> 1]!;
}

/** Share of the pixels in which a channel is brighter than 250. */
export function burnt({ codes }: Picture): number {
  let sum = 0;
  for (let at = 0; at < codes.length; at += 3)
    if (Math.max(codes[at]!, codes[at + 1]!, codes[at + 2]!) > 250) sum += 1;
  return sum / (codes.length / 3);
}

type Space = NonNullable<LabShot['space']>;
type Vector = readonly [number, number, number];

const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (from: Vector, way: Vector, far: number): Vector =>
  [0, 1, 2].map((i) => from[i]! + way[i]! * far) as unknown as Vector;
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vector): Vector => along([0, 0, 0], a, 1 / Math.sqrt(dot(a, a)));

/**
 * The eye of a view in space, as `poseInSpace` of the lab places it. Lengths count in radii from the
 * middle of the planet, y points up at the town, and the star stands over the z axis.
 */
function eyeOf({ radii, height, fromStar, toMiddle }: Space): Record<'eye' | 'ahead', Vector> {
  const [turn, climb] = [(fromStar * Math.PI) / 180, (height * Math.PI) / 180];
  const flat = Math.cos(climb) * radii;
  const eye: Vector = [Math.sin(turn) * flat, 1 + Math.sin(climb) * radii, Math.cos(turn) * flat];
  return { eye, ahead: unit(along([0, 1 - toMiddle, 0], eye, -1)) };
}

/** Where the eye looks through a place of the picture. */
function rayAt(space: Space, { width, height }: Picture, x: number, y: number): Vector {
  const { ahead } = eyeOf(space);
  const right = unit(cross(ahead, [0, 1, 0]));
  const lens = Math.tan((space.fov * Math.PI) / 360) / (height / 2);
  const aside = along(ahead, right, (x - width / 2) * lens);
  return unit(along(aside, cross(right, ahead), (height / 2 - y) * lens));
}

/**
 * Height of the star, as a sine, over the ground in the middle of an area. `sine` is its height over
 * the town. Null if the eye looks past the planet there.
 */
export function sineIn(
  picture: Picture,
  space: Space,
  sine: number,
  [left, top, wide, high]: Area = [0, 0, picture.width, picture.height],
): number | null {
  const { eye } = eyeOf(space);
  const ray = rayAt(space, picture, left + wide / 2, top + high / 2);
  const b = dot(eye, ray);
  const inside = b * b - dot(eye, eye) + 1;
  if (inside < 0) return null;
  return dot(along(eye, ray, -b - Math.sqrt(inside)), [0, sine, Math.sqrt(1 - sine * sine)]);
}

const SECTORS = 72;

/**
 * Width of the air beside the planet, in radii: how far out blue stays above 30. It is measured in
 * sectors all around, and the middle one of the wider half counts, because the other half may lie in
 * the night. Null if the picture does not hold most of the rim.
 */
export function rimOf(picture: Picture, space: Space): number | null {
  const { width, height, codes } = picture;
  const { eye } = eyeOf(space);
  const far = Math.sqrt(dot(eye, eye));
  /** The planet's middle, as the eye sees it, and two directions beside it. */
  const center = unit(along([0, 0, 0], eye, -1));
  const right = unit(cross(center, [0, 1, 0]));
  const up = cross(right, center);
  const widest = new Float64Array(SECTORS).fill(-1);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const ray = rayAt(space, picture, x + 0.5, y + 0.5);
      const cosine = dot(ray, center);
      const beside = far * Math.sqrt(Math.max(1 - cosine * cosine, 0)) - 1;
      // Farther out, blue belongs to a star or to another planet.
      if (beside < 0 || beside > 0.5) continue;
      const turn = Math.atan2(dot(ray, right), dot(ray, up)) / (2 * Math.PI) + 0.5;
      const sector = Math.min(Math.floor(turn * SECTORS), SECTORS - 1);
      const blue = codes[(y * width + x) * 3 + 2]!;
      widest[sector] = Math.max(widest[sector]!, blue > 30 ? beside : 0);
    }
  const known = [...widest].filter((wide) => wide >= 0).sort((a, b) => b - a);
  return known.length < SECTORS / 2 ? null : known[Math.floor(known.length / 4)]!;
}
