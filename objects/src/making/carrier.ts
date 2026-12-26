import { CylinderGeometry, IcosahedronGeometry, Vector3 } from 'three';
import type { CarrierOptions } from '../kit/making-carrier';
import { beam, cane } from '../kit/making-site';
import { blend, PALETTE, shade } from '../kit/palette';
import type { PartBin } from '../kit/shapes';

const REACH = { x: 1.55, z: 1.15 } as const;

/**
 * The ship's carrier of `making-carrier.ts` with a quarter of its triangles. A hall with four heavy
 * crates sees it four times, and it is never nearer than the roof.
 */
export function addLightCarrier(parts: PartBin, options: CarrierOptions): void {
  const { name, hook, holds, lineMeters = 7 } = options;
  const at = (x: number, y: number, z: number): Vector3 =>
    new Vector3(hook.x + x, hook.y + lineMeters + y, hook.z + z);
  for (const hold of holds) parts.add(name, cane(hold, hook, 0.024, 3), PALETTE.webbing);
  parts.add(
    name,
    beam(at(0, 0.12 - lineMeters, 0), at(0, -0.12 - lineMeters, 0), 0.16),
    PALETTE.accent,
  );
  parts.add(name, cane(hook, at(0, 0, 0), 0.027, 3), PALETTE.fitting);
  parts.add(name, beam(at(-0.4, 0, 0), at(0.4, 0, 0), 0.42), PALETTE.steel);
  addFrame(parts, name, at);
  for (const x of [-0.72, 0.72]) {
    const tank = new IcosahedronGeometry(0.62, 1);
    tank.translate(...at(x, 0.72, 0).toArray());
    parts.add(name, tank, PALETTE.linen);
    parts.add(name, cane(at(x, 0.66, 0), at(x, 0.78, 0), 0.632, 10), PALETTE.webbing);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) addEngine(parts, name, at, x, z);
}

type At = (x: number, y: number, z: number) => Vector3;

function addFrame(parts: PartBin, name: string, at: At): void {
  const { x, z } = REACH;
  for (const side of [-1, 1])
    for (const [from, to] of [
      [at(-x, 0.3, side * z), at(x, 0.3, side * z)],
      [at(side * x, 0.3, -z), at(side * x, 0.3, z)],
      [at(side * 0.45, 0.24, -z), at(side * 0.45, 0.24, z)],
    ] as const)
      parts.add(name, beam(from, to, 0.13), PALETTE.shellDark);
}

/** The engines lean outward, so that they do not blow on the load. */
function addEngine(parts: PartBin, name: string, at: At, x: number, z: number): void {
  const throat = at(x * REACH.x, 0.35, z * REACH.z);
  const bell = new CylinderGeometry(0.13, 0.33, 0.62, 8);
  bell.translate(0, -0.36, 0);
  bell.rotateZ(x * 0.32).rotateX(-z * 0.32);
  bell.translate(throat.x, throat.y, throat.z);
  parts.add(name, bell, blend(shade(PALETTE.steel, 0.6), PALETTE.woodDark, 0.3));
  const up = new Vector3(0, 0.15, 0);
  parts.add(name, beam(throat.clone().sub(up), throat.clone().add(up), 0.32), PALETTE.shell);
}
