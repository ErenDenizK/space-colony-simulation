import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { LAND_FRAGMENT } from '../../src/view/shaders/land.ts';
import { TERRAIN_FRAGMENT } from '../../src/view/shaders/terrain.ts';
import { climbAt, coastAt, type Surf } from '../../src/view/shore.ts';
import { GROUND_PATCHES } from '../../src/view/terrain-mesh.ts';
import { Water } from '../../src/view/water.ts';
import { buildWorld, type WorldData } from '../../src/view/world.ts';
import { filled } from '../../tools/cost/programs.ts';
import { preprocessed, type Defines } from '../../tools/cost/shader-text.ts';
import { shaderFunctions } from './glsl.ts';

/** All programs that draw land beside a sea, or draw it into pages. */
const PROGRAMS: Record<string, Defines> = {
  'the shore': { SEA: '1' },
  'the fine shore': { SEA: '1', FINE: '1' },
  'dry land': { DRY: '1' },
  'fine dry land': { DRY: '1', FINE: '1' },
  'a page of dry land': { PAGE: '1', DRY: '1' },
  'a page of the shore': { PAGE: '1', SEA: '1' },
};

/** What a program makes of a place, for a height above the still sea and one above the wave of the moment. */
type Rule = (stillMeters: number, waveMeters: number, awayMeters: number) => number;

/** The one line of `main` that holds a rule, as it stands there, made into a function. */
function ruleOf(defines: Defines, line: RegExp, result: string): Rule {
  const text = preprocessed(filled(TERRAIN_FRAGMENT), defines);
  const found = [...text.slice(text.indexOf('void main()')).matchAll(line)];
  expect(found, `${JSON.stringify(defines)} has the rule once`).toHaveLength(1);
  const source = `${text}
float ruled_(vec4 coast, float sea, float away) {
  float bare = 1.0;
  ${found[0]![0]}
  return ${result};
}`;
  const { ruled_ } = shaderFunctions(source, ['evenedBySea', 'grainBySea', 'ruled_']);
  return (still, wave, away) => ruled_!([still, 0, 1, 0], wave, away) as number;
}

const RULES = Object.entries(PROGRAMS).map(([name, defines]) => ({
  name,
  grain: ruleOf(defines, /bare \*= .*;/g, 'bare'),
  levels: ruleOf(defines, /float levels = .*;/g, 'levels'),
}));

/** Two known worlds, and one by lot whose whole town lies on ground that is drawn as shore. */
const WORLDS = ['maren', 'trappist-1e', 'r45'].map((name) => {
  const planet = PRESETS.find(({ id }) => id === name) ?? generatePlanet(Number(name.slice(1)));
  return [name, buildWorld(planet, 160)] as const;
});

/** The middle of each triangle on the beach: its height on the mesh, and on the map of the coast. */
function middles({ mesh, lay }: WorldData): { mesh: number; coast: number }[] {
  const { indices, patches, positions, sea } = mesh;
  const found: { mesh: number; coast: number }[] = [];
  for (const { start, count } of patches.slice(0, GROUND_PATCHES))
    for (let at = start; at < start + count; at += 3) {
      const corners = [indices[at]!, indices[at + 1]!, indices[at + 2]!];
      const mean = (of: (corner: number) => number): number =>
        corners.reduce((sum, corner) => sum + of(corner) / 3, 0);
      const coast = coastAt(
        lay!,
        mean((corner) => positions[corner * 3]!),
        mean((corner) => positions[corner * 3 + 2]!),
      );
      if (coast && coast.sea > 0 && coast.sea < 4)
        found.push({ mesh: mean((corner) => sea[corner]!), coast: coast.sea });
    }
  return found;
}

describe.each(WORLDS)('the beach of %s', (_, world) => {
  const { mesh, sea, lay } = world;
  const corners = Array.from(mesh.sea, (height, i) => {
    const [x, z] = [mesh.positions[i * 3]!, mesh.positions[i * 3 + 2]!];
    return { height, x, z, away: Math.hypot(x, z), coast: coastAt(lay!, x, z) };
  });
  const beach = corners.flatMap(({ coast, ...corner }) =>
    coast && coast.sea > 0 && coast.sea < 6 ? [{ ...corner, coast }] : [],
  );

  it('keeps its grain and its light while waves climb over it in a storm', () => {
    const water = new Water(sea!, lay!, world.seaRadius, 0, { ratio: 0.01, least: 2 });
    water.setStorm(sea!.stormDepth);
    let widest = 0;
    const low = beach.filter(({ coast }) => coast.sea < 2 && coast.reach > 0.5).slice(0, 60);
    expect(low.length).toBeGreaterThan(20);
    for (const { x, z, away, coast } of low) {
      const seen = RULES.map(() => new Set<string>());
      const waves: number[] = [];
      for (let seconds = 0; seconds < 40; seconds += 1.3) {
        water.setTime(seconds);
        const { uTrain, uRun, uPlane } = water.uniforms;
        const surf = { train: [...uTrain], run: [...uRun], plane: [...uPlane] } as unknown as Surf;
        const wave = coast.sea - climbAt(surf, x, z, coast.arrival, coast.reach);
        waves.push(wave);
        RULES.forEach(({ grain, levels }, i) =>
          seen[i]!.add(`${grain(coast.sea, wave, away)} ${levels(coast.sea, wave, away)}`),
        );
      }
      widest = Math.max(widest, Math.max(...waves) - Math.min(...waves));
      for (const [i, { name }] of RULES.entries()) expect(seen[i]!.size, name).toBe(1);
    }
    // The sea did move meanwhile, by a good part of what it can climb there.
    expect(widest).toBeGreaterThan(0.5 * water.uniforms.uRun[1]!);
  });

  it('looks alike on both sides of a border, wherever that lies', () => {
    expect(beach.length).toBeGreaterThan(300);
    const [shore, ...others] = RULES;
    let [bare, even] = [0, 0];
    for (const { coast, away } of beach) {
      const grain = shore!.grain(coast.sea, coast.sea, away);
      const levels = shore!.levels(coast.sea, coast.sea, away);
      for (const other of others) {
        expect(other.grain(coast.sea, coast.sea, away), other.name).toBe(grain);
        expect(other.levels(coast.sea, coast.sea, away), other.name).toBe(levels);
      }
      if (grain < 0.5) bare += 1;
      if (levels > 0.4) even += 1;
    }
    // Both rules have work to do on this beach.
    expect(bare).toBeGreaterThan(20);
    expect(even).toBeGreaterThan(20);
  });

  it('leaves all land above it as it was', () => {
    let above = 0;
    for (const { height, away, coast } of corners) {
      const still = coast?.sea ?? height;
      if (still < 4) continue;
      above += 1;
      for (const { name, grain, levels } of RULES) {
        expect(grain(still, still, away), name).toBe(1);
        expect(levels(still, still, away), name).toBe(0);
      }
    }
    expect(above).toBeGreaterThan(1000);
  });

  it('is found on the same map by every program, because triangles are too coarse for it', () => {
    for (const [name, defines] of Object.entries(PROGRAMS)) {
      const text = preprocessed(filled(TERRAIN_FRAGMENT), defines);
      const main = text.slice(text.indexOf('void main()'));
      expect(main.match(/vec4 coast = .*;/g), name).toEqual([
        'vec4 coast = coastAt(vPosition.xz, vSea);',
      ]);
    }
    // By the height of the triangles, the same place would have another grain in places.
    const [{ grain }] = RULES as [(typeof RULES)[number]];
    const apart = middles(world).map(({ mesh: own, coast }) =>
      Math.abs(grain(own, own, 0) - grain(coast, coast, 0)),
    );
    expect(apart.length).toBeGreaterThan(300);
    expect(Math.max(...apart)).toBeGreaterThan(0.1);
  });
});

describe('snow on a paged slope beside the sea', () => {
  it('faces a low star as the shore beside it does', () => {
    const [line] = /vec3 evened = .*;/.exec(preprocessed(LAND_FRAGMENT, {}))!;
    const source = `${LAND_FRAGMENT}
vec3 paged_(vec3 broad, vec3 up, float vSea, float away) {
  ${line}
  return evened;
}`;
    const { paged_ } = shaderFunctions(source, ['evenedBySea', 'paged_']);
    const up = [0, 1, 0];
    // A slope of 8 % that falls away from a star 3 degrees above the horizon.
    const slope = [0.08, 1, 0].map((part) => part / Math.hypot(0.08, 1));
    const star = [-Math.cos(0.052), Math.sin(0.052), 0];
    const faces = (n: number[]): number => n.reduce((sum, part, i) => sum + part * star[i]!, 0);
    const { levels } = RULES[0]!;
    for (const [still, away] of [
      [0.5, 200],
      [1.5, 700],
      [2.8, 1400],
      [3.4, 100],
    ] as const) {
      const share = levels(still, still, away);
      const mixed = slope.map((part, i) => part + (up[i]! - part) * share);
      const shore = mixed.map((part) => part / Math.hypot(...mixed));
      const paged = paged_!(slope, up, still, away) as number[];
      expect(faces(paged)).toBeCloseTo(faces(shore), 9);
      expect(faces(paged)).toBeGreaterThan(faces(slope));
    }
    // Land without a sea has a height of 100 m there, and keeps the slope of its triangles.
    expect(faces(paged_!(slope, up, 100, 200) as number[])).toBeCloseTo(faces(slope), 12);
  });
});
