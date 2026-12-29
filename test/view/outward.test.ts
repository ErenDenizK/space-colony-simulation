import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { descentPose, riseOver, type DescentPath } from '../../src/view/descent.ts';
import { outwardPose, outwardSeconds, type OutwardPath } from '../../src/view/outward.ts';
import type { EyePose } from '../../src/view/stage.ts';
import { createSystem, planeOf, type SystemInputs } from '../../src/view/system.ts';

const STEPS = 3000;
const RADIUS = 38_000;
const ASPECTS = [16 / 10, 9 / 19, 390 / 340];

const GIANTS_MOON: SystemInputs = {
  radiusKilometers: 4326,
  starMassSolar: 0.82,
  starRadiusSolar: 0.8,
  orbitAu: 0.62,
  tiltDegrees: 4,
  homeOrbitAu: 0,
  neighbors: [],
  giant: { distanceKilometers: 760_000, radiusKilometers: 73_900, turnDegrees: -75 },
};
const MARS: SystemInputs = {
  ...GIANTS_MOON,
  radiusKilometers: 3390,
  starMassSolar: 1,
  starRadiusSolar: 1,
  orbitAu: 1.524,
  tiltDegrees: 25.2,
  homeOrbitAu: 1,
  giant: null,
};

interface Case {
  inputs: SystemInputs;
  latitude: number;
  clock: number;
  locked?: boolean;
  spun?: number;
}
const CASES: Record<string, Case> = {
  Mars: { inputs: MARS, latitude: 40, clock: 0.78 },
  'Mars by day, half a year later': { inputs: MARS, latitude: 40, clock: 0.6, spun: 2.9 },
  'a world with a wide orbit and a giant far away': {
    inputs: {
      ...MARS,
      radiusKilometers: 2575,
      orbitAu: 9.58,
      tiltDegrees: 26.7,
      giant: { distanceKilometers: 1_221_870, radiusKilometers: 58_232, turnDegrees: 70 },
    },
    latitude: 20,
    clock: 0.6,
  },
  'a world that never turns': {
    inputs: {
      ...MARS,
      orbitAu: 0.02925,
      homeOrbitAu: 0,
      starMassSolar: 0.09,
      radiusKilometers: 5860,
    },
    latitude: 12,
    clock: 0.8,
    locked: true,
  },
  'no star at all': {
    inputs: { ...MARS, starRadiusSolar: 0, homeOrbitAu: 0 },
    latitude: 30,
    clock: 0.8,
  },
};
for (const turnDegrees of [-120, -75, 0, 40, 120])
  CASES[`a moon with its giant at ${turnDegrees} degrees`] = {
    inputs: { ...GIANTS_MOON, giant: { ...GIANTS_MOON.giant!, turnDegrees } },
    latitude: 22,
    clock: 0.76,
  };

function ways({ inputs, latitude, clock, locked = false, spun = 0 }: Case): OutwardPath {
  const lat = (latitude * Math.PI) / 180;
  const system = createSystem(inputs, lat);
  const hour = (clock - 0.5) * Math.PI * 2;
  const toStar = locked
    ? new Vector3(0, Math.sin(lat), -Math.cos(lat))
    : new Vector3(-Math.sin(hour), Math.cos(lat) * Math.cos(hour), Math.sin(lat) * Math.cos(hour));
  const { star, giant, home } = system;
  return {
    center: new Vector3(0, -RADIUS - 120, 0),
    radius: RADIUS,
    star: star && toStar.clone().multiplyScalar(star.distance * RADIUS),
    giant: giant && giant.direction.clone().multiplyScalar(giant.distance * RADIUS),
    giantRadius: (giant?.radius ?? 0) * RADIUS,
    rising: giant !== null && riseOver(giant.direction, giant.radius / giant.distance) !== null,
    plane: planeOf(system, toStar, locked),
    reach: Math.max(star?.distance ?? 0, home?.orbit ?? 0) * RADIUS,
    spun,
  };
}

const DOWN: DescentPath = {
  window: new Vector3(4, 2, 30),
  heading: 0.4,
  orbitHeading: -1.6,
  radius: RADIUS,
  airTop: 7_000,
  floating: false,
  ground: () => 0,
};

/** The way down that belongs to a way out: a giant may decide where both begin. */
function downFrom({ giant, giantRadius }: OutwardPath): DescentPath {
  const rise = giant && riseOver(giant.clone().normalize(), giantRadius / giant.length());
  return rise ? { ...DOWN, rise } : DOWN;
}

/** Place of a point on the screen, where the edges are at -1 and 1, and how far ahead it is. */
function onScreen(eye: EyePose, point: Vector3, aspect: number): [number, number, number] {
  const ahead = eye.target.clone().sub(eye.position).normalize();
  const right = ahead.clone().cross(eye.up).normalize();
  const up = right.clone().cross(ahead);
  const to = point.clone().sub(eye.position);
  const high = Math.tan((eye.fieldOfView * Math.PI) / 360);
  const deep = to.dot(ahead);
  return [
    to.dot(right) / deep / high / aspect - eye.shift[0] * 2,
    to.dot(up) / deep / high - eye.shift[1] * 2,
    deep,
  ];
}

describe('the giant on the way out', () => {
  for (const aspect of [1.6, 390 / 340, 0.8, 390 / 844])
    it(`stays in the picture that began with it, ${aspect.toFixed(2)}`, () => {
      for (const turnDegrees of [-75, 75]) {
        const path = ways({
          ...CASES['a moon with its giant at -75 degrees']!,
          inputs: { ...GIANTS_MOON, giant: { ...GIANTS_MOON.giant!, turnDegrees } },
        });
        expect(path.rising).toBe(true);
        const start = descentPose(downFrom(path), 0, aspect);
        const giant = path.center.clone().add(path.giant!);
        let most = 0;

        for (let u = 0; u <= 0.6; u += 0.01) {
          const eye = outwardPose(path, start, u, aspect);
          const [x, y, deep] = onScreen(eye, giant, aspect);
          const half = path.giantRadius / deep / Math.tan((eye.fieldOfView * Math.PI) / 360);

          most = Math.max(most, Math.abs(x) + half / aspect, Math.abs(y) + half);
        }

        expect(most).toBeLessThan(1);
      }
    });
});

describe('the star on the way out', () => {
  for (const name of ['Mars', 'a world that never turns'])
    for (const aspect of [1.6, 390 / 340])
      it(`stays in the picture once the eye is behind the world: ${name}, ${aspect.toFixed(2)}`, () => {
        const path = ways(CASES[name]!);
        const start = descentPose(downFrom(path), 0, aspect);
        const star = path.center.clone().add(path.star!);
        let most = 0;
        for (let u = 0.36; u <= 1; u += 0.01) {
          const [x, y] = onScreen(outwardPose(path, start, u, aspect), star, aspect);
          most = Math.max(most, Math.abs(x), Math.abs(y));
        }
        expect(most).toBeLessThan(0.97);
        // The words stand along the lower edge.
        const [, low] = onScreen(outwardPose(path, start, 1, aspect), path.center, aspect);
        expect(low).toBeGreaterThan(-0.55);
      });
});

describe('the way out into the system', () => {
  for (const [name, one] of Object.entries(CASES))
    for (const aspect of ASPECTS)
      it(`has no jumps and keeps the world in sight: ${name}, ${aspect.toFixed(2)}`, () => {
        const path = ways(one);
        const start = descentPose(downFrom(path), 0, aspect);
        let before = outwardPose(path, start, 0, aspect);
        expect(before.position.distanceTo(start.position)).toBeLessThan(RADIUS * 1e-6);
        const looking = (eye: EyePose): Vector3 => eye.target.clone().sub(eye.position).normalize();
        expect(looking(before).distanceTo(looking(start))).toBeLessThan(1e-6);
        expect(before.fieldOfView).toBeCloseTo(start.fieldOfView, 6);
        expect(before.shift).toEqual(start.shift);
        let paceBefore: number | null = null;
        // The worst of all steps. Asking after every step would take minutes.
        const worst = { step: 0, pace: 0, turn: 0, roll: 0, aside: 0, behind: 0, giant: Infinity };
        for (let i = 1; i <= STEPS; i += 1) {
          const pose = outwardPose(path, start, i / STEPS, aspect);
          const away = pose.position.distanceTo(path.center);
          const moved = pose.position.distanceTo(before.position) / away;
          worst.step = Math.max(worst.step, moved);
          if (paceBefore !== null) worst.pace = Math.max(worst.pace, Math.abs(moved - paceBefore));
          paceBefore = moved;
          const look = pose.target.clone().sub(pose.position).normalize();
          const lookBefore = before.target.clone().sub(before.position).normalize();
          worst.turn = Math.max(worst.turn, look.distanceTo(lookBefore));
          worst.roll = Math.max(worst.roll, pose.up.distanceTo(before.up));
          const [x, y, deep] = onScreen(pose, path.center, aspect);
          if (deep <= 0) worst.behind += 1;
          // In orbit, the world may reach over the edge. Once it is small, it has to stay.
          if (away > 6 * RADIUS) worst.aside = Math.max(worst.aside, Math.abs(x), Math.abs(y));
          if (path.giant)
            worst.giant = Math.min(
              worst.giant,
              pose.position.distanceTo(path.center.clone().add(path.giant)),
            );
          before = pose;
        }
        // Past a giant, the eye goes half around the world, which stays in the middle meanwhile.
        const spinning = one.spun ? 0.0045 : path.star ? 0.004 : 0.0014;
        expect(worst.step).toBeLessThan(0.012);
        expect(worst.pace).toBeLessThan(0.0002);
        expect(worst.turn).toBeLessThan(spinning);
        expect(worst.roll).toBeLessThan(spinning);
        expect(worst.behind).toBe(0);
        expect(worst.aside).toBeLessThan(0.97);
        const giant = one.inputs.giant?.radiusKilometers ?? 0;
        expect(worst.giant).toBeGreaterThan(5 * (giant / one.inputs.radiusKilometers) * RADIUS);
        if (path.star) {
          const [x, y] = onScreen(before, path.center.clone().add(path.star), aspect);
          expect(Math.hypot(x, y)).toBeLessThan(0.01);
        }
        const seconds = outwardSeconds(path, start, aspect);
        expect(seconds).toBeGreaterThan(10);
        expect(seconds).toBeLessThan(30);
      });

  it('starts and stops at rest', () => {
    const path = ways(CASES['Mars']!);
    const start = descentPose(DOWN, 0, 1.6);
    const step = (a: number, b: number): number => {
      const [one, two] = [a, b].map((u) => outwardPose(path, start, u, 1.6).position);
      return one!.distanceTo(two!) / two!.distanceTo(path.center);
    };
    expect(step(0, 0.001)).toBeLessThan(0.0002);
    expect(step(1, 0.999)).toBeLessThan(0.0002);
  });
});
