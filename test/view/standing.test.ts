/** Small stones near the eye as bodies, and the crumbs between them. See `standing.ts` and `grit.ts`. */

import type { IUniform } from 'three';
import { describe, expect, it } from 'vitest';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import { outcropAt } from '../../src/view/cover.ts';
import { NearStones, shownWidth, type NearStone } from '../../src/view/near-stones.ts';
import { middleLand } from '../../src/view/middle.ts';
import { RAISED_ROW, raisedRow } from '../../src/view/raised.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { lotsOf } from '../../src/view/shaders/cut.ts';
import { FLOOR_FRAGMENT } from '../../src/view/shaders/floor.ts';
import { GRIT } from '../../src/view/shaders/grit.ts';
import { LAND_FRAGMENT } from '../../src/view/shaders/land.ts';
import {
  OBJECT_DEPTH_VERTEX,
  OBJECT_FRAGMENT,
  OBJECT_VERTEX,
} from '../../src/view/shaders/object.ts';
import { readBy, uniformsIn } from '../../src/view/shaders/reads.ts';
import { LOOSE, looseRow, shownOf, STAYS } from '../../src/view/shaders/standing.ts';
import { shaderFunctions } from './glsl.ts';

const EYE = 1.7;
/** 3 pixels of a picture that is 1600 wide, in radians. */
const PIXELS = 0.0025;
/** A reach of this is that of the small stones. */
const SMALL = 17;

const footingOf = (world: string) => {
  const { parameters } = findPreset(world);
  return deriveFooting(parameters, derivePlanet(parameters));
};
const heightAt = (x: number, z: number): number => 0.1 * x - 0.05 * z;
const on = (world: string, aboveSea: (x: number, z: number) => number = () => Infinity) =>
  new NearStones({
    ...{ heightAt, aboveSea, footing: footingOf(world), wind: 0.7, blocks: [], key: 'test' },
    outcrop: outcropAt([0.1, 0.2, 0.3], 0.2),
  });
const around = (near: NearStones, x: number, z: number, high = EYE, day = Infinity) =>
  near.around(x, z, high, day, () => 1, true);
const placeOf = ({ x, z }: NearStone): string => `${x} ${z}`;
const small = (stones: readonly NearStone[]): NearStone[] =>
  stones.filter(({ reach }) => reach === SMALL);
const sumOf = (stones: readonly NearStone[]): number =>
  Math.round(
    stones.reduce((sum, { x, y, z, scale }) => sum + 3 * x + 11 * y + 7 * z + 1000 * scale, 0),
  );

describe('small stones as bodies', () => {
  it.each(['mars', 'maren', 'starless'])('grow bit by bit before who walks on %s', (world) => {
    const near = on(world);
    let lying: readonly NearStone[] = [];
    /** What the eye sees at each step: the size of every stone that lies there, as its shader shows it. */
    let before = new Map<string, number>();
    let most = 0;
    let seen = 0;
    // A step of its own length, so that the stones are chosen anew at other places each time.
    for (let x = 0; x < 45; x += 1.5) {
      lying = around(near, x, 5)?.stones ?? lying;
      const now = new Map<string, number>();
      for (const stone of lying) {
        const away = Math.hypot(stone.x - x, heightAt(x, 5) + EYE - stone.y, stone.z - 5);
        const width = shownWidth(stone, away);
        now.set(placeOf(stone), width);
        if (x > 0)
          most = Math.max(most, Math.abs(width - (before.get(placeOf(stone)) ?? 0)) / away);
      }
      for (const [place, width] of before) {
        if (now.has(place) || width === 0) continue;
        const [atX, atZ] = place.split(' ').map(Number);
        most = Math.max(most, width / Math.hypot(atX! - x, atZ! - 5));
      }
      before = now;
      seen = Math.max(seen, small(lying).length);
    }
    expect(seen).toBeGreaterThan(100);
    expect(most).toBeLessThan(PIXELS);
  });

  it('leave lots, ways, and doorsteps free, and the edge of the sea', () => {
    const near = on('maren', (x) => x / 10);
    const house: Placement = {
      ...{ kind: 'house', variant: 0, structure: 1, x: 12, y: 0, z: 4, heading: 1, scale: 1 },
    } as const;
    const way = {
      ...({ from: [0, -8], to: [30, -8], half: 1, load: 1, loads: 0, meets: [0, 0] } as const),
    };
    near.avoid([house], [way]);
    const stones = small(around(near, 10, 0)!.stones);
    expect(stones.length).toBeGreaterThan(200);
    for (const { x, z } of stones) {
      // The house is eight meters wide, and nobody steps over stones at its door.
      expect(Math.hypot(x - house.x, z - house.z)).toBeGreaterThan(5);
      expect(Math.abs(z + 8) < 1 && x > 0 && x < 30).toBe(false);
      expect(x / 10).toBeGreaterThanOrEqual(0.4);
    }
  });

  it('go from a building site bit by bit', () => {
    const near = on('maren');
    const house: Placement = {
      ...{ kind: 'house', variant: 0, structure: 1, x: 8, y: 0, z: 4, heading: 1, scale: 1 },
    } as const;
    near.avoid([house], [], [], { placement: () => 1000, way: () => 1000 });
    const left = [900, 960, 980, 1000].map((day) =>
      small(around(near, 8, 4, EYE, day)!.stones)
        .filter(({ x, z }) => Math.hypot(x - 8, z - 4) < 4)
        .reduce((sum, { scale }) => sum + scale, 0),
    );
    expect(left[0]).toBeGreaterThan(1);
    expect(left[1]).toBeLessThan(left[0]!);
    expect(left[2]).toBeLessThan(left[1]!);
    expect(left[2]).toBeGreaterThan(0);
    expect(left[3]).toBe(0);
  });

  it('change nothing without the switch, and move no larger stone with it', () => {
    // Number and sum of what lay there before there was a switch.
    const BEFORE = { mars: [4710, 2590575], maren: [380, 99349], starless: [133, 34480] } as const;
    for (const [world, [count, sum]] of Object.entries(BEFORE)) {
      const { stones } = on(world).around(20, 5, EYE)!;
      expect([stones.length, sumOf(stones)], world).toEqual([count, sum]);
      const standing = new Map(
        around(on(world), 20, 5)!.stones.map((stone) => [placeOf(stone), stone]),
      );
      for (const { scale, ...stone } of stones) {
        const same = standing.get(placeOf({ ...stone, scale }))!;
        expect(same).toMatchObject(stone);
        // They come whole, and the graphics card takes off what the distance hides.
        expect(same.scale).toBeGreaterThanOrEqual(scale);
      }
    }
  });

  it('are gathered piece by piece on the way down, and let go of behind the eye', () => {
    const [near, other] = [on('mars'), on('mars')];
    expect([...near.gather(20, 5, true)].length).toBeGreaterThan(5);
    expect(around(near, 20, 5)).toEqual(around(other, 20, 5));
    const kept = (one: NearStones): number =>
      (one as unknown as { lying: Map<number, unknown>[] }).lying.reduce(
        (sum, { size }) => sum + size,
        0,
      );
    const first = kept(near);
    for (let x = 0; x < 300; x += 10) around(near, x, 5);
    expect(kept(near)).toBeLessThan(3 * first);

    // From 400 meters to the ground in four seconds, over ground that the eye has not seen yet.
    const falling = on('mars');
    let before = 0;
    let most = 0;
    for (let picture = 0; picture <= 240; picture += 1) {
      const left = 1 - picture / 240;
      const [x, high] = [150 * left ** 2, EYE + 400 * left ** 2];
      around(falling, x, 5, high);
      falling.ready(x, 5, high, true);
      const now = kept(falling);
      most = Math.max(most, now - before);
      before = now;
    }
    // All at once would be thousands of squares.
    const alone = on('mars');
    around(alone, 0, 5);
    expect(kept(alone)).toBeGreaterThan(1500);
    expect(most).toBeLessThan(250);
  });

  it('are not there for an eye high above, and come before they can be seen', () => {
    const near = on('mars');
    expect(around(near, 0, 0, 61)!.stones).toEqual([]);
    expect(small(around(near, 0, 0, 30)!.stones)).toEqual([]);
    const { stones } = around(near, 0, 0, SMALL + 1)!;
    expect(small(stones).length).toBeGreaterThan(100);
    expect(Math.max(...small(stones).map((stone) => shownWidth(stone, SMALL + 1)))).toBe(0);
  });

  // Dry land under a little wind has the most, with its broken plates. Without small stones it has about 4700.
  it('are never so many that a step or a picture would wait for them', () => {
    for (const { id, parameters } of PRESETS) {
      const planet = derivePlanet(parameters);
      const footing = deriveFooting(parameters, planet);
      const near = new NearStones({
        ...{ heightAt, aboveSea: () => Infinity, footing, wind: 0.7, blocks: [], key: id },
        outcrop: outcropAt(lotsOf(id), middleLand(footing, planet.site).rock),
      });
      for (let x = 0; x < 2000; x += 400)
        expect(around(near, x, 0.3 * x)!.stones.length, `${id} ${x}`).toBeLessThan(8000);
    }
  });
});

describe('the row of a loose stone', () => {
  const { liesLoose, shownOf: shownThere } = shaderFunctions(LOOSE, ['liesLoose', 'shownOf']);
  const { standsAt } = shaderFunctions(
    OBJECT_FRAGMENT.replaceAll('vState.x', 'uRow'),
    ['standsAt'],
    { uRow: ['float', 0] },
  );

  it('is that of the lights still, and tells how far away the stone is seen', () => {
    for (const row of [0, 1, 57, 3000, 9000])
      for (const reach of [SMALL, 54, 78, 125, 150, STAYS]) {
        const packed = Math.fround(looseRow(row, reach));
        expect(Math.trunc(packed + 0.5), `${row}`).toBe(row);
        expect(liesLoose!(packed)).toBe(true);
        expect(Math.abs((row - packed) * 512 - reach)).toBeLessThan(0.3);
      }
  });

  it('is never that of something raised, whose foot stands as high as before', () => {
    for (const row of [0, 1, 57, 3000, 9000])
      for (let up = 0; up <= 0.6 * RAISED_ROW; up += 0.7)
        expect(liesLoose!(Math.fround(raisedRow(row, up))), `${row} ${up}`).toBe(false);
    const footOf = (row: number): number =>
      shaderFunctions(OBJECT_FRAGMENT.replaceAll('vState.x', 'uRow'), ['standsAt'], {
        uRow: ['float', Math.fround(row)],
      }).standsAt!() as number;
    expect(standsAt!()).toBe(0);
    for (const reach of [SMALL, 150, STAYS]) expect(footOf(looseRow(300, reach))).toBe(0);
    expect(footOf(raisedRow(300, 12))).toBeCloseTo(12, 1);
  });

  it('gives a stone the same size here as on the graphics card', () => {
    for (const reach of [SMALL, 54, 150])
      for (const width of [0.06, 0.2, 1.7])
        for (let away = 0; away < 1.1 * reach; away += reach / 13)
          expect(shownThere!(reach, width, away)).toBeCloseTo(shownOf(reach, width, away), 3);
    // A block is a body only within 120 meters, and no one of these may shrink there.
    expect(shownOf(STAYS, 12, 130)).toBe(1);
  });
});

describe('the shadow maps', () => {
  it('lift and shrink loose stones by the same line as the picture', () => {
    const line = 'world.xyz = strewnAt(world.xyz, instanceMatrix, state.x);';
    for (const shader of [OBJECT_VERTEX, OBJECT_DEPTH_VERTEX]) {
      expect(shader.split(line).length).toBe(2);
      expect(shader).toContain(LOOSE);
    }
    // The eye of a shadow map is a lamp or the star, so neither may ask for the one of the camera.
    expect(LOOSE).not.toContain('cameraPosition');
  });

  it('read everything that their program declares, or say what is missing', () => {
    const own = { uSize: { value: 1 }, uWalls: { value: 2 } };
    const declared = uniformsIn(OBJECT_DEPTH_VERTEX);
    expect(declared).toEqual(
      expect.arrayContaining(['uStrewnEye', 'uSettled', 'uSettledTown', 'uSettledNear', 'uTread']),
    );
    const shared: Record<string, IUniform> = Object.fromEntries(
      declared.map((name) => [name, { value: name }]),
    );
    const reads = readBy(declared, shared, own);
    for (const name of declared)
      if (!name.endsWith('Matrix'))
        expect(reads[name], name).toBe(name in own ? own[name as 'uSize'] : shared[name]);
    const { uStrewnEye, ...others } = shared;
    expect(uStrewnEye).toBeDefined();
    expect(() => readBy(declared, others, own)).toThrow('uStrewnEye');
  });
});

describe('crumbs at one’s feet', () => {
  const { gritOf } = shaderFunctions(FLOOR_FRAGMENT + GRIT, ['hash3', 'gritOf']);
  const at = (x: number, z: number, seen: number) => {
    const grit = { slope: [0, 0], lit: 1, open: 1, tone: 1, crumb: 0 };
    gritOf!([x, z], 0.105, 0.4, 0.3, [0.8, 0.6], 0.7, seen, grit);
    return grit;
  };

  it('keep still while the eye moves, and only fade', () => {
    let crumbs = 0;
    for (let i = 0; i < 60; i += 1)
      for (let k = 0; k < 60; k += 1) {
        const [x, z] = [12 + i * 0.011, -7 + k * 0.011];
        const [near, far] = [at(x, z, 1), at(x, z, 0.3)];
        expect(far.crumb).toBeCloseTo(0.3 * near.crumb, 6);
        if (near.crumb > 0) crumbs += 1;
      }
    expect(crumbs).toBeGreaterThan(30);
    expect(crumbs).toBeLessThan(1800);
    // Nothing else tells them about the eye: they know a place, and how wide a pixel is there.
    expect(uniformsIn(GRIT)).toEqual(['uStanding']);
    expect(GRIT).not.toMatch(/cameraPosition|uStrewnEye|gl_FragCoord|dFd[xy]|fwidth/);
    expect(LAND_FRAGMENT).toMatch(/gritAt\(at, /);
  });
});
