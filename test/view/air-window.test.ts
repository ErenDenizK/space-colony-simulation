import { describe, expect, it } from 'vitest';
import { WHOLE_PICTURE, airWindow } from '../../src/view/air-window.ts';

const picture = { width: 1920, height: 1080 };
const image = { width: 960, height: 540 };

describe('window of the air', () => {
  it('covers the whole picture while the planet is large, or its size is unknown', () => {
    expect(airWindow([0.5, 0.5], 400, picture, image)).toBe(WHOLE_PICTURE);
    expect(airWindow([0.5, 0.5], NaN, picture, image)).toBe(WHOLE_PICTURE);
    expect(airWindow([0.5, 0.5], 40, picture, picture)).toBe(WHOLE_PICTURE);
  });

  it('holds all of a small planet, wherever that is', () => {
    for (const x of [0, 0.03, 0.31, 0.5, 0.97, 1.02])
      for (const y of [0, 0.4, 1])
        for (const radius of [5, 60, 230]) {
          const { scale, offset } = airWindow([x, y], radius, picture, image);
          for (const [at, whole, i] of [
            [x, picture.width, 0],
            [y, picture.height, 1],
          ] as const) {
            const from = offset[i] * whole;
            const to = (offset[i] + scale[i]) * whole;
            expect(from).toBeGreaterThanOrEqual(0);
            expect(to).toBeLessThanOrEqual(whole);
            expect(from).toBeLessThanOrEqual(Math.max(0, at * whole - radius));
            expect(to).toBeGreaterThanOrEqual(Math.min(whole, at * whole + radius));
          }
        }
  });

  it('has one pixel for each of the picture', () => {
    const { scale, offset } = airWindow([0.4137, 0.5291], 100, picture, image);
    expect(scale[0] * picture.width).toBeCloseTo(image.width, 9);
    expect(scale[1] * picture.height).toBeCloseTo(image.height, 9);
    expect(offset[0] * picture.width).toBeCloseTo(Math.round(offset[0] * picture.width), 9);
    expect(offset[1] * picture.height).toBeCloseTo(Math.round(offset[1] * picture.height), 9);
  });

  it('lets detail in slowly as the planet shrinks', () => {
    const finer = [240, 200, 160, 120, 60].map(
      (r) => airWindow([0.5, 0.5], r, picture, image).finer,
    );
    expect(finer[0]).toBeLessThan(0.05);
    expect(finer.at(-1)).toBe(1);
    expect([...finer].sort((a, b) => a - b)).toEqual(finer);
  });
});
