/** Storms in the picture: how thick the air is on a day, and how light travels through it then. */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { ColonyState } from '../core/colony/types.ts';
import type { KnownStorm } from '../core/planet/weather-course.ts';
import { buildAirTables, type AirTable, type AirTables } from './air.ts';
import { bentLeft } from './grains.ts';
import type { Look, Medium, Rgb } from './look.ts';

/** Depths of a storm overhead for which the air is worked out ahead of time. */
const DEPTHS = [1.3, 4, 10] as const;
/** Days in which a storm rises, and in which its dust settles. */
const RISE_DAYS = 4;
const SETTLE_DAYS = 14;
/** Days after which nothing is left of its cloud, nor of the turns of its lows, on the slowest planet. */
const LINGER_DAYS = 35;

/** The air of one planet in several storms, the thinnest one first. */
export type StormAir = readonly AirTables[];

/**
 * Light that dust only nudges forward goes on almost as before, and after many such nudges it
 * comes from everywhere. So a storm counts with a part of its depth, and hardly sends light in one
 * direction. The light at noon then falls to 0.4 at a depth of 4 and to 0.17 at 8, close to what
 * is worked out for Mars (Appelbaum and Flood 1990, from memory).
 */
const STORM_SHARE = 0.45;
const STORM_FORWARD = 0.1;
/** How much higher than calm haze the dust of a great storm rises. */
const STORM_LOFT = 0.6;
/** Storms lift coarse grains too. They swallow more light, blue above all: the day turns brown. */
const STORM_GRAIN = [1, 1.25, 2.3] as const;

/** How far a storm of clouds and drops has come, from 0 to 1. */
export function wetStorm(look: Look, depth: number): number {
  return look.stormFog > 0 ? -Math.expm1(-0.55 * depth) : 0;
}

/** The haze of a planet with a storm in it. The storm carries what hangs there in calm weather. */
export function hazeIn(look: Look, depth: number): Medium {
  const { haze, storm, stormFog } = look;
  const channels = [0, 1, 2] as const;
  if (stormFog > 0) {
    // Drops are heavy. Fog lies low, so hills rise out of it, and light passes on through it.
    const wet = wetStorm(look, depth);
    const extinction = channels.map((c) => haze.extinction[c] + stormFog * wet);
    const share = channels.map((c) => (stormFog * wet) / extinction[c]!);
    return {
      scaleHeight: haze.scaleHeight * lerp(1, 0.4, wet * smoothstep(0.3, 0.8, share[1]!)),
      extinction: extinction as unknown as Rgb,
      albedo: channels.map((c) => lerp(haze.albedo[c], 0.99, share[c]!)) as unknown as Rgb,
      forward: channels.map((c) => lerp(haze.forward[c], 0.72, share[c]!)) as unknown as Rgb,
      bent: bentLeft(haze.bent, 1 - share[1]!),
    };
  }
  const strength = smoothstep(0, 4, depth);
  const loft = 1 + STORM_LOFT * strength;
  const added = channels.map((c) => storm[c] * depth * STORM_SHARE);
  const extinction = channels.map((c) => haze.extinction[c] + added[c]!);
  const forward = channels.map(
    (c) =>
      (haze.forward[c] * haze.extinction[c] + STORM_FORWARD * added[c]!) /
      Math.max(extinction[c]!, 1e-12),
  );
  return {
    scaleHeight: haze.scaleHeight * loft,
    // The same dust, spread over more height, is thinner at each point.
    extinction: extinction.map((value) => value / loft) as unknown as Rgb,
    albedo: channels.map((c) =>
      Math.pow(haze.albedo[c], lerp(1, STORM_GRAIN[c], strength)),
    ) as unknown as Rgb,
    forward: forward as unknown as Rgb,
    // Only the dust of calm days bends light where one can see it. What a storm adds turns light aside so
    // often that nothing is left of any heart, and so its star drowns.
    bent: bentLeft(
      haze.bent,
      (haze.extinction[1] / Math.max(extinction[1]!, 1e-12)) * (1 - strength),
    ),
  };
}

export function buildStormAir(look: Look): StormAir {
  return DEPTHS.map((depth) => buildAirTables({ ...look, haze: hazeIn(look, depth) }));
}

/** Where storms are written down. */
export type StormRecord = Pick<ColonyState, 'environment'>;

/** How deep the storm over the settlement is on a day. 0 in calm weather. */
export function stormDepthOn({ environment }: StormRecord, day: number): number {
  let depth = 0;
  for (const storm of environment.storms) {
    if (day < storm.startDay || day > storm.endDay + SETTLE_DAYS) continue;
    const risen = smoothstep(0, RISE_DAYS, day - storm.startDay);
    const settled = 1 - smoothstep(0, SETTLE_DAYS, day - storm.endDay);
    depth = Math.max(depth, storm.opticalDepth * risen * settled);
  }
  return depth;
}

/** Strength from which on a storm has all of its cloud. See `wetStorm`. */
const STORM_WHOLE = 0.45;
/** How much of the cloud of a storm belongs over the settlement, from 0 to 1. */
export const stormCover = (look: Look, depth: number): number =>
  smoothstep(0, STORM_WHOLE, wetStorm(look, depth));

/**
 * What the storms of the record are as weather, by a day: when the cloud of each comes to the settlement
 * and, once it has ended, when that leaves. The picture may not tell the end of a storm before that day
 * has passed, so nobody finds it here (`docs/decisions/0074`).
 */
export function knownStorms(look: Look, { environment }: StormRecord, day: number): KnownStorm[] {
  if (look.stormFog <= 0) return [];
  return environment.storms.flatMap(({ startDay, endDay, opticalDepth }) => {
    if (startDay > day || endDay + SETTLE_DAYS + LINGER_DAYS < day) return [];
    if (stormCover(look, opticalDepth) < 0.5) return [];
    /** Day on which half of its cloud is there, while it comes or goes for so many days. */
    const half = (from: number, days: number, rises: boolean): number => {
      let [early, late] = [0, days];
      for (let i = 0; i < 24; i += 1) {
        const middle = (early + late) / 2;
        const share = smoothstep(0, days, middle);
        const covers = stormCover(look, opticalDepth * (rises ? share : 1 - share));
        if (covers < 0.5 === rises) early = middle;
        else late = middle;
      }
      return from + (early + late) / 2;
    };
    return [
      {
        begins: startDay,
        comes: half(startDay, RISE_DAYS, true),
        leaves: day > endDay ? { ends: endDay, day: half(endDay, SETTLE_DAYS, false) } : null,
      },
    ];
  });
}

function mixTables(a: AirTable, b: AirTable, share: number, falls: boolean): AirTable {
  const data = new Float32Array(a.data.length);
  for (let i = 0; i < data.length; i += 1) {
    const [from, to] = [a.data[i]!, b.data[i]!];
    // What is left of a ray falls exponentially with the dust in its way, so logarithms blend.
    data[i] =
      falls && from > 0
        ? from * Math.pow(Math.max(to, 1e-12) / Math.max(from, 1e-12), share)
        : lerp(from, to, share);
  }
  return { width: a.width, height: a.height, data };
}

/** The air at any depth of a storm, blended from the two nearest that are known. */
export function airIn(calm: AirTables, storms: StormAir, depth: number): AirTables {
  if (depth <= 0 || storms.length === 0) return calm;
  const depths = [0, ...DEPTHS];
  const levels = [calm, ...storms];
  const known = clamp(depth, 0, depths.at(-1)!);
  const above = Math.max(
    1,
    depths.findIndex((one) => one >= known),
  );
  const [low, high] = [levels[above - 1]!, levels[above]!];
  const share = (known - depths[above - 1]!) / (depths[above]! - depths[above - 1]!);
  return {
    transmittance: mixTables(low.transmittance, high.transmittance, share, true),
    scatter: mixTables(low.scatter, high.scatter, share, false),
    scatterOverDark: mixTables(low.scatterOverDark, high.scatterOverDark, share, false),
    sky: mixTables(low.sky, high.sky, share, false),
    sides: mixTables(low.sides, high.sides, share, false),
  };
}
