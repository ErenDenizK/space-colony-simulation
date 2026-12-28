import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import type { ShownBody } from '../../src/view/bodies.ts';
import {
  dazzledBy,
  bandOver,
  dayInSight,
  heldWay,
  lampOver,
  landInSight,
  landShare,
  nightGain,
  nightLamp,
  type NightAir,
  type NightLamp,
  type NightSight,
  type Outlook,
  type Pane,
} from '../../src/view/night.ts';
import { createLook } from '../../src/view/look.ts';
import { NIGHT } from '../../src/view/shaders/night-light.ts';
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

/** An eye that stands on the ground below, unless told otherwise. */
const sightOf = (up: Vector3, land = [up], dazzled = 0): NightSight => ({ up, land, dazzled });
const lampWith = (bodies: ShownBody[], air = CLEAR, turn = TURN, sight = sightOf(UP)): NightLamp =>
  nightLamp({ bodies, star: STAR, turn }, sight, RADIUS, air);

/** What a slope at a place gets: from the lamp, if nothing stands before it, and from everywhere. */
function lightOn(lamp: NightLamp, place: Vector3, normal: Vector3): number {
  const { to, share } = lampOver(lamp, place);
  return lamp.beam * share * Math.max(to.dot(normal), 0) + lamp.dome;
}

/** Slopes of 25 degrees to all sides around a place, and level ground. */
function slopesAt(place: Vector3): Vector3[] {
  const east = new Vector3().crossVectors(place, new Vector3(0, 0, 1)).normalize();
  const south = new Vector3().crossVectors(east, place);
  return [0, 1, 2, 3, 4].map((i) =>
    i === 4
      ? place.clone()
      : place
          .clone()
          .multiplyScalar(Math.cos(degrees(25)))
          .addScaledVector(east, Math.sin(degrees(25)) * Math.cos((i * Math.PI) / 2))
          .addScaledVector(south, Math.sin(degrees(25)) * Math.sin((i * Math.PI) / 2)),
  );
}

describe('the land in a picture', () => {
  const outlook = (height: number, look: number): Outlook => ({
    position: new Vector3(0, RADIUS + height, 0),
    toward: new Vector3(Math.cos(degrees(look)), Math.sin(degrees(look)), 0),
    up: new Vector3(-Math.sin(degrees(look)), Math.cos(degrees(look)), 0),
    half: { wide: 0.6, high: 0.4 },
  });

  it('lies on the ground and never behind the horizon', () => {
    for (const height of [2, 300, 30_000, 4_000_000])
      for (const look of [-90, -40, 0, 60, 90])
        for (const place of landInSight(outlook(height, look), RADIUS)) {
          expect(place.length()).toBeCloseTo(1, 9);
          expect(degrees(dip(height)) + 1e-6).toBeGreaterThan(place.angleTo(UP));
        }
  });

  it('is the ground below for an eye that looks down, and that ahead for one that looks up', () => {
    for (const place of landInSight(outlook(300, -90), RADIUS))
      expect(place.angleTo(UP) * RADIUS).toBeLessThan(300);
    const ahead = landInSight(outlook(5000, -30), RADIUS).map((place) => place.x * RADIUS);
    expect(Math.min(...ahead)).toBeGreaterThan(2000);
  });

  it('is a place as well for an eye in a hollow, below the middle height of the planet', () => {
    // Set to the radius, the length of many such eyes ends a last digit below it.
    for (let x = 0; x < 200; x += 0.5) {
      const eye = { ...outlook(0, -5), position: new Vector3(x, RADIUS - 3, 26) };
      for (const place of landInSight(eye, RADIUS)) expect(place.length()).toBeCloseTo(1, 9);
      expect(dayInSight(eye, UP, RADIUS)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('how far lit windows dazzle', () => {
  const pane = (x: number, z: number): Pane => ({
    at: new Vector3(x, 2, z),
    toward: new Vector3(0, 0, 1),
    strength: 3,
  });

  it('is all beside a window and nothing a street away', () => {
    const eyeAt = (z: number): number => dazzledBy([pane(0, 0)], new Vector3(0, 1.7, z));
    expect(eyeAt(7)).toBe(1);
    expect(eyeAt(14)).toBeGreaterThan(0.2);
    expect(eyeAt(30)).toBe(0);
    expect(dazzledBy([], UP)).toBe(0);
  });

  it('is nothing before a whole town in the distance', () => {
    const town = Array.from({ length: 6000 }, (_, i) =>
      pane((i % 100) * 8, -Math.floor(i / 100) * 8),
    );
    expect(dazzledBy(town, new Vector3(400, 60, 300))).toBe(0);
    expect(dazzledBy(town, new Vector3(400, 400, 0))).toBe(0);
  });
});

describe('what throws the shadows of a night', () => {
  it('is a giant for its moon, as wide as it stands in the sky', () => {
    const lamp = lampWith([bodyAt(20, 0.1), bodyAt(50, 0.0001, 'planet')]);
    expect(lamp.isBand).toBe(false);
    expect(lamp.to.y).toBeCloseTo(Math.sin(degrees(20)), 3);
    expect(lamp.wide).toBeCloseTo(0.1, 6);
    // Its light is tens of thousands of times that of the stars, so nearly all comes from there.
    expect(lamp.beam).toBeGreaterThan(5 * lamp.dome);
  });

  it('is the band of stars where nothing else is, and never something below the horizon', () => {
    const band = lampWith([]);
    expect(band.isBand).toBe(true);
    expect(band.wide).toBeGreaterThan(0.2);
    expect(lampWith([bodyAt(-10, 0.1)])).toEqual(band);
    // The star itself has set. It lights the others and is not one of them.
    expect(lampWith([bodyAt(40, 0.01, 'star')])).toEqual(band);
    // It comes from the side where the band is brightest, though no steeper than a plain needs.
    const { toward } = bandOver(TURN, UP);
    const { to } = lampOver(band, UP);
    expect(to.length()).toBeCloseTo(1, 9);
    expect(to.y).toBeGreaterThan(0);
    expect(to.y).toBeLessThanOrEqual(0.22 + 1e-9);
    const flat = (way: Vector3): Vector3 => way.clone().setY(0).normalize();
    expect(flat(to).distanceTo(flat(toward))).toBeLessThan(1e-9);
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

  it('draws no bright and no dark side of the planet where only stars shine', () => {
    const lamp = lampWith([]);
    const level = (angle: number): number => {
      const place = UP.clone().applyAxisAngle(new Vector3(0, 0, 1), degrees(angle));
      return lightOn(lamp, place, place);
    };
    for (let angle = -40; angle <= 40; angle += 1) {
      expect(level(angle)).toBeGreaterThan(0.8);
      expect(level(angle)).toBeLessThan(1.15);
    }
  });

  it('lights land softly where only stars shine, and hard under a giant', () => {
    const contrast = (lamp: NightLamp): number => {
      const lights = slopesAt(UP).map((slope) => lightOn(lamp, UP, slope));
      return Math.max(...lights) / Math.min(...lights);
    };
    expect(contrast(lampWith([]))).toBeGreaterThan(2.5);
    expect(contrast(lampWith([]))).toBeLessThan(5.5);
    expect(contrast(lampWith([bodyAt(12, 0.05)]))).toBeGreaterThan(6);
    // Beside a lit window, no camera waits for the stars, but a giant shines on.
    const beside = sightOf(UP, [UP], 1);
    expect(contrast(lampWith([], CLEAR, TURN, beside))).toBeLessThan(1.3);
    expect(contrast(lampWith([bodyAt(12, 0.05)], CLEAR, TURN, beside))).toBeGreaterThan(6);
  });

  it('lights a land from no side where the band stands straight above', () => {
    // Around the place below the band, its side changes, but only once no light comes from it.
    const lamp = lampWith([]);
    const axis = new Vector3().crossVectors(lamp.to, UP).normalize();
    const beamAt = (angle: number): Vector3 => {
      const { to, share } = lampOver(lamp, lamp.to.clone().applyAxisAngle(axis, angle));
      return to.multiplyScalar(share);
    };
    expect(beamAt(0).length()).toBeLessThan(0.01);
    expect(beamAt(1).length()).toBeGreaterThan(0.8);
    expect(beamAt(Math.PI).length()).toBeLessThan(0.01);
    let last = beamAt(-Math.PI);
    for (let angle = -Math.PI; angle < Math.PI; angle += 0.001) {
      const now = beamAt(angle);
      expect(now.distanceTo(last)).toBeLessThan(0.01);
      last = now;
    }
  });

  it('shares out the light of level ground and adds none', () => {
    for (const height of [8, 25, 60])
      for (const wide of [0.0002, 0.03, 0.15])
        for (const straight of [0, 0.4, 1]) {
          const lamp = lampWith([bodyAt(height, wide)], { straight: () => straight, glows: 1 });
          const { to, beam, dome } = lamp;
          expect(beam * to.y + dome).toBeLessThan(2);
          // Before a low lamp, much of the land lies in shadow, and the rest gets more.
          expect((beam * to.y ** 2) / (to.y + 0.04) + dome).toBeCloseTo(1, 1);
          // No shadow is black. Lit ground sends some light into each.
          expect(dome).toBeGreaterThan(0.09 * beam);
          if (straight === 0) expect(beam).toBe(0);
        }
  });

  it('asks for the clouds before the lamp that it chose', () => {
    const asked: Vector3[] = [];
    const straight = (_: number, to: Vector3): number => {
      asked.push(to.clone());
      return 0.5;
    };
    const lamp = lampWith([bodyAt(30, 0.03)], { straight, glows: 1 });
    expect(asked).toHaveLength(1);
    expect(asked[0]!.distanceTo(lamp.to)).toBeLessThan(1e-9);
  });

  /** Goes on in small steps, and returns the largest change of light on any slope in the picture. */
  function largestStep(steps: Iterable<{ lamp: NightLamp; land: readonly Vector3[] }>): {
    most: number;
    seen: boolean[];
  } {
    let last: number[] | null = null;
    let most = 0;
    const seen = new Set<boolean>();
    for (const { lamp, land } of steps) {
      seen.add(lamp.isBand);
      // Land in the four corners and in the middle.
      const now = [6, 8, 17, 26, 28].flatMap((i) =>
        slopesAt(land[i]!).map((slope) => lightOn(lamp, land[i]!, slope)),
      );
      if (last)
        for (const [i, light] of now.entries()) most = Math.max(most, Math.abs(light - last[i]!));
      last = now;
    }
    return { most, seen: [...seen].sort() };
  }
  /** From a dot in the sky to one that is a quarter of the way to the zenith wide. */
  const WIDTHS = [3e-4, 1e-3, 0.01, 0.05, 0.1, 0.2];

  it('never jumps from one lamp to another while a giant sets', () => {
    for (const wide of WIDTHS) {
      const { most, seen } = largestStep(
        (function* () {
          const land = Array.from({ length: 35 }, () => UP);
          for (let height = 30; height > -12; height -= 0.005)
            yield { lamp: lampWith([bodyAt(height, wide)], CLEAR, TURN, sightOf(UP, land)), land };
        })(),
      );
      // No two hundredth of a degree changes the light by more than a hundredth of a usual night's.
      expect(most).toBeLessThan(0.01);
      expect(seen).toEqual([false, true]);
    }
  });

  it('never jumps while an eye flies to where the giant has set', () => {
    for (const wide of WIDTHS)
      for (const [size, look] of [
        [600, -80],
        [5000, -60],
        [5000, -25],
        [30_000, -80],
      ] as const) {
        const { most, seen } = largestStep(
          (function* () {
            // The giant stands 14 degrees high over the town, and the eye flies away from it.
            for (let angle = 0; angle < 75; angle += 0.0125) {
              const turn = (way: Vector3): Vector3 =>
                way.applyAxisAngle(new Vector3(0, 0, 1), degrees(angle));
              const outlook = {
                position: turn(new Vector3(0, RADIUS + size, 0)),
                toward: turn(new Vector3(Math.cos(degrees(look)), Math.sin(degrees(look)), 0)),
                up: turn(new Vector3(-Math.sin(degrees(look)), Math.cos(degrees(look)), 0)),
                half: { wide: 0.6, high: 0.4 },
              };
              const land = landInSight(outlook, RADIUS);
              const giant = bodyAt(14, wide);
              yield { lamp: lampWith([giant], CLEAR, TURN, sightOf(land[17]!, land)), land };
            }
          })(),
        );
        // The steps are 9 meters long. Before, one of them changed the light by a third.
        expect(most).toBeLessThan(0.02);
        expect(seen).toEqual([false, true]);
      }
  });

  it('is counted in the shader as it is here', () => {
    // The heights over which a giant's light fades with the edge of the planet stand in both.
    expect(NIGHT).toContain('key.most = smoothstep(-0.02, 0.1, high)');
    const giant = { to: UP, isBand: false };
    const over = (sine: number): number =>
      lampOver(giant, new Vector3(Math.sqrt(1 - sine * sine), sine, 0)).share;
    expect(over(-0.02)).toBe(0);
    expect(over(0.04)).toBeCloseTo(0.5, 6);
    expect(over(0.1)).toBe(1);
  });

  it('turns its shadows in steps, larger ones where they are softer', () => {
    const turned = (angle: number) => new Vector3(Math.sin(angle), Math.cos(angle), 0);
    expect(heldWay(UP, turned(0.003), 0.004)).toBe(UP);
    expect(heldWay(UP, turned(0.01), 0.004)).not.toBe(UP);
    expect(heldWay(UP, turned(0.03), 0.3)).toBe(UP);
    expect(heldWay(UP, turned(0.08), 0.3)).not.toBe(UP);
    // Never by more than a quarter of what the shadow is soft.
    for (const wide of [0.03, 0.1, 0.3]) expect(heldWay(UP, turned(wide / 3.5), wide)).not.toBe(UP);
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
    expect(lampWith([bodyAt(-10, 0.15)]).real).toBeCloseTo(stars, 12);
    // One that rises brings its light bit by bit.
    let last = stars;
    for (let height = 0; height < 20; height += 0.05) {
      const { real } = lampWith([bodyAt(height, 0.15)]);
      expect(shown(0.01, 0, real) / shown(0.01, 0, last)).toBeLessThan(1.2);
      // Where the band makes room for it, a little is missing for a moment.
      expect(real).toBeGreaterThan(last * 0.9);
      last = real;
    }
  });

  it('opens it wider high above, and gives a number even for no light at all', () => {
    expect(nightGain(0.005, 1, USUAL)).toBeGreaterThan(nightGain(0.005, 0, USUAL));
    expect(shown(0)).toBe(0);
    expect(Number.isFinite(nightGain(0, 1, 0))).toBe(true);
  });
});
