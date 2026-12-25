/**
 * Wind on a walking person: how hard it pushes, and how far they have to lean.
 *
 * Push = half the density times the square of the speed times the area. Thin air pushes on nobody:
 * 30 m/s on Mars weighs less than a full glass of water.
 */
import { clamp, lot } from './skeleton.ts';
import type { BodyWorld } from './traits.ts';

/** Drag area of a grown person in a suit with a pack, in square meters. Estimate from 0.75 x 1.1. */
const DRAG_AREA = 0.82;
/** `Storm.force` is measured in these: the pressure of a gust, in pascals. */
const STORM_PASCALS = 1000;
/** Speed of the strongest gusts compared with the mean. */
const PEAK = 1.6;
/** Nobody leans farther and still walks. */
export const MOST_LEAN = 0.44;

/** Gusts from a slow swell to a quick shove: cycles per second and share. An estimate. */
const WAVES: readonly (readonly [cycles: number, share: number])[] = [
  [0.043, 0.3],
  [0.097, 0.28],
  [0.19, 0.22],
  [0.37, 0.13],
  [0.71, 0.07],
];

export interface Wind {
  /** Share of the weight that presses against the body, felt at once and answered late. */
  push: (time: number) => number;
  answer: (time: number) => number;
  /** Mean of `push`. */
  steady: number;
  /** Where it blows to, as x and z. */
  toward: readonly [number, number];
  /** Mean speed in meters per second. */
  speed: number;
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
  const waves = WAVES.map(([cycles, share], i) => {
    const rate = cycles * Math.PI * 2 * (0.9 + 0.2 * lot(key, 900 + i));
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
  const at = (time: number, own: boolean): number => {
    let share = 1;
    for (const wave of waves)
      share += own
        ? wave.share * Math.sin(wave.rate * time + wave.phase)
        : wave.weak * Math.sin(wave.rate * time + wave.late);
    return ratio * share * share;
  };
  return {
    push: (time) => at(time, true),
    answer: (time) => at(time, false),
    steady: ratio * (1 + waves.reduce((sum, wave) => sum + wave.share ** 2 / 2, 0)),
    toward: [Math.sin(windHeading), Math.cos(windHeading)],
    speed,
  };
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
