/**
 * Water that sounds: rain, waves that break, and waves against a hull.
 *
 * A drop sounds as high as it hits fast and small. A wave gives off a fixed share of its power as
 * sound, so thin air costs it less than it costs a wall.
 */

import { clamp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import { weakerBy, type AirSound } from './air.ts';
import type { Drops } from './moment.ts';

/** Largest drops that do not break up, on Earth and with methane on Titan (Lorenz 1993, excerpt). */
const DROP = { water: 0.0065, methane: 0.0095 };
/** Large drops of a usual rain against the largest that hold together (estimate). */
const USUAL_DROP = 0.45;
const DENSITY = { water: 1000, methane: 447 };
/** Drag of a falling drop, which its own wind flattens. With it, 6.5 mm fall at 9.2 m/s on Earth. */
const DROP_DRAG = 0.83;

/** Drops of the liquid that wets the ground of a world, or null where it is dry or frozen. */
export function dropsOf(
  { liquid }: Pick<Footing, 'liquid'>,
  gravity: number,
  airDensity: number,
): Drops | null {
  if (!liquid || airDensity <= 0) return null;
  const meters = DROP[liquid] * USUAL_DROP;
  const density = DENSITY[liquid];
  return {
    meters,
    metersPerSecond: Math.sqrt((4 * density * gravity * meters) / (3 * airDensity * DROP_DRAG)),
    density,
  };
}

/** Rain of a storm on Earth on hard ground and roofs, in decibels (estimate). */
const RAIN_LEVEL = 58;
const EARTH_RAIN: Drops = {
  meters: DROP.water * USUAL_DROP,
  metersPerSecond: Math.sqrt((4 * 1000 * 9.81 * DROP.water * USUAL_DROP) / (3 * 1.204 * DROP_DRAG)),
  density: 1000,
};

export interface RainSound {
  decibels: number;
  /** Pitch of a drop against one on Earth. The tone goes with speed over size. */
  pitch: number;
}

/** The sound of rain of some strength. The same mass falls everywhere, so its speed decides. */
export function rainSound(air: AirSound, drops: Drops, share: number): RainSound {
  if (share <= 0 || air.carries <= 0) return { decibels: -Infinity, pitch: 1 };
  const speed = drops.metersPerSecond / EARTH_RAIN.metersPerSecond;
  const pitch = (speed * EARTH_RAIN.meters) / drops.meters;
  return {
    decibels: RAIN_LEVEL + 30 * Math.log10(speed) + 10 * Math.log10(share) - weakerBy(air, 'power'),
    pitch: clamp(pitch, 0.12, 3),
  };
}

/** A wave of one meter that breaks 20 m away on Earth, in decibels (estimate). */
const WAVE_LEVEL = 70;
const WAVE_METERS = 20;

/** Power of a breaking wave against one of the same height on Earth, in decibels. */
function strengthOf(heightMeters: number, gravity: number, liquidDensity: number): number {
  // The power of a wave goes with the square of its height, its weight, and its speed.
  const power = heightMeters ** 2.5 * (liquidDensity / 1025) * (gravity / 9.81) ** 1.5;
  return 10 * Math.log10(Math.max(power, 1e-9));
}

/** Level of one wave that breaks on a shore. A long shore grows weaker more slowly than a point. */
export function breakerLevel(
  air: AirSound,
  wave: { heightMeters: number; gravity: number; liquidDensity: number; meters: number },
): number {
  const { heightMeters, gravity, liquidDensity, meters } = wave;
  const away = Math.max(meters, 4) / WAVE_METERS;
  return (
    WAVE_LEVEL +
    strengthOf(heightMeters, gravity, liquidDensity) -
    weakerBy(air, 'power') -
    // Close by, the shore is a line, and far away a point.
    (away < 5 ? 12 * Math.log10(away) : 12 * Math.log10(5) + 20 * Math.log10(away / 5))
  );
}

/** Middle of the deep part of a breaker, in hertz. Larger waves trap larger bubbles. */
export const boomTone = (heightMeters: number): number =>
  clamp(260 / Math.sqrt(Math.max(heightMeters, 0.05)), 90, 700);

/** Open sea with foam: 58 decibels where a tenth of it is white, on Earth (estimate). */
export function foamLevel(air: AirSound, whitecaps: number): number {
  if (whitecaps <= 1e-5 || air.carries <= 0) return -Infinity;
  return 58 + 10 * Math.log10(whitecaps / 0.1) - weakerBy(air, 'power');
}

/** Water that slaps against a hull right below the ear, in decibels (estimate). */
export const slapLevel = (air: AirSound, heightMeters: number): number =>
  48 + 14 * Math.log10(Math.max(heightMeters, 0.02)) - weakerBy(air, 'power');

/** How often joints and ropes of a floating town give a creak, per second (invented). */
export const creaksPerSecond = (strain: number): number => 0.5 * smoothstep(0.03, 1, strain);
