import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { layScree } from '../../src/view/scree.ts';
import { buildTerrainMesh } from '../../src/view/terrain-mesh.ts';
import { directionFromSite } from '../../src/view/terrain.ts';
import { buildWorld, groundAt, terrainOf } from '../../src/view/world.ts';

/** Three known planets and four by lot: walls, mountains, craters, dunes, and a sea are among them. */
const WORLDS = ['mars', 'maren', 'titan', 'r1', 'r5', 'r9', 'r42'];

const built = new Map(
  WORLDS.map((name) => {
    const planet = PRESETS.find(({ id }) => id === name) ?? generatePlanet(Number(name.slice(1)));
    const world = buildWorld(planet, 60);
    return [name, { world, terrain: terrainOf(world) }];
  }),
);

describe.each(WORLDS)('the land around the town on %s', (name) => {
  const { world, terrain } = built.get(name)!;
  const at = (angle: number, r: number): [number, number] => [
    Math.sin(angle) * r,
    Math.cos(angle) * r,
  ];

  it('has a height and a cover everywhere', () => {
    for (let i = 0; i < 1500; i += 1) {
      const [x, z] = at(i * 2.4, 4 * 1.0055 ** i);
      const s = terrain.sample(directionFromSite(world.frame, x, 0, z), 8);
      for (const value of Object.values(s)) expect(Number.isFinite(value)).toBe(true);
      expect(s.coarse).toBeGreaterThanOrEqual(0);
      expect(s.coarse).toBeLessThanOrEqual(1);
      expect(s.fall).toBeGreaterThanOrEqual(0);
      expect(s.fall).toBeLessThanOrEqual(1);
    }
  });

  it('leads up to every high wall without a gap at its foot', () => {
    // From a heap at the edge of the town, the distance of the ground may only jump a little from one
    // line of the picture to the next. A larger jump means that the foot of the wall is behind the horizon.
    // A crater or a hill in front may hide a foot, as it would anywhere.
    const land = (x: number, z: number): number => {
      const { crater } = terrain.sample(directionFromSite(world.frame, x, 0, z), 8);
      return groundAt(world, terrain, x, z) - crater;
    };
    const [ex, ez] = at(world.front, 300);
    const eye = land(ex, ez) + 14;
    let high = 0;
    const gaps: string[] = [];
    for (let i = 0; i < 36; i += 1) {
      let best = -Infinity;
      let last = 30;
      let gap = '';
      for (let r = 30; r < 2800; r *= 1.02) {
        const [x, z] = at((i / 36) * Math.PI * 2, r);
        const rise = (land(ex + x, ez + z) - eye) / r;
        if (rise <= best) continue;
        const hill = best > 0.03;
        if (last > 300 && !hill && r / last > 2.2) gap = `${i * 10} degrees, ${last} to ${r} m`;
        best = rise;
        last = r;
      }
      if (best < 0.08) continue;
      high += 1;
      if (gap) gaps.push(gap);
    }
    expect(high).toBeGreaterThan(0);
    // Between two walls at different distances, one line of sight may still have a gap.
    expect(gaps.length, gaps.join(', ')).toBeLessThanOrEqual(1);
  });

  it('lets blocks lie on dry ground, outside of the town', () => {
    const { positions, normals, indices, starts } = layScree(terrain, world.frame);
    expect(indices.length).toBeGreaterThan(0);
    expect(starts.at(-1)!).toBeLessThanOrEqual(indices.length);
    // Five sides with four corners each, and then the top with five.
    const size = 25 * 3;
    const blocks = positions.length / size;
    let lost = 0;
    for (let block = 0; block < blocks; block += 1) {
      const mean = (axis: number): number => {
        let sum = 0;
        for (let i = 0; i < 20; i += 1) sum += positions[block * size + i * 3 + axis]!;
        return sum / 20;
      };
      const [x, y, z] = [mean(0), mean(1), mean(2)];
      expect(Math.hypot(x, z)).toBeGreaterThan(400);
      expect(terrain.sample(directionFromSite(world.frame, x, 0, z), 8).aboveSea).toBeGreaterThan(
        0,
      );
      if (Math.abs(y - groundAt(world, terrain, x, z)) > 3) lost += 1;
      const first = block * size;
      const normal = Math.hypot(normals[first]!, normals[first + 1]!, normals[first + 2]!);
      expect(normal).toBeCloseTo(1, 3);
    }
    // They stand on the triangles of the mesh, which cut off the sharpest edges of a wall far away.
    expect(lost).toBeLessThan(0.15 * blocks);
  });
});

it('puts a town on Titan on level ground between two rows of dunes', () => {
  const { world, terrain } = built.get('titan')!;
  const height = (angle: number, r: number): number =>
    groundAt(world, terrain, Math.sin(angle) * r, Math.cos(angle) * r);
  const turns = Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2);
  for (const angle of turns) expect(Math.abs(height(angle, 250))).toBeLessThan(15);
  const behind = turns.filter((angle) => Math.cos(angle - world.front) < -0.7);
  const highest = Math.max(
    ...behind.flatMap((angle) => [600, 800, 1000, 1200].map((r) => height(angle, r))),
  );
  expect(highest).toBeGreaterThan(40);
});

it('draws a cliff in the sea as one line', () => {
  const { world, terrain } = built.get('maren')!;
  const { positions, sea, cover, indices } = buildTerrainMesh(terrain, world.frame, 200);
  expect(positions.every(Number.isFinite)).toBe(true);
  let across = 0;
  let along = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const corners = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
    if (corners.some((corner) => cover[corner * 4 + 3]! > 0)) continue;
    const far = Math.hypot(positions[corners[0]! * 3]!, positions[corners[0]! * 3 + 2]!);
    const depths = corners.map((corner) => sea[corner]!);
    if (far < 600) continue;
    if (Math.min(...depths) < 0 && Math.max(...depths) > 0) across += 1;
    if (depths.filter((depth) => depth === 0).length === 2) along += 1;
  }
  // Nearly every triangle at the coast ends at the waterline instead of climbing out of the water.
  expect(across).toBeLessThan(0.15 * along);
});
