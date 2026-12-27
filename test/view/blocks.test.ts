import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { scatterBlocks } from '../../src/view/blocks.ts';
import { boulder, BOULDER_VARIANTS } from '../../src/view/objects/rocks.ts';
import type { Placement } from '../../src/view/settlement.ts';

const meshes = Array.from({ length: BOULDER_VARIANTS }, (_, variant) => {
  const corners = boulder(variant).levels[1]!.mesh!.geometry.attributes.position!;
  return Array.from({ length: corners.count }, (_, i) =>
    new Vector3().fromBufferAttribute(corners, i),
  );
});

/** Corners farther from the middle than this belong to a side, in blocks. */
const SIDE = 0.3;

/**
 * How high a block stands above ground that rises by a slope along x and z, in blocks: its lowest
 * corner, and the top of the side that shows least.
 */
function bounds(p: Placement, rise: readonly [number, number]): { low: number; side: number } {
  // The same order of turns as in `town.ts`.
  const turn = new Quaternion().setFromEuler(new Euler(0, p.heading, p.roll ?? 0, 'YXZ'));
  const place = new Matrix4().compose(
    new Vector3(p.x, p.y, p.z),
    turn,
    new Vector3().setScalar(p.scale),
  );
  const up = new Vector3(-rise[0], 1, -rise[1]).normalize();
  const ground = new Vector3(p.x, rise[0] * p.x + rise[1] * p.z, p.z);
  let low = Infinity;
  const sides = new Array<number>(8).fill(-Infinity);
  for (const corner of meshes[p.variant]!) {
    const above = corner.clone().applyMatrix4(place).sub(ground).dot(up) / p.scale;
    low = Math.min(low, above);
    if (Math.hypot(corner.x, corner.z) < SIDE) continue;
    const side = Math.floor(((Math.atan2(corner.z, corner.x) / Math.PI + 1) / 2) * 7.999);
    sides[side] = Math.max(sides[side]!, above);
  }
  return { low, side: Math.min(...sides) };
}

describe('loose rock', () => {
  it.each([
    ['on a plain', 0, 0],
    ['on a gentle slope', 0.09, -0.06],
    ['on a hill', 0.2, 0.3],
    ['on a steep bank', -0.6, 0.35],
  ])('shows all its sides and does not hang in the air %s', (_, riseX, riseZ) => {
    const placements: Placement[] = [];
    const probe = (x: number, z: number) => ({ y: riseX * x + riseZ * z, steep: false });
    scatterBlocks(placements, probe, () => true, 'test');
    expect(placements.length).toBeGreaterThan(200);
    for (const placement of placements) {
      const { low, side } = bounds(placement, [riseX, riseZ]);
      expect(side).toBeGreaterThan(0.1);
      expect(low).toBeLessThan(-0.1);
    }
  });

  it('does not stay where it would roll on', () => {
    const placements: Placement[] = [];
    scatterBlocks(
      placements,
      (x) => ({ y: x, steep: true }),
      () => true,
      'test',
    );
    expect(placements).toEqual([]);
  });
});
