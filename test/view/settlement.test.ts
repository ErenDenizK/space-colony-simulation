/** Where the houses stand. */

import { describe, expect, it } from 'vitest';
import type { Structure } from '../../src/core/colony/types.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { createLook, type Pattern } from '../../src/view/look.ts';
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
    expect(patternOf(generatePlanet(7))).toBe('street');
  });
});

describe('a floating town', () => {
  it('keeps its decks and envelopes clear of each other', () => {
    const envelopes = houses(44).map((item) => ({
      ...item,
      id: item.id + 120,
      kind: 'lifting-envelope' as const,
    }));
    for (const key of Array.from({ length: 30 }, (_, i) => `town ${i}`)) {
      const { placements } = planSettlement([...houses(120), ...envelopes], flat, null, 0.7, key);
      const decks = placements.filter((p) => p.kind === 'platform');
      const balls = placements
        .filter((p) => p.kind === 'lifting-envelope')
        .map((p) => ({ x: p.x, y: p.y + 62 * p.scale, z: p.z, r: 26 * p.scale }));
      expect(decks.length).toBeGreaterThan(9);
      expect(placements.filter((p) => p.kind === 'house')).toHaveLength(120);
      for (const [i, a] of decks.entries())
        for (const b of decks.slice(i + 1))
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(68);
      for (const [i, a] of balls.entries())
        for (const b of balls.slice(i + 1))
          expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(a.r + b.r);
    }
  });
});
