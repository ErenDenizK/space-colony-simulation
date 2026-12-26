import { describe, expect, it } from 'vitest';
import { find, plainEye, SUBJECTS, type Look, type Site } from '../../src/app/lab-places.ts';
import { RandomStream } from '../../src/core/random.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import type { Answering } from '../../src/view/asking.ts';
import { buildWorld, groundAt, shoreAt, terrainOf } from '../../src/view/world.ts';

function siteOn(name: string): Site {
  const planet = findPreset(name);
  const world = buildWorld(planet, 24);
  const terrain = terrainOf(world);
  const standing = Array.from({ length: 30 }, (_, i): Answering => {
    const [x, z] = [(i % 6) * 32 - 80, Math.floor(i / 6) * 32 - 64];
    return {
      asked: { kind: 'structure', structure: i },
      x,
      y: groundAt(world, terrain, x, z),
      z,
      heading: i,
      size: [12, 6, 8],
    };
  });
  return { place: { planet, facts: derivePlanet(planet.parameters), world, terrain }, standing };
}

function looks(count: number, sizes: readonly [number, number]): Look[] {
  const random = new RandomStream('looks');
  return Array.from({ length: count }, (_, i) => ({
    at: SUBJECTS[i % SUBJECTS.length]!,
    pick: [random.uniform(), random.uniform()],
    size: Math.exp(random.between(Math.log(sizes[0]), Math.log(sizes[1]))),
    heading: random.between(0, 360),
    lean: random.between(-25, 35),
  }));
}

describe('views by lot', () => {
  const site = siteOn('maren');
  const { world, terrain } = site.place;

  it('never put the eye into the ground or into a house', () => {
    for (const look of looks(120, [3, 3000])) {
      const { position } = plainEye(site, find(site, look), look, world.look.radius);
      const ground = groundAt(world, terrain, position.x, position.z);
      expect(position.y - ground).toBeGreaterThan(1.5);
      for (const { x, y, z, size } of site.standing) {
        const isOver = Math.hypot(position.x - x, position.z - z) < 4;
        if (isOver) expect(position.y).toBeGreaterThan(y + size[1]);
      }
    }
  });

  it('find a shore between land and water', () => {
    for (const look of looks(18, [3, 60])) {
      const { at, x, z } = find(site, { ...look, at: 'shore' });
      expect(at).toBe('shore');
      const { aboveSea } = shoreAt(world, terrain, x, z);
      expect(Math.abs(aboveSea)).toBeLessThan(12);
    }
  });

  it('look at the town where a world has no shore', () => {
    const dry = siteOn('mars');
    for (const look of looks(6, [3, 60]))
      expect(find(dry, { ...look, at: 'shore' }).at).toBe('edge');
  });
});
