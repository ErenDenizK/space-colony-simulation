/** Where a town by the sea puts its floors. */

import { describe, expect, it } from 'vitest';
import type { Structure, StructureKind } from '../../src/core/colony/types.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { fitPattern, highestReach } from '../../src/view/look.ts';
import { footprint, planSettlement, type GroundProbe } from '../../src/view/settlement.ts';
import { probeOf } from '../../src/view/ground-probe.ts';
import { buildWorld, terrainOf } from '../../src/view/world.ts';

/** About what a large town has after 40 years. */
const TOWN: Partial<Record<StructureKind, number>> = {
  house: 60,
  greenhouse: 16,
  workshop: 5,
  'water-plant': 4,
  'oxygen-plant': 5,
  'heat-well': 4,
  'wind-turbine': 6,
  'solar-field': 4,
  foundry: 2,
  'electronics-works': 1,
  'battery-bank': 2,
  reactor: 2,
  clinic: 1,
  school: 1,
};

function townOf(counts: Partial<Record<StructureKind, number>>): Structure[] {
  const kinds = Object.entries(counts).flatMap(([kind, count]) =>
    Array.from({ length: count }, (_, i) => ({ kind: kind as StructureKind, number: i + 1 })),
  );
  return kinds.map(({ kind, number }, id) => ({
    id,
    kind,
    number,
    plot: id,
    ground: null,
    decision: null,
    begunDay: null,
    lead: null,
    crew: 0,
    spells: [],
    growth: [],
    builtDay: 0,
    doneDay: 0,
    status: 'working' as const,
    condition: 1,
    durability: 1,
    electronics: 0,
    brokenBy: null,
    repair: 0,
    improvised: false,
    clearedDay: null,
    raft: null,
    cell: null,
    sunkDay: null,
    timeline: [],
  }));
}

/** The lowest ground below each building, in meters above the sea. A greenhouse has several parts. */
function lowestFloors(
  town: readonly Structure[],
  plan: ReturnType<typeof planSettlement>,
  probe: GroundProbe,
) {
  return town.map(({ id, kind }) => {
    const parts = plan.placements.filter(({ structure }) => structure === id);
    if (parts.length === 0) return null;
    const mean = (of: 'x' | 'z'): number => parts.reduce((sum, p) => sum + p[of], 0) / parts.length;
    const [x, z] = [mean('x'), mean('z')];
    const { heading } = parts[0]!;
    const { width, depth } = footprint(kind, id);
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    let lowest = Infinity;
    for (const u of [-0.48, 0, 0.48])
      for (const v of [-0.48, 0, 0.48]) {
        const [right, forward] = [u * width, v * depth];
        const { aboveSea = Infinity } = probe(
          x + cos * right + sin * forward,
          z - sin * right + cos * forward,
        );
        lowest = Math.min(lowest, aboveSea);
      }
    return lowest;
  });
}

describe('a town by the sea', () => {
  // Among the drawn worlds are open seas with high surf, a frozen one, and one of methane.
  const planets = [...PRESETS, ...[18, 22, 34, 48, 327].map((seed) => generatePlanet(seed))];
  const coasts = planets.flatMap((planet) => {
    const world = buildWorld(planet, 24);
    const { sea, landless, cloudWorld } = world.look;
    return sea.kind === 'none' || landless || cloudWorld ? [] : [{ planet, world }];
  });

  it('is there to be tested', () => {
    expect(coasts.length).toBeGreaterThan(6);
  });

  it.each(coasts.map(({ planet, world }) => [planet.name, planet, world] as const))(
    'keeps every floor dry and leaves nothing out: %s',
    (_, planet, world) => {
      const terrain = terrainOf(world);
      const probe = probeOf(world, terrain);
      const town = townOf(TOWN);
      const plan = planSettlement(
        town,
        probe,
        fitPattern(world.look.pattern, world.against),
        world.front,
        planet.id,
        { glow: null, scale: 1, stones: [], bySea: true },
      );
      const floors = lowestFloors(town, plan, probe);
      expect(floors.filter((floor) => floor === null)).toHaveLength(0);
      const reach = highestReach(world.look, world.frame.up[1]!);
      const wet = floors.filter((floor) => floor! < reach);
      expect(wet).toHaveLength(0);
    },
  );
});
