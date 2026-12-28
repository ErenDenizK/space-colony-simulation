/** Where the houses stand. */

import { describe, expect, it } from 'vitest';
import type { Structure } from '../../src/core/colony/types.ts';
import {
  HANGING,
  MOORING_LENGTH,
  PLUMB_LAG,
  PLUMB_LENGTH,
  mooringRise,
} from '../../src/view/objects/ropes.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { createLook, type Pattern } from '../../src/view/look.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { planSettlement, rackStep, type HeapPlan } from '../../src/view/settlement.ts';

const PATTERNS: readonly Pattern[] = ['lanes', 'ring', 'strand', 'rows', 'yards', 'street'];

function houses(count: number): Structure[] {
  return Array.from({ length: count }, (_, id) => ({
    id,
    kind: 'house' as const,
    number: id + 1,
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

const flat = () => ({ y: 0, steep: false });

describe('every pattern', () => {
  it.each(PATTERNS)('finds room for a town without houses inside each other: %s', (pattern) => {
    const { placements } = planSettlement(houses(260), flat, pattern, 0.7, 'test');
    const homes = placements.filter((p) => p.kind === 'house');
    expect(homes).toHaveLength(260);
    for (const [i, a] of homes.entries()) {
      for (const b of homes.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(14);
      }
    }
  });

  // Two runs of the same place are compared side by side, so their homes must stand alike. The heap
  // lies elsewhere in a larger town, and only what is in the way of the view looks for a new place.
  it.each(PATTERNS)('moves few houses when more are built: %s', (pattern) => {
    const homes = (count: number) =>
      planSettlement(houses(count), flat, pattern, 0.7, 'test').placements.filter(
        (p) => p.kind === 'house',
      );
    const last = homes(90);
    for (const [count, most] of [
      [30, 12],
      [88, 16],
    ] as const) {
      const moved = homes(count).filter(({ x, z }, i) => x !== last[i]!.x || z !== last[i]!.z);
      expect(moved.length).toBeLessThanOrEqual(most);
    }
  });
});

describe('a place where a house has fallen', () => {
  it('goes to the next house, but not before the wreck is cleared', () => {
    const town = houses(12);
    town[3]!.timeline = [{ day: 500, status: 'ruined' }];
    town[10]!.builtDay = 550;
    town[11]!.builtDay = 900;
    const { placements } = planSettlement(town, flat, 'lanes', 0.7, 'test');
    const [old, early, late] = [3, 10, 11].map((id) => placements.find((p) => p.structure === id)!);
    expect([late!.x, late!.z]).toEqual([old!.x, old!.z]);
    expect(old!.until).toBe(900);
    expect(Math.hypot(early!.x - old!.x, early!.z - old!.z)).toBeGreaterThan(14);
  });
});

describe('the pattern', () => {
  const patternOf = (planet: ReturnType<typeof findPreset>) =>
    createLook(planet, derivePlanet(planet.parameters)).pattern;

  it('follows from the wind, the cold, and the air', () => {
    expect(patternOf(findPreset('trappist-1e'))).toBe('rows');
    expect(patternOf(findPreset('starless'))).toBe('yards');
    expect(patternOf(findPreset('mars'))).toBe('lanes');
    // On bare rock without air, people build wall to wall.
    const airless = Array.from({ length: 60 }, (_, i) => generatePlanet(i + 1)).find(
      (planet) => derivePlanet(planet.parameters).site.pressureBar < 0.0005,
    )!;
    expect(patternOf(airless)).toBe('street');
  });
});

describe('a greenhouse', () => {
  it('is a group of tunnels that belong to one structure and do not touch', () => {
    const farm = houses(1).map((item) => ({ ...item, kind: 'greenhouse' as const }));
    const { placements } = planSettlement(farm, flat, 'lanes', 0.7, 'test');
    const tunnels = placements.filter((p) => p.structure === 0);
    expect(tunnels).toHaveLength(6);
    expect(new Set(tunnels.map((p) => p.heading)).size).toBe(1);
    const { width, depth } = objectModel('greenhouse', 0);
    for (const [i, a] of tunnels.entries())
      for (const b of tunnels.slice(i + 1)) {
        const [x, z] = [b.x - a.x, b.z - a.z];
        const right = Math.abs(x * Math.cos(a.heading) - z * Math.sin(a.heading));
        const ahead = Math.abs(x * Math.sin(a.heading) + z * Math.cos(a.heading));
        expect(right > width || ahead > depth).toBe(true);
      }
  });
});

describe('a floating town', () => {
  const town = (key: string) => {
    const homes = houses(120);
    for (const home of homes) home.builtDay = home.id * 30;
    return planSettlement(homes, flat, null, 0.7, key).placements;
  };

  it('keeps its decks clear of each other', () => {
    for (const key of Array.from({ length: 30 }, (_, i) => `town ${i}`)) {
      const placements = town(key);
      const decks = placements.filter((p) => p.kind === 'platform');
      expect(decks.length).toBeGreaterThan(9);
      expect(placements.filter((p) => p.kind === 'house')).toHaveLength(120);
      for (const [i, a] of decks.entries())
        for (const b of decks.slice(i + 1)) {
          // They are long and slim, and nearly parallel.
          const [x, z] = [b.x - a.x, b.z - a.z];
          const right = Math.abs(x * Math.cos(a.heading) - z * Math.sin(a.heading));
          const ahead = Math.abs(x * Math.sin(a.heading) + z * Math.cos(a.heading));
          expect(right > 46 || ahead > 21).toBe(true);
        }
    }
  });

  it('has no deck before something stands on it', () => {
    const placements = town('test');
    for (const deck of placements.filter((p) => p.kind === 'platform')) {
      const own = placements.filter(
        (p) => p.kind === 'house' && Math.hypot(p.x - deck.x, p.z - deck.z) < 12,
      );
      if (own.length > 0) expect(deck.from).toBe(Math.min(...own.map((p) => p.structure! * 30)));
    }
  });

  it('ties every raft to another one, and hangs lines into the clouds', () => {
    const plants = houses(2).map((item) => ({
      ...item,
      id: 120 + item.id,
      kind: 'water-plant' as const,
      builtDay: 50,
    }));
    const town = [...houses(120), ...plants];
    const { placements } = planSettlement(town, flat, null, 0.7, 'lines');
    const decks = placements.filter((p) => p.kind === 'platform');
    /** Decks from which a point hangs, by its height above them. */
    const hangsAt = (x: number, y: number, z: number, from: number) =>
      decks.filter((deck) => {
        const up = y - deck.y;
        return (
          Math.hypot(deck.x - x, deck.z - z) < 18.5 && up > -2 && up < 9 && (deck.from ?? 0) <= from
        );
      });
    const ropes = placements.filter((p) => p.kind === 'mooring');
    const plumbs = placements.filter((p) => p.kind === 'plumb-line');
    expect(ropes.length).toBeGreaterThan(20);
    // Water comes up where there is a plant for it.
    expect(plumbs.length).toBeGreaterThan(0);
    expect(plumbs.length).toBeLessThan(3);
    const others = placements.filter((p) => p.kind === 'hanging');
    expect(others.length).toBeGreaterThan(5);
    for (const { variant, x, y, z, from = 0 } of others)
      expect(hangsAt(x, y + HANGING[variant]!.length, z, from)).not.toEqual([]);
    for (const { variant, x, y, z, heading, scale, from = 0 } of ropes) {
      const length = MOORING_LENGTH * scale;
      const rise = mooringRise(variant) * length;
      const starts = hangsAt(x, y, z, from);
      const ends = hangsAt(
        x + Math.sin(heading) * length,
        y + rise,
        z + Math.cos(heading) * length,
        from,
      );
      expect(starts).not.toEqual([]);
      expect(ends).not.toEqual([]);
    }
    for (const { x, y, z, heading, from = 0 } of plumbs)
      expect(
        hangsAt(
          x - Math.sin(heading) * PLUMB_LAG,
          y + PLUMB_LENGTH,
          z - Math.cos(heading) * PLUMB_LAG,
          from,
        ),
      ).not.toEqual([]);
  });
});

describe('what the eye on the heap sees', () => {
  const heap: HeapPlan = { glow: null, scale: 1, stones: [] };
  const town = [
    ...houses(60),
    ...houses(4).map((item) => ({ ...item, id: 60 + item.id, kind: 'greenhouse' as const })),
    ...houses(2).map((item) => ({ ...item, id: 64 + item.id, kind: 'workshop' as const })),
  ];

  it.each(PATTERNS)(
    'has the shelves, a greenhouse, and a workshop beside the homes: %s',
    (pattern) => {
      const { placements, lookout } = planSettlement(town, flat, pattern, 0.7, 'test', heap);
      const seen = (kind: string) =>
        placements
          .filter((p) => p.kind === kind)
          .map((p) => {
            const [x, z] = [p.x - lookout!.x, p.z - lookout!.z];
            const aside = Math.atan2(x, z) - lookout!.heading;
            return {
              far: Math.hypot(x, z),
              aside: Math.abs(Math.atan2(Math.sin(aside), Math.cos(aside))),
            };
          });
      const inView = (kind: string) =>
        seen(kind).filter(({ far, aside }) => far < 290 && aside < 0.44).length;
      expect(inView('stores-rack')).toBe(5);
      expect(inView('greenhouse')).toBeGreaterThanOrEqual(6);
      expect(inView('workshop')).toBeGreaterThanOrEqual(1);
      // Everything still finds its place, and nothing stands inside a home.
      expect(new Set(placements.map((p) => p.structure).filter((id) => id !== null)).size).toBe(66);
      const homes = placements.filter((p) => p.kind === 'house');
      for (const p of placements)
        if (['stores-rack', 'greenhouse', 'workshop'].includes(p.kind))
          for (const home of homes)
            expect(Math.hypot(home.x - p.x, home.z - p.z)).toBeGreaterThan(9);
    },
  );
});

describe('the shelves for spare parts', () => {
  const steps = (left: number) => [0, 1, 2, 3, 4].map((rack) => rackStep(rack, left));

  it('empty one after the other, from the far end', () => {
    expect(steps(1)).toEqual([6, 6, 6, 6, 6]);
    expect(steps(0.5)).toEqual([6, 6, 3, 0, 0]);
    expect(steps(0)).toEqual([0, 0, 0, 0, 0]);
    for (let left = 0; left < 1; left += 0.01) {
      const [now, next] = [steps(left), steps(left + 0.01)];
      const change = next.reduce((sum, step, i) => sum + step - now[i]!, 0);
      expect(change).toBeGreaterThanOrEqual(0);
      expect(change).toBeLessThanOrEqual(1);
    }
  });
});
