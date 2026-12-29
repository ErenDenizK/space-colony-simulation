import type { MeshStandardMaterial } from 'three';
import type { SurfaceKit } from '../../objects/src/kit/surfaces';
import { finishes } from '../power-kit/materials';

/**
 * Dust climbs walls in patches half a meter high. On a thing that is no higher than that, such a
 * patch covers one half and spares the other. Below this height the page leaves the band out.
 */
export const NO_BAND_METERS = 0.003;

/** The finishes of the power things, for small things that people see from a few steps away. */
export function nearFinishes(
  surfaces: SurfaceKit,
  look: { wear: number; dust: number },
): Record<'canvas' | 'hard' | 'fittings', MeshStandardMaterial> {
  const near = finishes(surfaces, look);
  for (const material of Object.values(near)) {
    const { surfaceDustBand } = material.userData.surface as Record<string, { value: number }>;
    if (surfaceDustBand) surfaceDustBand.value = NO_BAND_METERS;
  }
  return near;
}
