import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { freeAir } from '../../src/view/free-air.ts';
import type { Medium } from '../../src/view/look.ts';
import type { EyePose, HandPose } from '../../src/view/stage.ts';

const GAS: Medium = {
  scaleHeight: 900,
  extinction: [1e-5, 2e-5, 4e-5],
  albedo: [1, 1, 1],
  forward: [0, 0, 0],
};
const LOOK = {
  gas: GAS,
  haze: GAS,
  cloudWorld: false,
  radius: 37_900,
  cloud: {
    coverage: 1,
    opticalDepth: 8,
    base: 900,
    top: 1300,
    color: [1, 1, 1],
    fair: 0,
  },
} as const;
const SMOG: Medium = { ...GAS, scaleHeight: 3600, extinction: [4e-4, 5e-4, 8e-4] };
/** From the middle of the globe to the town, in meters. */
const DISTANCE = 38_000;
const CENTER = new Vector3(0, -DISTANCE, 0);
const USUAL = 36;

/** An eye that looks at a place `arc` radians north of the town, as the camera makes it. */
function eyeAt({ arc = 0, size = 400, steep = 0.65, heading = 0, lens = 22 }): EyePose {
  const up = new Vector3(0, Math.cos(arc), -Math.sin(arc));
  const north = new Vector3(0, -Math.sin(arc), -Math.cos(arc));
  const level = north.applyAxisAngle(up, heading);
  const look = level.multiplyScalar(Math.cos(steep)).addScaledVector(up, -Math.sin(steep));
  const focus = CENTER.clone().addScaledVector(up, DISTANCE);
  const distance = size / 2 / Math.tan((lens * Math.PI) / 360);
  const hand: HandPose = { focus, up, size, above: distance * Math.sin(steep), closer: 0.6 };
  return {
    position: focus.clone().addScaledVector(look, -distance),
    target: focus.clone(),
    up,
    fieldOfView: lens,
    shift: [0, 0],
    clearance: 10,
    focus: distance,
    height: 0,
    hand,
  };
}

const STAR = new Vector3(0, 0.1, -1).normalize();

const of = (eye: EyePose, look: typeof LOOK = LOOK, media: readonly Medium[] = [GAS]) =>
  freeAir(eye, STAR, look, media, DISTANCE, USUAL);

describe('the air before a free eye', () => {
  it('leaves an eye of the film as it was', () => {
    const { hand, ...film } = eyeAt({ size: 3000 });
    expect(hand).toBeDefined();
    const air = of(film);
    expect(air.altitude).toBe(film.position.y);
    expect(air.up.toArray()).toEqual([0, 1, 0]);
    expect([air.closer, air.skipped, air.steep]).toEqual([1, 0, 0]);
    expect([air.ground, air.opening, air.shade]).toEqual([0, 0, 1]);
    expect(air.toward).toBeCloseTo(1, 6);
  });

  it('counts the height of an eye the same everywhere on the globe', () => {
    const [here, there] = [0, 2.6].map((arc) => of(eyeAt({ arc })));
    expect(there!.altitude).toBeCloseTo(here!.altitude, 3);
    expect(there!.ground).toBeCloseTo(0, 3);
    expect(there!.up.y).toBeCloseTo(Math.cos(2.6), 6);
  });

  it('sees through as much air as the usual lens does', () => {
    const [narrow, usual] = [22, USUAL].map((lens) => eyeAt({ lens }));
    const air = of(narrow!);
    expect(narrow!.focus - air.skipped).toBeCloseTo(usual!.focus, 3);
    expect(air.altitude).toBeCloseTo(of(usual!).altitude, 0);
    expect(of(usual!).skipped).toBeCloseTo(0, 6);
  });

  it('does not close and open the eye as it turns over a town', () => {
    const seen = [0, 1, 2, 3, 4, 5].map((heading) => of(eyeAt({ heading })).toward);
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(1e-6);
    // In a street the sky is in the picture, so the way to the star counts, softly.
    const low = [0, Math.PI].map((heading) => of(eyeAt({ size: 4, steep: 0.05, heading })).toward);
    expect(low[0]! - low[1]!).toBeGreaterThan(0.3);
    expect(low[0]! - low[1]!).toBeLessThan(1);
  });

  it('opens the clouds little by little for whoever comes nearer, and closes them below', () => {
    const wide = [20_000, 9000, 6000, 4000, 3000].map((size) => of(eyeAt({ size })));
    expect(wide[0]!.opening).toBe(0);
    for (let i = 1; i < wide.length; i += 1)
      expect(wide[i]!.opening / wide[i]!.shade).toBeGreaterThan(
        wide[i - 1]!.opening / wide[i - 1]!.shade,
      );
    // Single clouds take their shade with them. A closed deck leaves some, which lies there evenly.
    const cloudy = (coverage: number) =>
      of(eyeAt({ size: 1200 }), { ...LOOK, cloud: { ...LOOK.cloud, coverage: coverage as never } });
    expect(cloudy(0.5).shade).toBeLessThan(0.05);
    expect(cloudy(1).shade).toBeGreaterThan(0.35);
    // An eye inside of the layer sees all of its picture.
    const inside = of(eyeAt({ size: 1200 }));
    expect(inside.opening).toBeGreaterThan(1.1 * 1200 * 0.8);
    expect(of(eyeAt({ size: 300 })).opening).toBe(0);
    // Clouds keep their height over the globe. Above a town high up on it, they lie low.
    const high = { ...LOOK, radius: (DISTANCE - 700) as never };
    expect(of(eyeAt({ size: 400 }), high).opening).toBeGreaterThan(0.9 * 0.95 * 400);
    const aloft = of(eyeAt({ size: 1200 }), { ...LOOK, cloudWorld: true as never });
    expect(aloft.opening).toBe(0);
  });

  it('sees the land through smog, and the smog from far out', () => {
    const seen = (size: number): number => {
      const eye = eyeAt({ size });
      const way = eye.focus - of(eye, LOOK, [SMOG]).skipped;
      return 5e-4 * way;
    };
    expect(seen(300)).toBeCloseTo((5e-4 * 150) / Math.tan(Math.PI / 10), 2);
    expect(seen(2000)).toBeLessThan(1.3);
    expect(seen(4000)).toBeLessThan(1.3);
    expect(seen(9000)).toBeLessThan(seen(20_000));
    expect(seen(45_000)).toBeGreaterThan(20);
  });

  it('closes less in front of clear air than the film', () => {
    const { hand, ...film } = eyeAt({ size: 3000 });
    expect(of({ ...film, hand: hand! }).glare).toBeLessThan(0.5 * of(film).glare);
  });

  it('takes over from the film without a jump', () => {
    const eye = eyeAt({ size: 3000, lens: USUAL });
    const { hand, ...film } = eye;
    const [before, after] = [of(film), of({ ...film, hand: { ...hand!, share: 0 } })];
    expect(after.toward).toBeCloseTo(before.toward, 6);
    expect(after.altitude).toBeCloseTo(before.altitude, 6);
    expect(after.opening).toBe(0);
  });
});
