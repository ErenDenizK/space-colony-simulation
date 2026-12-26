import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { climateAt } from '../../src/view/look.ts';
import { buildWorld } from '../../src/view/world.ts';

const SEAS = PRESETS.filter(({ id }) => ['maren', 'trappist-1e'].includes(id));

describe('the ground, sorted by what the sea does to it', () => {
  it.each(SEAS.map((planet) => [planet.id, planet] as const))(
    'keeps every triangle of %s, and puts only deep water without ice into the open sea',
    (_, planet) => {
      const { mesh, look, frame } = buildWorld(planet, 160);
      let water = 0;
      let until = 0;
      for (const { start, count, kinds } of mesh.patches) {
        const [land, shore, surf, deep] = kinds!;
        expect(land + shore + surf + deep).toBe(count);
        expect(start).toBe(until);
        until = start + count;
        for (let at = start; at < start + land; at += 1)
          expect(mesh.sea[mesh.indices[at]!]!).toBeGreaterThan(4);
        for (let at = start + land + shore; at < start + count; at += 1) {
          const corner = mesh.indices[at]!;
          expect(mesh.sea[corner]!).toBeLessThan(-2);
          const [x, y, z] = [0, 1, 2].map((axis) => mesh.positions[corner * 3 + axis]!);
          const above = y! + frame.distance;
          const along =
            (frame.east[1] * x! + frame.up[1] * above + frame.south[1] * z!) /
            Math.hypot(x!, above, z!);
          expect(climateAt(look.climate.ice, along)).toBeLessThan(0.25);
          water += 1;
        }
      }
      expect(until).toBe(mesh.indices.length);
      if (planet.id === 'maren') expect(water).toBeGreaterThan(0);
    },
  );
});
