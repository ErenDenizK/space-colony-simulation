import { describe, expect, it } from 'vitest';
import { SEA_WATER } from '../../src/core/planet/waves.ts';
import { seaScale, surfPeriod, type SeaCauses } from '../../src/view/sea.ts';
import { BEACH, SURF } from '../../src/view/shaders/sea.ts';
import {
  climbAt,
  coastAt,
  layOf,
  pushedUp,
  rollAt,
  sendWaves,
  surfLift,
  waveSpeed,
  type Lay,
  type Surf,
} from '../../src/view/shore.ts';
import { FLAKE_WAY_METERS, Water, foamDrift } from '../../src/view/water.ts';

const CAUSES: SeaCauses = {
  wind: 9,
  gravity: 8,
  airDensity: 1.2,
  liquid: SEA_WATER,
  fetchMeters: 1_000_000,
  stormDepth: 4,
  heading: Math.PI / 2 + 0.5,
  mirror: 0.02,
  swallow: [0.5, 0.2, 0.2],
};
const ARRIVING = {
  heading: CAUSES.heading,
  gravity: CAUSES.gravity,
  period: surfPeriod(seaScale(CAUSES)),
};
const SIZE = 200;
const HALF = 300;
const STEP = (2 * HALF) / SIZE;

/** A beach along z: the sea lies toward negative x and gets deeper with a steady slope. */
function beachLay(heightAt: (x: number, z: number) => number): Lay {
  const heights = new Float32Array(SIZE * SIZE);
  for (let row = 0; row < SIZE; row += 1)
    for (let i = 0; i < SIZE; i += 1)
      heights[row * SIZE + i] = heightAt(
        (i + 0.5 - SIZE / 2) * STEP,
        (row + 0.5 - SIZE / 2) * STEP,
      );
  return layOf(heights, heights, SIZE, HALF, ARRIVING);
}
const STRAIGHT = beachLay((x) => x * 0.05);

/** The numbers and functions of `SURF`, turned into plain JavaScript so that a test can run them. */
function shaderOf(uniforms: Water['uniforms']): {
  rollAt: (at: Pair, depth: number, arrival: number, reach: number, narrow: number) => Shown;
  climbAt: (at: Pair, arrival: number, reach: number) => number;
  pushedUp: (depth: number, reach: number) => number;
} {
  const start = SURF.indexOf('float tallOf(');
  expect(start).toBeGreaterThan(0);
  const code = SURF.slice(start)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*/g, '')
    .replace(/struct (\w+) \{([^}]*)\};/g, (_, name: string, fields: string) => {
      const names = [...fields.matchAll(/float (\w+);/g)].map(([, field]) => field);
      return `const ${name} = (${names.join(', ')}) => ({ ${names.join(', ')} });`;
    })
    .replace(/^(?:float|Roll) (\w+)\(([^)]*)\)/gm, (_, name: string, list: string) => {
      return `function ${name}(${list.replace(/\b(?:float|vec2) /g, '')})`;
    })
    .replace(/\bfloat\(/g, '(')
    .replace(/\b(?:float|int|Roll) (\w+) =/g, 'let $1 =');
  const four = (values: Float32Array): object => {
    const [x, y, z, w] = values;
    return { x, y, z, w, xy: { x, y } };
  };
  const build = new Function(
    'uTrain, uRun, uPlane, HALF_TURN',
    `const { floor, max, min, pow, cos, sin } = Math;
     const vec2 = (x, y) => ({ x, y });
     const dot = (a, b) => a.x * b.x + a.y * b.y;
     const length = (a) => Math.hypot(a.x, a.y);
     const mod = (a, b) => a - b * floor(a / b);
     const mix = (a, b, t) => a + (b - a) * t;
     const smoothstep = (a, b, x) => { const t = min(max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
     ${code}
     return { rollAt, climbAt, pushedUp };`,
  ) as (...given: unknown[]) => ReturnType<typeof shaderOf>;
  const { uTrain, uRun, uPlane } = uniforms;
  return build(four(uTrain), four(uRun), four(uPlane), Math.PI);
}
interface Pair {
  x: number;
  y: number;
}
interface Shown {
  height: number;
  rise: number;
}

function waterOver(lay: Lay, storm: number, seconds: number): Water {
  const water = new Water(CAUSES, lay, 40_000, 0, { ratio: 0.01, least: 2 });
  water.setStorm(storm);
  water.setTime(seconds);
  return water;
}

function surfIn({ uniforms }: Water): Surf {
  const { uTrain, uRun, uPlane } = uniforms;
  return { train: [...uTrain], run: [...uRun], plane: [...uPlane] } as unknown as Surf;
}

describe('the way of the waves', () => {
  it('takes longer the shallower the water is', () => {
    expect(waveSpeed(2, ARRIVING)).toBeLessThan(waveSpeed(6, ARRIVING));
    expect(waveSpeed(5000, ARRIVING)).toBeCloseTo(
      (ARRIVING.gravity * ARRIVING.period) / (2 * Math.PI),
      3,
    );
    // In shallow water, only depth and gravity count.
    expect(waveSpeed(0.5, ARRIVING)).toBeCloseTo(Math.sqrt(ARRIVING.gravity), 0);
  });

  it('arrives later and later on every way toward the shore', () => {
    for (const z of [-150, 0, 150]) {
      let last = -Infinity;
      for (let x = -230; x < 0; x += 5) {
        const { arrival, reach } = coastAt(STRAIGHT, x, z)!;
        expect(arrival).toBeGreaterThan(last);
        expect(reach).toBeGreaterThan(0.8);
        last = arrival;
      }
    }
  });

  it('turns until the crests lie along the beach', () => {
    const turn = (x: number): number => {
      const step = 9;
      const at = (dx: number, dz: number): number => coastAt(STRAIGHT, x + dx, dz)!.arrival;
      return Math.atan2(at(0, step) - at(0, -step), at(step, 0) - at(-step, 0));
    };
    // The waves come in at half a radian. Snell's law says how much of that is left.
    expect(Math.abs(turn(-225))).toBeGreaterThan(0.3);
    expect(Math.abs(turn(-12))).toBeLessThan(0.22);
  });

  it('gets weak behind a headland, and does not reach a pond', () => {
    const headland = (x: number, z: number): number =>
      Math.abs(z - 60) < 24 && x > -200 ? 10 : Math.hypot(x - 200, z + 200) < 40 ? -3 : x * 0.05;
    const lay = beachLay(headland);
    // The waves travel toward positive x and a little toward negative z.
    expect(coastAt(lay, -40, 130)!.reach).toBeGreaterThan(0.8);
    expect(coastAt(lay, -40, 15)!.reach).toBeLessThan(0.6);
    expect(coastAt(lay, 200, -200)!.reach).toBe(0);
  });

  it('stays quiet where no open water is', () => {
    const { time, reach } = sendWaves(new Float32Array(100).fill(-1), 10, 3, ARRIVING);
    expect(Math.max(...time, ...reach)).toBe(0);
  });
});

describe('the waves that arrive', () => {
  it('stand in the picture as they do for what floats on them', () => {
    for (const [storm, seconds] of [
      [0, 12.3],
      [4, 5000.7],
    ] as const) {
      const water = waterOver(STRAIGHT, storm, seconds);
      const shader = shaderOf(water.uniforms);
      const surf = surfIn(water);
      let highest = 0;
      for (let x = -236; x < 12; x += 3.7)
        for (const z of [-130, 20, 90]) {
          const { sea, arrival, reach } = coastAt(STRAIGHT, x, z)!;
          const depth = Math.max(-sea, 0);
          const drawn = shader.rollAt({ x, y: z }, depth, arrival, reach, 0).height;
          expect(rollAt(surf, x, z, depth, arrival, reach)).toBeCloseTo(drawn, 4);
          expect(pushedUp(surf, depth, reach)).toBeCloseTo(shader.pushedUp(depth, reach), 5);
          expect(climbAt(surf, x, z, arrival, reach)).toBeCloseTo(
            shader.climbAt({ x, y: z }, arrival, reach),
            4,
          );
          highest = Math.max(highest, drawn);
        }
      expect(highest).toBeGreaterThan(storm > 0 ? 2 : 0.8);
    }
  });

  it('come toward the shore', () => {
    // The crest of one wave, followed for some seconds.
    const crestAt = (seconds: number, from: number): number => {
      const surf = surfIn(waterOver(STRAIGHT, 0, seconds));
      let best = from;
      let highest = -Infinity;
      for (let x = from; x < from + 14; x += 0.25) {
        const height = surfLift(surf, coastAt(STRAIGHT, x, 0)!, x, 0);
        if (height > highest) [highest, best] = [height, x];
      }
      return best;
    };
    let x = crestAt(40, -60);
    for (let seconds = 40.5; seconds < 44; seconds += 0.5) {
      const next = crestAt(seconds, x);
      expect(next).toBeGreaterThan(x + 0.5);
      expect(next).toBeLessThan(x + 5);
      x = next;
    }
  });

  it('have no gap where one wave ends and the next begins, or where water meets land', () => {
    const water = waterOver(STRAIGHT, 2, 77);
    const surf = surfIn(water);
    for (let phase = 0; phase < 6; phase += 1) {
      const at = (off: number): number =>
        surfLift(surf, { sea: -1.5, arrival: surf.train[0] - phase + off, reach: 1 }, 0, 0);
      expect(at(1e-6)).toBeCloseTo(at(-1e-6), 3);
    }
    for (let arrival = 0; arrival < 3; arrival += 0.13)
      expect(surfLift(surf, { sea: 1e-6, arrival, reach: 1 }, 0, 0)).toBeCloseTo(
        surfLift(surf, { sea: -1e-6, arrival, reach: 1 }, 0, 0),
        3,
      );
  });

  it('climb higher in a storm, but never as high as the lowest house', () => {
    const calm = waterOver(STRAIGHT, 0, 0).uniforms.uRun;
    const storm = waterOver(STRAIGHT, 4, 0).uniforms.uRun;
    expect(storm[0]! + storm[1]!).toBeGreaterThan(1.4 * (calm[0]! + calm[1]!));
    expect(storm[0]! + 1.25 * storm[1]!).toBeLessThan(1.8);
  });

  it('never lift ground that no wave reaches', () => {
    for (const [storm, seconds] of [
      [0, 20],
      [4, 333],
    ] as const) {
      const surf = surfIn(waterOver(STRAIGHT, storm, seconds));
      for (let x = 40; x < 230; x += 7)
        for (let z = -200; z < 200; z += 31)
          expect(surfLift(surf, coastAt(STRAIGHT, x, z)!, x, z)).toBe(0);
    }
  });

  it('do not move a sea under ice, and leave a sea without wind still', () => {
    const frozen = new Water(CAUSES, STRAIGHT, 40_000, 1, { ratio: 0.01, least: 2 });
    // Others divide by the depth in which waves break.
    expect(frozen.uniforms.uTrain[3]).toBeGreaterThan(0);
    frozen.setTime(33);
    for (let x = -200; x < 0; x += 13)
      expect(Math.abs(frozen.ride(x, 4).height)).toBeLessThan(0.03);
  });
});

describe('foam on the beach', () => {
  it('drifts on without a jump when its way begins again', () => {
    // How wide the block of noise is from which the shader cuts the pattern of the flakes, in meters,
    // and after how many of them the cut returns to its start.
    const cuts = [...BEACH.matchAll(/cutAround\(blown \/ ([\d.]+), ([\d.]+)\)/g)];
    expect(cuts).toHaveLength(3);
    expect(BEACH).not.toMatch(/cutAt\(blown/);
    for (const [, scale, around] of cuts) {
      expect(Number.isInteger(Number(around))).toBe(true);
      expect(Number(scale) * Number(around)).toBeCloseTo(FLAKE_WAY_METERS, 6);
    }
    let last = foamDrift(4, 0);
    for (let seconds = 0.5; seconds < 4000; seconds += 0.5) {
      const now = foamDrift(4, seconds);
      for (const i of [0, 1] as const) {
        const step = Math.abs(now[i] - last[i]);
        expect(Math.min(step, FLAKE_WAY_METERS - step)).toBeLessThan(0.41);
      }
      last = now;
    }
  });
});
