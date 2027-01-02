import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet, PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { drawnGround } from '../../src/view/drawn-ground.ts';
import { createLook } from '../../src/view/look.ts';
import { FARTHEST_BLOCK, layScree } from '../../src/view/scree.ts';
import { buildTerrainMesh } from '../../src/view/terrain-mesh.ts';
import { directionFromSite, Terrain, type Vector } from '../../src/view/terrain.ts';
import { buildWorld, groundAt, terrainOf, type WorldData } from '../../src/view/world.ts';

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

describe('the height and the kind of mountains', () => {
  const MARS = PRESETS.find(({ id }) => id === 'mars')!;
  const turned = (planet: Planet, dials: Partial<PlanetParameters>): Planet => ({
    ...planet,
    parameters: { ...planet.parameters, ...dials },
  });
  const lookOf = (planet: Planet) => createLook(planet, derivePlanet(planet.parameters));
  const AIRLESS = { pressureBar: 1e-7, reliefKilometers: 20 };

  /** The steepest slope between two distances from the town, in degrees. Craters do not count. */
  const steepest = (world: WorldData, from: number, to: number): number => {
    const terrain = terrainOf(world);
    const height = (x: number, z: number): number => {
      const sample = terrain.sample(directionFromSite(world.frame, x, 0, z), 15);
      return sample.height - sample.crater;
    };
    let best = 0;
    for (let i = 0; i < 2500; i += 1) {
      const r = Math.sqrt(from * from + ((to * to - from * from) * (i + 0.5)) / 2500);
      const [x, z] = [Math.sin(i * 2.4) * r, Math.cos(i * 2.4) * r];
      const [alongX, alongZ] = [
        (height(x + 30, z) - height(x - 30, z)) / 60,
        (height(x, z + 30) - height(x, z - 30)) / 60,
      ];
      best = Math.max(best, Math.hypot(alongX, alongZ));
    }
    return (Math.atan(best) * 180) / Math.PI;
  };

  /** The highest place of a planet, in meters. */
  const highest = (planet: Planet): number => {
    const terrain = new Terrain(lookOf(planet));
    let best = -Infinity;
    for (let i = 0; i < 1200; i += 1) {
      const y = 1 - (2 * (i + 0.5)) / 1200;
      const flat = Math.sqrt(1 - y * y);
      const place: Vector = [Math.cos(i * 2.4) * flat, y, Math.sin(i * 2.4) * flat];
      best = Math.max(best, terrain.sample(place, 20).height);
    }
    return best;
  };

  it.each([
    ['mars', MARS],
    ['r8', generatePlanet(8)],
    ['r38', generatePlanet(38)],
  ])('raises mountains without any air near a town on %s, and none under it', (_, planet) => {
    const world = buildWorld(turned(planet, AIRLESS), 60);
    expect(world.look.landforms.mesas + world.look.landforms.ranges).toBeLessThan(0.01);
    expect(steepest(world, 400, 4000)).toBeGreaterThan(25);
    expect(steepest(world, 0, 200)).toBeLessThan(8);
  });

  it.each([
    ['mars', MARS],
    ['r8', generatePlanet(8)],
  ])('makes a plain of the least relief on %s', (_, planet) => {
    const world = buildWorld(turned(planet, { reliefKilometers: 0.2 }), 60);
    expect(steepest(world, 0, 4000)).toBeLessThan(8);
  });

  it('changes the kind of mountain with the air, and not whether there is one', () => {
    for (let bar = 1e-4; bar < 0.02; bar *= 1.3) {
      const { mesas, ranges, massifs } = lookOf(turned(MARS, { pressureBar: bar })).landforms;
      expect(mesas + ranges + massifs).toBeGreaterThan(0.9);
    }
  });

  it.each([
    ['reliefKilometers', 0.2, 30, {}],
    ['reliefKilometers', 0.2, 30, AIRLESS],
    ['pressureBar', 0.0004, 0.01, {}],
    ['internalHeat', 0.6, 1.2, AIRLESS],
  ] as const)('moves no summit far in one step of %s from %d to %d', (dial, from, to, others) => {
    let last = NaN;
    for (let value = from; value < to; value *= 1.01) {
      const now = highest(turned(MARS, { ...others, [dial]: value }));
      if (!Number.isNaN(last)) expect(Math.abs(now - last), `${dial} ${value}`).toBeLessThan(12);
      last = now;
    }
  });

  it('lets the volcano beside a town grow with the first lava', () => {
    const volcano = (internalHeat: number) => buildWorld(turned(MARS, { internalHeat }), 60);
    const [first, half, full] = [0.702, 0.9, 1.2].map(volcano);
    expect(first!.vents[0]!.rise).toBeLessThan(1);
    expect(first!.crater!.radius).toBeLessThan(5);
    expect(half!.vents[0]!.rise).toBeGreaterThan(50);
    expect(half!.vents[0]!.rise).toBeLessThan(0.7 * full!.vents[0]!.rise);
    expect(full!.vents[0]!.rise).toBeGreaterThan(800);
  });

  it('shows few craters where lava keeps covering the ground', () => {
    const craters = [0.1, 0.5, 0.9, 2.5].map(
      (internalHeat) => lookOf(turned(MARS, { ...AIRLESS, internalHeat })).craters,
    );
    expect(craters).toEqual([...craters].sort((a, b) => b - a));
    expect(craters[0]).toBeGreaterThan(0.9);
    expect(craters[3]).toBeLessThan(0.05);
  });
});
