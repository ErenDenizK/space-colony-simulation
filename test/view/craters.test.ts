import { describe, expect, it } from 'vitest';
import { RandomStream } from '../../src/core/random.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { settle } from '../../src/core/planet/neighbors.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import {
  ageOf,
  BULGE,
  Craters,
  craterNumbers,
  crowdAt,
  floorOf,
  LAYERS,
  outline,
  profile,
  profileSlope,
  REACH,
  rounded,
  scramble,
  SHAPE,
  SIDES,
  TOWN_FILLS,
  unbend,
  worn,
  type Crater,
} from '../../src/view/craters.ts';
import { createLook, type Look } from '../../src/view/look.ts';
import { CRATERS } from '../../src/view/shaders/craters.ts';
import { shaderFunctions } from './glsl.ts';
import { chooseSite, craterFall, type Site } from '../../src/view/site.ts';
import { giantBearing } from '../../src/view/sky.ts';
import { Terrain, type Vector } from '../../src/view/terrain.ts';

const settled = (planet: Planet): Planet => ({
  ...planet,
  parameters: settle({ ...planet.parameters }),
});
const lookOf = (planet: Planet): Look => createLook(planet, derivePlanet(planet.parameters));
/** A small world without air, as dark and heavy as chance has made it. */
const AIRLESS = settled(generatePlanet(58589));

/** All craters of the coarser grids, up to a number of cells. */
function* all(craters: Craters, layers: number): Generator<{ crater: Crater; layer: number }> {
  for (let layer = 0; layer < layers; layer += 1)
    for (let face = 0; face < 6; face += 1)
      for (let i = 0; i < SIDES[layer]! ** 2; i += 1) {
        const crater = craters.at(layer, face, i % SIDES[layer]!, Math.floor(i / SIDES[layer]!));
        if (crater) yield { crater, layer };
      }
}

/** Depth from the rim to the floor, as a share of the width. */
function depthToWidth(age: number, floor: number = SHAPE.floor): number {
  const round = rounded(age);
  let rim = 0;
  for (let r = 0.8; r < 1.3; r += 0.01) rim = Math.max(rim, profile(r, floor, round));
  return ((rim - profile(0, floor, round)) * worn(age)) / 2;
}

describe('the shape of a crater', () => {
  it('is a fifth as deep as it is wide when it is new, and a shallow bowl when it is old', () => {
    expect(depthToWidth(0)).toBeGreaterThan(0.17);
    expect(depthToWidth(0)).toBeLessThan(0.21);
    let before = Infinity;
    for (let age = 0; age <= 1; age += 0.1) {
      const now = depthToWidth(age);
      expect(now).toBeLessThan(before);
      before = now;
    }
    expect(depthToWidth(1)).toBeGreaterThan(0.015);
    expect(depthToWidth(1)).toBeLessThan(0.06);
  });

  it('has walls that loose rock can hold, and rises only a little at its rim', () => {
    let steepest = 0;
    for (let r = 0; r < REACH; r += 0.01) {
      profile(r, SHAPE.floor, rounded(0));
      steepest = Math.max(steepest, Math.abs(profileSlope()));
    }
    expect((Math.atan(steepest) * 180) / Math.PI).toBeGreaterThan(28);
    expect((Math.atan(steepest) * 180) / Math.PI).toBeLessThan(34);
    // The rim stands about 4 percent of the width above the plain.
    expect(profile(1, SHAPE.floor, rounded(0)) / 2).toBeGreaterThan(0.025);
    expect(profile(1, SHAPE.floor, rounded(0)) / 2).toBeLessThan(0.045);
    expect(profile(REACH, SHAPE.floor, rounded(0))).toBeCloseTo(0, 6);
  });

  it('knows its own slope', () => {
    for (const [round, wide, lump] of [
      [0.03, 0, 1],
      [0.2, 1, 1.2],
      [0.38, 0.5, 0.8],
    ] as const)
      for (let r = 0.35; r < REACH - 0.01; r += 0.013) {
        const step = 1e-4;
        const rise =
          (profile(r + step, 0.3, round, wide, lump) - profile(r - step, 0.3, round, wide, lump)) /
          (2 * step);
        profile(r, 0.3, round, wide, lump);
        // Steps come and go along the wall, which the slope leaves out.
        expect(Math.abs(profileSlope() - rise)).toBeLessThan(wide > 0 ? 0.16 : 0.03);
      }
  });

  it('is flatter where it is wide, and the more so under a strong pull', () => {
    const light = craterNumbers(lookOf(AIRLESS));
    expect(floorOf(light.flatter * 0.9, light)).toBeCloseTo(SHAPE.floor * (1 - light.filled), 6);
    expect(floorOf(light.flatter * 4, light)).toBeLessThan(0.45 * SHAPE.floor);
    const heavy = { ...light, flatter: light.flatter / 3 };
    expect(floorOf(2000, heavy)).toBeLessThan(floorOf(2000, light));
  });
});

describe('where craters are', () => {
  const look = lookOf(AIRLESS);
  const craters = new Craters(look);

  it('keeps every crater inside of its cell, so that its ground ends without a step', () => {
    const random = new RandomStream('craters', 'edges');
    let seen = 0;
    for (const { crater, layer } of all(craters, 7)) {
      const [a, b, c] = crater.direction;
      const flat = Math.abs(c) < 0.9 ? [b, -a, 0] : [0, c, -b];
      const size = Math.hypot(...flat);
      const u = flat.map((value) => value / size) as unknown as Vector;
      const v: Vector = [b * u[2] - c * u[1], c * u[0] - a * u[2], a * u[1] - b * u[0]];
      const angle = random.between(0, Math.PI * 2);
      // Out here, less than a thousandth of its radius is left of what it threw out.
      const out = (crater.radius * 1.72) / look.radius;
      const [cos, sin] = [Math.cos(angle) * out, Math.sin(angle) * out];
      const edge = [0, 1, 2].map(
        (i) => crater.direction[i]! + u[i]! * cos + v[i]! * sin,
      ) as unknown as Vector;
      // Which cell is this place in, and is it the same as that of the middle?
      const cell = (d: Vector): string => {
        const sizes = d.map(Math.abs);
        const axis = sizes.indexOf(Math.max(...sizes));
        const place = (value: number): number =>
          Math.floor((unbend(value / sizes[axis]!) * 0.5 + 0.5) * SIDES[layer]!);
        return [axis, d[axis]! < 0, place(d[(axis + 1) % 3]!), place(d[(axis + 2) % 3]!)].join();
      };
      expect(cell(edge)).toBe(cell(crater.direction));
      seen += 1;
    }
    expect(seen).toBeGreaterThan(800);
  });

  it('has far more small ones than large ones, and none that the air would have burned up', () => {
    const count = (from: number): number =>
      [...all(craters, 10)].filter(({ crater }) => crater.radius > from).length;
    const [large, small] = [count(look.radius * 0.02), count(look.radius * 0.01)];
    // Twice as small means about four times as many.
    expect(small / large).toBeGreaterThan(3);
    expect(small / large).toBeLessThan(5.5);

    const airy = lookOf(settled(findPreset('mars')));
    expect(craterNumbers(airy).filled).toBeGreaterThan(craterNumbers(look).filled);
    const { shares } = craterNumbers({ ...airy, smallestCrater: 200 });
    expect(shares[2]).toBe(100);
  });

  it('crowds small ones in some places and leaves others nearly bare', () => {
    const [layer, side, box] = [11, SIDES[11]!, 9];
    const counts: number[] = [];
    let [old, seen] = [0, 0];
    for (let i = 0; i < 196; i += 1) {
      let count = 0;
      for (let k = 0; k < box * box; k += 1) {
        const column = Math.floor(side / 3) + (i % 14) * box + (k % box);
        const row = Math.floor(side / 3) + Math.floor(i / 14) * box + Math.floor(k / box);
        const crater = craters.at(layer, 2, column, row);
        if (!crater) continue;
        count += 1;
        if (crater.age > 0.5) old += 1;
      }
      counts.push(count);
      seen += count;
    }
    const mean = seen / counts.length;
    const spread = counts.reduce((sum, count) => sum + (count - mean) ** 2, 0) / counts.length;
    // Drops of rain would give 1, and a grid 0.
    expect(spread / mean).toBeGreaterThan(1.5);
    // Most of them have worn down, because small impacts never stop.
    expect(old / seen).toBeGreaterThan(0.55);
    // Large ones outlast that, so all ages are alike among them.
    expect(ageOf(0.3, 3000)).toBeCloseTo(0.3, 6);
    expect(ageOf(0.3, 50)).toBeGreaterThan(0.4);
  });

  it('finds the same crowds in the shader', () => {
    const { seed } = craterNumbers(look);
    const shader = shaderFunctions(CRATERS, ['scramble', 'crowdAt'], {
      uCraterSeed: ['vec3', [...seed, 0]],
    });
    const random = new RandomStream('craters', 'crowds');
    let [least, most] = [1, 1];
    for (let i = 0; i < 400; i += 1) {
      const sheet = random.integer(0, 5) + 6 * random.integer(0, LAYERS - 1);
      const cell = [random.integer(0, 30_000), random.integer(0, 30_000)] as const;
      const drawn = scramble(cell[0] + seed[0], cell[1] + seed[1], sheet);
      const same = shader.scramble!([cell[0] + seed[0], cell[1] + seed[1], sheet]) as number[];
      expect(same).toEqual(drawn.map((lot) => lot >>> 0));
      const crowd = crowdAt(seed, ...cell, sheet, drawn[2]);
      expect(shader.crowdAt!([...cell], sheet, drawn[2] >>> 0)).toBeCloseTo(crowd, 9);
      least = Math.min(least, crowd);
      most = Math.max(most, crowd);
    }
    expect(least).toBeLessThan(0.2);
    expect(most).toBeGreaterThan(2);
  });

  it('lets a town lie on level ground, with holes beginning around it', () => {
    const large = [...all(craters, LAYERS - 8)]
      .map(({ crater }) => crater)
      .filter(({ radius }) => radius > 200);
    // The choice of a site keeps away from craters that nobody can fill.
    const isFree = (d: Vector): boolean =>
      large.every(
        ({ direction, radius }) =>
          Math.hypot(...direction.map((value, i) => value - d[i]!)) * look.radius >
          radius * REACH + 80,
      );
    const towns = Array.from({ length: 200 }, (_, i): Vector => [
      Math.cos(i),
      0,
      Math.sin(i),
    ]).filter(isFree);
    expect(towns.length).toBeGreaterThan(5);
    for (const town of towns) {
      const here = new Craters(look);
      here.settle(town);
      for (let i = 0; i < 24; i += 1) {
        const [side, up] = [Math.cos(i), Math.sin(i)].map((value) => (value * 60) / look.radius);
        const d = [town[0] - town[2] * side!, up!, town[2] + town[0] * side!];
        const direction = d.map((value) => value / Math.hypot(...d)) as unknown as Vector;
        expect(Math.abs(here.heightAt(direction, 2))).toBeLessThan(1);
      }
    }
    expect(TOWN_FILLS[0]).toBeGreaterThan(60);
  });

  it('lets a young crater wipe out what is older, and dig into it', () => {
    // At the middle of the youngest crater of a size, the ground lies as deep as its own floor.
    const numbers = craters.numbers;
    const young = [...all(craters, 8)]
      .map(({ crater }) => crater)
      .filter((crater) => crater.radius > 300 && crater.radius < numbers.flatter * 0.9)
      .sort((a, b) => a.age - b.age)
      .slice(0, 12);
    const depths = young.map((crater) => -craters.heightAt(crater.direction, 5) / crater.radius);
    depths.sort((a, b) => a - b);
    expect(depths[6]!).toBeGreaterThan(0.2);
  });

  it('puts blocks around young, large craters, and none around old or small ones', () => {
    const list = [...all(craters, 9)].map(({ crater }) => crater);
    const onRim = ({ direction, radius }: Crater): number => {
      const [a, b, c] = direction;
      const size = Math.hypot(a, b) || 1;
      const reach = (radius * 1.05) / look.radius;
      const d = [a - (b / size) * reach, b + (a / size) * reach, c];
      return craters.blocksAt(d.map((value) => value / Math.hypot(...d)) as unknown as Vector)
        .likely;
    };
    const mean = (some: Crater[]): number =>
      some.reduce((sum, crater) => sum + onRim(crater), 0) / some.length;
    expect(mean(list.filter(({ age }) => age < 0.1))).toBeGreaterThan(0.2);
    expect(mean(list.filter(({ age }) => age > 0.9))).toBeLessThan(0.08);
  });

  it('gives rays only to a few, and to none where wind covers them', () => {
    const rays = craters.withRays();
    expect(rays.length).toBeLessThanOrEqual(5);
    for (const { age } of rays) expect(age).toBeLessThan(0.1);
    expect(new Craters(lookOf(settled(findPreset('mars')))).withRays()).toHaveLength(0);
  });
});

/** Turns a function of the shader into one that runs here, as long as it knows only numbers. */
function translated(name: string, ...given: string[]): (...values: number[]) => number[] {
  const from = new RegExp(`\\nvec2 ${name}\\(([^)]*)\\) \\{\\n([\\s\\S]*?)\\n\\}`).exec(CRATERS)!;
  const inputs = from[1]!.split(',').map((part) => part.trim().split(' ')[1]!);
  const body = from[2]!
    .replace(/\b(float|vec2) (\w+) =/g, 'let $2 =')
    .replace(/(\w+) \+= vec2\((.*)\);/g, '$1 = plus($1, [$2]);')
    .replace(/\bvec2\(/g, 'pair(');
  const tools = `
    const { sqrt, exp, sin, cos, min, max } = Math;
    const clamp = (x, a, b) => min(max(x, a), b);
    const mix = (a, b, t) => a + (b - a) * t;
    const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const pair = (a, b) => [a, b];
    const plus = (a, b) => [a[0] + b[0], a[1] + b[1]];`;
  // The text is our own shader, so running it is safe.
  return new Function(...inputs, ...given, `${tools}\n${body}`) as (...v: number[]) => number[];
}

describe('the ground and its shader', () => {
  it('draw the same profile', () => {
    const shader = translated('craterProfile');
    const random = new RandomStream('craters', 'profile');
    for (let i = 0; i < 400; i += 1) {
      const r = random.between(0, 1.69);
      const floor = random.between(0.05, 0.32);
      const round = random.between(0.03, 0.38);
      const wide = random.chance(0.5) ? random.uniform() : 0;
      const lump = random.between(0.75, 1.25);
      const [height, slope] = shader(r, floor, round, wide, lump);
      expect(height).toBeCloseTo(profile(r, floor, round, wide, lump), 5);
      expect(slope).toBeCloseTo(profileSlope(), 4);
    }
  });

  it('let only high walls slide, and never paint petals into a small crater', () => {
    const [, from, to] = /float wall = .* smoothstep\(([\d.]+), ([\d.]+), radius\)/.exec(CRATERS)!;
    expect(Number(from)).toBeGreaterThanOrEqual(40);
    expect(Number(to)).toBeGreaterThan(Number(from));
    // A tongue is a quarter of a block of noise wide. It gets wider with the wall, but more slowly.
    const [, fine] = /float fine = (.*);/.exec(CRATERS)!;
    const blocks = new Function('radius', 'max', 'sqrt', `return ${fine}`) as (
      radius: number,
      max: typeof Math.max,
      sqrt: typeof Math.sqrt,
    ) => number;
    const wide = (radius: number) => radius / blocks(radius, Math.max, Math.sqrt) / 4;
    expect(wide(300)).toBeCloseTo(25);
    expect(wide(3000)).toBeGreaterThan(50);
    expect(wide(3000)).toBeLessThan(120);
  });

  it('draw the same numbers from a cell', () => {
    const body = /uvec3 scramble\(highp uvec3 v\) \{\n([\s\S]*?)\n\}/.exec(CRATERS)![1]!;
    const [, times, plus] = /v = v \* (\d+)u \+ (\d+)u;/.exec(body)!;
    const steps = [...body.matchAll(/v\.(\w) \+= v\.(\w) \* v\.(\w);|v \^= v >> (\d+)u;/g)];
    expect(steps).toHaveLength(7);
    const inShader = (x: number, y: number, z: number): number[] => {
      const v: Record<string, number> = {};
      for (const [axis, value] of Object.entries({ x, y, z }))
        v[axis] = (Math.imul(value, Number(times)) + Number(plus)) >>> 0;
      for (const [, to, a, b, shift] of steps)
        if (to) v[to] = (v[to]! + Math.imul(v[a!]!, v[b!]!)) >>> 0;
        else for (const axis of 'xyz') v[axis] = (v[axis]! ^ (v[axis]! >>> Number(shift))) >>> 0;
      return [v.x!, v.y!, v.z!];
    };
    for (let i = 0; i < 50; i += 1)
      expect(scramble(i * 131, 65535 - i, i * 7)).toEqual(inShader(i * 131, 65535 - i, i * 7));
  });

  it('count the same cells', () => {
    // The shader works them out layer by layer, because a list would cost a card its registers.
    const [, first] = /float finer = ([\d.]+);/.exec(CRATERS)!;
    const [, times] = /if \(layer > 0\) finer \*= ([\d.]+);/.exec(CRATERS)!;
    const cells = SIDES.map((_, layer) =>
      Math.floor(Math.fround(Number(first) * Number(times) ** layer) + 0.5),
    );
    expect(cells).toEqual([...SIDES]);
    // The most by which the outline stands out is what the reach of a cell counts with.
    let most = 0;
    for (let i = 0; i < 360; i += 1)
      most = Math.max(most, outline(Math.cos(i), Math.sin(i), (i % 17) / 17));
    expect(1 + most).toBeLessThanOrEqual(BULGE + 1e-9);
  });
});

describe('the sites of towns', () => {
  // Changes to the land move towns along their latitude, and may. What counts is what stands beside them.
  it('keep the wall or the shore that their pictures show, on dry ground, off the walls of craters', () => {
    const known: Record<string, Site['against']> = {
      mars: 'wall',
      starless: 'shore',
      'trappist-1e': 'shore',
      maren: 'shore',
    };
    for (const [id, against] of Object.entries(known)) {
      const planet = settled(findPreset(id));
      const { parameters } = planet;
      const facts = derivePlanet(parameters);
      const terrain = new Terrain(createLook(planet, facts));
      const site = chooseSite(
        terrain,
        parameters.siteAngleDegrees,
        parameters.tidallyLocked,
        giantBearing(parameters, facts),
      );
      expect(site.against, id).toBe(against);
      expect(terrain.sample(site.up, 2).aboveSea, id).toBeGreaterThan(2);
      expect(craterFall(terrain, site.up), id).toBeLessThan(20);
    }
  });
});
