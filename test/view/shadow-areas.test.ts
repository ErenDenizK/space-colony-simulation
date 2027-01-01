/** Where the maps of the star's shadows lie, for the film and for a free eye. */

import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SHADOW_HALVES, ShadowAreas, starCamera } from '../../src/view/shadow-areas.ts';
import { ViewCamera } from '../../src/view/camera/camera.ts';
import { descentPose, restOn, type DescentPath } from '../../src/view/descent.ts';
import type { EyePose, HandPose } from '../../src/view/stage.ts';
import { poseOn } from '../../src/view/tripod.ts';
import { EarlierShadowAreas } from './shadow-areas-before.ts';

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
/** Meters. Texels of shadow that are no larger are always fine enough. */
const FINE = 0.02;

type Maps = Pick<ShadowAreas, 'all'>;

interface Ground {
  at: Vector3;
  /** What a pixel covers there, in meters. */
  pixel: number;
  away: number;
  /** Where it lies in the picture, from -1 at its left edge to 1. */
  aside: number;
}

/** Places on level ground all over a picture. */
function groundIn({ position, target, up, fieldOfView, shift }: EyePose, aspect = 1.6): Ground[] {
  const look = target.clone().sub(position).normalize();
  const right = new Vector3().crossVectors(look, up).normalize();
  const above = new Vector3().crossVectors(right, look);
  const high = 2 * Math.tan((fieldOfView * Math.PI) / 360);
  const found: Ground[] = [];
  for (let y = 1; y >= 0; y -= 0.1)
    for (const aside of [-0.9, 0, 0.9]) {
      const ray = look
        .clone()
        .addScaledVector(above, (0.5 - y + shift[1]) * high)
        .addScaledVector(right, (aside * aspect * high) / 2);
      if (ray.y > -1e-3) continue;
      const far = position.y / -ray.y;
      const at = position.clone().addScaledVector(ray, far);
      found.push({ at, pixel: (far * high) / PIXELS, away: at.distanceTo(position), aside });
    }
  return found;
}

/** How many pixels a texel of shadow covers at a place, or 0 if it is small enough in any case. */
function texelAt({ all }: Maps, { at, pixel }: Ground): number {
  const map = all.find(
    ({ center, half }) => Math.hypot(at.x - center.x, at.z - center.z) < COUNTS * half,
  );
  const texel = map ? (2 * map.half) / TEXELS : Infinity;
  return texel <= FINE ? 0 : texel / pixel;
}

/** The same for the coarsest of some places. */
const coarsest = (maps: Maps, ground: readonly Ground[]): number =>
  Math.max(0, ...ground.map((place) => texelAt(maps, place)));

/** The ground in a picture that is no farther away than what the eye looks at. */
const nearGround = (pose: EyePose): Ground[] =>
  groundIn(pose).filter(({ away }) => away <= pose.position.distanceTo(pose.target));

/**
 * Nothing may look coarser than with the earlier rule. A place may get a larger texel than it had only
 * where that one still covers only a few pixels.
 */
const STILL_FINE = 4.5;
function expectNoLoss(now: Maps, earlier: Maps, ground: readonly Ground[], name: string): void {
  const worse = ground
    .map((place) => ({ is: texelAt(now, place), was: texelAt(earlier, place) }))
    .filter(({ is, was }) => is > was * 1.001 && is > STILL_FINE);
  expect(worse, name).toEqual([]);
  expect(coarsest(now, ground), name).toBeLessThanOrEqual(
    Math.max(coarsest(earlier, ground), STILL_FINE),
  );
}

describe('the finest area on the way down', () => {
  const path = (window: Vector3, eye: Vector3): DescentPath => ({
    window,
    heading: 0.4,
    orbitHeading: -1.6,
    radius: 46_000,
    airTop: 7_000,
    floating: false,
    ground: () => 0,
    stand: { eye, target: new Vector3(0, 3, 0) },
  });
  const HILLS = [new Vector3(210, 17, 205), new Vector3(90, 8, 60), new Vector3(-320, 40, 90)];
  const WINDOWS = [
    WINDOW,
    new Vector3(80, 3, 20),
    new Vector3(-95, 3, 60),
    new Vector3(240, 3, -200),
  ];

  it.each([40, 60, 80, 100, 150, 250, 400])(
    'reaches what is close to the eye in a town that reaches %i m',
    (reach) => {
      for (const eye of HILLS)
        for (const aspect of [0.5, 1.6, 2.2]) {
          const way = path(WINDOW, eye);
          const from = restOn(way, aspect)!;
          const maps = areas();
          maps.setTown(reach);
          maps.settle(undefined, descentPose(way, from, aspect).position);
          const steps = 400;
          let drawn = 0;
          for (let i = 0; i <= steps; i += 1) {
            const pose = descentPose(way, from + ((1 - from) * i) / steps, aspect);
            const before = { ...maps.all[0]!, center: maps.all[0]!.center.clone() };
            if (maps.follow(undefined, pose.position) !== null) drawn += 1;
            const near = groundIn(pose, aspect).filter(
              ({ away }) => away < 0.8 * pose.position.distanceTo(WINDOW),
            );
            expect(
              coarsest(
                maps,
                near.filter(({ aside }) => aside === 0),
              ),
            ).toBeLessThan(6);
            // At the edge of a very wide picture, a corner may lie outside.
            expect(coarsest(maps, near)).toBeLessThan(9);
            // No picture sees it change much, and a still eye not at all.
            const now = maps.all[0]!;
            expect(Math.abs(Math.log2(now.half / before.half))).toBeLessThan(0.51);
            expect(now.center.distanceTo(before.center)).toBeLessThan(0.3 * before.half);
            expect(maps.follow(undefined, pose.position)).toBeNull();
          }
          expect(drawn).toBeLessThan(45);
        }
    },
  );

  it('is nowhere coarser than before, from orbit down to any window', () => {
    for (const window of WINDOWS)
      for (const eye of HILLS)
        for (const aspect of [0.5, 1.6]) {
          const way = path(window, eye);
          const [maps, earlier] = [new ShadowAreas(), new EarlierShadowAreas()];
          for (const one of [maps, earlier]) {
            one.setWindow(window);
            one.setTown(400);
          }
          earlier.settle(undefined);
          maps.settle(undefined, descentPose(way, 0, aspect).position);
          for (let s = 0; s <= 1; s += 0.002) {
            const pose = descentPose(way, s, aspect);
            maps.follow(undefined, pose.position);
            expectNoLoss(
              maps,
              earlier,
              groundIn(pose, aspect),
              `${window.x} ${eye.x} ${aspect} ${s}`,
            );
            // It never hides the map around the town under larger texels.
            expect(maps.all[0]!.half).toBeLessThanOrEqual(maps.all[1]!.half);
          }
        }
  });

  it('lies around the window in the end, as wide as ever', () => {
    const maps = areas();
    const way = path(WINDOW, HILLS[0]!);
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
});

describe('the finest area for a free eye', () => {
  /** An eye in the hand of a visitor, 70 degrees around the compass. */
  function held(x: number, z: number, size: number, lean: number): EyePose & { hand: HandPose } {
    const radius = 46_000;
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
    camera.place(x, z, size, 70, lean);
    const pose = camera.pose(1.6)!;
    return { ...pose, hand: pose.hand! };
  }
  const LEANS = [20, 0, -5, -10, -20, -30, -45];
  const PLACES = [
    [0, 0],
    [20, -40],
    [150, 120],
    [-700, 300],
  ] as const;

  it.each([40, 60, 80, 100, 150, 250, 400])(
    'is nowhere coarser than before in a town that reaches %i m',
    (reach) => {
      for (const [x, z] of PLACES)
        for (const lean of LEANS) {
          // In one go, because where a map lies also depends on where it was.
          const [maps, earlier] = [areas(), new EarlierShadowAreas()];
          const sizes = Array.from({ length: 90 }, (_, k) => 3 * 1.075 ** k);
          for (const one of [maps, earlier]) one.setTown(reach);
          for (const size of [...sizes, ...sizes.toReversed()]) {
            const pose = held(x, z, size, lean);
            for (let k = 0; k < 4; k += 1) {
              maps.follow(pose.hand, pose.position);
              earlier.follow(pose.hand);
            }
            const name = `${x} ${z}, ${size.toFixed(1)} m, ${lean} degrees`;
            expectNoLoss(maps, earlier, groundIn(pose), name);
            // What the eye looks at is as fine as the earlier rule let it be for a picture of this size.
            const middle = { at: pose.hand.focus, pixel: size / PIXELS, away: 0, aside: 0 };
            const most = Math.max(texelAt(earlier, middle), 1.9);
            expect(texelAt(maps, middle), name).toBeLessThanOrEqual(most);
            // The other maps lie where they did.
            for (const i of [1, 2, 3]) expect(maps.all[i]!.half).toBe(earlier.all[i]!.half);
          }
        }
    },
  );

  it('reaches the near end of a street that one looks along', () => {
    for (const [size, lean] of [
      [7, 0],
      [10, -10],
      [10, -30],
      [18, 0],
      [18, -20],
      [18, -45],
    ] as const) {
      const pose = held(20, -40, size, lean);
      const [maps, earlier] = [areas(), new EarlierShadowAreas()];
      for (let i = 0; i < 9; i += 1) {
        maps.follow(pose.hand, pose.position);
        earlier.follow(pose.hand);
      }
      const near = nearGround(pose);
      expect(coarsest(maps, near)).toBeLessThan(10);
      expect(coarsest(maps, near)).toBeLessThan(0.55 * coarsest(earlier, near));
    }
  });

  it('does not flicker while a picture along a street grows and shrinks a little', () => {
    for (let size = 4; size < 400; size *= 1.07)
      for (const lean of LEANS) {
        const maps = areas();
        const follow = (by: number): number | null => {
          const pose = held(20, -40, size * by, lean);
          return maps.follow(pose.hand, pose.position);
        };
        let drawn = 0;
        for (let k = 0; k < 12; k += 1)
          for (const by of [0.97, 1, 1.03, 1]) if (follow(by) !== null && k > 2) drawn += 1;
        expect(drawn, `${size} ${lean}`).toBe(0);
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
        const [maps, earlier] = [areas(), new EarlierShadowAreas()];
        maps.settle(pose.hand, pose.position);
        earlier.settle(pose.hand);
        expectNoLoss(maps, earlier, groundIn(pose, aspect), `${up} ${aspect}`);
      }
  });
});

describe('without the reach toward the eye', () => {
  it('all areas lie exactly as before, to compare the two', () => {
    const [maps, earlier] = [new ShadowAreas(), new EarlierShadowAreas()];
    maps.reaches = false;
    for (const one of [maps, earlier]) {
      one.setWindow(WINDOW);
      one.setTown(150);
    }
    const at = (k: number): Vector3 => new Vector3(7 * k, 2 + k, 90 - 5 * k);
    for (let k = 0; k < 60; k += 1) {
      const pose = k % 20 < 12 ? { ...hand(3 * k, -k, 4 + k * k), above: 2 } : undefined;
      maps.follow(pose, at(k));
      earlier.follow(pose);
      expect(maps.all).toEqual(earlier.all);
    }
  });
});
