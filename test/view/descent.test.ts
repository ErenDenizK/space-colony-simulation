import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import {
  beforeStar,
  clearOf,
  descentPose,
  restOn,
  riseOver,
  skyFor,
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

/** The same on a deck that floats, where one looks down at the clouds. */
const ALOFT: Partial<DescentPath> = { floating: true, ground: () => -900 };
const RAILING = { eye: new Vector3(150, 7, 130), target: new Vector3(20, -36, -40) };

/** A star so high over the horizon, in radians, and what the way down makes of it. */
function noonOver(up: number, aside: number) {
  const star = starOver(up, aside);
  const ring = beforeStar(star, RAILING, path({}).window)!;
  return { ring, orbitHeading: aside + 1.75 };
}

function starOver(up: number, aside: number): Vector3 {
  return new Vector3(Math.sin(aside) * Math.cos(up), Math.sin(up), Math.cos(aside) * Math.cos(up));
}

/** A giant at a height, given as a sine, behind the town. */
function lifted(sine: number): Partial<DescentPath> {
  const level = -Math.sqrt(1 - sine * sine);
  const giant = new Vector3(level * Math.sin(0.4), sine, level * Math.cos(0.4));
  return { rise: riseOver(giant, 0.097)! };
}

const PATHS: Record<string, DescentPath> = {
  'flat ground': path({}),
  'hills in the way': path({
    ground: (x, z) => 60 * Math.sin(x / 310) * Math.cos(z / 270) + 9 * Math.sin(x / 41),
  }),
  'a floating settlement': path({ floating: true, ground: () => -900 }),
  'a railing high above the clouds': path({ ...ALOFT, stand: RAILING }),
  'a railing from which the way bends around other decks': path({
    ...ALOFT,
    stand: RAILING,
    bend: { steep: 0.28, angle: -0.48 },
  }),
  'a ring of light on the clouds': path({ ...ALOFT, stand: RAILING, ...noonOver(0.9, 0.2) }),
  'a star almost overhead': path({ ...ALOFT, stand: RAILING, ...noonOver(1.45, -0.6) }),
  'half a turn on the way down': path({ orbitHeading: 0.4 + Math.PI * 0.97 }),
  'a small planet': path({ radius: 26_000, airTop: 4_200 }),
  'a town in the way': clearOf(ROOFS, path({})),
  'a lookout on the way': clearOf(ROOFS, path({ stand: STAND })),
  'a giant over the edge of its moon': path({
    ...lifted(0.24),
    radius: 38_000,
    airTop: 7_600,
    stand: { ...STAND, sky: { top: 0.55, heading: 0.4, half: 0.14 } },
  }),
  'a giant that never rises over the town': path(lifted(-0.4)),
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
    for (const step of [-0.0001, 0.0001]) {
      const { position } = descentPose(track, rest + step, 1.6);
      expect(Math.abs(position.y - eye.y)).toBeLessThan(0.3);
    }
    for (let s = rest; s < rest + 0.05; s += 0.0005) {
      const { position } = descentPose(track, s, 1.6);
      expect(position.y).toBeGreaterThan(hill(position.x, position.z) + 0.5);
    }
  });
});

describe('the giant over a town', () => {
  const ahead = Math.atan2(STAND.target.x - STAND.eye.x, STAND.target.z - STAND.eye.z);
  const giantAt = (beside: number, height: number): Vector3 =>
    new Vector3(
      Math.sin(ahead + beside) * Math.cos(height),
      Math.sin(height),
      Math.cos(ahead + beside) * Math.cos(height),
    );

  for (const [beside, height] of [
    [0.44, 0.24],
    [-0.3, 0.42],
    [0.12, 0.14],
  ] as const)
    it(`is in the picture with it: ${beside} beside, ${height} high`, () => {
      const half = 0.097;
      const giant = giantAt(beside, height);
      const track = clearOf(ROOFS, path({ stand: { ...STAND, sky: skyFor(giant, half)! } }));
      for (const aspect of [1.18, 1.6]) {
        const eye = descentPose(track, restOn(track, aspect)!, aspect);
        const look = eye.target.clone().sub(eye.position).normalize();
        const right = look.clone().cross(eye.up).normalize();
        const up = right.clone().cross(look);
        const high = Math.tan((eye.fieldOfView * Math.PI) / 360);
        // Places from -1 to 1. The shift moves the middle of the picture, as the camera does.
        const placed = (to: Vector3): [number, number] => {
          const far = to.dot(look) * high;
          return [to.dot(right) / far / aspect, to.dot(up) / far - 2 * eye.shift[1]];
        };
        const [x, y] = placed(giant);
        expect(Math.abs(x) + half / high / aspect).toBeLessThan(1);
        expect(y + half / high).toBeLessThan(1);
        const [town, ground] = placed(STAND.target.clone().sub(eye.position));
        expect(Math.abs(town)).toBeLessThan(0.75);
        expect(ground).toBeGreaterThan(-0.85);
      }
    });

  it('is left out where it stands too high for both', () => {
    expect(skyFor(giantAt(0, 0.9), 0.097)).toBeNull();
  });
});

describe('the first picture of a moon', () => {
  it('has the giant over the edge and the town on this side of it', () => {
    for (const height of [-0.6, -0.2, 0, 0.1, 0.24, 0.35])
      for (const aspect of [1.13, 0.8]) {
        const track = path(lifted(height));
        const eye = descentPose(track, 0, aspect);
        const center = new Vector3(0, -track.radius, 0);
        const out = eye.position.clone().sub(center);
        const edge = Math.asin(track.radius / out.length());
        const toGiant = out.clone().negate().angleTo(track.rise!.giant);
        // More than the lower half of it never hides, and the town is not beyond the edge.
        expect(toGiant).toBeGreaterThan(edge - 0.02);
        expect(out.y / out.length()).toBeGreaterThan(track.radius / out.length());
        const look = eye.target.clone().sub(eye.position).normalize();
        const right = look.clone().cross(eye.up).normalize();
        const up = right.clone().cross(look);
        const high = Math.tan((eye.fieldOfView * Math.PI) / 360) * look.dot(track.rise!.giant);
        const half = 0.097;
        expect(track.rise!.giant.dot(up) / high + half / high).toBeLessThan(1);
        expect(Math.abs(track.rise!.giant.dot(right)) / high / aspect).toBeLessThan(0.7);
      }
  });

  it('is like that of other worlds when the giant stands high', () => {
    expect(riseOver(new Vector3(0, 0.9, -0.43), 0.097)).toBeNull();
  });
});

describe('the way down to a floating town', () => {
  it('passes between the star and the town, where a ring of light surrounds its shadow', () => {
    const star = starOver(0.9, 0.2);
    const track = path({ ...ALOFT, stand: RAILING, ...noonOver(0.9, 0.2) });
    let closest = Infinity;
    for (let s = 0; s < 1; s += 0.005) {
      const { position, target } = descentPose(track, s, 1.6);
      const away = position.distanceTo(track.window);
      if (away < 1200 || away > 4000) continue;
      closest = Math.min(closest, target.clone().sub(position).angleTo(star.clone().negate()));
    }
    // The ring over droplets of acid is 13 degrees wide on each side.
    expect(closest).toBeLessThan(0.16);
  });

  it('leaves a low star alone, and one that stands before the railing', () => {
    expect(beforeStar(starOver(0.1, 0.2), RAILING, path({}).window)).toBeNull();
    expect(beforeStar(starOver(0.9, 0.86 + Math.PI), RAILING, path({}).window)).toBeNull();
  });
});
