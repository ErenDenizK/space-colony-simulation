import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { ShownBody } from '../../src/view/bodies.ts';
import { bandOver, dayInSight, heldWay, nightLamp, type NightAir } from '../../src/view/night.ts';
import { GALAXY_FRAGMENT } from '../../src/view/shaders/passes.ts';

const RADIUS = 40_000;
const degrees = (angle: number): number => (angle * Math.PI) / 180;

/** What an eye sees of the day so many meters above the ground, where the star stands so high. */
function above(height: number, star: number, look = -90, half = 20): number {
  return dayInSight(
    {
      position: new Vector3(0, RADIUS + height, 0),
      // Toward the star, and so many degrees up from level.
      toward: new Vector3(Math.cos(degrees(look)), Math.sin(degrees(look)), 0),
      up: new Vector3(-Math.sin(degrees(look)), Math.cos(degrees(look)), 0),
      half: { wide: 1.6 * Math.tan(degrees(half)), high: Math.tan(degrees(half)) },
    },
    new Vector3(Math.cos(degrees(star)), Math.sin(degrees(star)), 0),
    RADIUS,
  );
}

/** Angle between level and the horizon, in degrees, which is also how far the ground in sight reaches. */
const dip = (height: number): number => (Math.acos(RADIUS / (RADIUS + height)) * 180) / Math.PI;

describe('the day that an eye above a planet has in sight', () => {
  it('is all of it wherever the star is up, and wherever the eye looks', () => {
    for (const height of [0, 2, 900, 30_000, 400_000])
      for (const star of [6, 20, 60, 90])
        for (const look of [-90, -20, 10, 90, 170, 200]) expect(above(height, star, look)).toBe(1);
  });

  it('is none of it in the middle of the night, up to where the lit side comes around', () => {
    for (const height of [2, 900, 4_000, 30_000])
      for (const look of [-90, -45, 0, 90, 180]) expect(above(height, -85, look)).toBe(0);
    expect(above(2_000_000, -60)).toBe(1);
  });

  it('is half of it where the edge of the night lies on the horizon', () => {
    for (const height of [100, 4_000, 30_000]) {
      const horizon = dip(height);
      const toward = -horizon;
      expect(above(height, -horizon, toward)).toBeCloseTo(0.5, 1);
      expect(above(height, -horizon - 9, toward)).toBe(0);
      expect(above(height, -horizon + 6, toward)).toBeGreaterThan(0.99);
    }
  });

  it('is nothing for an eye that looks down on the night, though the day lies on its horizon', () => {
    // Seven kilometers up, 19 degrees behind the edge of the night, as in a view by lot.
    expect(dip(6600)).toBeGreaterThan(30);
    expect(above(6600, -19, -79)).toBeLessThan(0.05);
    expect(above(6600, -19, -30)).toBe(1);
    // It looks the other way.
    expect(above(6600, -19, -150)).toBe(0);
  });

  it('counts lit land from where it stands in the picture, and not beside it', () => {
    // The eye looks along the edge of the day, which lies to one side of its picture.
    const [from, height] = [new Vector3(0, 1, 0), 6600];
    const star = new Vector3(0, Math.sin(degrees(-19)), Math.cos(degrees(-19)));
    const turned = (aside: number): number => {
      const toward = new Vector3(0, -Math.sin(degrees(40)), Math.cos(degrees(40)));
      toward.applyAxisAngle(from, degrees(aside));
      const right = new Vector3().crossVectors(toward, from).normalize();
      const up = new Vector3().crossVectors(right, toward);
      const position = from.clone().multiplyScalar(RADIUS + height);
      return dayInSight({ position, toward, up, half: { wide: 0.6, high: 0.4 } }, star, RADIUS);
    };
    expect(turned(0)).toBe(1);
    expect(turned(20)).toBe(1);
    expect(turned(100)).toBe(0);
    expect(turned(-60)).toBeCloseTo(turned(60), 9);
    expect(turned(60)).toBeLessThan(1);
  });

  it('changes without a step while the eye turns, flies, or waits for the morning', () => {
    const never = (values: Iterable<number>, most: number): void => {
      let last: number | null = null;
      let least = 1;
      let all = 0;
      for (const now of values) {
        if (last !== null) expect(Math.abs(now - last)).toBeLessThan(most);
        [last, least, all] = [now, Math.min(least, now), Math.max(all, now)];
      }
      expect([least, all]).toEqual([0, 1]);
    };
    const walk = function* (from: number, to: number, see: (at: number) => number) {
      for (let i = 0; i <= 3000; i += 1) yield see(from + ((to - from) * i) / 3000);
    };
    for (const height of [3_000, 30_000]) {
      never(
        walk(-90, 90, (star) => above(height, star, -60)),
        0.03,
      );
      never(
        walk(-180, 180, (look) => above(height, 6 - dip(height), look)),
        0.03,
      );
    }
    never(
      walk(1, 14, (power) => above(Math.exp(power), -50, -70)),
      0.03,
    );
  });

  it('is nothing on a world without a star, and a number even below the ground', () => {
    const at = {
      toward: new Vector3(0, -1, 0),
      up: new Vector3(1, 0, 0),
      half: { wide: 0.6, high: 0.4 },
    };
    expect(dayInSight({ ...at, position: new Vector3(0, RADIUS * 3, 0) }, null, RADIUS)).toBe(0);
    const deep = { ...at, position: new Vector3(0, RADIUS - 50, 0) };
    expect(dayInSight(deep, new Vector3(0, 1, 0), RADIUS)).toBe(1);
    expect(dayInSight(deep, new Vector3(0, -1, 0), RADIUS)).toBe(0);
  });
});

const UP = new Vector3(0, 1, 0);
const TURN = new Matrix4();
const CLEAR: NightAir = { straight: () => 1, glows: 0 };
/** Below the horizon, far away. */
const STAR = new Vector3(-0.3, -0.9, 0.2).multiplyScalar(RADIUS * 20_000);

/** A body so high over the horizon, in degrees, with half its width in the sky as a sine. */
function bodyAt(height: number, wide: number, kind: ShownBody['kind'] = 'giant'): ShownBody {
  const distance = RADIUS * 60;
  const way = new Vector3(Math.cos(degrees(height)), Math.sin(degrees(height)), 0);
  return {
    kind,
    position: way.multiplyScalar(distance).addScaledVector(UP, RADIUS),
    radius: wide * distance,
    bright: [0.6, 0.5, 0.4],
    dark: [0.3, 0.3, 0.3],
    light: 0.5,
    pole: UP,
    turn: 0,
    rings: 0,
  };
}

const lampWith = (bodies: ShownBody[], air = CLEAR, turn = TURN) =>
  nightLamp({ bodies, star: STAR, turn }, UP, RADIUS, air);

describe('what throws the shadows of a night', () => {
  it('is a giant for its moon, as wide as it stands in the sky', () => {
    const lamp = lampWith([bodyAt(20, 0.1), bodyAt(50, 0.0001, 'planet')]);
    expect(lamp.to.y).toBeCloseTo(Math.sin(degrees(20)), 3);
    expect(lamp.wide).toBeCloseTo(0.1, 6);
    // Its light is tens of thousands of times that of the stars, so nearly all comes from there.
    expect(lamp.beam).toBeGreaterThan(5 * lamp.dome);
  });

  it('is the band of stars where nothing else is, and never something below the horizon', () => {
    const band = lampWith([]);
    expect(band.wide).toBeGreaterThan(0.3);
    expect(band.to.y).toBeGreaterThan(0);
    expect(band.to.distanceTo(bandOver(TURN, UP).toward.normalize())).toBeLessThan(1e-9);
    expect(lampWith([bodyAt(-1, 0.1)])).toEqual(band);
    // The star itself has set. It lights the others and is not one of them.
    expect(lampWith([bodyAt(40, 0.01, 'star')])).toEqual(band);
  });

  it('is the band that the sky shows', () => {
    const drawn = (name: string): Vector3 => {
      const [, numbers] = new RegExp(`${name} = vec3\\(([^)]*)\\)`).exec(GALAXY_FRAGMENT)!;
      return new Vector3(...numbers!.split(',').map(Number));
    };
    const { sum, toward } = bandOver(TURN, drawn('CORE'));
    expect(sum).toBeGreaterThan(0.8);
    expect(toward.normalize().dot(drawn('CORE'))).toBeGreaterThan(0.95);
    // Seen from its pole, all of it lies on the horizon, and no side is brighter than the core's.
    expect(bandOver(TURN, drawn('POLE')).sum).toBeLessThan(0.4);
  });

  it('shares out the light of level ground and adds none', () => {
    for (const height of [3, 8, 25, 60])
      for (const wide of [0.0002, 0.03, 0.15])
        for (const straight of [0, 0.4, 1]) {
          const { to, beam, dome } = lampWith([bodyAt(height, wide)], {
            straight: () => straight,
            glows: 1,
          });
          expect(beam * to.y + dome).toBeLessThanOrEqual(1 + 1e-9);
          expect(beam * Math.max(to.y, 0.35) + dome).toBeCloseTo(1, 9);
          // No shadow is black. Lit ground sends some light into each.
          expect(dome).toBeGreaterThan(0.1 * beam * to.y);
          if (straight === 0) expect(beam).toBe(0);
        }
  });

  it('never jumps from one lamp to another', () => {
    const giant = (height: number) => bodyAt(height, 3e-4);
    const seen = new Set<string>();
    let last: Vector3 | null = null;
    for (let height = -5; height < 60; height += 0.02) {
      const lamp = lampWith([giant(height)]);
      seen.add(lamp.wide > 0.3 ? 'band' : 'giant');
      const now = lamp.to.clone().multiplyScalar(lamp.beam);
      if (last) expect(now.distanceTo(last)).toBeLessThan(0.03);
      last = now;
    }
    expect([...seen]).toEqual(['band', 'giant']);
  });

  it('turns its shadows in steps, larger ones where they are softer', () => {
    const turned = (angle: number) => new Vector3(Math.sin(angle), Math.cos(angle), 0);
    expect(heldWay(UP, turned(0.003), 0.004)).toBe(UP);
    expect(heldWay(UP, turned(0.01), 0.004)).not.toBe(UP);
    expect(heldWay(UP, turned(0.01), 0.5)).toBe(UP);
    expect(heldWay(UP, turned(0.04), 0.5)).not.toBe(UP);
  });
});
