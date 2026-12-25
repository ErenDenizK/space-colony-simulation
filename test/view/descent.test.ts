import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import {
  clearOf,
  descentPose,
  restOn,
  type DescentPath,
  type Obstacle,
} from '../../src/view/descent.ts';

const STEPS = 3000;

function path(own: Partial<DescentPath>): DescentPath {
  return {
    window: new Vector3(4, 2, 30),
    heading: 0.4,
    orbitHeading: -1.6,
    radius: 46_000,
    airTop: 7_000,
    floating: false,
    ground: () => 0,
    ...own,
  };
}

/** Rows of houses in front of the window, as in a town of a few hundred. */
const ROOFS: readonly Obstacle[] = Array.from({ length: 24 }, (_, i) => {
  const [across, along] = [(i % 4) * 26 - 39, 34 + Math.floor(i / 4) * 30];
  return {
    x: 4 + Math.sin(0.4) * along + Math.cos(0.4) * across,
    z: 30 + Math.cos(0.4) * along - Math.sin(0.4) * across,
    radius: 11,
    top: 5.5 + (i % 3),
  };
});

/** Somewhere to stand in front of the town, on a heap of soil. */
const STAND = { eye: new Vector3(210, 17, 205), target: new Vector3(0, 3, 0) };

const PATHS: Record<string, DescentPath> = {
  'flat ground': path({}),
  'hills in the way': path({
    ground: (x, z) => 60 * Math.sin(x / 310) * Math.cos(z / 270) + 9 * Math.sin(x / 41),
  }),
  'a floating settlement': path({ floating: true, ground: () => -900 }),
  'half a turn on the way down': path({ orbitHeading: 0.4 + Math.PI * 0.97 }),
  'a small planet': path({ radius: 26_000, airTop: 4_200 }),
  'a town in the way': clearOf(ROOFS, path({})),
  'a lookout on the way': clearOf(ROOFS, path({ stand: STAND })),
  'a lookout off to the side': path({
    stand: { eye: new Vector3(-215, 11, 190), target: new Vector3(0, 3, 0) },
  }),
};

describe('the way from space to a window', () => {
  for (const [name, track] of Object.entries(PATHS)) {
    for (const aspect of [16 / 10, 9 / 19]) {
      it(`has no jumps with ${name}, ${aspect > 1 ? 'on a wide screen' : 'on a phone'}`, () => {
        let before = descentPose(track, 0, aspect);
        let speedBefore: number | null = null;
        let nearest = before.position.distanceTo(track.window);
        for (let i = 1; i <= STEPS; i += 1) {
          const pose = descentPose(track, i / STEPS, aspect);
          const away = pose.position.distanceTo(track.window);
          // The eye never backs off, apart from the small detour over a hill.
          expect(away).toBeLessThan(nearest * 1.02);
          nearest = Math.min(nearest, away);

          // One step moves the eye by a small share of its distance, and the pace changes slowly.
          const speed = pose.position.distanceTo(before.position) / away;
          expect(speed).toBeLessThan(0.012);
          if (speedBefore !== null) expect(Math.abs(speed - speedBefore)).toBeLessThan(0.0009);
          speedBefore = speed;

          const look = pose.target.clone().sub(pose.position).normalize();
          const lookBefore = before.target.clone().sub(before.position).normalize();
          expect(look.angleTo(lookBefore)).toBeLessThan(0.006);
          expect(Math.abs(pose.shift[0] - before.shift[0])).toBeLessThan(0.001);
          expect(Math.abs(pose.shift[1] - before.shift[1])).toBeLessThan(0.001);
          expect(Math.abs(pose.height - before.height)).toBeLessThan(0.003);
          expect(pose.position.y).toBeGreaterThan(track.ground(pose.position.x, pose.position.z));
          before = pose;
        }
        expect(nearest).toBeLessThan(9);
      });
    }
  }

  it('starts and stops at rest', () => {
    const track = path({});
    const step = (a: number, b: number): number =>
      descentPose(track, a, 1.6).position.distanceTo(descentPose(track, b, 1.6).position) /
      descentPose(track, b, 1.6).position.distanceTo(track.window);
    expect(step(0, 0.001)).toBeLessThan(0.0002);
    expect(step(1, 0.999)).toBeLessThan(0.0002);
  });

  it('passes over every roof', () => {
    const track = PATHS['a town in the way']!;
    for (let i = 0; i <= STEPS; i += 1) {
      const { position } = descentPose(track, i / STEPS, 1.6);
      for (const roof of ROOFS) {
        const inside = Math.hypot(position.x - roof.x, position.z - roof.z) < roof.radius;
        if (inside) expect(position.y).toBeGreaterThan(roof.top);
      }
    }
  });
});

describe('the lookout', () => {
  for (const aspect of [16 / 10, 9 / 19])
    it(`is a place that the eye comes to exactly, ${aspect > 1 ? 'on a wide screen' : 'on a phone'}`, () => {
      const track = clearOf(ROOFS, path({ stand: STAND }));
      const pose = descentPose(track, restOn(track, aspect)!, aspect);
      expect(pose.position.distanceTo(STAND.eye)).toBeLessThan(0.02);
      expect(pose.target.distanceTo(STAND.target)).toBeLessThan(0.02);
    });

  it('is reached without a last drop from the height that clears the hill below it', () => {
    const { eye } = STAND;
    const hill = (x: number, z: number): number =>
      Math.max(0, eye.y - 1.6 - 0.1 * Math.hypot(x - eye.x, z - eye.z));
    const track = clearOf(ROOFS, path({ stand: STAND, ground: hill }));
    const rest = restOn(track, 1.6)!;
    for (const step of [-0.001, 0.001])
      expect(descentPose(track, rest + step, 1.6).position.distanceTo(eye)).toBeLessThan(1.2);
    let before = descentPose(track, rest - 0.04, 1.6).position;
    for (let s = rest - 0.0395; s < rest + 0.04; s += 0.0005) {
      const { position } = descentPose(track, s, 1.6);
      expect(position.y).toBeGreaterThan(hill(position.x, position.z) + 0.5);
      expect(Math.abs(position.y - before.y)).toBeLessThan(0.35);
      before = position;
    }
  });
});
