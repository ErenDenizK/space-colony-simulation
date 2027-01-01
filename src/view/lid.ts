/**
 * The gray day. A deck of clouds without a gap is a lid: how deep it stands over a town says how much light
 * comes through, and the water in it and the ground below say in which color. Where it ends, a line of light
 * runs along the horizon. Rooms get dark under it, and people switch on their lamps at noon.
 *
 * All of it follows from the weather over the town, from the air, and from the star. What is chosen by eye
 * stands in `LID` and says so.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Liquid } from '../core/planet/showers.ts';
import { lightAtSite, type AirTables } from './air.ts';
import { cloudDepthAt, cloudGrowth, openToward } from './clouds.ts';
import { luminance } from './exposure.ts';
import type { GroundLook, Look, Rgb } from './look.ts';
import { CLOUD_DROP, HELD_HOURS, throughWater } from './storm-light.ts';
import type { Vector } from './terrain.ts';
import { groundAt, terrainOf, type WorldData } from './world.ts';

export const LID = {
  /**
   * Share of the light that the deepest part of a deck lets through, against an ordinary cloud (chosen by
   * eye). A cloud has to be about ten times as deep as an ordinary one for that, which clouds of rain are.
   */
  lets: 0.14,
  /** Meters from roll to roll at its foot, for each meter of its height above the ground (chosen by eye). */
  rolls: 1.5,
  /** Damp air that lies on the ground below it. */
  mist: {
    /**
     * Loss of light per meter. One sees six to seven kilometers far in it, as on a usual gray day. In thicker
     * air, hills have the color of the sky and look like ghosts.
     */
    extinction: 0.0006,
    /** Meters over which it falls to a third (chosen by eye). */
    lies: 90,
  },
  /** Brightness of the halo of a lamp in that air, against 60 in a clear night and 3 by day (chosen by eye). */
  halo: 90,
  /**
   * How much brighter than by night a pane looks at most. The light that it throws out may be stronger than
   * that, but whoever looks in should not have to squint (chosen by eye).
   */
  pane: 3,
  /** All of these are chosen by eye. */
  eye: {
    /** How bright a day under the deepest deck looks, against what the eye would make of any other. */
    settles: 0.78,
    /** How much it closes for a bright line along all of the horizon in view. */
    guards: 0.35,
    /** Share of the color of its lamps that it stops seeing. */
    lampsForgotten: 0.1,
  },
  /** The same under smog, which is a lid of another kind (chosen by eye). */
  smog: { settles: 0.6, lampsForgotten: 0.3 },
  /** Sines of the height of a star between which it begins to shine in beneath a deck that ends. */
  beneath: { high: 0.35, low: 0.05 },
} as const;

/** The deck over a town at one moment. */
export interface Lid {
  /** How deep it stands there, from 0 without one to 1. */
  deep: number;
  /** The same, but only as far as it hides the star. */
  hides: number;
  /** How far a low star shines in beneath it, from 0 to 1. */
  beneath: number;
  /** How much of the damp air below it stays, from 0 to 1. Where the deck ends nearby, dry air blows in. */
  damp: number;
  /** Color that it gives the light, its strongest channel at 1. */
  tint: Rgb;
  /** Light on level ground outside. */
  lux: number;
  /** How far lamps are switched on by day, from 0 to 1. */
  lamps: number;
}

export const NO_LID: Lid = {
  deep: 0,
  hides: 0,
  beneath: 0,
  damp: 0,
  tint: [1, 1, 1],
  lux: Infinity,
  lamps: 0,
};

/** Light on level ground under a clear sky with our own star straight above, without air. */
const FULL_LUX = 110_000;
/** Share of the light outside that reaches a table in a room with one window (a usual daylight factor). */
const INSIDE = 1 / 50;
/** Lux at a table below which some people switch on a lamp, and below which all do (from memory). */
const READS_BY = { some: 200, all: 50 } as const;
/** Sines between which the evening takes over on a world with days. Its lamps follow the habits of people. */
const BY_DAY = { from: -0.06, to: 0.02 } as const;

/** How far a town has switched on its lamps, for so much light on level ground outside. */
export function lampsBy(lux: number): number {
  const inside = Math.log2(Math.max(lux * INSIDE, 1));
  return smoothstep(Math.log2(READS_BY.some), Math.log2(READS_BY.all), inside);
}

/**
 * The same by day only. After the star has set, everybody lights a lamp for themselves, see `windows.ts`.
 * Where it never sets or never rises, there is no evening that could take over, and only the light counts:
 * the darker the place, the more lamps burn there, also past the edge of the night.
 */
export const lampsByDay = (lux: number, sine: number, hasEvenings = true): number =>
  lampsBy(lux) * (hasEvenings ? smoothstep(BY_DAY.from, BY_DAY.to, sine) : 1);

/** Lamps follow a dark day in so many steps, because each one costs new maps of shadows. */
const STEPS = 8;
/** How far the day has to go past a step before they follow, in steps. At a half, they would flicker. */
const GOES_PAST = 0.75;

/**
 * How far lamps burn once the day asks for `wanted`, if `lit` of them burn already. They stay as they are
 * until it has changed by clearly more than half a step, so a cloud that comes and goes switches nothing.
 * With null, nothing burned before, and the answer depends on this moment alone.
 */
export function gloomAfter(lit: number | null, wanted: number): number {
  if (lit !== null && Math.abs(wanted - lit) * STEPS < GOES_PAST) return lit;
  return Math.round(wanted * STEPS) / STEPS;
}

/**
 * Lux on the ground between which the pool of a lamp begins to show outdoors and stands out. Two meters before
 * a door it is about 30 lux, see `POOL`: a hundredth of the first, which one just sees, and a tenth of the other.
 */
const STANDS_OUT = { from: 3000, to: 300 } as const;

/**
 * How far lamps are what one sees on such a day, from 0 to 1: under a deep deck, and wherever so little
 * light falls that a pool of theirs shows on the ground, as under smog or near a faint star.
 */
export const shineOf = ({ deep, lux, lamps }: Pick<Lid, 'deep' | 'lux' | 'lamps'>): number =>
  lamps *
  Math.max(
    deep,
    smoothstep(Math.log2(STANDS_OUT.from), Math.log2(STANDS_OUT.to), Math.log2(Math.max(lux, 1))),
  );

/**
 * The pool of light two meters before a door. Walls behind it get some 500 lux, so they send out about 110
 * candela per square meter. Two square meters of that give 17 lux there, and with what the lamp itself throws
 * out, it is `lux` (estimate). In units of `uWindowLight`, the same place gets `drawn`. Both follow from
 * h v / d^4, as in `POOL_FRAGMENT`, so it holds for all other windows and distances as well.
 *
 * So by day a real pool adds a few hundredths to what lies there already, and no picture can show that beside a
 * bright window. Eyes and pictures press such a range together. `power` says how much, the same on every
 * world: the darker the day, the more of it a lamp adds. `shown` says how strongly the ground shows it, since
 * a pool as bright as `power` alone makes it was a smudge on snow. Both are chosen by eye, on sand, snow, and wet ground.
 */
const POOL = { lux: 30, drawn: 0.2, power: 1 / 8, shown: 2 } as const;

/** How much a pool adds to the light of the day before a door, as the picture shows it. */
export const poolOver = (lux: number): number =>
  POOL.shown * Math.min(1, POOL.lux / Math.max(lux, 1)) ** POOL.power;

/**
 * How much brighter lamps are drawn on such a day than in a night, so that a pool adds what it should. `day` is
 * the light on level ground, and `lamp` that of a lit window, both as the picture counts them. Where a lamp is
 * stronger than the day, it needs no help.
 */
export function brighterOn(
  lid: Pick<Lid, 'deep' | 'lux' | 'lamps'>,
  day: number,
  lamp: number,
): number {
  const needs = Math.max(1, (poolOver(lid.lux) * day) / (POOL.drawn * lamp));
  const byDay = smoothstep(
    Math.log2(POOL.lux / 10),
    Math.log2(POOL.lux),
    Math.log2(Math.max(lid.lux, 1)),
  );
  return lerp(1, needs, shineOf(lid) * byDay);
}

/** What a pane shows of a lamp that is drawn so much brighter. */
export const paneOf = (brighter: number): number => Math.min(1, LID.pane / brighter);

/** Share of the light on top of an ordinary cloud that reaches the ground below, as in `weatherAt`. */
const CLOUD_LETS = 0.28;

/** Share of the clear sky that clouds take from the ground on average, as in `weatherAt`. */
const coverOf = ({ cloud, floatHeight }: Look): number =>
  floatHeight > 0 ? 0 : cloud.coverage * (1 - Math.exp((-0.35 * cloud.opticalDepth) / 0.62));

/**
 * Light that the picture gives level ground below a closed deck, as `weatherAt` has it. It shares out the clear
 * sky and the clouds by the whole planet, so some of the one is left there. `sky` is the light of the clear sky,
 * and `onClouds` what falls on top of the deck.
 */
export function drawnUnder(look: Look, sky: Rgb, onClouds: Rgb, lets: number): number {
  const { star } = look;
  if (!star) return 0;
  const cover = coverOf(look);
  const light = star.color.map(
    (c, i) => c * lerp(sky[i]!, onClouds[i]! * CLOUD_LETS * lets, cover),
  ) as unknown as Rgb;
  return star.irradiance * luminance(light);
}

/**
 * Light on level ground, in lux, whoever looks where. A town that floats has the clouds below it. `closed` says
 * how far the sky over the town is closed, and `lets` what gets through there against an ordinary cloud.
 */
export function luxOf(
  look: Look,
  tables: AirTables,
  sine: number,
  closed: number,
  lets: number,
): number {
  const { star, floatHeight } = look;
  if (!star) return 0;
  const usual = coverOf(look);
  const { direct, sky } = lightAtSite(look, tables, floatHeight, sine);
  const [r, g, b] = star.color.map((c, i) => c * (direct[i]! * Math.max(sine, 0) + sky[i]!));
  const falls = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return FULL_LUX * star.irradiance * falls * lerp(1, CLOUD_LETS * lets, Math.max(usual, closed));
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
  if (coverage <= 0.02) return 0;
  // A deck without gaps is a lid, however thin, and a deep one is a heavy lid.
  const closed =
    1 - AROUND.reduce((sum, to) => sum + openToward(rankAt, look, to), 0) / AROUND.length;
  if (closed <= 0.35) return 0;
  const growth = cloudGrowth(look.cloud);
  const mean =
    AROUND.reduce((sum, toward) => {
      const place = clamp((rankAt(toward) - 1 + coverage) / coverage, 0, 1);
      return sum + cloudDepthAt(place, growth);
    }, 0) / AROUND.length;
  return smoothstep(0.35, 0.85, closed) * lerp(0.72, 1, smoothstep(0.5, 8, mean));
}

const skylines = new WeakMap<WorldData, readonly number[]>();
const WAYS = 32;

/** Sine of the height of the hills around a town, for directions that start in the south and go east. */
export function skylineOf(world: WorldData): readonly number[] {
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

/** How damp the air below a deck is, from 0 where it ends nearby on many sides to 1 where it ends nowhere. */
export function dampUnder(rankAt: (toward: Vector) => number, look: Look): number {
  const ways = 8;
  const up = 0.08;
  const flat = Math.sqrt(1 - up * up);
  let open = 0;
  for (let k = 0; k < ways; k += 1) {
    const turn = (k * 2 * Math.PI) / ways;
    open += openToward(rankAt, look, [Math.sin(turn) * flat, up, Math.cos(turn) * flat]) / ways;
  }
  return 1 - smoothstep(0.02, 0.3, open);
}

/** How much of the sky low above the horizon is open where the eye looks, from 0 to 1. */
export function lineAhead(
  rankAt: (toward: Vector) => number,
  look: Look,
  facing: Vector,
  skyline: readonly number[],
): number {
  const heading = Math.atan2(facing[0], facing[2]);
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
 * Millimeters of water in a deck that lets so little light through, against an ordinary cloud. It is the same
 * water that makes it dark and that colors it: for drops of this size, light gets through a deep cloud as
 * 1 / (1 + 0.75 (1 - g) tau), with tau = 1.5 meters / radius and g = 0.85. Snow in the cloud counts as drops.
 */
export const waterBehind = (lets: number): number =>
  ((1 / (CLOUD_LETS * lets) - 1) / (0.75 * 0.15)) * (CLOUD_DROP / 1.5) * 1000;

/** Share of the light from the ground that a deck sends down again. */
const SENDS_BACK = 0.75;

/**
 * Color of the light that comes out of a deck where it is deepest, its strongest channel at 1. Drops swallow
 * red. Light goes up and down between the deck and the ground, takes on the color of that, and crosses water
 * again each time. So a deck over snow is bluer than the same one over dark rock. `share` is how much of the
 * light has come through the deck, and not in beneath it.
 */
export function tintOf(
  liquid: Liquid,
  millimeters: number,
  { plain, frost, frostColor }: Pick<GroundLook, 'plain' | 'frost' | 'frostColor'>,
  share: number,
): Rgb {
  const ground = plain.map((c, i) => lerp(c, frostColor[i]!, frost));
  const mean = (ground[0]! + ground[1]! + ground[2]!) / 3;
  const crossed = millimeters / (1 - SENDS_BACK * mean);
  const color = throughWater(liquid, crossed / HELD_HOURS).map(
    (c, i) => c / (1 - SENDS_BACK * ground[i]!),
  );
  const most = Math.max(...color);
  return color.map((c) => (c / most) ** share) as unknown as Rgb;
}

/**
 * Light in the damp air below a deck, as a share of what the deck sends down. It comes half from above, where a
 * deck is dimmer toward the horizon (Moon and Spencer 1942), and half from the ground. So mist is pale over snow and
 * gray over dark rock.
 */
export const mistGlow = ({
  plain,
  frost,
  frostColor,
}: Pick<GroundLook, 'plain' | 'frost' | 'frostColor'>): number =>
  0.5 * (6 / 7 + luminance(plain.map((c, i) => lerp(c, frostColor[i]!, frost)) as unknown as Rgb));

/** What a deck that stands so deep lets through, against an ordinary cloud. */
export const letsBy = (deep: number): number => lerp(1, LID.lets, deep);
