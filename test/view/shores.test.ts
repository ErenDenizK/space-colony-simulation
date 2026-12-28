import { Mesh, Sphere, Vector3, type Material, type RawShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { likeness } from '../../src/view/eyes/sight.ts';
import { climateAt } from '../../src/view/look.ts';
import { canFreeze, shoreIceOf, type ShoreIce } from '../../src/view/open-sea.ts';
import { TERRAIN_FRAGMENT, TERRAIN_VERTEX } from '../../src/view/shaders/terrain.ts';
import { Stage } from '../../src/view/stage.ts';
import { buildWorld, type WorldData } from '../../src/view/world.ts';
import { filled } from '../../tools/cost/programs.ts';
import { preprocessed } from '../../tools/cost/shader-text.ts';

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
const [wide, narrow] = numbersOf(
  /float ragged = .*21000.* - 0\.5\) \* ([\d.]+) \+ .* - 0\.5\) \* ([\d.]+);/,
) as [number, number];

/** The most ice that the shader can draw at a corner, whatever its noise says: above 0, there can be some. */
function mostIce({ look, frame, mesh }: WorldData, corner: number): number {
  const [x, y, z] = [0, 1, 2].map((axis) => mesh.positions[corner * 3 + axis]!) as [
    number,
    number,
    number,
  ];
  const above = y + frame.distance;
  const along =
    (frame.east[1] * x + frame.up[1] * above + frame.south[1] * z) / Math.hypot(x, above, z);
  const strays = (wide + narrow) / 2;
  let most = -Infinity;
  for (let i = -40; i <= 40; i += 1) {
    const at = Math.min(Math.max(along + (i / 40) * strays, -1), 1);
    // The map of the climate holds steps of a 255th.
    most = Math.max(most, climateAt(look.climate.ice, at) + 0.5 / 255);
  }
  return most * slope - off + chance / 2 - least;
}

describe.each(WORLDS)('the shore of %s', (name, world) => {
  const { mesh, look, frame } = world;

  it('has a program without ice only where no chance can bring any', () => {
    let mild = 0;
    let icy = 0;
    for (const patch of mesh.patches) {
      const [land, shore] = patch.kinds!;
      if (shore === 0) continue;
      const freezes = canFreeze(look.climate, frame, patch);
      if (freezes) icy += 1;
      else mild += 1;
      if (freezes) continue;
      for (let at = patch.start + land; at < patch.start + land + shore; at += 1)
        expect(mostIce(world, mesh.indices[at]!)).toBeLessThanOrEqual(0);
    }
    const all = shoreIceOf(mesh.patches, look.climate, frame);
    expect(all).toBe(icy === 0 ? 'none' : mild === 0 ? 'all' : 'some');
    // Between them, these worlds have all three kinds.
    expect(all).toBe(
      { maren: 'none', 'trappist-1e': 'some', r45: 'none', r22: 'all', r19: 'all' }[name],
    );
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
