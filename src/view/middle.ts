/**
 * Which features between half a meter and ten meters the open ground of a world has. Their forms are in
 * `shaders/middle.ts`. Here is why they are there.
 */

import { Vector4 } from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';

/** Shares are of the open ground, from 0 to 1. */
export interface MiddleLand {
  /** Bare rock that looks out of the ground in plates. */
  rock: number;
  /** Sand in ridges across the wind. */
  ridges: number;
  ridgeMeters: number;
  /** Cracks over ice in the ground, in the shape of a net. */
  nets: number;
  netMeters: number;
  /** Small craters: 1 where no air stops small stones. */
  pits: number;
  /** Usual width of a plate of rock. */
  plateMeters: number;
  /** How far water has rounded the blocks. */
  rounded: number;
}

/** What the land is like where nobody has built. The pressure is that at the ground. */
export function middleLand(footing: Footing, pressureBar: number): MiddleLand {
  const { loose, frozen, wet, snow, windReach, grainMillimeters, liquid } = footing;
  // Without air, impacts have ground the rock to dust, many meters deep. Wind carries dust away
  // until rock looks out, but where much sand moves, the sand hides it again. Rain washes soil down.
  const moved = smoothstep(0.7, 2.2, windReach) * loose * (1 - wet);
  const swept = smoothstep(0.1, 0.45, windReach) * lerp(0.3, 0.16, moved);
  const rock = Math.max(swept, 0.14 * smoothstep(0.02, 0.3, wet)) * (1 - 0.75 * snow);
  // The smallest dune that wind can build is about 50 grains long, times how much denser a grain is
  // than the air. In thick air this is a few meters, and in thin air far more than fits here.
  const density = Math.max(pressureBar, 1e-6) * 1.2;
  const dune = 53 * (grainMillimeters / 1000) * (2_000 / density);
  return {
    rock,
    ridges:
      smoothstep(0.25, 0.4, windReach) * (1 - 0.8 * wet) * (1 - 0.6 * snow) * lerp(0.2, 0.5, moved),
    ridgeMeters: clamp(dune, 2.4, 9),
    // On a methane world the seasons are too even for this, and without air the ice near the top is gone.
    nets:
      liquid === 'methane'
        ? 0
        : smoothstep(0.1, 0.3, frozen) * (1 - 0.6 * snow) * (pressureBar > 1e-3 ? 1 : 0),
    netMeters: 6,
    pits: 1 - smoothstep(-4, -1.5, Math.log10(Math.max(pressureBar, 1e-12))),
    plateMeters: 3.4,
    rounded: smoothstep(0.15, 0.4, wet),
  };
}

/** The same as uniforms of `MIDDLE` in the shaders. */
export function middleUniforms(footing: Footing, pressureBar: number): [Vector4, Vector4] {
  const land = middleLand(footing, pressureBar);
  return [
    new Vector4(land.rock, land.ridges, land.nets, land.pits),
    new Vector4(land.ridgeMeters, land.netMeters, land.plateMeters, land.rounded),
  ];
}
