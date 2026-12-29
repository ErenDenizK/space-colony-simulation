/**
 * Which temperature a thermal camera shows as which gray.
 *
 * A real camera counts the temperatures in its picture, spends most of its grays on those that fill
 * much of it, and leaves out the few that lie far away from all others. This one does not read its
 * picture back. It knows what stands around the eye and how warm that is, so the grays follow from
 * the scene alone: they never flicker, and the same view always looks the same.
 */

import { clamp, lerp, smoothstep } from '../../core/math.ts';

/** Steps of the curve from the coldest to the warmest gray. */
export const TONES = 512;
/** The curve never spreads fewer kelvin than this over all grays, or it would show only noise. */
const LEAST_RANGE = 6;
/**
 * Shares of the picture that may be pure black or white. Something hot that comes into view reaches
 * them one after the other, so the range opens step by step and never jumps.
 */
const BLACK = [0.003, 0.03] as const;
const WHITE = [0.001, 0.012] as const;
const STAGES = 24;
/** Share of the grays that go evenly over all temperatures, so that a stove differs from a face. */
const EVEN = 0.3;
/** Exponents by which the curve may bend, up or down. */
const BENDS = [0.65, 1.9] as const;
/** Gray at which a scene lies that is too even to fill the range. */
const MIDDLE = 0.45;

/** How far a temperature reaches into its neighbors, as a share of the range. */
const SOFT = 0.025;
const WITHIN: readonly number[] = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];

const STEP = 0.1;
const HOTTEST = 700;

/** Counts how much of a picture has which temperature. */
export class Tally {
  private readonly bins = new Float32Array(HOTTEST / STEP + 2);
  private lowest = this.bins.length;
  private highest = 0;

  /** Adds a part of the picture whose temperatures lie evenly around a middle, in kelvin. */
  add(kelvin: number, share: number, spread = 0): void {
    if (!(share > 0)) return;
    for (const [off, part] of spread > 0 ? AROUND : ALONE) {
      const at = clamp((kelvin + off * spread) / STEP, 0, this.bins.length - 2);
      const low = Math.floor(at);
      this.bins[low]! += share * part * (low + 1 - at);
      this.bins[low + 1]! += share * part * (at - low);
      this.lowest = Math.min(this.lowest, low);
      this.highest = Math.max(this.highest, low + 1);
    }
  }

  /** The curve for this picture. */
  curve(): ToneCurve {
    const { bins, lowest, highest } = this;
    if (highest < lowest) return { low: 0, high: LEAST_RANGE, tones: line(0, 1) };
    // `below[i]` is all that is colder than the bottom of bin i.
    const below = new Float64Array(highest - lowest + 2);
    for (let i = lowest; i <= highest; i += 1)
      below[i - lowest + 1] = below[i - lowest]! + bins[i]!;
    const all = below.at(-1)!;
    const shareBelow = (kelvin: number): number => {
      const at = clamp(kelvin / STEP - lowest + 0.5, 0, below.length - 1.001);
      const i = Math.floor(at);
      return (below[i]! + (below[i + 1]! - below[i]!) * (at - i)) / all;
    };
    const kelvinAt = (share: number): number => {
      let [low, high] = [(lowest - 1) * STEP, (highest + 1) * STEP];
      for (let i = 0; i < 24; i += 1) {
        const middle = (low + high) / 2;
        if (shareBelow(middle) < share) low = middle;
        else high = middle;
      }
      return (low + high) / 2;
    };
    const meanAt = (from: number, to: number): number => {
      let sum = 0;
      for (let i = 0; i < STAGES; i += 1)
        sum += kelvinAt(from + ((to - from) * (i + 0.5)) / STAGES);
      return sum / STAGES;
    };
    const low = meanAt(...BLACK);
    const high = Math.max(meanAt(1 - WHITE[1], 1 - WHITE[0]), low + 0.5);
    const each = (high - low) / TONES;
    const steepest = each / LEAST_RANGE;
    // Few temperatures stand for many. Without this, each of them would be a step in the curve.
    const soft = (high - low) * SOFT;
    const softBelow = (kelvin: number): number =>
      WITHIN.reduce((sum, off) => sum + shareBelow(kelvin + off * soft), 0) / WITHIN.length;
    const counts = Array.from({ length: TONES + 1 }, (_, i) => softBelow(low + i * each));
    const counted = counts.at(-1)! - counts[0]!;
    const steps = Array.from({ length: TONES }, (_, i) => {
      const part = counts[i + 1]! - counts[i]!;
      return Math.min(EVEN / TONES + ((1 - EVEN) * part) / Math.max(counted, 1e-9), steepest);
    });
    const used = steps.reduce((sum, step) => sum + step, 0);
    // A scene of small differences lies in the middle. Wherever there is something much colder, such as
    // space around a planet, that is black.
    let tone = (1 - used) * MIDDLE * (1 - smoothstep(2, 5, (high - low) / LEAST_RANGE));
    const even = Float32Array.from({ length: TONES + 1 }, (_, i) => (tone += steps[i - 1] ?? 0));
    // Half of the picture is darker than the middle, so that it looks neither washed out nor drowned.
    const half = toneOf({ low, high, tones: even }, kelvinAt(0.5));
    const bends = clamp(Math.log(0.5) / Math.log(clamp(half, 0.01, 0.99)), ...BENDS);
    const tones = even.map((one) => Math.max(0, one) ** bends);
    return { low, high, tones };
  }
}

/** What an even patch of the picture looks like to the tally: five of its temperatures. */
const AROUND = [
  [-1.4, 0.12],
  [-0.65, 0.24],
  [0, 0.28],
  [0.65, 0.24],
  [1.4, 0.12],
] as const;
const ALONE = [[0, 1]] as const;

const line = (from: number, to: number): Float32Array =>
  Float32Array.from({ length: TONES + 1 }, (_, i) => from + ((to - from) * i) / TONES);

export interface ToneCurve {
  /** Kelvin at the first and at the last step of the curve. */
  low: number;
  high: number;
  /** Gray from 0 to 1 at each step. */
  tones: Float32Array;
}

/** Gray of a temperature. The shader reads the same curve. */
export function toneOf({ low, high, tones }: ToneCurve, kelvin: number): number {
  const at = clamp((kelvin - low) / (high - low), 0, 1) * TONES;
  const i = Math.min(TONES - 1, Math.floor(at));
  return tones[i]! + (tones[i + 1]! - tones[i]!) * (at - i);
}

/** Share of the box around a building that the building itself fills, seen from the front. */
const FILLS_BOX = 0.55;

/**
 * Share of a picture that a thing fills, from 0 to 1. `at` is its middle in clip space, `meters` its
 * distance from the camera, and `size` how wide and high it would be one meter away, in pictures of
 * width 2. The answer changes slowly while somebody walks past, so the range of the camera does too.
 */
export function fillsOf(
  at: { x: number; y: number; w: number },
  meters: number,
  size: readonly [number, number],
): number {
  if (at.w <= 1) return 0;
  // The front is closer than the middle.
  const away = Math.max(meters - 0.15 * size[0], 0.4 * meters);
  const covers = (middle: number, wide: number): number =>
    Math.max(0, Math.min(1, middle + wide / 2) - Math.max(-1, middle - wide / 2)) / 2;
  const box = covers(at.x / at.w, size[0] / away) * covers(at.y / at.w, size[1] / away);
  // Whoever stands right before a wall sees nothing else.
  return box * lerp(FILLS_BOX, 1, smoothstep(0.5, 1, box)) * smoothstep(1, 4, at.w);
}
