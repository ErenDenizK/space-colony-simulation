import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { closerPose } from '../../src/view/closer.ts';
import { Surroundings } from '../../src/view/company.ts';
import { descentPose, type DescentPath } from '../../src/view/descent.ts';
import { createLook } from '../../src/view/look.ts';
import type { EyePose } from '../../src/view/stage.ts';
import { drawnTogether, nearOrbit, nearRadius } from '../../src/view/system.ts';

const PLANETS: Planet[] = [
  ...PRESETS,
  ...Array.from({ length: 40 }, (_, i) => generatePlanet(i + 1)),
];
const ASPECTS = [1.6, 1.15, 0.8, 390 / 844];

function around(planet: Planet, orbitAu = planet.parameters.orbitAu): Surroundings {
  const moved = { ...planet, parameters: { ...planet.parameters, orbitAu } };
  const facts = derivePlanet(moved.parameters);
  const one = new Surroundings(moved, facts, createLook(moved, facts));
  one.setMoment(0, 0.72);
  return one;
}

/** The eye at a place of the way, in radii of the world from its center. */
function eyeAt(one: Surroundings, way: number, aspect: number): EyePose {
  one.way = way;
  const { radius } = one.closerWay(new Vector3());
  const down: DescentPath = {
    window: new Vector3(4, 2, 30),
    heading: 0.4,
    orbitHeading: -1.6,
    radius,
    airTop: 7_000,
    floating: false,
    ground: () => 0,
    ...(one.rise ? { rise: one.rise } : {}),
  };
  return closerPose(
    one.closerWay(new Vector3(0, -radius, 0)),
    descentPose(down, 0, aspect),
    way,
    aspect,
  );
}

/** Where a point is on the screen, whose edges are at -1 and 1. Null behind the eye. */
function onScreen(eye: EyePose, point: Vector3, aspect: number): [number, number] | null {
  const ahead = eye.target.clone().sub(eye.position).normalize();
  const right = ahead.clone().cross(eye.up).normalize();
  const up = right.clone().cross(ahead);
  const to = point.clone().sub(eye.position);
  const high = Math.tan((eye.fieldOfView * Math.PI) / 360);
  const deep = to.dot(ahead);
  if (deep <= 0) return null;
  return [
    to.dot(right) / deep / high / aspect - eye.shift[0] * 2,
    to.dot(up) / deep / high - eye.shift[1] * 2,
  ];
}

describe('a system that is drawn together', () => {
  it('is the true one where the way begins', () => {
    for (const planet of PLANETS) {
      const { system } = around(planet);
      const { star, giant } = drawnTogether(system, 0);
      if (star) expect(star.distance).toBeCloseTo(system.star!.distance, 5);
      if (giant) expect(giant.distance / system.giant!.distance).toBeCloseTo(1, 9);
      expect(nearRadius(0.7, 0)).toBeCloseTo(0.7, 9);
    }
  });

  it('keeps the order of all orbits, and no planet inside of its star', () => {
    for (const planet of PLANETS) {
      const { system } = around(planet);
      if (!system.star) continue;
      const closer = drawnTogether(system, 1);
      const orbits = [...system.neighbors.map(({ orbit }) => orbit), system.star.distance].sort(
        (a, b) => a - b,
      );
      const near = orbits.map((orbit) => nearOrbit(system, closer, orbit));
      expect([...near].sort((a, b) => a - b)).toEqual(near);
      expect(near[0]).toBeGreaterThan(closer.star!.radius);
    }
  });

  it('has a star that is farther, and looks smaller, on a wider orbit', () => {
    for (const planet of PLANETS) {
      const [near, far] = [1, 1.5].map(
        (more) => drawnTogether(around(planet, planet.parameters.orbitAu * more).system, 1).star,
      );
      if (!near || !far) continue;
      expect(far.distance).toBeGreaterThan(near.distance);
      expect(far.radius / far.distance).toBeLessThanOrEqual(near.radius / near.distance);
    }
  });
});

describe('the way to the picture of the whole system', () => {
  it('ends with the world and its star in the picture, on every screen', () => {
    for (const planet of PLANETS)
      for (const aspect of ASPECTS) {
        const one = around(planet);
        const eye = eyeAt(one, 1, aspect);
        const { center, radius, star } = one.closerWay(
          new Vector3(0, -one.closerWay(new Vector3()).radius, 0),
        );
        for (const at of [new Vector3(), star]) {
          if (!at) continue;
          const seen = onScreen(eye, at.clone().multiplyScalar(radius).add(center), aspect);
          expect(seen, `${planet.name}, ${aspect.toFixed(2)}`).not.toBeNull();
          expect(Math.abs(seen![0]), `${planet.name}, ${aspect.toFixed(2)}`).toBeLessThan(1);
          expect(Math.abs(seen![1]), `${planet.name}, ${aspect.toFixed(2)}`).toBeLessThan(1);
        }
      }
  });

  for (const stayed of [0, 3, 8, 30])
    it(`is one move, and never goes into anything, also after ${stayed} seconds there`, () => {
      for (const planet of PLANETS) {
        const one = around(planet);
        one.way = 1;
        for (let i = 0; i < stayed * 10; i += 1)
          one.advance(0.1, { wait: false, follow: true, calm: false });
        let before: EyePose | null = null;
        for (let way = 0; way <= 1; way += 0.005) {
          const eye = eyeAt(one, way, 1.6);
          const { radius } = one.closerWay(new Vector3());
          const from = eye.position
            .clone()
            .add(new Vector3(0, radius, 0))
            .divideScalar(radius);
          expect(from.length(), planet.name).toBeGreaterThan(1.1);
          for (const body of one.company(new Vector3(0, 1, 0)).bodies) {
            const away = body.position.clone().divideScalar(radius).distanceTo(from);
            expect(away, `${planet.name}, ${body.kind}`).toBeGreaterThan(
              (body.radius / radius) * 1.05,
            );
          }
          if (before) {
            const look = (one_: EyePose): Vector3 =>
              one_.target.clone().sub(one_.position).normalize();
            // Nowhere faster than two degrees in a two-hundredth of the way, which takes 45 ms.
            expect(
              look(eye).angleTo(look(before)),
              `${planet.name} at ${way.toFixed(3)}`,
            ).toBeLessThan(0.05);
            const step =
              eye.position.distanceTo(before.position) /
              eye.position.distanceTo(new Vector3(0, -radius, 0));
            expect(step, `${planet.name} at ${way.toFixed(3)}`).toBeLessThan(0.06);
          }
          before = eye;
        }
      }
    });

  it('lets the world turn under an eye that stays, and brings its hour back', () => {
    const one = around(PRESETS.find(({ id }) => id === 'mars')!);
    one.way = 1;
    const hour = one.hour;
    for (let i = 0; i < 20; i += 1) one.advance(0.1, { wait: false, follow: true, calm: false });
    expect(one.hour).not.toBeCloseTo(hour, 2);
    one.way = 0;
    expect(one.hour).toBeCloseTo(0.72, 9);
    one.way = 1;
    const still = one.hour;
    one.advance(1, { wait: false, follow: true, calm: true });
    expect(one.hour).toBe(still);
  });
});

describe('a hand that turns the system', () => {
  it('keeps the world where it is on the screen, from every side, and never tips the picture', () => {
    for (const planet of PLANETS)
      for (const aspect of ASPECTS) {
        const one = around(planet);
        const center = new Vector3(0, -one.closerWay(new Vector3()).radius, 0);
        const still = onScreen(eyeAt(one, 1, aspect), center, aspect)!;
        let before: EyePose | null = null;
        for (let degrees = -180; degrees <= 180; degrees += 3) {
          Object.assign(one.turned, { round: degrees * (Math.PI / 180), over: degrees / 120 });
          const eye = eyeAt(one, 1, aspect);
          const seen = onScreen(eye, center, aspect)!;
          expect(Math.hypot(seen[0] - still[0], seen[1] - still[1]), planet.name).toBeLessThan(
            1e-6,
          );
          if (before) expect(eye.up.angleTo(before.up), planet.name).toBeLessThan(0.12);
          before = eye;
        }
      }
  });
});

describe('a planet whose orbit a hand has moved', () => {
  it('has a place for every neighbor wherever it is pulled, and nothing inside of it', () => {
    for (const planet of PLANETS) {
      if (!around(planet).system.star) continue;
      const first = planet.parameters.orbitAu;
      const stops = [
        ...[0.4, 0.97, 1.03, 2.5].map((more) => first * more),
        ...(planet.companions ?? []).map(({ orbitAu }) => orbitAu * 1.01),
        first,
      ];
      let before = around(planet);
      before.way = 1;
      for (const orbitAu of stops) {
        const after = around(planet, orbitAu);
        after.goOnFrom(before);
        const { bodies, causes } = after.company(new Vector3(0, 1, 0));
        const [own, ...others] = causes!.balls;
        for (const [at, radius] of others) {
          expect(Number.isFinite(at.length()), `${planet.name} at ${orbitAu}`).toBe(true);
          expect(at.length(), `${planet.name} at ${orbitAu}`).toBeGreaterThan(own![1] + radius);
        }
        for (const { position } of bodies) expect(Number.isFinite(position.length())).toBe(true);
        before = after;
      }
      // Back where it was, everything stands where it would have stood all the time.
      const fresh = around(planet);
      fresh.way = 1;
      expect(before.chart().marks.length).toBe(fresh.chart().marks.length);
    }
  });

  it('shows a town in its afternoon when the eye arrives, whichever way the world spins', () => {
    for (const id of ['mars', 'venus', 'undine']) {
      const one = around(PRESETS.find((planet) => planet.id === id)!);
      one.way = 1;
      expect(one.hour % 1, id).toBeGreaterThan(0.55);
      expect(one.hour % 1, id).toBeLessThan(0.75);
    }
  });

  it('goes on with the same hour and the same neighbors, and the eye follows slowly', () => {
    const planet = PRESETS.find(({ id }) => id === 'mars')!;
    const before = around(planet);
    before.way = 1;
    before.advance(0.5, { wait: false, follow: true, calm: false });
    const after = around(planet, 1.1);
    after.goOnFrom(before);
    expect(after.hour).toBe(before.hour);
    const moved = after.closerWay(new Vector3()).moved;
    expect(moved).toBeLessThan(0);
    after.advance(0.5, { wait: false, follow: true, calm: false });
    const later = after.closerWay(new Vector3()).moved;
    expect(later).toBeGreaterThan(moved);
    expect(later).toBeLessThan(0);
  });

  it('takes nothing over from another planet', () => {
    const [one, other] = ['mars', 'undine'].map((id) => around(PRESETS.find((p) => p.id === id)!));
    one!.way = 1;
    one!.advance(2, { wait: false, follow: true, calm: false });
    other!.goOnFrom(one!);
    expect(other!.closerWay(new Vector3()).moved).toBe(0);
  });
});
