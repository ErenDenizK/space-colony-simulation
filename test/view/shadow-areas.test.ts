/** Where the maps of the star's shadows lie, for the film and for a free eye. */

import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SHADOW_HALVES, ShadowAreas, starCamera } from '../../src/view/shadow-areas.ts';
import { ViewCamera } from '../../src/view/camera/camera.ts';
import { descentPose, restOn, type DescentPath } from '../../src/view/descent.ts';
import type { EyePose, HandPose } from '../../src/view/stage.ts';
import { poseOn } from '../../src/view/tripod.ts';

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
      expect(rest(maps, hand(9000, -150, size))).toBeLessThanOrEqual(4);
      const [finest, second] = maps.all;
      const texelsPerPixel = (2 * finest!.half) / 2048 / (size / 1080);
      expect(texelsPerPixel).toBeLessThan(1.9);
      expect(finest!.half).toBeGreaterThan(0.43 * size);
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

  it('spend the finest map on the town where all of it is a small part of the picture', () => {
    const maps = areas();
    maps.setTown(200);
    rest(maps, hand(100, 50, 1500));
    expect(maps.all[0]!.half).toBe(260);
    expect(maps.all[0]!.center.length()).toBe(0);
    expect(maps.all[1]!.half).toBeGreaterThan(1.5 * 1500);
    // Far from the town, it goes along with the eye again.
    rest(maps, hand(5000, 50, 1500));
    expect(maps.all[0]!.center.x).toBe(5000);
  });

  it('meet the ground at the same places wherever they lie, so that no edge crawls', () => {
    const star = new Vector3(0.7, 0.35, -0.4).normalize();
    const half = 30;
    const texel = (2 * half) / 2048;
    const stone = new Vector3(3.1, 0.4, -2.2);
    /** Where the stone lies between two texels, from 0 to 1. */
    const between = (x: number): number[] => {
      const area = { center: new Vector3(x, 1, x * 0.3), half, isHeld: true };
      const { x: right, y: up } = stone
        .clone()
        .applyMatrix4(starCamera(area, star, 900, texel).matrixWorldInverse);
      return [right, up].map((at) => at / texel - Math.floor(at / texel));
    };
    const [right, up] = between(0) as [number, number];
    for (const x of [0.013, 1.7, 9.99, -14.2]) {
      expect(between(x)[0]).toBeCloseTo(right, 5);
      expect(between(x)[1]).toBeCloseTo(up, 5);
    }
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

/** The same as in the filter: farther out, a map fades into the next one. */
const COUNTS = 0.82;
const TEXELS = 2048;
const PIXELS = 1080;

/**
 * How many pixels of a picture a texel of shadow covers, at most, on level ground in its lower part, no
 * farther away than what the eye looks at. Two centimeters are always fine enough.
 */
function coarsest(
  maps: ShadowAreas,
  { position, target, up, fieldOfView, shift }: EyePose,
): number {
  const look = target.clone().sub(position).normalize();
  const above = new Vector3().crossVectors(new Vector3().crossVectors(look, up).normalize(), look);
  const high = 2 * Math.tan((fieldOfView * Math.PI) / 360);
  let most = 0;
  for (const y of [1, 0.9, 0.8, 0.7]) {
    const ray = look.clone().addScaledVector(above, (0.5 - y + shift[1]) * high);
    const far = position.y / -ray.y;
    if (far > position.distanceTo(target)) continue;
    const at = position.clone().addScaledVector(ray, far);
    const map = maps.all.find(
      ({ center, half }) => Math.hypot(at.x - center.x, at.z - center.z) < COUNTS * half,
    );
    const texel = (2 * map!.half) / TEXELS;
    if (texel > 0.02) most = Math.max(most, texel / ((far * high) / PIXELS));
  }
  return most;
}

describe('the finest area', () => {
  const path = (eye: Vector3): DescentPath => ({
    window: WINDOW,
    heading: 0.4,
    orbitHeading: -1.6,
    radius: 46_000,
    airTop: 7_000,
    floating: false,
    ground: () => 0,
    stand: { eye, target: new Vector3(0, 3, 0) },
  });
  const HILLS = [new Vector3(210, 17, 205), new Vector3(90, 8, 60), new Vector3(-320, 40, 90)];

  it.each(HILLS)('reaches what is close to the eye from the hill down to the window', (eye) => {
    for (const aspect of [0.5, 1.6, 2.2]) {
      const way = path(eye);
      const from = restOn(way, aspect)!;
      const maps = areas();
      maps.setTown(400);
      maps.settle(undefined, descentPose(way, from, aspect).position);
      const steps = 400;
      let drawn = 0;
      for (let i = 0; i <= steps; i += 1) {
        const pose = descentPose(way, from + ((1 - from) * i) / steps, aspect);
        const before = { ...maps.all[0]!, center: maps.all[0]!.center.clone() };
        if (maps.follow(undefined, pose.position) !== null) drawn += 1;
        expect(coarsest(maps, pose)).toBeLessThan(6);
        // No picture sees it change much, and a still eye not at all.
        const now = maps.all[0]!;
        expect(Math.abs(Math.log2(now.half / before.half))).toBeLessThan(0.51);
        expect(now.center.distanceTo(before.center)).toBeLessThan(0.3 * before.half);
        expect(maps.follow(undefined, pose.position)).toBeNull();
      }
      expect(drawn).toBeLessThan(40);
    }
  });

  it('lies around the window in the end, as wide as ever', () => {
    const maps = areas();
    const way = path(HILLS[0]!);
    for (let s = 0.4; s < 1; s += 0.01) maps.follow(undefined, descentPose(way, s, 1.6).position);
    rest(maps, undefined);
    expect(maps.all).toEqual(areas().all);
  });

  it('does not run after an eye that rises and falls a little', () => {
    const maps = areas();
    const eye = HILLS[0]!;
    maps.settle(undefined, eye);
    for (const by of [0.3, -0.4, 1, 0])
      expect(maps.follow(undefined, eye.clone().setY(eye.y + by))).toBeNull();
  });

  it('reaches the near end of a street that one looks along', () => {
    const radius = 46_000;
    for (const size of [3, 6, 10, 20, 40, 80, 160])
      for (const lean of [0, -10, -30]) {
        const camera = new ViewCamera();
        camera.setWorld({
          center: new Vector3(0, -radius, 0),
          radius,
          airTop: 7_000,
          ground: () => radius,
          finest: () => 0,
          walls: () => [],
          beyond: () => null,
          whereIs: () => null,
          film: () => null,
        });
        camera.place(20, -40, size, 70, lean);
        const pose = camera.pose(1.6)!;
        const maps = areas();
        maps.setTown(400);
        for (let i = 0; i < 9; i += 1) maps.follow(pose.hand, pose.position);
        expect(coarsest(maps, pose)).toBeLessThan(10);
        // What the eye looks at stays in it.
        const { center, half } = maps.all[0]!;
        expect(center.distanceTo(pose.hand!.focus)).toBeLessThan(0.75 * half);
      }
  });

  it('reaches the foot of the picture in the small window', () => {
    for (const up of [6, 12, 21])
      for (const aspect of [0.5, 1, 16 / 9, 2.2]) {
        const pose = poseOn(
          { x: -160, z: -56, up, heading: 112, down: -3, lens: 36 },
          aspect,
          () => 0,
        );
        const maps = areas();
        maps.settle(pose.hand, pose.position);
        expect(coarsest(maps, pose)).toBeLessThan(10);
      }
  });
});
