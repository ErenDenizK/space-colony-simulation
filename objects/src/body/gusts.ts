/**
 * Wind on a walking person: how hard it pushes, and how far they have to lean.
 *
 * Push = half the density times the square of the speed times the area. Thin air pushes on nobody:
 * 30 m/s on Mars weighs less than a full glass of water.
 */
import { habitsOf } from './gait.ts';
import { clamp, lot } from './skeleton.ts';
import type { BodySelf, BodyWorld } from './traits.ts';

/** Drag area of a grown person in a suit with a pack, in square meters. Estimate from 0.75 x 1.1. */
const DRAG_AREA = 0.82;
/** `Storm.force` is measured in these: the pressure of a gust, in pascals. */
const STORM_PASCALS = 1000;
/** Speed of the strongest gusts compared with the mean. */
const PEAK = 1.6;
/** Nobody leans farther and still walks. */
export const MOST_LEAN = 0.44;
/** Share of the weight that is more than anybody can lean against. */
const BLOWN_OVER = Math.tan(MOST_LEAN);

/**
 * Gusts from a slow swell to the buffeting that shakes a body: cycles per second in a fresh wind, and
 * share. The strength of a wave falls with the cube root of its pace above a pace that is given by the
 * height over the ground, as in the spectrum of Kaimal et al. 1972. At the height of a chest that
 * begins late, so there is much in the middle. Waves shorter than a person push on one side only.
 */
const WAVES: readonly (readonly [cycles: number, share: number])[] = [
  [0.043, 0.19],
  [0.097, 0.18],
  [0.19, 0.17],
  [0.37, 0.16],
  [0.71, 0.13],
  [1.37, 0.095],
  [2.3, 0.045],
];
/** Meters per second at which they have that pace. Gusts drift with the wind (Taylor 1938). */
const FRESH = 10;

export interface Wind {
  /** Share of the weight that presses against the body, felt at once and answered late. */
  push: (time: number) => number;
  answer: (time: number) => number;
  /** Mean of `push`. */
  steady: number;
  /** Where it blows to, as x and z. */
  toward: readonly [number, number];
  /** Speed at a moment, in meters per second, and its mean. */
  blow: (time: number) => number;
  speed: number;
  density: number;
  /** Pressure of the moving air in pascals, as a face turned into it feels it a little later. */
  felt: (time: number) => number;
}

/**
 * The wind of a world against a person of a size and a mass. The body answers a gust like a slow
 * spring: each wave of the wind arrives weaker and later, which can be written down exactly.
 */
export function windOn(world: BodyWorld, scale: number, kilograms: number, key: number): Wind {
  const { gravity, airDensity, windSpeed, windHeading, storm } = world;
  const stormSpeed =
    airDensity > 0 ? Math.sqrt((2 * STORM_PASCALS * Math.max(0, storm)) / airDensity) / PEAK : 0;
  const speed = Math.max(windSpeed, stormSpeed);
  const strength = clamp(storm * 3, 0, 1);
  const swing = 0.32 + (PEAK - 1 - 0.32) * strength;
  /** Seconds until a body has followed the wind. Longer where weight pulls it over slowly. */
  const lag = 0.32 * Math.sqrt(9.81 / gravity) + 0.1;
  const drift = clamp(speed / FRESH, 0.6, 2);
  const waves = WAVES.map(([cycles, share], i) => {
    const rate = drift * cycles * Math.PI * 2 * (0.9 + 0.2 * lot(key, 900 + i));
    const phase = lot(key, 910 + i) * Math.PI * 2;
    return {
      rate,
      phase,
      share: share * swing,
      late: phase - Math.atan(rate * lag),
      weak: (share * swing) / Math.hypot(1, rate * lag),
    };
  });
  const weight = kilograms * gravity;
  const ratio = (0.5 * airDensity * speed * speed * DRAG_AREA * scale * scale) / weight;
  const own = (time: number): number =>
    waves.reduce((sum, { share, rate, phase }) => sum + share * Math.sin(rate * time + phase), 1);
  const late = (time: number): number =>
    waves.reduce((sum, wave) => sum + wave.weak * Math.sin(wave.rate * time + wave.late), 1);
  return {
    push: (time) => ratio * own(time) ** 2,
    answer: (time) => ratio * late(time) ** 2,
    blow: (time) => speed * own(time),
    density: airDensity,
    felt: (time) => 0.5 * airDensity * (speed * late(time)) ** 2,
    steady: ratio * (1 + waves.reduce((sum, wave) => sum + wave.share ** 2 / 2, 0)),
    toward: [Math.sin(windHeading), Math.cos(windHeading)],
    speed,
  };
}

/**
 * Whether somebody can be outside on their feet. Dense air on a light world can push with more than
 * the weight. Then nobody walks: people wait inside, or lie down and hold on.
 */
export function canStand(self: BodySelf, world: BodyWorld): boolean {
  const { scale, kilograms, key } = habitsOf(self, world);
  return windOn(world, scale, kilograms, key).steady < BLOWN_OVER;
}

/**
 * The lean that balances a push: its moment around the feet equals that of the weight. Air pushes at
 * the middle of the body, close to where the weight pulls, so the angle depends on their ratio only.
 */
export function leanAgainst(push: number): number {
  const lean = Math.atan(push);
  // The last part is a soft stop: a harder push has to be met by the feet.
  const free = 0.28;
  const rest = MOST_LEAN - free;
  return lean < free ? lean : free + rest * Math.tanh((lean - free) / rest);
}
