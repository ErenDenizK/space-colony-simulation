import { describe, expect, it } from 'vitest';
import { doorstepOf } from '../../src/view/doors.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { HOUSES } from '../../src/view/objects/homes.ts';
import { planPaths } from '../../src/view/paths.ts';
import type { Placement } from '../../src/view/settlement.ts';

/** A home that looks in some direction, at some place around the square. */
const homeAt = (variant: number, turn: number): Placement => ({
  ...{ kind: 'house', variant, structure: 1, y: 0, scale: 1 },
  ...{ x: 61 * Math.sin(turn), z: 61 * Math.cos(turn), heading: 2.3 * turn },
});

describe('the way from a door to the square', () => {
  it('leaves the ground of its own home straight ahead, and never enters it again', () => {
    for (const [variant, name] of HOUSES.entries())
      for (let turn = 0.2; turn < 6.2; turn += 0.5) {
        const home = homeAt(variant, turn);
        const { width, depth } = objectModel('house', variant);
        const [path] = planPaths([home], 'any');
        const points = path!.points;
        const [s, c] = [Math.sin(home.heading), Math.cos(home.heading)];
        let hasLeft = false;
        const door = doorstepOf(home)!;
        for (let i = 0; i + 3 < points.length; i += 2)
          for (let share = 0; share < 1; share += 0.05) {
            const dx = points[i]! + share * (points[i + 2]! - points[i]!) - home.x;
            const dz = points[i + 1]! + share * (points[i + 3]! - points[i + 1]!) - home.z;
            const [x, z] = [c * dx - s * dz, s * dx + c * dz];
            const isIn = Math.abs(x) < width / 2 && Math.abs(z) < depth / 2;
            if (!isIn) hasLeft = true;
            else {
              const told = `${name}, turned by ${turn.toFixed(1)}`;
              expect(hasLeft, told).toBe(false);
              const [fromX, fromZ] = [dx + home.x - door.x, dz + home.z - door.z];
              const aside = fromX * Math.cos(door.heading) - fromZ * Math.sin(door.heading);
              expect(Math.abs(aside), told).toBeLessThan(0.05);
            }
          }
      }
  });
});
