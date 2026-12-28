/**
 * The gray day. SKETCH: what is marked "by hand" below has to become a law, see the report of the sketch.
 *
 * A deck of clouds is a lamp of its own. How deep it stands over a town says how much light comes through,
 * the water in it and the ground below it say in which color, and the wind at its foot draws it into rolls.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import { cloudDepthAt, cloudGrowth, openToward } from './clouds.ts';
import type { Look, Rgb } from './look.ts';
import { throughWater } from './storm-light.ts';
import type { Vector } from './terrain.ts';
import { groundAt, terrainOf, type WorldData } from './world.ts';

export type LidKind = 'today' | 'lamps' | 'line';

/** The trial that the lab draws. By hand. */
export const lid = {
  kind: 'today' as LidKind,
  /** How far lamps are switched on by day, from 0 to 1. Law: by the light that arrives, see `lampsBy`. */
  lamps: 0,
  /** Share of light that the deepest part of a deck lets through against a usual one. */
  lets: 0.3,
  /** Water that such a deck holds, in millimeters, as a deep cloud of rain does (`storm-light.ts`). */
  millimeters: 16,
  /** Meters from roll to roll, as a multiple of the height of the deck. */
  rolls: 1.5,
  /** Height of the foot of the deck over the ground, in meters, or 0 for the usual one. */
  foot: 0,
  /** Loss of light per meter in the damp air that lies on the ground. */
  mist: 0,
  /** Meters over which it falls to a third. */
  lies: 90,
  /** Light in that air, as a share of what the whole deck sends down on average. */
  pale: 1,
  /** Brightness of the halo of a lamp in it, against the usual 3 by day and 60 by night. */
  halo: 3,
  /** Lamps that people turn up under a lid, against those of a night. */
  bright: 1,
  /** How far the eye follows the light down: 0 not at all, 1 all of the way. */
  follows: 0.55,
  /** How far the eye closes for a bright line along the horizon. */
  guards: 0.6,
  /** How far an eye under lamps takes the color of its lamps for white. */
  lampWhite: 0,
  /** How far lamps are seen against the color that the eye is used to. */
  lampSeen: 0,
  /** What an eye under smog settles for, against today. */
  smog: 0.5,
  /** What the last picture had, for the lab to tell. */
  seen: [] as number[],
};

const KINDS: Record<LidKind, Partial<typeof lid>> = {
  today: {},
  lamps: {
    bright: 2,
    lets: 0.14,
    millimeters: 30,
    follows: 0.85,
    lampWhite: 0.1,
    guards: 0.3,
    mist: 0.0018,
    pale: 1.35,
    halo: 90,
    lampSeen: 0.3,
    smog: 0.6,
  },
  line: { bright: 1.5, lets: 0.14, millimeters: 12, follows: 0.65, guards: 0.6, lampWhite: 0.08 },
};
const usual = { ...lid };

export function tryLid(kind: LidKind = 'today', by: Partial<typeof lid> = {}): void {
  Object.assign(lid, usual, KINDS[kind], by, { kind });
}

/**
 * How far a town has switched on its lamps, for so much light on level ground outside, in lux. A room gets
 * about a fiftieth of that. People reach for a lamp somewhere between 200 and 50 lux at the table.
 */
export function lampsBy(lux: number): number {
  const inside = Math.log2(Math.max(lux, 1) / 50);
  return smoothstep(Math.log2(200), Math.log2(50), inside);
}

/** The look of a world on a day so damp that its clouds come down. */
export function sunkLook(look: Look): Look {
  if (lid.kind === 'today' || lid.foot <= 0 || look.cloud.coverage <= 0.01) return look;
  const { base, top } = look.cloud;
  return { ...look, cloud: { ...look.cloud, base: lid.foot, top: lid.foot + (top - base) } };
}

const AROUND: readonly Vector[] = [
  [0, 1, 0],
  ...[0, 1, 2, 3, 4, 5].map((k): Vector => {
    const turn = (k * Math.PI) / 3;
    return [0.6 * Math.sin(turn), 0.8, 0.6 * Math.cos(turn)];
  }),
];

/** How deep the deck stands over a town, from 0 to 1. `rankAt` tells the weather, see `openToward`. */
export function deepOver(rankAt: (toward: Vector) => number, look: Look): number {
  const { coverage } = look.cloud;
  if (coverage <= 0.02 || lid.kind === 'today') return 0;
  const growth = cloudGrowth(look.cloud);
  // A deck without gaps is a lid, however thin, and a deep one is a heavy lid.
  const closed =
    1 - AROUND.reduce((sum, to) => sum + openToward(rankAt, look, to), 0) / AROUND.length;
  const mean =
    AROUND.reduce((sum, toward) => {
      const place = clamp((rankAt(toward) - 1 + coverage) / coverage, 0, 1);
      return sum + cloudDepthAt(place, growth);
    }, 0) / AROUND.length;
  return smoothstep(0.35, 0.85, closed) * lerp(0.72, 1, smoothstep(0.5, 8, mean));
}

const skylines = new WeakMap<WorldData, number[]>();
const WAYS = 32;

/** Sine of the height of the hills around a town, for directions that start in the south and go east. */
export function skylineOf(world: WorldData): number[] {
  const known = skylines.get(world);
  if (known) return known;
  const terrain = terrainOf(world);
  const eye = groundAt(world, terrain, 0, 0) + 6;
  const line = Array.from({ length: WAYS }, (_, k) => {
    const turn = (k / WAYS) * 2 * Math.PI;
    let most = -1;
    for (let far = 80; far < 12_000; far *= 1.15) {
      const rise = groundAt(world, terrain, Math.sin(turn) * far, Math.cos(turn) * far) - eye;
      most = Math.max(most, rise / Math.hypot(far, rise));
    }
    return most;
  });
  skylines.set(world, line);
  return line;
}

/** How much of the sky low above the horizon is open where the eye looks, from 0 to 1. */
export function lineAhead(
  rankAt: (toward: Vector) => number,
  look: Look,
  inView: Vector,
  skyline: readonly number[],
): number {
  const heading = Math.atan2(inView[0], inView[2]);
  let sum = 0;
  let count = 0;
  for (const up of [0.03, 0.08, 0.16])
    for (const aside of [-0.45, -0.22, 0, 0.22, 0.45]) {
      count += 1;
      const at = Math.round(((heading + aside) / (2 * Math.PI)) * WAYS);
      if (skyline[((at % WAYS) + WAYS) % WAYS]! > up) continue;
      const flat = Math.sqrt(1 - up * up);
      sum += openToward(rankAt, look, [
        Math.sin(heading + aside) * flat,
        up,
        Math.cos(heading + aside) * flat,
      ]);
    }
  return sum / count;
}

/**
 * Color of the light that comes out of a deck where it is deepest, its brightest channel at 1. Drops
 * swallow red, and light goes up and down between the deck and the ground and takes on the color of that.
 */
export function lidColor(ground: Rgb): Rgb {
  const water = throughWater('water', lid.millimeters);
  const color = water.map((c, i) => c / (1 - 0.75 * ground[i]!)) as unknown as Rgb;
  const most = Math.max(...color);
  return color.map((c) => c / most) as unknown as Rgb;
}

export const letsBy = (deep: number): number => lerp(1, lid.lets, deep);
