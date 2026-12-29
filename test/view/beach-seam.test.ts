import { RawShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { LAND_FRAGMENT } from '../../src/view/shaders/land.ts';
import { PAGE_RADIAN } from '../../src/view/page-sizes.ts';
import { TERRAIN_FRAGMENT, TERRAIN_VERTEX } from '../../src/view/shaders/terrain.ts';
import { climbAt, coastAt, type Surf } from '../../src/view/shore.ts';
import { Stage } from '../../src/view/stage.ts';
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
float ruled_(float still, float sea, float away) {
  float bare = 1.0;
  ${found[0]![0]}
  return ${result};
}`;
  const { ruled_ } = shaderFunctions(source, ['evenedBySea', 'grainBySea', 'ruled_']);
  return (still, wave, away) => ruled_!(still, wave, away) as number;
}

const RULES = Object.entries(PROGRAMS).map(([name, defines]) => ({
  name,
  grain: ruleOf(defines, /bare \*= .*;/g, 'bare'),
  levels: ruleOf(defines, /float levels = .*;/g, 'levels'),
}));

/** The middle of a planet, far below its town. */
const MIDDLE = [0, -4e6, 0];

/**
 * A function in a text that asks for the map of the coast. In place of the map, x is the height that it
 * holds, because no texture can be read here.
 */
function onCoast(text: string, names: string[]): ReturnType<typeof shaderFunctions> {
  const source = `${text.replace('coastAt(p.xz, otherwise)', 'mapped_(p.xz, otherwise)')}
vec4 mapped_(vec2 at, float otherwise) { return vec4(at.x, 0.0, 1.0, 0.0); }`;
  expect(source.match(/mapped_/g)).toHaveLength(2);
  return shaderFunctions(source, ['mapped_', ...names], { uCenter: ['vec3', MIDDLE] });
}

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
    // A page does not know from where it will be seen. What reads it does the rest, see below.
    const [shore, ...others] = RULES.filter(({ name }) => !name.includes('page'));
    const pages = RULES.filter(({ name }) => name.includes('page'));
    expect(pages).toHaveLength(2);
    let [bare, even] = [0, 0];
    for (const { coast, away } of beach) {
      const grain = shore!.grain(coast.sea, coast.sea, away);
      const levels = shore!.levels(coast.sea, coast.sea, away);
      for (const other of others) {
        expect(other.grain(coast.sea, coast.sea, away), other.name).toBe(grain);
        expect(other.levels(coast.sea, coast.sea, away), other.name).toBe(levels);
      }
      for (const page of pages) {
        expect(page.grain(coast.sea, coast.sea, away), page.name).toBe(grain);
        for (const texelAway of [20, 2560, 10_000])
          expect(page.levels(coast.sea, coast.sea, texelAway), page.name).toBe(
            shore!.levels(coast.sea, coast.sea, 0),
          );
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
      expect(main.match(/(?:vec4 coast|float still) = .*;/g), name).toEqual(
        'SEA' in defines
          ? ['vec4 coast = coastAt(vPosition.xz, vSea);', 'float still = coast.x;']
          : ['float still = aboveSea(vPosition, vSea);'],
      );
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

describe('dry land', () => {
  it('knows the map of the town from the far side of the planet, where x and z are small too', () => {
    for (const text of [TERRAIN_FRAGMENT, LAND_FRAGMENT]) {
      const { aboveSea } = onCoast(preprocessed(text, { DRY: '1' }), ['aboveSea']);
      expect(aboveSea!([1.4, 5, 30], 5.3)).toBe(1.4);
      expect(aboveSea!([1.4, 2 * MIDDLE[1]! - 40, 30], 100)).toBe(100);
    }
  });
});

describe('the damp rim of a coast that an eye far away sees', () => {
  const RAGGED = 0.8;
  const shore = preprocessed(filled(TERRAIN_FRAGMENT), { SEA: '1' });
  const dry = preprocessed(filled(TERRAIN_FRAGMENT), { DRY: '1' });
  /** The rim on dry land, where chance and the ice of the place are given. */
  const onLand = (frozen: number): ((above: number, seen: number) => number) => {
    const chance =
      'textureLod(uNoise, cutAt(p.xz / 6.1 + 5.0), log2(max(foot / 6.1 * 64.0, 1.0))).a';
    expect(dry).toContain(chance);
    const { rimOnLand } = shaderFunctions(
      dry
        .replace(chance, `${RAGGED}`)
        .replace(
          /float iceOnSea\(vec3 planet\) \{[^}]*\}/,
          `float iceOnSea(vec3 planet) { return ${frozen.toFixed(1)}; }`,
        ),
      ['rimBySea', 'iceOnSea', 'rimOnLand'],
    );
    return (above, seen) => rimOnLand!([0, 0, 0], [0, 1, 0], above, seen, 3) as number;
  };

  it('goes on across every border on the near side, and fades where the sea is frozen', () => {
    const { rimBySea } = shaderFunctions(shore, ['rimBySea']);
    let widest = 0;
    for (let seen = 200; seen < 12_000; seen += 170)
      for (let above = 0.45; above < 8; above += 0.11) {
        const inShore = rimBySea!(above, RAGGED, seen) as number;
        expect(onLand(0)(above, seen), `${above} m, ${seen} m away`).toBe(inShore);
        expect(onLand(0.5)(above, seen)).toBeCloseTo(inShore / 2, 12);
        if (inShore > 0.01) widest = Math.max(widest, above);
      }
    expect(widest).toBeGreaterThan(5.5);
  });

  it('is asked for by every program that draws land from there, and by no page', () => {
    const asks = (text: string): number =>
      text.slice(text.indexOf('void main()')).split('rimOnLand(').length - 1;
    expect(asks(dry)).toBe(1);
    expect(asks(shore)).toBe(0);
    expect(shore).toContain('max(shore.damp, rimBySea(sea, ragged, away * uFree.x))');
    expect(asks(preprocessed(filled(TERRAIN_FRAGMENT), { PAGE: '1', DRY: '1' }))).toBe(0);
    expect(asks(preprocessed(LAND_FRAGMENT, { DRY: '1' }))).toBe(1);
    expect(asks(preprocessed(LAND_FRAGMENT, {}))).toBe(0);
  });
});

describe('a paged slope beside the sea', () => {
  const text = preprocessed(LAND_FRAGMENT, { DRY: '1' });
  const [lines] = /vec3 held = broad;[^]*?page\.rises \+= .*;/.exec(text)!;
  const given = 'vec3 vPosition, float vSea, float away, vec3 broad, vec3 up';
  const start = 'Page page = Page(vec3(0.0), 0.0, 0.0, kept_, 1.0, 0.0, 1.0);';
  const paged = onCoast(
    `${text}
vec2 rises_(${given}, vec2 kept_) { ${start} ${lines} return page.rises; }
vec3 held_(${given}) { vec2 kept_ = vec2(0.0); ${start} ${lines} return held; }`,
    ['evenedBySea', 'aboveSea', 'leveled', 'rises_', 'held_'],
  );
  const shore = RULES[0]!;
  const page = RULES.find(({ name }) => name === 'a page of dry land')!;
  const unit = (v: number[]): number[] => v.map((part) => part / Math.hypot(...v));
  /** A normal with a share of it turned up, as the shader of the ground does it. */
  const evened = (n: number[], up: number[], share: number): number[] =>
    unit(n.map((part, i) => part + (up[i]! - part) * share));
  const risesOf = (n: number[], up: number[]): number[] => {
    const [x, y, z] = paged.leveled!(n, up) as [number, number, number];
    return [-x / y, -z / y];
  };
  const slope = unit([0.08, 1, 0.03]);

  /** Height on the map and on the mesh, how far away the eye is, and the width of the texel that it reads. */
  const SIGHTS = [
    [1, 1, 400, 1.28], // on foot, where a pixel is many times as long as it is wide
    [1, 1.3, 700, 1.28], // from a hill of ten meters
    [1, 1, 1450, 2.56],
    [1.43, 5.35, 300, 0.32], // the triangles do not know the beach below a cliff
    [2.8, 2.4, 1700, 1.28],
    [0.5, 0.5, 6000, 5.12],
    [100, 100, 900, 1.28],
  ] as const;

  it.each(SIGHTS)(
    'rises as in the shore: %s m on the map, %s m on the mesh, %s m away, texels of %s m',
    (still, mesh, away, texel) => {
      for (const up of [
        [0, 1, 0],
        [0.0004, Math.sqrt(1 - 0.0004 ** 2), 0],
      ]) {
        const kept = risesOf(evened(slope, up, page.levels(still, still, texel * PAGE_RADIAN)), up);
        const inShore = risesOf(evened(slope, up, shore.levels(still, still, away)), up);
        const rises = paged.rises_!([still, 0, 30], mesh, away, slope, up, kept) as number[];
        rises.forEach((rise, i) => expect(rise).toBeCloseTo(inShore[i]!, 9));
      }
    },
  );

  it.each(SIGHTS)(
    'turns snow toward a low star by the same share as the shore: %s m on the map, %s m on the mesh, %s m away',
    (still, mesh, away) => {
      const up = [0, 1, 0];
      // The slope falls away from a star 3 degrees above the horizon.
      const star = [-Math.cos(0.052), Math.sin(0.052), 0];
      const faces = (n: number[]): number => n.reduce((sum, part, i) => sum + part * star[i]!, 0);
      const held = paged.held_!([still, 0, 30], mesh, away, slope, up) as number[];
      const share = shore.levels(still, still, away);
      expect(faces(held)).toBeCloseTo(faces(evened(slope, up, share)), 9);
      if (share > 0.01) expect(faces(held)).toBeGreaterThan(faces(slope));
    },
  );

  it('is built into what reads the pages only where there is a sea', () => {
    const make = (fragmentShader: string, defines = {}): RawShaderMaterial =>
      new RawShaderMaterial({ vertexShader: TERRAIN_VERTEX, fragmentShader, defines });
    const materials = {
      land: make(LAND_FRAGMENT),
      nearLand: make(LAND_FRAGMENT, { FINE: 1 }),
      dryLand: make(TERRAIN_FRAGMENT, { DRY: 1 }),
      shore: make(TERRAIN_FRAGMENT, { SEA: 1 }),
    };
    const composeMaterial = new RawShaderMaterial();
    const { fitGround } = Stage.prototype as unknown as { fitGround: (world: WorldData) => void };
    const hasDry = (sea: WorldData['sea']): boolean[] => {
      const world = { ...WORLDS[0]![1], sea };
      fitGround.call({ materials, afar: new Map(), pages: null, composeMaterial }, world);
      return Object.values(materials).map(({ defines }) => 'DRY' in (defines as object));
    };
    expect(hasDry(WORLDS[0]![1].sea)).toEqual([true, true, true, false]);
    expect(hasDry(null)).toEqual([false, false, true, false]);
  });

  it('keeps its pages as they are on a planet without a sea', () => {
    const dry = preprocessed(LAND_FRAGMENT, {});
    expect(dry).not.toMatch(/evenedBySea|coastAt|page\.rises [+*]?=/);
    expect(dry).toContain('vec3 even = held;');
    expect(dry).toContain('dot(even, key.to)');
  });
});
