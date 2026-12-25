/** Where the houses stand. */

import { describe, expect, it } from 'vitest';
import type { Structure } from '../../src/core/colony/types.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { createLook, type Pattern } from '../../src/view/look.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { planSettlement } from '../../src/view/settlement.ts';

const PATTERNS: readonly Pattern[] = ['lanes', 'ring', 'strand', 'rows', 'yards', 'street'];

function houses(count: number): Structure[] {
  return Array.from({ length: count }, (_, id) => ({
    id,
    kind: 'house' as const,
    number: id + 1,
    builtDay: 0,
    status: 'working' as const,
    condition: 1,
    durability: 1,
    electronics: 0,
    brokenBy: null,
    repair: 0,
    improvised: false,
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

  it.each(PATTERNS)('never moves a house when more are built: %s', (pattern) => {
    const homes = (count: number) =>
      planSettlement(houses(count), flat, pattern, 0.7, 'test').placements.filter(
        (p) => p.kind === 'house',
      );
    expect(homes(90).slice(0, 30)).toEqual(homes(30));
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
});
