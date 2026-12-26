import { type BufferGeometry, Group, type Material, type Mesh, type Vector3 } from 'three';
import type { PartBin } from './shapes';

/**
 * How doors move. Whoever opens one pushes as hard on every world, and mass resists a push where
 * weight is low as well as where it is high. So the time follows from the leaf alone.
 */
const HAND_NEWTONS = 45;

/** Seconds in which a hand swings a leaf on its hinges, and brings it to rest again. */
export const swingSeconds = (kilograms: number, widthMeters: number, radians: number): number =>
  2 * Math.sqrt((Math.abs(radians) * kilograms * widthMeters) / (3 * HAND_NEWTONS));

/** The same for a leaf that runs on a rail. */
export const slideSeconds = (kilograms: number, meters: number): number =>
  2 * Math.sqrt((Math.abs(meters) * kilograms) / HAND_NEWTONS);

/** Share of the way after a share of the time: pushed for one half, held back for the other. */
export function pushed(share: number): number {
  const t = Math.min(1, Math.max(0, share));
  return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2;
}

/** Hangs groups that were built in place on a node of their own, which turns or slides. */
export function hangOn(
  parent: Group,
  parts: PartBin,
  { name, pin, groups }: { name: string; pin: Vector3; groups: Record<string, Material> },
): Group {
  const node = new Group();
  node.name = name;
  node.position.copy(pin);
  for (const [group, material] of Object.entries(groups)) {
    const mesh: Mesh<BufferGeometry> = parts.mesh(group, material, !material.transparent);
    mesh.geometry.translate(-pin.x, -pin.y, -pin.z);
    node.add(mesh);
  }
  parent.add(node);
  return node;
}
