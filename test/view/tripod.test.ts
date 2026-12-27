import { describe, expect, it } from 'vitest';
import { Sight, type Solid } from '../../src/view/survey/sight.ts';
import { lensFor, lookedAt, poseOn, TRIPOD_FOCUS_METERS } from '../../src/view/tripod.ts';

const eye = { x: 10, z: 20, up: 21, heading: 90, down: 3, lens: 30 };
const DEGREE = Math.PI / 180;

describe('an eye on a tripod', () => {
  it('stands where somebody put it, above the ground there', () => {
    const { position, target, fieldOfView } = poseOn(eye, 16 / 9, (x) => x / 2);
    expect(position.toArray()).toEqual([10, 26, 20]);
    // It looks to the east, and a little down.
    expect(target.x - 10).toBeCloseTo(TRIPOD_FOCUS_METERS * Math.cos(3 * DEGREE), 6);
    expect(target.y - 26).toBeCloseTo(-TRIPOD_FOCUS_METERS * Math.sin(3 * DEGREE), 6);
    expect(target.z).toBeCloseTo(20, 6);
    expect(fieldOfView).toBeCloseTo(30, 6);
  });

  it('shows as much from left to right in a narrower window, up to a usual lens', () => {
    const wide = (aspect: number): number => Math.tan((lensFor(eye, aspect) / 2) * DEGREE) * aspect;
    expect(wide(4 / 3)).toBeCloseTo(wide(16 / 9), 9);
    expect(wide(1)).toBeCloseTo(wide(16 / 9), 9);
    expect(lensFor(eye, 21 / 9)).toBeCloseTo(30, 9);
    expect(lensFor(eye, 0.46)).toBe(62);
  });

  it('looks at a place on the ground that the free camera can go on from', () => {
    const { x, z, size } = lookedAt(eye, 16 / 9);
    expect(x).toBeCloseTo(10 + TRIPOD_FOCUS_METERS, 6);
    expect(z).toBeCloseTo(20, 6);
    expect(size).toBeCloseTo(2 * TRIPOD_FOCUS_METERS * Math.tan(15 * DEGREE), 6);
  });
});

describe('what a window sees of a building', () => {
  // It looks to the north from 20 m above the ground.
  const sight = new Sight({ x: 0, z: 0, up: 20, heading: 0, down: 3, lens: 30 }, 20);
  const at = (x: number, z: number, top = 6): Solid => ({
    box: { x, z, heading: 0, width: 10, depth: 8 },
    foot: 0,
    top,
  });

  it('is all of it where nothing stands before it, and nothing beyond the edge', () => {
    expect(sight.shareSeen(at(0, -100), [])).toBe(1);
    expect(sight.shareSeen(at(0, -100), [at(0, -160), at(40, -60)])).toBe(1);
    expect(sight.shareSeen(at(300, -100), [])).toBe(0);
    expect(sight.shareSeen(at(0, 100), [])).toBe(0);
  });

  it('is less the taller the thing before it is, and none behind a tower', () => {
    const behind = [2, 6, 12, 40].map((top) => sight.shareSeen(at(0, -110), [at(0, -95, top)]));
    expect(behind).toEqual(behind.toSorted((a, b) => b - a));
    // As slopes from the eye: the foot at 106 m, the far edge of the roof at 114 m, and between them
    // the far edge of a wall of 2 m at 99 m.
    const [foot, roof, wall] = [-20 / 106, -14 / 114, -18 / 99];
    expect(behind[0]).toBeCloseTo((roof - wall) / (roof - foot), 3);
    expect(behind.at(-1)).toBe(0);
  });

  it('is a half where half of it stands behind something', () => {
    const half = sight.shareSeen(at(0, -110), [
      { ...at(-20, -90, 60), box: { x: -20, z: -90, heading: 0, width: 40, depth: 4 } },
    ]);
    expect(half).toBeCloseTo(0.5, 1);
  });

  it('says what may stand before what', () => {
    expect(sight.isBefore(at(0, -60), at(0, -120))).toBe(true);
    expect(sight.isBefore(at(0, -120), at(0, -60))).toBe(false);
    expect(sight.isBefore(at(-60, -60), at(60, -120))).toBe(false);
  });
});
