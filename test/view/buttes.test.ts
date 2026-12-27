/** Pieces of a wall that were left standing before it. */

import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { createLook } from '../../src/view/look.ts';
import { chooseSite } from '../../src/view/site.ts';
import { Terrain, directionFromSite, frameAt } from '../../src/view/terrain.ts';

/** How much higher the ground stands around a town than on the same planet without buttes. */
function raised(planet: Planet): { away: number; by: number }[] {
  const { parameters } = planet;
  const look = createLook(planet, derivePlanet(parameters));
  const terrain = new Terrain(look);
  const { up } = chooseSite(terrain, parameters.siteAngleDegrees, parameters.tidallyLocked, null);
  const frame = frameAt(up, look.radius);
  const places: { away: number; at: readonly [number, number, number] }[] = [];
  for (let away = 100; away <= 4000; away += 60)
    for (let i = 0; i < 72; i += 1) {
      const turn = (i / 72) * Math.PI * 2;
      const at = directionFromSite(frame, Math.sin(turn) * away, 0, Math.cos(turn) * away);
      places.push({ away, at });
    }
  terrain.prepare(up, 190, 430);
  const standing = places.map(({ at }) => terrain.sample(at, 10).height);
  (terrain as unknown as { buttes: readonly unknown[] }).buttes = [];
  return places.map(({ away, at }, i) => ({
    away,
    by: standing[i]! - terrain.sample(at, 10).height,
  }));
}

describe('buttes', () => {
  it('stand before the walls of Mars, high enough to be seen, and leave the town alone', () => {
    const places = raised(findPreset('mars'));
    expect(Math.max(...places.map(({ by }) => by))).toBeGreaterThan(80);
    expect(Math.min(...places.map(({ by }) => by))).toBeGreaterThanOrEqual(0);
    for (const { away, by } of places) if (away <= 400) expect(by).toBe(0);
  });

  it('need weather, so a world without air has none', () => {
    const mars = findPreset('mars');
    const bare = { ...mars, parameters: { ...mars.parameters, surfacePressureBar: 0 } };
    expect(Math.max(...raised(bare).map(({ by }) => by))).toBe(0);
  });
});
