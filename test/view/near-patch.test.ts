import { Material, Vector3, Vector4, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { describe, expect, it } from 'vitest';
import {
  changedBetween,
  GroundMap,
  nearPatch,
  NEAR_HALF,
  NOTHING,
  type NearPatch,
} from '../../src/view/ground-map.ts';
import { NearGround } from '../../src/view/near-ground.ts';

/** An eye so high above level ground that looks down at an angle, in meters and degrees. */
function patchFrom(height: number, down: number, fieldOfView = 50, x = 0): NearPatch {
  const angle = (down * Math.PI) / 180;
  const position = new Vector3(x, height, 0);
  const target = new Vector3(0, -Math.sin(angle), -Math.cos(angle)).multiplyScalar(5).add(position);
  return nearPatch({ position, target, fieldOfView }, 0);
}

describe('the ground that an eye sees in detail', () => {
  it.each([14, 38, 95, 200])('holds the middle of the picture from %i m', (height) => {
    for (const down of [35, 40, 45, 60, 89]) {
      const { x, z, half } = patchFrom(height, down);
      const ahead = height / Math.tan((down * Math.PI) / 180);
      expect(Math.abs(x)).toBeLessThan(1);
      expect(Math.abs(-z - ahead)).toBeLessThan(half / 8);
    }
  });

  it('is about as wide as the picture, so a texel stays about as large as a pixel', () => {
    for (const [height, fov] of [
      [95, 50],
      [200, 50],
      [200, 20],
      [400, 35],
    ] as const) {
      const { half } = patchFrom(height, 40, fov);
      const away = height / Math.sin((40 * Math.PI) / 180);
      const pixel = (2 * away * Math.tan((fov * Math.PI) / 360)) / 900;
      expect((2 * half) / 1024 / pixel).toBeGreaterThan(0.7);
      expect((2 * half) / 1024 / pixel).toBeLessThan(2.1);
    }
  });

  it('stays around an eye close to the ground, wherever that one looks', () => {
    for (const down of [-20, 0, 5, 30]) {
      const { x, z, half } = patchFrom(1.7, down);
      expect(half).toBe(NEAR_HALF);
      // With room for what lies at its feet and behind them, and without the soft edge.
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(0.7 * half - 5);
    }
  });

  it('follows in steps that keep every corner and every texel on one grid', () => {
    for (const height of [2, 95, 210])
      for (const step of [0.5, 0.3125, 0.25]) {
        const wide = patchFrom(height, 40).half;
        const mesh = (wide / NEAR_HALF) * step;
        for (let x = 0; x < 300; x += 7) {
          const patch = patchFrom(height, 40, 50, x);
          expect(patch.half).toBe(wide);
          for (const size of [mesh, (2 * wide) / 1024])
            expect(Math.abs(patch.x / size - Math.round(patch.x / size))).toBeLessThan(1e-6);
        }
        expect((2 * (25 / 32) * NEAR_HALF) / step).toBe(
          Math.round((2 * 25 * NEAR_HALF) / 32 / step),
        );
      }
  });
});

describe('the finer mesh', () => {
  it('fades out on the way up before it would have to grow twice', () => {
    expect(patchFrom(1.7, 5).relief).toBe(1);
    expect(patchFrom(14, 40).relief).toBe(1);
    expect(patchFrom(95, 40).relief).toBe(0);
    let last = 1;
    for (let height = 2; height < 200; height += 1) {
      const { relief, half } = patchFrom(height, 40);
      expect(relief).toBeLessThanOrEqual(last);
      expect(last - relief).toBeLessThan(0.2);
      if (relief > 0) expect(half).toBeLessThan(1.5 * NEAR_HALF);
      last = relief;
    }
  });

  it('has steps as long as the shader is told', () => {
    for (const step of [0.5, 0.3125, 0.25]) {
      const { mesh } = new NearGround((NEAR_HALF * 25) / 32, step);
      const side = Math.sqrt(mesh.geometry.getAttribute('position').count);
      expect(((25 / 32) * 2 * NEAR_HALF) / (side - 1)).toBe(step);
    }
  });
});

describe('the next patch of the finer mesh', () => {
  const segments = 40;
  const rings = Array.from({ length: 90 }, (_, i) => 2 + i * 14);
  const count = 1 + rings.length * segments;
  const position = (corner: number): number[] => {
    if (corner === 0) return [0, 0, 0];
    const ring = Math.floor((corner - 1) / segments);
    const turn = ((((corner - 1) % segments) + (ring % 2) / 2) / segments) * 2 * Math.PI;
    return [Math.cos(turn) * rings[ring]!, Math.sin(corner) * 3, Math.sin(turn) * rings[ring]!];
  };
  const land = {
    ...{ segments, patches: [], blocks: [], indices: new Uint32Array() },
    positions: Float32Array.from(Array.from({ length: count }, (_, i) => position(i)).flat()),
    normals: new Int16Array(count * 3).map((_, i) => (i * 37) % 9000),
    ground: new Uint8Array(count * 4).map((_, i) => i * 7),
    cover: new Uint8Array(count * 4).map((_, i) => i * 11),
    sea: new Float32Array(count),
    holes: new Float32Array(count),
  };
  const groundOf = (): NearGround => {
    const ground = new NearGround(31.25, 0.5);
    ground.setGround(land, new Material());
    return ground;
  };
  const cornersOf = ({ mesh }: NearGround) =>
    Object.values(mesh.geometry.attributes).map(({ array }) => array);

  it('comes in small steps, and the last one stays until then', () => {
    const [slow, fast] = [groundOf(), groundOf()];
    expect(fast.show(20, 30, 31.25)).toEqual([20, 30, 31.25]);
    expect(slow.show(20, 30, 31.25)).toEqual([20, 30, 31.25]);
    fast.show(100, -45, 44);
    const [, before] = [slow.mesh.visible, cornersOf(slow).map((array) => array.slice())];
    let calls = 0;
    // The eye goes on meanwhile, and what has begun is finished all the same.
    while (slow.show(100 + (calls ? 0 : 5), -45, 44, false)?.[0] !== 100) {
      calls += 1;
      expect(slow.mesh.visible).toBe(true);
      if (slow.show(105, -45, 44, false)?.[0] === 20) expect(cornersOf(slow)).toEqual(before);
      if (calls > 5000) break;
    }
    while (slow.show(100, -45, 44, false)?.[0] !== 100 || slow.isLaying);
    expect(cornersOf(slow)).toEqual(cornersOf(fast));
  });
});

describe('what changes between two lists of rows', () => {
  const rows = (...at: number[]): number[][] => at.map((x) => [x, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0]);
  const between = (before: number[], after: number[]): number[] =>
    changedBetween(rows(...before), rows(...after), () => 2)
      .map(([left, , right]) => (left + right) / 2)
      .sort((a, b) => a - b);

  it('is what has come and what has gone, wherever it stands in the list', () => {
    expect(between([1, 2, 3], [1, 2, 3])).toEqual([]);
    expect(between([1, 2, 3], [1, 9, 2, 3])).toEqual([9]);
    expect(between([1, 2, 3, 4], [1, 4])).toEqual([2, 3]);
    expect(between([1, 2, 3, 4], [1, 5, 3, 6])).toEqual([2, 4, 5, 6]);
    expect(between([], [7])).toEqual([7]);
  });

  it('is not what has only moved in the list', () => {
    expect(between([1, 2, 3, 4], [4, 2, 1, 3])).toEqual([]);
    expect(between([1, 1, 2], [2, 1])).toEqual([1]);
  });
});

describe('the map of what has settled', () => {
  const standing = (x: number) => ({
    ...{ x, z: 0, heading: 0, halfWidth: 4, halfDepth: 4, round: 0, height: 3, chance: 0.5 },
    ...{ grown: 1, buried: 0, isStone: false, banked: 0 },
  });
  function mapWithCount() {
    const shared = { uNoise: { value: null }, uWind: { value: null } };
    let drawn = 0;
    /** Share of a tile that the last drawing has touched. */
    let share = 0;
    const renderer = {
      ...{ setClearColor: () => {}, clear: () => {} },
      setRenderTarget: ({ scissor, height }: WebGLRenderTarget) =>
        (share = (scissor.z * scissor.w) / height ** 2),
      render: () => (drawn += 1),
    } as unknown as WebGLRenderer;
    const map = new GroundMap(renderer, shared, 64);
    const set = (...at: number[]): void =>
      map.set(
        { ...NOTHING, obstacles: at.map(standing) },
        0,
        new Vector4(),
        { height: 0.1, reach: 1, snow: 0 },
        { depth: 0, rim: 0, bowl: 0, sink: 0, walks: 0, pressing: 0 },
      );
    const count = (act: () => void): number => {
      const before = drawn;
      act();
      return drawn - before;
    };
    return { map, set, count, shareOf: () => share };
  }

  it('is drawn anew only when something in it has changed', () => {
    const { map, set, count } = mapWithCount();
    set(0, 100);
    const near = { x: 0, z: 0, half: 40 };
    expect(count(() => map.prepare(near))).toBe(2);
    set(0, 100);
    expect(count(() => map.prepare(near))).toBe(0);
    set(0, 101);
    expect(count(() => map.prepare(near))).toBe(2);
    expect(count(() => map.prepare({ ...near, x: 5 }))).toBe(1);
  });

  it('is drawn only where something has changed', () => {
    const { map, set, count, shareOf } = mapWithCount();
    const near = { x: 0, z: 0, half: 40 };
    set(-400, 0, 300);
    expect(map.prepare(near)).toEqual([[-Infinity, -Infinity, Infinity, Infinity]]);
    expect(shareOf()).toBe(1);
    set(-400, 0, 301);
    // Nothing has changed around the eye.
    let areas: ReturnType<typeof map.prepare> = [];
    expect(count(() => (areas = map.prepare(near)))).toBe(1);
    expect(shareOf()).toBeLessThan(0.3);
    expect(Math.min(...areas.map(([left]) => left))).toBeGreaterThan(100);
    expect(map.prepare(near)).toEqual([]);
    map.forget();
    expect(count(() => map.prepare(near))).toBe(2);
    expect(shareOf()).toBe(1);
  });

  it('keeps the squares of others until something changes there', () => {
    const { map, set, count } = mapWithCount();
    set(-300, 300);
    const all = [0, 1, 2, 3, 4, 5].map((k) => [-300 + 60 * k, 0] as const);
    const draw = (): void => all.forEach(([x, z]) => map.squareAround(x, z, 40));
    expect(count(draw)).toBe(6);
    expect(count(draw)).toBe(0);
    const { version } = map;
    expect(map.changedSince(version)).toEqual([]);
    set(-300, 302);
    const areas = map.changedSince(version);
    expect(Math.min(...areas.map(([left]) => left))).toBeGreaterThan(100);
    expect(Math.max(...areas.map(([, , right]) => right))).toBeGreaterThan(302);
    // Only the last one lies there.
    expect(count(draw)).toBe(0);
    set(-302, 302);
    expect(count(draw)).toBeGreaterThan(0);
    expect(count(draw)).toBe(0);
    // Whichever half of an image a square lies in, only that one is read.
    for (const [x, z] of all) {
      const { town, near } = map.squareAround(x, z, 40);
      expect([town.w, near.w].sort()).toEqual([0, 1]);
      expect((town.w > 0 ? town : near).toArray()).toEqual([x, z, 40, 1]);
    }
  });
});
