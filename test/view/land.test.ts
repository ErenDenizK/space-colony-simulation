import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { drawnGround } from '../../src/view/drawn-ground.ts';
import { FARTHEST_BLOCK, layScree } from '../../src/view/scree.ts';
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
    const { positions, normals, indices, starts, blocks } = layScree(terrain, world.frame);
    expect(indices.length).toBeGreaterThan(0);
    expect(starts.at(-1)!).toBeLessThanOrEqual(indices.length);
    const corners = positions.length / 3 / blocks.length;
    expect(corners).toBe(Math.round(corners));
    const corner = (at: number): Vector3 => new Vector3().fromArray(positions, at * 3);
    let lost = 0;
    blocks.forEach(({ x, z, size }, block) => {
      expect(Math.hypot(x, z)).toBeGreaterThan(400);
      expect(terrain.sample(directionFromSite(world.frame, x, 0, z), 8).aboveSea).toBeGreaterThan(
        0,
      );
      let [low, high] = [Infinity, -Infinity];
      for (let i = block * corners; i < (block + 1) * corners; i += 1) {
        const { x: atX, y, z: atZ } = corner(i);
        expect(Math.hypot(atX - x, atZ - z)).toBeLessThan(0.8 * size);
        [low, high] = [Math.min(low, y), Math.max(high, y)];
      }
      // Heights are those above the ground below its middle, and it lies along the slope.
      if (low > 0 || high < 0) lost += 1;
      expect(new Vector3().fromArray(normals, block * corners * 3).length()).toBeCloseTo(1, 3);
    });
    expect(lost).toBe(0);
    // In the finished mesh they lie on its triangles, however far these are from the exact ground.
    // Otherwise they would hang in the sky above a distant ridge.
    const { mesh } = world;
    const drawn = drawnGround(mesh, FARTHEST_BLOCK);
    const own = mesh.positions.length / 3 - mesh.blocks.length * corners;
    expect(mesh.blocks.length).toBe(blocks.length);
    mesh.blocks.forEach(({ x, z, size }, block) => {
      const heights = Array.from(
        { length: corners },
        (_, i) => mesh.positions[(own + block * corners + i) * 3 + 1]! - drawn(x, z),
      );
      expect(Math.min(...heights)).toBeLessThan(0);
      expect(Math.min(...heights)).toBeGreaterThan(-0.8 * size);
      expect(Math.max(...heights)).toBeGreaterThan(0);
    });
    // Every triangle faces the way that its corners do, or the block would be drawn from inside.
    let inside = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [corner(indices[i]!), corner(indices[i + 1]!), corner(indices[i + 2]!)];
      const face = b.sub(a).cross(c.sub(a));
      const mean = [0, 1, 2]
        .map((k) => new Vector3().fromArray(normals, indices[i + k]! * 3))
        .reduce((sum, one) => sum.add(one));
      if (face.dot(mean) < 0) inside += 1;
    }
    expect(inside).toBeLessThan(0.01 * (indices.length / 3));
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
    if (corners.some((corner) => cover[corner * 4 + 3]! === 255)) continue;
    const far = Math.hypot(positions[corners[0]! * 3]!, positions[corners[0]! * 3 + 2]!);
    const depths = corners.map((corner) => sea[corner]!);
    if (far < 600) continue;
    if (Math.min(...depths) < 0 && Math.max(...depths) > 0) across += 1;
    if (depths.filter((depth) => depth === 0).length === 2) along += 1;
  }
  // Nearly every triangle at the coast ends at the waterline instead of climbing out of the water.
  expect(across).toBeLessThan(0.15 * along);
});
