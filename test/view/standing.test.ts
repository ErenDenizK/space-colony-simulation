import { Matrix4, Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { EYE_METERS } from '../../src/core/land/outlook.ts';
import { lookedAround, standingPose } from '../../src/view/standing.ts';
import type { EyePose } from '../../src/view/stage.ts';

const orbit: EyePose = {
  position: new Vector3(40_000, 110_000, 60_000),
  target: new Vector3(),
  up: new Vector3(0, 0, -1),
  fieldOfView: 36,
  shift: [0.11, 0.12],
  clearance: 20_000,
  focus: 130_000,
  height: 1,
};
const gaze = { heading: 90, down: 5 };
/** Hills of up to 500 m on all sides, and none at the place itself. */
const hills = (x: number, z: number): number =>
  Math.min(500, 0.5 * Math.hypot(x, z)) * (0.5 + 0.5 * Math.sin(x / 300));
const at = (share: number): EyePose => standingPose(orbit, gaze, share, 1.6, hills);
const look = ({ position, target }: EyePose): Vector3 => target.clone().sub(position).normalize();

it('begins where the eye in orbit is', () => {
  const pose = at(0);
  expect(pose.position.distanceTo(orbit.position)).toBeLessThan(1);
  expect(look(pose).dot(look(orbit))).toBeGreaterThan(0.99999);
  expect([pose.fieldOfView, pose.height, ...pose.shift]).toEqual([36, 1, 0.11, 0.12]);
});

it('ends at the height of a person who looks where the place is best', () => {
  const pose = at(1);
  expect(pose.position.x).toBeCloseTo(0, 1);
  expect(pose.position.y).toBeCloseTo(EYE_METERS, 1);
  const ahead = look(pose);
  // East is +x, and 5 degrees below the horizon is a little down.
  expect(ahead.x).toBeCloseTo(Math.cos((5 * Math.PI) / 180), 5);
  expect(ahead.y).toBeCloseTo(-Math.sin((5 * Math.PI) / 180), 5);
  expect(pose.up.y).toBeGreaterThan(0.99);
});

it('falls without a leap, never rises, and never goes through a hill', () => {
  let last = at(0);
  for (let share = 0.002; share <= 1; share += 0.002) {
    const pose = at(share);
    const { x, y, z } = pose.position;
    expect(y).toBeGreaterThanOrEqual(hills(x, z) + EYE_METERS - 1e-6);
    expect(pose.position.distanceTo(last.position)).toBeLessThan(0.05 * last.position.length() + 2);
    const turned = (Math.acos(Math.min(1, look(pose).dot(look(last)))) * 180) / Math.PI;
    expect(turned).toBeLessThan(1.5);
    last = pose;
  }
});

it('turns a head all around, and not over its own back', () => {
  expect(lookedAround({ heading: 350, down: 0 }, 20, 0).heading).toBe(10);
  expect(lookedAround({ heading: 10, down: 0 }, -20, 0).heading).toBe(350);
  expect(lookedAround({ heading: 0, down: 0 }, 0, 500).down).toBe(60);
});

it('never whirls, from whatever side it comes and wherever it looks in the end', () => {
  const turnOf = ({ position, target, up }: EyePose): Quaternion =>
    new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(position, target, up));
  let fastest = 0;
  for (let side = 0; side < 360; side += 45)
    for (let heading = 0; heading < 360; heading += 30) {
      const around = new Vector3(0, 1, 0);
      const from = orbit.position.clone().applyAxisAngle(around, (side * Math.PI) / 180);
      const aside = new Vector3().crossVectors(from, around);
      const up = new Vector3().crossVectors(aside, from).normalize();
      const begins = { ...orbit, position: from, up };
      // As many steps as pictures in 15 seconds.
      let last = turnOf(begins);
      for (let i = 1; i <= 900; i += 1) {
        const now = turnOf(standingPose(begins, { heading, down: 5 }, i / 900, 1.6, () => 0));
        fastest = Math.max(fastest, (now.angleTo(last) * 180 * 60) / Math.PI);
        last = now;
      }
    }
  // In degrees for each second. It was up to 1800 with an up that took the short way.
  expect(fastest).toBeLessThan(70);
});
