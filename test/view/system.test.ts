import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { descentPose } from '../../src/view/descent.ts';
import { outwardPose, outwardSeconds } from '../../src/view/outward.ts';
import { createLook } from '../../src/view/look.ts';
import { drawnRadius } from '../../src/view/bodies.ts';
import { Surroundings } from '../../src/view/company.ts';
import { trueDirection } from '../../src/view/sky.ts';
import {
  anglesOn,
  createSystem,
  flownBy,
  glide,
  onOrbit,
  phaseLight,
  planeOf,
  shortWay,
  visibleShare,
  type Bearings,
  type SystemInputs,
} from '../../src/view/system.ts';

const DEGREES = Math.PI / 180;

const MARS: SystemInputs = {
  radiusKilometers: 3390,
  starMassSolar: 1,
  starRadiusSolar: 1,
  orbitAu: 1.524,
  tiltDegrees: 25.2,
  homeOrbitAu: 1,
  neighbors: [],
  giant: null,
};
const NOON: Bearings = { toStar: new Vector3(0, 1, 0), plane: new Vector3(0, 0, -1) };

function around(id: string): Surroundings {
  const planet = findPreset(id);
  const facts = derivePlanet(planet.parameters);
  return new Surroundings(planet, facts, createLook(planet, facts));
}

describe('ships between home and the settled world', () => {
  for (const [name, inputs] of Object.entries({
    'from the inside out': MARS,
    'from the outside in': { ...MARS, orbitAu: 0.7233 },
    'over a long way': { ...MARS, orbitAu: 9.58 },
  }))
    for (const window of [1, 2, 20])
      it(`start at home and end at the world, ${name}, window ${window}`, () => {
        const system = createSystem(inputs, 0.7);
        const home = system.home!;
        for (const late of [0, 0.03 * home.windowDays]) {
          const landing = window * home.windowDays + late;
          const start = landing - home.flightDays;
          // The place on the way does not depend on when somebody looks at it.
          const left = flownBy(system, NOON, landing, start + 1e-6).at(-1)!;
          const athome = onOrbit(system, NOON, home.orbit, anglesOn(system, start).home);
          const star = NOON.toStar.clone().multiplyScalar(system.star!.distance);
          expect(left.clone().sub(star).angleTo(athome.sub(star)) / DEGREES).toBeLessThan(0.01);
          const landed = flownBy(system, NOON, landing, landing).at(-1)!;
          expect(landed.length()).toBeLessThan(system.star!.distance * 1e-4);
        }
      });

  it('are nowhere before they leave and after they land', () => {
    const system = createSystem(MARS, 0.7);
    const { windowDays, flightDays } = system.home!;
    expect(windowDays / 365.25).toBeCloseTo(2.135, 2);
    expect(flightDays).toBeCloseTo(259, 0);
    expect(flownBy(system, NOON, windowDays, windowDays - flightDays - 1)).toHaveLength(0);
    expect(flownBy(system, NOON, windowDays, windowDays + 1)).toHaveLength(0);
    // A ship that somebody has ordered at a time when the planets stand wrong cannot be drawn.
    expect(flownBy(system, NOON, windowDays * 1.5, windowDays * 1.5 - 10)).toHaveLength(0);
  });
});

describe('the sky of TRAPPIST-1e', () => {
  const planet = findPreset('trappist-1e');
  const { system } = around('trappist-1e');
  const inputs = planet.companions!;
  /** From the specification: days between closest passes, and the width then, in degrees. */
  const EXPECTED: [string, number, number][] = [
    ['TRAPPIST-1b', 2.0, 0.31],
    ['TRAPPIST-1c', 4.0, 0.4],
    ['TRAPPIST-1d', 12.0, 0.55],
    ['TRAPPIST-1f', 18.1, 0.55],
    ['TRAPPIST-1g', 12.1, 0.31],
    ['TRAPPIST-1h', 9.0, 0.11],
  ];
  it.each(EXPECTED)('has %s closest every %f days, %f degrees wide', (name, days, width) => {
    const one = system.neighbors[inputs.findIndex((other) => other.name === name)]!;
    expect(Math.abs((Math.PI * 2) / one.aheadPerDay / days)).toBeGreaterThan(0.97);
    expect(Math.abs((Math.PI * 2) / one.aheadPerDay / days)).toBeLessThan(1.03);
    // Walk through two passes and take the closest place that is met.
    let nearest = Infinity;
    for (let day = 0; day < days * 2; day += 0.004)
      nearest = Math.min(
        nearest,
        onOrbit(system, NOON, one.orbit, one.ahead + one.aheadPerDay * day).length(),
      );
    expect((2 * Math.asin(one.radius / nearest)) / DEGREES).toBeCloseTo(width, 1.8);
  });
});

describe('a giant in the sky', () => {
  it('never moves, hides the star once a day, and is full half a day later', () => {
    const one = around('maren');
    const planet = findPreset('maren');
    const facts = derivePlanet(planet.parameters);
    const middle = 0.5 + planet.parameters.siteTurnDegrees / 360;
    const at = (clock: number) => {
      one.setMoment(0, clock);
      return one.company(trueDirection(planet.parameters, facts, clock));
    };
    expect(at(middle).starShare).toBe(0);
    expect(at(middle).giant!.light).toBeLessThan(1e-6);
    // The film of many days goes without, so that no night flashes up in it.
    one.hasEclipses = false;
    expect(at(middle).starShare).toBe(1);
    one.hasEclipses = true;
    const full = at(middle + 0.5);
    expect(full.starShare).toBe(1);
    const place = (clock: number) =>
      at(clock).bodies.find(({ kind }) => kind === 'giant')!.position;
    expect(place(0.1).distanceTo(place(0.8))).toBe(0);
    for (const clock of [0.4, 0.6, 0.9, 1.05])
      expect(at(clock).giant!.light).toBeLessThan(full.giant!.light);
    // The light goes and comes back evenly, without a jump between two steps of the slider.
    let before = 1;
    let hidden = 0;
    for (let i = 0; i < 6000; i += 1) {
      const share = at(i / 6000).starShare;
      expect(Math.abs(share - before)).toBeLessThan(0.07);
      if (share === 0) hidden += 1;
      before = share;
    }
    expect((hidden / 6000) * facts.giant!.dayHours).toBeGreaterThan(
      facts.giant!.eclipseHours - 0.5,
    );
    expect((hidden / 6000) * facts.giant!.dayHours).toBeLessThan(facts.giant!.eclipseHours);
  });

  it('leaves every other world its light', () => {
    for (const id of ['mars', 'venus', 'starless'])
      for (const clock of [0.1, 0.5, 0.8]) {
        const one = around(id);
        one.setMoment(100, clock);
        const { starShare, giant } = one.company(new Vector3(0, 1, 0));
        expect(starShare).toBeCloseTo(1, 6);
        expect(giant).toBeNull();
      }
  });
});

describe('places in the system', () => {
  it('lie in one plane, which is square to the star', () => {
    for (const locked of [false, true])
      for (const latitude of [0.05, 0.4, 1.2]) {
        const system = createSystem(MARS, latitude);
        const toStar = locked
          ? new Vector3(0, Math.sin(latitude), -Math.cos(latitude))
          : new Vector3(-0.6, 0.8 * Math.cos(latitude), 0.8 * Math.sin(latitude));
        const plane = planeOf(system, toStar, locked);
        expect(plane.length()).toBeCloseTo(1, 9);
        expect(plane.dot(toStar)).toBeCloseTo(0, 9);
        if (locked && Math.cos(latitude) > 0.5) expect(plane.y).toBeCloseTo(0.5, 9);
      }
  });

  it('move a little when a value changes a little', () => {
    const place = (homeOrbitAu: number, orbitAu: number, day: number): Vector3 => {
      const system = createSystem({ ...MARS, homeOrbitAu, orbitAu }, 0.7);
      return onOrbit(system, NOON, system.home!.orbit, anglesOn(system, day).home).divideScalar(
        system.star!.distance,
      );
    };
    for (let i = 0; i < 100; i += 1) {
      const home = 0.5 + (i / 100) * 0.9;
      const step = 0.9 / 100;
      expect(place(home, 1.524, 0).distanceTo(place(home + step, 1.524, 0))).toBeLessThan(0.08);
    }
  });

  it('are found the short way around', () => {
    expect(shortWay(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(-0.2, 9);
    const system = createSystem(MARS, 0.7);
    const [a, b] = [anglesOn(system, 0), anglesOn(system, 30_000)];
    const half = glide(a, b, 0.5);
    expect(Math.abs(shortWay(a.own, half.own))).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
    expect(glide(a, b, 1)).toEqual(b);
  });
});

describe('bodies', () => {
  it('cover a star by the area that both share', () => {
    expect(visibleShare(3, 1, 1)).toBe(1);
    expect(visibleShare(0.5, 1, 4)).toBe(0);
    expect(visibleShare(0, 1, 0.5)).toBeCloseTo(0.75, 9);
    // Two equal discs, one radius apart, share this much (known solution).
    expect(visibleShare(1, 1, 1)).toBeCloseTo(
      1 - (2 * Math.PI) / 3 / Math.PI + Math.sqrt(3) / 2 / Math.PI,
      9,
    );
  });

  it('wax and wane', () => {
    expect(phaseLight(0)).toBeCloseTo(1, 9);
    expect(phaseLight(Math.PI / 2)).toBeCloseTo(1 / Math.PI, 9);
    expect(phaseLight(Math.PI)).toBeCloseTo(0, 9);
  });

  it('turn from a disc into a point without a border between the two', () => {
    expect(drawnRadius(0, 1.2)).toBeCloseTo(1.2, 9);
    expect(drawnRadius(40, 1.2)).toBeCloseTo(40, 3);
    for (let r = 0; r < 6; r += 0.01)
      expect(drawnRadius(r + 0.01, 1.2) - drawnRadius(r, 1.2)).toBeLessThan(0.0121);
  });
});

describe('the way out from every world', () => {
  const worlds = [
    ...['mars', 'venus', 'trappist-1e', 'starless', 'maren'].map(findPreset),
    ...Array.from({ length: 50 }, (_, i) => generatePlanet(i + 1)),
  ];
  it.each(worlds.map((planet) => [planet.name, planet] as const))(
    'keeps %s in sight',
    (_, planet) => {
      const facts = derivePlanet(planet.parameters);
      const look = createLook(planet, facts);
      const one = new Surroundings(planet, facts, look);
      const { radius } = look;
      const worst = { aside: 0, pace: 0, behind: 0 };
      for (const aspect of [1.6, 0.46])
        for (const clock of [0.3, 0.78]) {
          one.setMoment(0, clock);
          const way = one.outward(new Vector3(0, -radius - look.floatHeight, 0));
          const start = descentPose(
            {
              window: new Vector3(4, 2, 30),
              heading: 0.4,
              orbitHeading: -1.6,
              radius,
              airTop: look.airTop,
              floating: look.cloudWorld,
              ground: () => 0,
              ...(one.rise ? { rise: one.rise } : {}),
            },
            0,
            aspect,
          );
          let before = start;
          const seconds = outwardSeconds(way, start, aspect);
          for (let i = 1; i <= 400; i += 1) {
            const eye = outwardPose(way, start, i / 400, aspect);
            const to = way.center.clone().sub(eye.position);
            const away = to.length();
            const moved = eye.position.distanceTo(before.position) / away;
            worst.pace = Math.max(worst.pace, (moved * 400) / seconds);
            before = eye;
            // While the world is large, its edge in the picture is enough.
            if (away < 6 * radius) continue;
            const ahead = eye.target.clone().sub(eye.position).normalize();
            const right = ahead.clone().cross(eye.up).normalize();
            const high = Math.tan((eye.fieldOfView * Math.PI) / 360) * to.dot(ahead);
            if (high <= 0) worst.behind += 1;
            worst.aside = Math.max(
              worst.aside,
              Math.abs(to.dot(right) / high / aspect - eye.shift[0] * 2),
              Math.abs(to.dot(right.cross(ahead)) / high - eye.shift[1] * 2),
            );
          }
        }
      expect(worst.behind).toBe(0);
      expect(worst.aside).toBeLessThan(0.97);
      // Distances per second. A wide system may take longer, but it may not rush by.
      expect(worst.pace).toBeLessThan(1.6);
    },
  );
});
