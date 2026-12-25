import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { descentPose, type DescentPath } from '../../src/view/descent.ts';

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

const PATHS: Record<string, DescentPath> = {
  'flat ground': path({}),
  'hills in the way': path({
    ground: (x, z) => 60 * Math.sin(x / 310) * Math.cos(z / 270) + 9 * Math.sin(x / 41),
  }),
  'a floating settlement': path({ floating: true, ground: () => -900 }),
  'half a turn on the way down': path({ orbitHeading: 0.4 + Math.PI * 0.97 }),
  'a small planet': path({ radius: 26_000, airTop: 4_200 }),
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
});
