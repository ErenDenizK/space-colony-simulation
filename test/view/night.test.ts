import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import type { ShownBody } from '../../src/view/bodies.ts';
import {
  bandOver,
  dayInSight,
  heldWay,
  landShare,
  nightGain,
  nightLamp,
  type NightAir,
} from '../../src/view/night.ts';
import { createLook } from '../../src/view/look.ts';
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
    expect(band.wide).toBeGreaterThan(0.1);
    expect(band.to.y).toBeGreaterThan(0);
    expect(band.to.length()).toBeCloseTo(1, 9);
    // It comes from the side where the band is brightest, though no steeper than a plain needs.
    const { toward } = bandOver(TURN, UP);
    expect(band.to.y).toBeLessThanOrEqual(0.22 + 1e-9);
    const flat = (way: Vector3): Vector3 => way.clone().setY(0).normalize();
    expect(flat(band.to).distanceTo(flat(toward))).toBeLessThan(1e-9);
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

  it('lights a land from no side where the band stands straight above', () => {
    // Turns the sky until the middle of what is seen of the band stands in the zenith.
    const turn = new Matrix4();
    const lean = new Matrix4();
    for (let i = 0; i < 60; i += 1) {
      const toward = bandOver(turn, UP).toward.normalize();
      const axis = new Vector3().crossVectors(toward, UP).normalize();
      turn.premultiply(lean.makeRotationAxis(axis, 0.7 * toward.angleTo(UP)));
    }
    const beamAt = (angle: number): Vector3 => {
      const { to, beam } = lampWith([], CLEAR, lean.makeRotationZ(angle).multiply(turn));
      return to.clone().multiplyScalar(beam);
    };
    expect(beamAt(0).length()).toBeLessThan(0.01);
    expect(beamAt(0.3).length()).toBeGreaterThan(1);
    // Its side changes there, but only once no light comes from it.
    let last = beamAt(-0.3);
    for (let angle = -0.3; angle < 0.3; angle += 0.001) {
      const now = beamAt(angle);
      expect(now.distanceTo(last)).toBeLessThan(0.05);
      last = now;
    }
  });

  it('shares out the light of level ground and adds none', () => {
    for (const height of [3, 8, 25, 60])
      for (const wide of [0.0002, 0.03, 0.15])
        for (const straight of [0, 0.4, 1]) {
          const { to, beam, dome } = lampWith([bodyAt(height, wide)], {
            straight: () => straight,
            glows: 1,
          });
          expect(beam * to.y + dome).toBeLessThan(2);
          // Before a low lamp, much of the land lies in shadow, and the rest gets more.
          const sine = Math.max(to.y, 0.08);
          expect((beam * sine ** 2) / (sine + 0.04) + dome).toBeCloseTo(1, 9);
          // No shadow is black. Lit ground sends some light into each.
          expect(dome).toBeGreaterThan(0.1 * beam * to.y);
          if (straight === 0) expect(beam).toBe(0);
        }
  });

  it('never jumps from one lamp to another', () => {
    const giant = (height: number) => bodyAt(height, 3e-4);
    const seen = new Set<string>();
    let most = 0;
    let strongest = 0;
    let last: Vector3 | null = null;
    for (let height = -5; height < 40; height += 0.001) {
      const lamp = lampWith([giant(height)]);
      seen.add(lamp.wide > 0.1 ? 'band' : 'giant');
      strongest = Math.max(strongest, lamp.beam);
      const now = lamp.to.clone().multiplyScalar(lamp.beam);
      if (last) most = Math.max(most, now.distanceTo(last));
      last = now;
    }
    // No thousandth of a degree changes it by more than half a percent, so nobody sees a step.
    expect(most / strongest).toBeLessThan(0.005);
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

describe('how wide an eye opens for a night', () => {
  it('knows dark ground from pale ground, and both from snow', () => {
    const gray = (light: number): [number, number, number] => [light, light, light];
    const mars = findPreset('mars')!;
    const { ground } = createLook(mars, derivePlanet(mars.parameters));
    const land = {
      ...ground,
      plain: gray(0.5),
      patch: gray(0.08),
      frostColor: gray(0.8),
      frost: 0,
    };
    expect(landShare(land, 0)).toBeCloseTo(0.5, 6);
    expect(landShare(land, 0.5)).toBeCloseTo(0.2, 6);
    expect(landShare(land, 1)).toBeCloseTo(0.08, 6);
    expect(landShare({ ...land, frost: 1 }, 1)).toBeCloseTo(0.8, 6);
  });

  const USUAL = 2e-9;
  const shown = (land: number, high = 0, real = USUAL): number =>
    land * nightGain(land, high, real);

  it('leaves usual land as it was, and brings dark and bright land closer to it', () => {
    expect(nightGain(0.01, 0, USUAL)).toBeGreaterThan(0.9);
    expect(nightGain(0.01, 0, USUAL)).toBeLessThan(1.1);
    expect(shown(0.004)).toBeGreaterThan(1.4 * 0.004);
    expect(shown(0.05)).toBeLessThan(0.6 * 0.05);
  });

  it('never makes a night as bright as a day, and keeps the order of what is brighter', () => {
    // The brightest night there is stands under a giant that sends a hundredth of sunlight.
    for (const real of [1e-10, USUAL, 1e-2])
      for (const high of [0, 0.5, 1]) {
        let last = 0;
        for (let land = 1e-5; land < 1; land *= 1.05) {
          const now = shown(land, high, real);
          expect(now).toBeGreaterThan(last);
          expect(now).toBeLessThan(0.03);
          last = now;
        }
      }
  });

  it('lets a night with more light look a little brighter, and one with less a little darker', () => {
    const giant = lampWith([bodyAt(57, 0.15)]).real;
    const stars = lampWith([]).real;
    expect(giant / stars).toBeGreaterThan(1e5);
    const more = shown(0.01, 0, giant) / shown(0.01, 0, stars);
    expect(more).toBeGreaterThan(1.15);
    expect(more).toBeLessThan(1.4);
    // A giant below the horizon adds nothing.
    expect(lampWith([bodyAt(-5, 0.15)]).real).toBeCloseTo(stars, 12);
    // One that rises brings its light bit by bit.
    let last = stars;
    for (let height = 0; height < 20; height += 0.05) {
      const { real } = lampWith([bodyAt(height, 0.15)]);
      expect(shown(0.01, 0, real) / shown(0.01, 0, last)).toBeLessThan(1.2);
      expect(real).toBeGreaterThanOrEqual(last * 0.999);
      last = real;
    }
  });

  it('opens it wider high above, and gives a number even for no light at all', () => {
    expect(nightGain(0.005, 1, USUAL)).toBeGreaterThan(nightGain(0.005, 0, USUAL));
    expect(shown(0)).toBe(0);
    expect(Number.isFinite(nightGain(0, 1, 0))).toBe(true);
  });
});
