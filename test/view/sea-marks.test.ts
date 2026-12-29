import { describe, expect, it } from 'vitest';
import type { Structure } from '../../src/core/colony/types.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { ringsOf, triangleAt } from '../../src/view/drawn-ground.ts';
import { probeOf } from '../../src/view/ground-probe.ts';
import { fitPattern } from '../../src/view/look.ts';
import { LAND, SHORE, icesNear, kindsOf, type SeaWork } from '../../src/view/open-sea.ts';
import { KNOWN_ABOVE } from '../../src/view/sea-bed.ts';
import { highestMark } from '../../src/view/sea-marks.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import { ICE } from '../../src/view/shaders/ice.ts';
import { BEACH, SURF, SWELL, WATER } from '../../src/view/shaders/sea.ts';
import {
  HIGHEST_SHARE,
  TRAIN_WAVES,
  coastAt,
  drawnHeight,
  squeezed,
  type Lay,
} from '../../src/view/shore.ts';
import { Water, surfDepth } from '../../src/view/water.ts';
import { buildWorld, terrainOf, type WorldData } from '../../src/view/world.ts';
import { shaderFunctions } from './glsl.ts';

const planetOf = (name: string): Planet =>
  PRESETS.find(({ id }) => id === name) ?? generatePlanet(Number(name.slice(1)));

/**
 * Two known worlds; one by lot with a quiet sea, whose whole town used to be drawn as shore; one with
 * cliffs at the beach; one that foams only a little in its worst storm; one with a frozen sea; and
 * one with a frozen sea and no air.
 */
const WORLDS = ['maren', 'trappist-1e', 'r45', 'r43', 'r83', 'r19', 'r4'].map(
  (name) => [name, buildWorld(planetOf(name), 160)] as const,
);

/** All that a plan asks of a home that stands. */
const HOME = {
  kind: 'house',
  status: 'working',
  builtDay: 0,
  clearedDay: null,
  raft: null,
  timeline: [],
};

/** What `world.ts` asks of the sea of a world. */
function workOf({ sea, lay, ice, look, frame }: WorldData): SeaWork {
  const ices = icesNear(look.climate, frame.up[1]);
  return {
    surfDepth: surfDepth(sea!, lay!),
    highestMark: highestMark(sea!, lay!, ice, ices),
    ebb: 0,
  };
}

/** The border of dry land before the sea of each world had a say in it. */
const oldBorder = ({ look }: WorldData): number => Math.max(4.1, 1.6 * look.sea.stormReach);

interface Corner {
  x: number;
  z: number;
  /** Above the still sea, on the mesh and as the shaders find it. */
  height: number;
  drawn: number;
  kind: number;
}

function cornersOf({ mesh, lay }: WorldData): Corner[] {
  return Array.from(mesh.sea, (height, i) => {
    const [x, z] = [mesh.positions[i * 3]!, mesh.positions[i * 3 + 2]!];
    return { x, z, height, drawn: drawnHeight(lay!, x, z, height), kind: mesh.kinds![i]! };
  });
}

const four = (values: Float32Array): [string, number[]] => ['vec4', [...values]];

/** The part of a text from one line to another, which stands in it once. */
function between(text: string, from: string, to: string): string {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start);
  expect(start, from).toBeGreaterThan(-1);
  expect(text.indexOf(from, start + 1), from).toBe(-1);
  expect(end, to).toBeGreaterThan(start);
  return text.slice(start, end);
}

/** How far the program of the shore lifts a corner, with what it reads from the map given to it. */
function liftOf({ uniforms }: Water): (at: number[], height: number, coast: number[]) => number {
  const head = 'float seaLift(vec2 at, float sea, float grid) {\n  vec4 coast = coastAt(at, sea);';
  const swell = 'swellHeight(at, depth, grid, freeSwell(depth, coast))';
  expect(SWELL).toContain(head);
  expect(SWELL).toContain(swell);
  const lift = SWELL.replace(
    head,
    'float seaLift(vec2 at, float sea, float grid, vec4 coast) {',
  ).replace(swell, '0.0');
  const { seaLift } = shaderFunctions(
    `${SURF}${ICE}${lift}`,
    [
      ...['tallOf', 'frontOf', 'momentAt', 'rollAt', 'pushedUp', 'climbOf', 'climbAt'],
      ...['lotOf', 'wanderAt', 'floeOf', 'driftOf', 'withinFloe', 'platesAt', 'ridgeAt'],
      ...['heapedAt', 'iceAt', 'seaLift'],
    ],
    {
      HALF_TURN: ['float', Math.PI],
      ACROSS_ROWS: ['vec2', [0.423, 0.906]],
      ALONG_ROWS: ['vec2', [-0.39, 0.921]],
      uLayHalf: ['float', 600],
      uSurfStep: ['vec2', [0.0065, 1.3]],
      uTrain: four(uniforms.uTrain),
      uRun: four(uniforms.uRun),
      uPlane: four(uniforms.uPlane),
      uIce: four(uniforms.uIce),
      uShell: four(uniforms.uShell),
      uSheet: ['vec2', [...uniforms.uSheet]],
    },
  );
  return (at, height, coast) => seaLift!(at, height, 2, coast) as number;
}

/** What a wave leaves on the ground of the shore: how much of a film, and how damp. */
function dampOf({ uniforms }: Water): (coast: number[], place: number) => number {
  const loop = between(
    WATER,
    'for (int i = 0; i < 3; i++) {\n      float phase = uTrain.x - coast.y;',
    '    // In the hollow at the foot of a stone',
  );
  const [always] = /shore\.damp = max\(shore\.damp, 0\.88 \* .*;/.exec(WATER)!;
  const { damp_ } = shaderFunctions(
    `${SURF}
struct Left { float film; float damp; };
float damp_(vec4 coast, float place, float edge, float reachOut, float seconds) {
  vec2 at = vec2(0.0);
  Left shore = Left(0.0, 0.0);
  float reach = coast.z;
  float still = uRun.x * reach;
  float sheet = 0.0;
  float line = 0.0;
  ${loop}
  ${always}
  return max(shore.damp, shore.film);
}`,
    ['tallOf', 'climbOf', 'damp_'],
    {
      uTrain: four(uniforms.uTrain),
      uRun: four(uniforms.uRun),
      uPlane: four(uniforms.uPlane),
    },
  );
  return (coast, place) => damp_!(coast, place, 0, 0, uniforms.uPlane[2]!) as number;
}

/**
 * How strong the marks of the last storm are at a height above the still sea, each with the chance
 * that puts it highest: washed ground, buried stones, pebbles, the step, flakes of foam, and rings.
 */
function marksOf({ uniforms }: Water): (height: number, share: number) => number[] {
  const one = (line: RegExp): string => {
    const found = [...BEACH.matchAll(new RegExp(line, 'g'))];
    expect(found, `${line}`).toHaveLength(1);
    return found[0]![0];
  };
  const { washed, unburied, strewn_, foam_, rings_ } = shaderFunctions(
    `${BEACH}
float strewn_(float sea, float highest, float wide, float ragged) {
  ${one(/float place = sea \/ highest .*;/)}
  ${one(/float line = bellOf\(\(place.*;/)}
  float stones = ${one(/bellOf\(\(place - 0\.9\) \/ 0\.035\)/)};
  return max(line, stones) > 0.02 ? 1.0 : 0.0;
}
float foam_(float sea, float highest, float foot, float wide, float ragged, float heaps) {
  ${one(/float place = sea \/ highest .*;/)}
  ${one(/float stormy = .*;/)}
  ${one(/float covered = 0\.62 .*;/)}
  return ${one(/place < 2\.2\)/).slice(0, -1)} && covered >= 0.02 ? covered : 0.0;
}
float rings_(float sea, float highest) {
  ${one(/float calm = .*;/)}
  return calm * ${one(/smoothstep\(1\.4, 0\.4, sea\)/)};
}`,
    ['bellOf', 'washed', 'unburied', 'strewn_', 'foam_', 'rings_'],
    { uRipple: four(uniforms.uRipple), uCaps: four(uniforms.uCaps) },
  );
  return (height, share) => {
    const coast = [height, 0, share, 0];
    const highest = uniforms.uRipple[3]! * share;
    const has = highest >= 0.12;
    return [
      washed!(coast) as number,
      1 - (unburied!(coast) as number),
      has ? (strewn_!(height, highest, 0, 0) as number) : 0,
      has ? (foam_!(height, highest, 0, 0, 0, 1) as number) : 0,
      rings_!(height, highest) as number,
    ];
  };
}

/** The sea of a world under a storm, in units of the usual one. */
function waterOf({ sea, lay, seaRadius, ice, look, frame }: WorldData, storm: number): Water {
  const frozen = icesNear(look.climate, frame.up[1])[2]!;
  const step = { ratio: 0.01, least: 2 };
  const water = new Water(sea!, lay!, seaRadius, frozen, step, undefined, ice);
  water.setStorm(sea!.stormDepth * storm);
  return water;
}

const lowestOf = (heights: number[]): number =>
  heights.reduce((lowest, height) => Math.min(lowest, height), Infinity);

const STORMS = [0, 0.3, 0.6, 1, 1.25];

describe('the map of the coast', () => {
  it('has the same height here as in the shaders, up to its rim and beside cliffs', () => {
    const [size, half] = [24, 36];
    const heightAt = (i: number, row: number): number =>
      (i > 12 ? 14 : -1) + 1.7 * Math.sin(i * 0.9) + 2.1 * Math.cos(row * 0.7);
    const values = new Float32Array(size * size * 4);
    for (let at = 0; at < size * size; at += 1)
      values[at * 4 + 1] = squeezed(heightAt(at % size, Math.floor(at / size)));
    const lay = { values, size, half } as Lay;
    // The card reads between the four places around one. Here two functions do the same.
    const read = SURF.replace('vec2(textureSize(uLay, 0))', `vec2(${size}.0)`).replaceAll(
      /textureLod\(uLay, (b|a|vec2\([ab]\.x, [ab]\.y\)), 0\.0\)/g,
      'read_($1)',
    );
    const { coastAt: drawn } = shaderFunctions(
      `${read}
vec4 texel_(vec2 cell) {
  vec2 c = clamp(cell, vec2(0.0), vec2(${size - 1}.0));
  float height = (c.x > 12.0 ? 14.0 : -1.0) + 1.7 * sin(c.x * 0.9) + 2.1 * cos(c.y * 0.7);
  return vec4(0.0, height / (1.0 + abs(height) / 3.0), 0.0, 1.0);
}
vec4 read_(vec2 uv) {
  vec2 q = uv * ${size}.0 - 0.5;
  vec2 f = fract(q);
  q -= f;
  return mix(mix(texel_(q), texel_(q + vec2(1.0, 0.0)), f.x), mix(texel_(q + vec2(0.0, 1.0)), texel_(q + vec2(1.0, 1.0)), f.x), f.y);
}`,
      ['texel_', 'read_', 'coastAt'],
      {
        uLayHalf: ['float', half],
        uBeyond: ['vec4', [0, -1, 25, 0.8]],
        uPlane: ['vec4', [0, 0, 8, 3]],
      },
    );
    let apart = 0;
    for (let x = -38; x <= 38; x += 1.7)
      for (let z = -38; z <= 38; z += 2.3) {
        const own = drawnHeight(lay, x, z, 5);
        expect(own, `${x}, ${z}`).toBeCloseTo((drawn!([x, z], 5) as number[])[0]!, 4);
        const straight = coastAt({ ...lay, plane: [0, 0] }, x, z);
        if (straight) apart = Math.max(apart, Math.abs(own - straight.sea));
      }
    // To read it in straight lines, as whatever floats does, would not be the same.
    expect(apart).toBeGreaterThan(0.5);
  });
});

describe('how high a sea leaves marks', () => {
  const markOf = (name: string): number => workOf(new Map(WORLDS).get(name)!).highestMark;

  it('goes by its waves, by its foam, and by its ice', () => {
    // A usual sea: the damp edge of the worst storm and the washed ground end at 2.5 m.
    expect(markOf('maren')).toBeGreaterThan(2.3);
    expect(markOf('maren')).toBeLessThan(2.6);
    // One that foams much more: gusts push flakes far up the beach.
    expect(markOf('trappist-1e')).toBeGreaterThan(3.7);
    // One that hardly foams, and only in its worst storm: its last flakes lie close above its pebbles.
    expect(markOf('r83')).toBeLessThan(2.6);
    // A quiet one leaves only its rings.
    expect(markOf('r45')).toBe(1.4);
    // Below a closed sheet no wave runs. It is frozen to the beach.
    expect(markOf('r19')).toBeLessThan(0.5);
    expect(markOf('r4')).toBeLessThan(0.2);
  });

  it('counts what a falling tide leaves on its beach, which ends 0.9 m above the last high water', () => {
    const [, { sea, lay, ice, look, frame }] = WORLDS.find(([name]) => name === 'r4')!;
    const ices = icesNear(look.climate, frame.up[1]);
    expect(highestMark(sea!, lay!, ice, ices, true)).toBe(0.9);
    // Higher marks stay the highest.
    const { sea: waves, lay: beach, ice: sheet } = WORLDS[0]![1];
    expect(highestMark(waves!, beach!, sheet, [0], true)).toBe(
      highestMark(waves!, beach!, sheet, [0]),
    );
  });

  it('counts with the highest climb of any wave of the train', () => {
    const { uniforms } = waterOf(WORLDS[0]![1], 1);
    const { climbOf } = shaderFunctions(SURF, ['tallOf', 'climbOf'], {
      uPlane: four(uniforms.uPlane),
    });
    let highest = 0;
    for (let number = 0; number < TRAIN_WAVES; number += 1)
      for (let x = -600; x < 600; x += 3.1)
        highest = Math.max(highest, climbOf!(number, [x, 0.7 * x]) as number);
    expect(highest).toBeLessThanOrEqual(HIGHEST_SHARE);
    expect(highest).toBeGreaterThan(0.93 * HIGHEST_SHARE);
  });

  it('takes most of the ground of a quiet town off the shore', () => {
    const [, world] = WORLDS.find(([name]) => name === 'r45')!;
    const town = cornersOf(world).filter(({ x, z }) => Math.hypot(x, z) < 100);
    const share = (of: Corner[]): number => of.length / town.length;
    expect(share(town.filter(({ height }) => height < oldBorder(world)))).toBeGreaterThan(0.95);
    expect(share(town.filter(({ kind }) => kind === SHORE))).toBeLessThan(0.3);
  });

  it('leaves on the shore only the homes of a quiet town that stand closest to its water', () => {
    const [name, world] = WORLDS.find(([id]) => id === 'r45')!;
    const { mesh, lay, look, against, front, frame, seaRadius } = world;
    const homes = Array.from(
      { length: 54 },
      (_, id) => ({ id, number: id + 1, plot: id, ...HOME }) as unknown as Structure,
    );
    const probe = probeOf(world, terrainOf(world));
    const pattern = fitPattern(look.pattern, against);
    const heap = { glow: null, scale: 1, stones: [], bySea: true };
    const plan = planSettlement(homes, probe, pattern, front, planetOf(name).id, heap);
    const placed = plan.placements.filter(({ kind }) => kind === 'house');
    expect(placed).toHaveLength(54);
    const rings = ringsOf(mesh, 1000);
    /** The heights above the sea of all homes that the program of the shore draws the ground of. */
    const onShore = (kinds: Uint8Array): number[] =>
      placed
        .filter(({ x, z }) =>
          triangleAt(x, z, mesh.segments, rings)
            .slice(0, 3)
            .some((corner) => kinds[corner] !== LAND),
        )
        .map(({ y }) => y + frame.distance - seaRadius);
    const work = workOf(world);
    const old = kindsOf(mesh, look, frame, lay, { ...work, highestMark: Infinity });
    expect(onShore(old)).toHaveLength(54);
    // One is left here, 0.98 m above the sea. In a town that has grown for years there are three.
    const left = onShore(mesh.kinds!);
    expect(left.length).toBeLessThanOrEqual(3);
    for (const height of left) expect(height).toBeLessThan(work.highestMark + 0.15);
  });
});

describe.each(WORLDS)('dry land beside the sea of %s', (name, world) => {
  const { mesh, lay } = world;
  const work = workOf(world);
  const corners = cornersOf(world);
  const near = corners.filter(({ x, z }) => Math.hypot(x, z) <= 1200);
  const dry = near.filter(({ kind }) => kind === LAND);
  const waters = STORMS.map((storm) => waterOf(world, storm));

  it('begins above every mark of the sea, and nowhere higher than it used to', () => {
    const border = Math.min(work.highestMark + 0.15, oldBorder(world));
    expect(border).toBeLessThan(oldBorder(world) - 1);
    expect(dry.length).toBeGreaterThan(1000);
    const low = (corner: Corner): number => Math.min(corner.height, corner.drawn);
    const lowest = lowestOf(dry.map(low));
    expect(lowest).toBeGreaterThan(border);
    expect(lowest).toBeLessThan(border + 0.2);
    // All that lies above it is dry, but for the corners of triangles that reach down to a beach.
    const above = near.filter((corner) => low(corner) > border);
    expect(above.filter(({ kind }) => kind !== LAND).length).toBeLessThan(0.002 * above.length);
  });

  it('is never lifted by a wave, or a gap would open beside the shore', () => {
    // Everything lower lifts first, so the lowest corners speak for the others.
    const lowest = [...dry].sort((a, b) => a.drawn - b.drawn).slice(0, 40);
    const beach = near
      .filter(({ kind, drawn }) => kind === SHORE && drawn > 0.01 && drawn < 0.5)
      .slice(0, 40);
    expect(beach.length).toBeGreaterThan(10);
    let highest = 0;
    for (const water of waters)
      for (let moment = 0; moment < TRAIN_WAVES; moment += 1.37) {
        water.setTime(moment * water.uniforms.uPlane[2]!);
        const lift = liftOf(water);
        const at = ({ x, z, height, drawn }: Corner): number => {
          const coast = coastAt(lay!, x, z);
          return lift([x, z], height, [drawn, coast?.arrival ?? 0, coast?.reach ?? 0.8, 0]);
        };
        for (const corner of lowest) expect(at(corner)).toBe(0);
        // The waves did run meanwhile, or the ice did stand on the beach.
        if (moment < 12) for (const corner of beach) highest = Math.max(highest, at(corner));
      }
    if (name !== 'r4') expect(highest).toBeGreaterThan(0.001);
  });

  it('lies above all that is wet, damp, or left behind by a storm', () => {
    const lowest = lowestOf(dry.map(({ height, drawn }) => Math.min(height, drawn)));
    // Under a closed sheet of ice, the shader draws none of this.
    const isClosed = Math.min(...icesNear(world.look.climate, world.frame.up[1])) > 0.8;
    let below = 0;
    for (const water of waters) {
      const marks = marksOf(water);
      for (const share of [1, 0.7, 0.4, 0.1]) {
        const found = marks(lowest, share);
        if (isClosed) expect(found[1]).toBe(0);
        else expect(Math.max(...found), `${share}: ${found.join()}`).toBe(0);
        below = Math.max(below, ...marks(lowest - 0.45, share));
      }
      for (let moment = 0; moment < TRAIN_WAVES && !isClosed; moment += 0.31) {
        water.uniforms.uTrain[0] = moment;
        // Chance frays the edge by 3 cm.
        expect(dampOf(water)([lowest, 0, 1, 0], lowest - 0.031)).toBe(0);
      }
    }
    // The border is not far above the last of them.
    if (!isClosed) expect(below).toBeGreaterThan(0);
  });

  it('has no beach between three corners that stand above it', () => {
    const { indices, kinds, positions, sea } = mesh;
    let read = 0;
    let lowest = Infinity;
    for (let at = 0; at < indices.length; at += 3) {
      const all = [indices[at]!, indices[at + 1]!, indices[at + 2]!];
      if (all.some((corner) => kinds![corner] !== LAND)) continue;
      const places = all.map((i) => [positions[i * 3]!, positions[i * 3 + 2]!, sea[i]!]);
      if (places.some(([x, z]) => Math.max(Math.abs(x!), Math.abs(z!)) > lay!.half)) continue;
      for (let i = 0; i <= 11; i += 1)
        for (let k = 0; k <= 11 - i; k += 1) {
          const [x, z, height] = [0, 1, 2].map(
            (n) => (places[0]![n]! * (11 - i - k) + places[1]![n]! * i + places[2]![n]! * k) / 11,
          ) as [number, number, number];
          lowest = Math.min(lowest, drawnHeight(lay!, x, z, height));
          read += 1;
        }
    }
    expect(read).toBeGreaterThan(100_000);
    // All of the margin but a centimeter is left.
    expect(lowest).toBeGreaterThan(work.highestMark + 0.14);
  });

  it('has the same border on the finer ground around the eye', () => {
    const rings = ringsOf(mesh, 1000);
    let asked = 0;
    for (let x = -300; x <= 300; x += 7.3)
      for (let z = -300; z <= 300; z += 7.9) {
        const [a, b, c, u, v, w] = triangleAt(x, z, mesh.segments, rings);
        if ([a, b, c].some((corner) => mesh.kinds![corner] !== LAND)) continue;
        const height = mesh.sea[a]! * u + mesh.sea[b]! * v + mesh.sea[c]! * w;
        expect(drawnHeight(lay!, x, z, height)).toBeGreaterThan(work.highestMark + 0.14);
        asked += 1;
      }
    expect(asked).toBeGreaterThan(100);
  });

  it('stays where it was far from the town, and where nobody knows the marks', () => {
    const far = corners.filter(({ x, z }) => Math.hypot(x, z) > 1200);
    const farBorder = Math.max(oldBorder(world), 6.4);
    for (const { height, kind } of far) expect(kind === LAND).toBe(height > farBorder);
    const unknown = kindsOf(mesh, world.look, world.frame, lay, { ...work, highestMark: Infinity });
    const lowest = lowestOf(
      corners.filter((_, i) => unknown[i] === LAND).map(({ height }) => height),
    );
    expect(lowest).toBeGreaterThan(oldBorder(world));
  });

  it('begins higher by as much as the tide has fallen', () => {
    const ebb = 1.3;
    const bared = kindsOf(mesh, world.look, world.frame, lay, { ...work, ebb });
    const border = Math.min(work.highestMark + 0.15, oldBorder(world)) + ebb;
    const lowest = lowestOf(
      corners.flatMap(({ x, z, height, drawn }, i) =>
        bared[i] === LAND && Math.hypot(x, z) <= 1200 ? [height, drawn] : [],
      ),
    );
    expect(lowest).toBeGreaterThan(border);
    expect(lowest).toBeLessThan(border + 0.3);
  });
});

describe.each(['maren', 'trappist-1e'])('a bed that the tide has bared on %s', (name) => {
  it('leaves no mark of the last high water on dry land, or a step would show at its border', () => {
    const world = buildWorld(planetOf(name), 160, { tide: { fallen: 1 } });
    const { values, size, middle, half } = world.bed!;
    const marks = marksOf(waterOf(world, 1.25));
    // The shader asks the bed only well inside of its map. See `bedShare`.
    const on = (place: number, axis: 0 | 1): number => (place - middle[axis]) / half;
    const cell = (along: number): number => Math.round((along * 0.5 + 0.5) * size - 0.5);
    let asked = 0;
    let marked = 0;
    for (const { x, z, kind } of cornersOf(world)) {
      if (kind !== LAND || Math.max(Math.abs(on(x, 0)), Math.abs(on(z, 1))) > 0.95) continue;
      // The height that `aboveHighAt` gives to the program of the shore.
      const above = -values[(cell(on(z, 1)) * size + cell(on(x, 0))) * 4 + 3]! - 0.5;
      asked += 1;
      if (Math.max(...marks(above, 1)) > 0) marked += 1;
    }
    expect(asked).toBeGreaterThan(5000);
    // At the foot of a cliff the map can lie lower than the triangles.
    expect(marked).toBeLessThan(0.001 * asked);
    expect(workOf(world).highestMark).toBeLessThan(KNOWN_ABOVE);
  });
});
