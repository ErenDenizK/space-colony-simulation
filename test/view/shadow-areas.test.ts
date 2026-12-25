/** Where the maps of the star's shadows lie, for the film and for a free eye. */

import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SHADOW_HALVES, ShadowAreas } from '../../src/view/shadow-areas.ts';
import type { HandPose } from '../../src/view/stage.ts';

const hand = (x: number, z: number, size: number): HandPose => ({
  focus: new Vector3(x, 2, z),
  up: new Vector3(0, 1, 0),
  size,
  above: size,
  closer: 0.55,
});
const WINDOW = new Vector3(30, 3, -12);

function areas(): ShadowAreas {
  const made = new ShadowAreas();
  made.setWindow(WINDOW);
  made.settle(undefined);
  return made;
}

/** Lets maps move, one in each picture, until all lie well. Returns how many pictures that took. */
function rest(from: ShadowAreas, eye: HandPose | undefined): number {
  for (let pictures = 0; pictures < 20; pictures += 1)
    if (from.follow(eye) === null) return pictures;
  throw new Error('The maps never come to rest.');
}

describe('areas of the shadow maps', () => {
  it('stay around the window and the town for the film', () => {
    const { all } = areas();
    expect(all.map(({ half }) => half)).toEqual([...SHADOW_HALVES]);
    expect(all[0]!.center).toEqual(WINDOW);
    for (const { center } of all.slice(1)) expect(center.length()).toBe(0);
  });

  it('keep a texel about as large as a pixel for pictures of 10 m to 3 km', () => {
    for (let size = 10; size < 3000; size *= 1.3) {
      const maps = areas();
      expect(rest(maps, hand(200, -150, size))).toBeLessThanOrEqual(4);
      const [finest, second] = maps.all;
      const texelsPerPixel = (2 * finest!.half) / 2048 / (size / 1080);
      expect(texelsPerPixel).toBeLessThan(1.9);
      expect(finest!.half).toBeGreaterThan(0.65 * size);
      expect(second!.half).toBeGreaterThanOrEqual(4 * finest!.half);
    }
  });

  it('cover the place that is looked at while the eye slides, and rest in between', () => {
    const maps = areas();
    rest(maps, hand(0, 0, 40));
    let drawn = 0;
    for (let x = 0; x < 400; x += 0.4) {
      if (maps.follow(hand(x, 0, 40)) !== null) drawn += 1;
      for (const { center, half } of maps.all.slice(0, 2))
        expect(Math.abs(center.x - x)).toBeLessThan(0.3 * half);
    }
    // A thousand pictures.
    expect(drawn).toBeLessThan(90);
  });

  it('do not flicker while the picture grows and shrinks a little', () => {
    const maps = areas();
    for (const size of [40, 80, 160]) {
      rest(maps, hand(0, 0, size));
      for (const factor of [0.95, 1.05, 0.95, 1.05])
        expect(maps.follow(hand(0, 0, size * factor))).toBeNull();
    }
  });

  it('come back when the film takes over', () => {
    const maps = areas();
    rest(maps, hand(900, 900, 400));
    rest(maps, undefined);
    expect(maps.all).toEqual(areas().all);
  });
});
