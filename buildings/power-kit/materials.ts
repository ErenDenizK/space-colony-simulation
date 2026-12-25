import { DoubleSide, type MeshStandardMaterial } from 'three';
import type { SurfaceKit } from '../../objects/src/kit/surfaces';

/** The three finishes that every power thing is made of, as on the house. */
export function finishes(
  surfaces: SurfaceKit,
  { wear, dust }: { wear: number; dust: number },
): { canvas: MeshStandardMaterial; hard: MeshStandardMaterial; fittings: MeshStandardMaterial } {
  const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
  return {
    canvas: surfaces.createSurface({
      ...base,
      roughness: 0.86,
      dust: dust * 0.7,
      dustBandMeters: 0.5,
      variation: 0.18,
    }),
    hard: surfaces.createSurface({
      ...base,
      roughness: 0.62,
      metalness: 0.05,
      dust: dust * 0.8,
      dustBandMeters: 0.4,
      variation: 0.12 + wear * 0.35,
    }),
    fittings: surfaces.createSurface({
      ...base,
      roughness: 0.38,
      metalness: 0.55,
      dust: dust * 0.5,
    }),
  };
}
