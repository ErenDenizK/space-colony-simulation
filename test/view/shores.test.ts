import { Mesh, Sphere, Vector3, type Material, type RawShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { likeness } from '../../src/view/eyes/sight.ts';
import { climateAt } from '../../src/view/look.ts';
import { ICE_NOISE, ICE_SHARE } from '../../src/view/ice-border.ts';
import { canFreeze, shoreIceOf, type ShoreIce } from '../../src/view/open-sea.ts';
import { noiseBlock } from '../../src/view/patterns.ts';
import { TERRAIN_FRAGMENT, TERRAIN_VERTEX } from '../../src/view/shaders/terrain.ts';
import { Stage } from '../../src/view/stage.ts';
import { buildWorld, type WorldData } from '../../src/view/world.ts';
import { filled, variantsOf } from '../../tools/cost/programs.ts';
import { preprocessed, type Defines } from '../../tools/cost/shader-text.ts';

const WORLDS = ['maren', 'trappist-1e', 'r45', 'r22', 'r19'].map((name) => {
  const planet = PRESETS.find(({ id }) => id === name) ?? generatePlanet(Number(name.slice(1)));
  return [name, buildWorld(planet, 160)] as const;
});

/** The numbers of a line of the shaders, which has to be there once. */
function numbersOf(line: RegExp): number[] {
  const found = [...TERRAIN_FRAGMENT.matchAll(new RegExp(line, 'g'))];
  expect(found, `${line}`).toHaveLength(1);
  return found[0]!.slice(1).map(Number);
}

const [least, , slope, off, chance] = numbersOf(
  /smoothstep\(([\d.]+), ([\d.]+), climateAt\(planet\)\.g \* ([\d.]+) - ([\d.]+) \+ \(floes - 0\.5\) \* ([\d.]+)\)/,
) as [number, number, number, number, number];
const border = numbersOf(
  /float ragged = \(texture\(uNoise, planet \/ ([\d.]+)\)\.r - 0\.5\) \* ([\d.]+) \+ \(texture\(uNoise, planet \/ ([\d.]+)\)\.g - 0\.5\) \* ([\d.]+);/,
) as [number, number, number, number];
const floes = numbersOf(
  /float floes = texture\(uNoise, planet \/ ([\d.]+)\)\.b \* ([\d.]+) \+ texture\(uNoise, planet \/ ([\d.]+)\)\.b \* ([\d.]+);/,
) as [number, number, number, number];

/** The eight ends of a cube. */
const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1, (k >> 1) & 1, k >> 2] as const);
/** The block of noise in all sizes that the card keeps of it. */
const NOISE: Float32Array[] = [Float32Array.from(noiseBlock())];
for (let side = 32; side >= 1; side /= 2) {
  const finer = NOISE.at(-1)!;
  NOISE.push(
    Float32Array.from({ length: side ** 3 * 4 }, (_, i) => {
      const at = Math.floor(i / 4);
      const [x, y, z] = [at % side, Math.floor(at / side) % side, Math.floor(at / side ** 2)];
      let sum = 0;
      for (const [u, v, w] of CORNERS)
        sum += finer[(((z * 2 + w) * side * 2 + y * 2 + v) * side * 2 + x * 2 + u) * 4 + (i % 4)]!;
      return sum / 8;
    }),
  );
}

/** What the card reads from the noise, `size` halvings down. */
function noiseAt(place: readonly number[], meters: number, channel: number, size: number): number {
  const level = Math.min(Math.max(size, 0), NOISE.length - 1);
  const read = (at: number): number => {
    const side = 64 >> at;
    const on = place.map((value) => (value / meters) * side - 0.5);
    let sum = 0;
    for (const ends of CORNERS) {
      let weight = 1;
      let index = 0;
      for (const axis of [2, 1, 0]) {
        const low = Math.floor(on[axis]!);
        const end = ends[axis]!;
        weight *= end ? on[axis]! - low : 1 - on[axis]! + low;
        index = index * side + ((((low + end) % side) + side) % side);
      }
      sum += weight * NOISE[at]![index * 4 + channel]!;
    }
    return sum / 255;
  };
  const low = Math.floor(level);
  return low === level ? read(low) : read(low) * (1 - level + low) + read(low + 1) * (level - low);
}

/** The ice that the shader draws at a place, for the distance that brings the most. From 0 on, there is some. */
function mostIce({ look, frame }: WorldData, x: number, y: number, z: number): number {
  const above = y + frame.distance;
  const place = [0, 1, 2].map(
    (i) => frame.east[i]! * x + frame.up[i]! * above + frame.south[i]! * z,
  );
  const along = place[1]! / Math.hypot(...place);
  let most = -Infinity;
  for (let finest = 0; finest <= 10; finest += 0.5) {
    // A pixel is as wide for all four readings.
    const read = (meters: number, channel: number): number =>
      noiseAt(place, meters, channel, finest - Math.log2(meters / floes[2]));
    const ragged = (read(border[0], 0) - 0.5) * border[1] + (read(border[2], 1) - 0.5) * border[3];
    const torn = read(floes[0], 2) * floes[1] + read(floes[2], 2) * floes[3];
    const climate = climateAt(look.climate.ice, Math.min(Math.max(along + ragged, -1), 1));
    most = Math.max(most, climate * slope - off + (torn - 0.5) * chance - least);
  }
  return most;
}

describe.each(WORLDS)('the shore of %s', (name, world) => {
  const { mesh, look, frame } = world;
  const { positions, indices, patches } = mesh;

  it('has a program without ice only where the noise brings none', () => {
    const kinds = { mild: 0, icy: 0 };
    for (const patch of patches) {
      const [land, shore] = patch.kinds!;
      if (shore === 0) continue;
      kinds[patch.freezes ? 'icy' : 'mild'] += 1;
      // Where not even the utmost of chance could bring any, there is nothing to look at.
      if (patch.freezes || !canFreeze(look.climate, frame, patch)) continue;
      const start = patch.start + land;
      for (let at = start; at < start + shore; at += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => indices[at + k]! * 3) as [number, number, number];
        const middle = [0, 1, 2].map(
          (i) => (positions[a + i]! + positions[b + i]! + positions[c + i]!) / 3,
        ) as [number, number, number];
        expect(mostIce(world, ...middle)).toBeLessThan(0);
      }
    }
    const all = shoreIceOf(patches);
    expect(all).toBe(kinds.icy === 0 ? 'none' : kinds.mild === 0 ? 'all' : 'some');
    // Between them, these worlds have all three kinds.
    expect(all).toBe(
      { maren: 'none', 'trappist-1e': 'some', r45: 'none', r22: 'all', r19: 'all' }[name],
    );
  });
});

describe('a town near the border of the ice', () => {
  it('has a shore without ice in its program, though chance could have brought some', () => {
    const { mesh, look, frame } = WORLDS[1]![1];
    const near = mesh.patches.filter(
      ({ kinds, center }) => kinds![1] > 0 && Math.hypot(center[0], center[2]) < 1200,
    );
    expect(near.length).toBeGreaterThan(5);
    expect(near.some((patch) => canFreeze(look.climate, frame, patch))).toBe(true);
    for (const { freezes } of near) expect(freezes).toBe(false);
    // Farther out at sea there is ice, so the world has both programs.
    expect(shoreIceOf(mesh.patches)).toBe('some');
  });

  it('is asked with the numbers of the shaders', () => {
    const [wide, narrow] = ICE_NOISE.border;
    const [large, small] = ICE_NOISE.floes;
    expect([wide.meters, wide.worth, narrow.meters, narrow.worth]).toEqual(border);
    expect([large.meters, large.worth, small.meters, small.worth]).toEqual(floes);
    expect(ICE_SHARE).toEqual({ climate: slope, off, floes: chance, from: least });
  });
});

describe('ice in a part of the ground', () => {
  const ice = Array.from({ length: 128 }, (_, i) => (i > 120 ? 1 : 0));
  const frame = {
    east: [1, 0, 0],
    up: [0, 1, 0],
    south: [0, 0, 1],
    distance: 1000,
  } as unknown as WorldData['frame'];

  it('is found around a pole that lies inside of it, and not on the other side', () => {
    expect(canFreeze({ ice }, frame, { center: [0, 0, 0], radius: 10 })).toBe(true);
    expect(canFreeze({ ice }, frame, { center: [0, -2000, 0], radius: 10 })).toBe(false);
    expect(canFreeze({ ice }, frame, { center: [0, -1000, 1000], radius: 100 })).toBe(false);
    // A part of the ground that is wider than the planet holds its poles.
    expect(canFreeze({ ice }, frame, { center: [0, -2000, 0], radius: 1000 })).toBe(true);
  });

  it('is found in a belt as narrow as one step of the climate', () => {
    const belt = ice.map((_, i) => (i === 90 ? 1 : 0));
    const at = (90 / 127) * 2 - 1;
    const center = [Math.sqrt(1 - at * at) * 1000, at * 1000 - 1000, 0] as [number, number, number];
    expect(canFreeze({ ice: belt }, frame, { center, radius: 1 })).toBe(true);
  });
});

describe('the programs of a shore', () => {
  type Inside = {
    materials: Record<string, RawShaderMaterial>;
    afar: Map<Material, Record<'some' | 'all', RawShaderMaterial>>;
    groundPrograms: (world: WorldData) => Record<'first' | 'now' | 'later', RawShaderMaterial[]>;
    nearPrograms: (world: WorldData) => RawShaderMaterial[];
    readPages: (isPaged: boolean) => void;
  };
  const world = WORLDS[0]![1];

  /** A stage with its programs, and without a card. */
  function stageWith(shoreIce: ShoreIce, freezesAtTown: boolean, more = {}): Inside {
    const stage = Object.create(Stage.prototype) as Inside & {
      createMaterials: () => Inside['materials'];
      createAfar: () => Inside['afar'];
    };
    Object.assign(stage, { shared: {}, pages: null, shoreIce, freezesAtTown });
    stage.materials = stage.createMaterials();
    stage.afar = stage.createAfar();
    return Object.assign(stage, more);
  }
  const KINDS = [
    ['none', false],
    ['some', false],
    ['some', true],
    ['all', true],
  ] as const;
  const defined = (one: RawShaderMaterial): object => one.defines as object;
  const ofShore = (list: readonly RawShaderMaterial[]): RawShaderMaterial[] =>
    list.filter((one) => one.fragmentShader === TERRAIN_FRAGMENT && 'SEA' in defined(one));

  it('never know ice where a world has none', () => {
    const stage = stageWith('none', false);
    const { first, now, later } = stage.groundPrograms(world);
    const asked = ofShore([...first, ...now, ...later, ...stage.nearPrograms(world)]);
    expect(asked.length).toBeGreaterThan(5);
    for (const one of asked) expect(defined(one)).toHaveProperty('MILD');
  });

  it('are as many at the start with ice in one part as with ice everywhere', () => {
    const urgent = KINDS.map(([ice, isIcy]) => {
      const { first, now } = stageWith(ice, isIcy).groundPrograms(world);
      return ofShore([...first, ...now]).length;
    });
    expect(urgent).toEqual([3, 3, 3, 3]);
  });

  it.each(KINDS)(
    'are drawn ahead before any picture takes them, with ice in %s of it and at the town: %s',
    (ice, isIcy) => {
      for (const [share, height] of [
        [0, 200],
        [0.5, 8000],
        [1, 30_000],
      ] as const) {
        const asked = new Set<RawShaderMaterial>();
        const stage = stageWith(ice, isIcy);
        const { shore, mildShore, nearShore, nearMildShore } = stage.materials;
        const owns = { none: [mildShore], some: [mildShore, shore], all: [shore] }[ice];
        const nears = { none: [nearMildShore], some: [nearMildShore, nearShore], all: [nearShore] };
        const patches = owns.flatMap((own) =>
          [100, 60_000].map((far) => {
            const patch = new Mesh();
            patch.geometry.boundingSphere = new Sphere(new Vector3(far, 0, 0), 50);
            patch.userData.own = own;
            return patch;
          }),
        );
        for (const near of nears[ice]) {
          Object.assign(stage, {
            camera: { position: new Vector3(0, height, 0) },
            shared: { uAfar: { value: share }, uCenter: { value: new Vector3(0, -84_385, 0) } },
            world: { look: { radius: 84_385 } },
            terrain: { children: patches },
            // The finer ground lies there only for an eye close by.
            nearMaterial: share === 0 ? near : null,
            nearGround: { mesh: {} },
            canTake: (one: RawShaderMaterial) => (asked.add(one), false),
            canDraw: (one: RawShaderMaterial) => (asked.add(one), false),
          });
          stage.readPages(false);
        }
        const { first, now, later } = stage.groundPrograms(world);
        const ahead = [...first, ...now, ...later];
        expect(asked.size).toBeGreaterThan(1);
        for (const one of asked) expect(ahead, JSON.stringify(one.defines)).toContain(one);
      }
    },
  );

  it('lift the same corners by the same text, so that no crack opens between them', () => {
    for (const more of [{}, { FINE: '1' }])
      expect(preprocessed(TERRAIN_VERTEX, { SEA: '1', MILD: '1', ...more })).toBe(
        preprocessed(TERRAIN_VERTEX, { SEA: '1', ...more }),
      );
  });

  it('hold nothing of the look of ice without any', () => {
    const [mild, icy] = [{ MILD: '1' }, {}].map((more) => {
      const text = preprocessed(filled(TERRAIN_FRAGMENT), { SEA: '1', ...more });
      return text.slice(text.indexOf('void main()'));
    }) as [string, string];
    expect(icy).toMatch(/iceOnSea\(|iceAt\(|iceLook\(/);
    expect(mild).not.toMatch(/iceOnSea\(|iceAt\(|iceLook\(/);
    expect(mild).toContain('const float ice = 0.0;');
  });

  it('know the bed that a tide bares only on a world that has one', () => {
    const stage = stageWith('some', false) as Inside & { fitGround: (one: WorldData) => void };
    Object.assign(stage, { composeMaterial: { defines: {} } });
    const bared = (one: WorldData): string[] => {
      stage.fitGround(one);
      return Object.entries(stage.materials)
        .filter(([, { defines }]) => 'BARED' in ((defines as object | undefined) ?? {}))
        .map(([name]) => name);
    };
    expect(world.bed).toBeNull();
    expect(bared(world)).toEqual([]);
    const lab = buildWorld(
      PRESETS.find(({ id }) => id === 'maren')!,
      160,
      { tide: { fallen: 1 } },
    );
    expect(bared(lab).sort()).toEqual(['mildShore', 'nearMildShore', 'nearShore', 'shore']);
    // The tool that compiles all programs, and the test of their text, only see what is in this list.
    const textWith = (defines: object): string =>
      preprocessed(filled(TERRAIN_FRAGMENT), defines as Defines);
    const listed = new Set(
      variantsOf(TERRAIN_FRAGMENT)
        .filter((one) => 'BARED' in one)
        .map(textWith),
    );
    for (const name of bared(lab)) {
      const defines = defined(stage.materials[name]!);
      expect(defines).toHaveProperty('VENTS');
      const values = Object.entries(defines).map(([word, value]) => [word, String(value)]);
      expect(listed.has(textWith(Object.fromEntries(values))), name).toBe(true);
    }
    const wetted = preprocessed(filled(TERRAIN_FRAGMENT), { SEA: '1', WETTED: '1' });
    expect(wetted).toContain('wetLight(');
    expect(wetted).not.toMatch(/uBed|bedShare/);
  });

  it('are one and the same for the other eyes', () => {
    const { shore, mildShore } = stageWith('some', false).materials;
    const [icy, mild] = [shore, mildShore].map((one) => likeness(one!, 'void main() {}', {}));
    expect(mild!.defines).toEqual(icy!.defines);
  });
});
