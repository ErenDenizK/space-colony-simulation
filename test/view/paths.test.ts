import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { doorstepOf } from '../../src/view/doors.ts';
import { homesOf } from '../../src/view/homes.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { HOUSES } from '../../src/view/objects/homes.ts';
import { planPaths } from '../../src/view/paths.ts';
import { Places } from '../../src/view/places.ts';
import { planSettlement, type Placement } from '../../src/view/settlement.ts';

/** A home that looks in some direction, at some place around the square. */
const homeAt = (variant: number, turn: number): Placement => ({
  ...{ kind: 'house', variant, structure: 1, y: 0, scale: 1 },
  ...{ x: 61 * Math.sin(turn), z: 61 * Math.cos(turn), heading: 2.3 * turn },
});

/**
 * How a line runs over the ground of a home: whether it comes back once it has left, and how far it
 * strays from the straight way out of the door before that.
 */
function crossing(home: Placement, points: readonly number[]): { returns: number; aside: number } {
  const { width, depth } = objectModel('house', home.variant);
  const [s, c] = [Math.sin(home.heading), Math.cos(home.heading)];
  const door = doorstepOf(home)!;
  let hasLeft = false;
  let [returns, aside] = [0, 0];
  for (let i = 0; i + 3 < points.length; i += 2)
    for (let share = 0; share < 1; share += 0.05) {
      const x = points[i]! + share * (points[i + 2]! - points[i]!);
      const z = points[i + 1]! + share * (points[i + 3]! - points[i + 1]!);
      const right = Math.abs(c * (x - home.x) - s * (z - home.z));
      const ahead = Math.abs(s * (x - home.x) + c * (z - home.z));
      const inside = Math.min(width / 2 - right, depth / 2 - ahead);
      if (inside < 0) hasLeft = true;
      else if (hasLeft) returns = Math.max(returns, inside);
      else {
        const off = (x - door.x) * Math.cos(door.heading) - (z - door.z) * Math.sin(door.heading);
        aside = Math.max(aside, Math.abs(off));
      }
    }
  return { returns, aside };
}

describe('the way from a door to the square', () => {
  it('leaves the ground of its own home straight ahead, and never enters it again', () => {
    for (const [variant, name] of HOUSES.entries())
      for (let turn = 0.2; turn < 6.2; turn += 0.5) {
        const home = homeAt(variant, turn);
        const [path] = planPaths([home], 'any');
        const { returns, aside } = crossing(home, [...path!.points]);
        const told = `${name}, turned by ${turn.toFixed(1)}`;
        expect(returns, told).toBe(0);
        expect(aside, told).toBeLessThan(0.05);
      }
  });
});

describe('the way from a door to any other place', () => {
  const planet = findPreset('mars');
  const { state } = runColony(createExperiment(planet, 924, {}, 60));
  const homes = homesOf(state, derivePlanet(planet.parameters));
  const level = () => ({ y: 0, steep: false });
  const plan = planSettlement(state.structures, level, 'ring', 0, 'mars', undefined, 1, homes);
  const places = new Places(plan, [], () => 0);
  const built = plan.placements.filter(({ structure, until }) => structure !== null && !until);
  const pathOf = ({ structure }: Placement) => places.of({ structure: structure! }, 0)?.path;

  it('goes around the walls of the home that people leave', () => {
    let walked = 0;
    for (const home of built.filter(({ kind }) => kind === 'house'))
      for (const goal of ['workshop', 'greenhouse', 'house']) {
        const away = (p: Placement): number => Math.hypot(p.x - home.x, p.z - home.z);
        const others = built.filter((p) => p.kind === goal && p !== home);
        const nearest = others.reduce((a, b) => (away(b) < away(a) ? b : a));
        const line = places.between(pathOf(home)!, pathOf(nearest)!, () => true);
        const { returns, aside } = crossing(home, line);
        const told = `house ${home.structure} to the next ${goal}`;
        // Whoever turns back past the house cuts its corner by a little.
        expect(returns, told).toBeLessThan(0.4);
        expect(aside, told).toBeLessThan(0.05);
        walked += 1;
      }
    expect(walked).toBeGreaterThan(300);
  });
});
