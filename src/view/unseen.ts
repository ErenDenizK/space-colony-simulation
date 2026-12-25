/** Brings what no eye can see into the measures of the picture. */

import { clamp } from '../core/math.ts';
import type { Unseen } from '../core/planet/unseen.ts';
import type { Look } from './look.ts';

/** Layers of the air for which the picture knows how many rays end in them. */
export const DOSE_STEPS = 14;
/** Layers that a curtain of light is made of. */
export const AURORA_SHELLS = 24;
/** Single rays that are drawn on their way to the ground. */
export const TRACKS = 30;

/** Dose in open space near a star, in millisieverts per year. It counts as 1. */
const OPEN_DOSE = 336;
/** Share of rays at the ground below which the picture leaves them out. */
const LEAST_FALLING = 0.01;

export interface UnseenShown {
  /** Rays that end in each layer of the air, from the ground up. They add up to 1 or less. */
  stopped: number[];
  /** How much of their light the eye sees. */
  shell: number;
  /** Rays that reach the ground, against open space. */
  falling: number;
  /** Radii to the edge of the field, or 0 where the wind of the star reaches the planet. */
  edge: number;
  auroraLatitude: number;
  auroraLight: number;
  wind: number;
}

export function showUnseen(unseen: Unseen, look: Look): UnseenShown {
  // Air is drawn higher than it is, so that it can be seen. The layers keep their order.
  const kilometers = (share: number): number =>
    ((share * look.airTop) / look.gas.scaleHeight) * look.airKilometers;
  const airless = look.surfaceBar < 1e-3;
  const stopped = Array.from({ length: DOSE_STEPS }, (_, i) =>
    airless
      ? 0
      : Math.max(
          0,
          unseen.doseAt(kilometers((i + 1) / DOSE_STEPS)) -
            unseen.doseAt(kilometers(i / DOSE_STEPS)),
        ) / OPEN_DOSE,
  );
  const falling = unseen.doseAt(0) / OPEN_DOSE;
  const edge = unseen.standoffRadii ?? 0;
  // Every tenfold in wind or in the reach of flares adds a step, as for an eye.
  const steps = (value: number): number => clamp(0.5 + 0.35 * Math.log10(value + 0.03), 0.12, 1);
  return {
    stopped,
    // Beside a field this glow is faint. Where there is no field, the eye settles for it.
    shell: airless ? 0 : unseen.field > 0 ? 0.25 : 1.9,
    falling: falling < LEAST_FALLING ? 0 : falling,
    edge: unseen.field > 0 && edge > 1 ? edge : 0,
    auroraLatitude: ((unseen.auroraLatitudeDegrees ?? 0) * Math.PI) / 180,
    auroraLight: steps(unseen.windPressure * Math.max(unseen.flareReach, 0.1)),
    wind: steps(unseen.windPressure),
  };
}
