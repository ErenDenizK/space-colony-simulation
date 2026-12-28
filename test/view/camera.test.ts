import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ViewCamera, type Surroundings, type Wall } from '../../src/view/camera/camera.ts';
import { flight } from '../../src/view/camera/flight.ts';
import { distanceFor, headingOf, type Orbit } from '../../src/view/camera/orbit.ts';
import type { OutwardPath } from '../../src/view/outward.ts';
import type { EyePose } from '../../src/view/stage.ts';

const RADIUS = 40_000;
const CENTER = new Vector3(0, -RADIUS, 0);
const ASPECT = 1.6;

const PATH: OutwardPath = {
  center: CENTER,
  radius: RADIUS,
  star: new Vector3(1, 0.1, 0.2).normalize().multiplyScalar(9e8),
  giant: null,
  giantRadius: 0,
  rising: false,
  plane: new Vector3(0.1, 0.4, 1).normalize(),
  reach: 1.4e9,
  spun: 0,
};

const FILM: EyePose = {
  position: new Vector3(120, 45, 260),
  target: new Vector3(10, 2, -5),
  up: new Vector3(0, 1, 0),
  fieldOfView: 36,
  shift: [0.05, 0.12],
  clearance: 40,
  focus: 280,
  height: 0,
};

/** Hills that nobody could miss, and a camera over them. */
function over({
  hills = 0,
  walls = [],
  whereIs = () => null,
  level = 0,
  film = FILM,
}: Partial<{
  hills: number;
  walls: Wall[];
  whereIs: Surroundings['whereIs'];
  /** Height of the land above the ball that the planet is. */
  level: number;
  film: EyePose;
}> = {}) {
  const ground: Surroundings['ground'] = (up) =>
    RADIUS + level + hills * Math.sin(up.x * 900) * Math.cos(up.z * 700);
  const camera = new ViewCamera();
  camera.setWorld({
    center: CENTER,
    radius: RADIUS,
    airTop: 9000,
    ground,
    finest: () => 0,
    walls: () => walls,
    beyond: () => PATH,
    whereIs,
    film: () => film,
  });
  return { camera, ground };
}

const lifted = (
  { position, target }: EyePose,
  by: number,
): Pick<EyePose, 'position' | 'target'> => ({
  position: position.clone().setY(position.y + by),
  target: target.clone().setY(target.y + by),
});

const lookOf = ({ position, target }: EyePose): Vector3 => target.clone().sub(position).normalize();

/** Where a place on the ground is in the picture, as shares from the top left corner. */
function seenAt(pose: EyePose, point: Vector3): { x: number; y: number } {
  const look = lookOf(pose);
  const right = new Vector3().crossVectors(look, pose.up).normalize();
  const up = new Vector3().crossVectors(right, look);
  const to = point.clone().sub(pose.position);
  const high = 2 * Math.tan((pose.fieldOfView * Math.PI) / 360) * to.dot(look);
  return {
    x: 0.5 + to.dot(right) / high / ASPECT - pose.shift[0],
    y: 0.5 - to.dot(up) / high + pose.shift[1],
  };
}

const pass = (camera: ViewCamera, seconds: number, step = 1 / 60): void => {
  for (let t = 0; t < seconds; t += step) {
    camera.advance(step);
    camera.pose(ASPECT);
  }
};

describe('a hand on the ground', () => {
  it('keeps the point under the finger, in a street, over a town, and on the globe', () => {
    for (const size of [8, 90, 700, 9000, 45_000]) {
      const { camera } = over();
      camera.place(200, -300, size, 70);
      camera.pose(ASPECT);
      const from = { x: 0.62, y: 0.66 };
      const place = camera.placeUnder(from)!;
      camera.grab(from);
      for (let i = 1; i <= 10; i += 1) {
        camera.drag({ x: 0.62 - 0.018 * i, y: 0.66 - 0.009 * i });
        camera.advance(1 / 60);
      }
      const goal = { x: 0.44, y: 0.57 };
      const point = new Vector3(place.x, 0, place.z);
      point.y = Math.sqrt(RADIUS ** 2 - place.x ** 2 - place.z ** 2) - RADIUS;
      const seen = seenAt(camera.pose(ASPECT)!, point);
      expect(Math.abs(seen.x - goal.x), `across at ${size} m`).toBeLessThan(0.004);
      expect(Math.abs(seen.y - goal.y), `up at ${size} m`).toBeLessThan(0.004);
    }
  });

  it('comes nearer to what lies under the pointer', () => {
    const { camera } = over();
    camera.place(0, 0, 400, 20);
    camera.pose(ASPECT);
    const spot = { x: 0.7, y: 0.4 };
    const before = camera.placeUnder(spot)!;
    camera.nearer(3, spot);
    pass(camera, 2);
    const after = camera.placeUnder(spot)!;
    expect(camera.at.size).toBeCloseTo(400 / 3, 0);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(2);
  });

  it('ends at a house when somebody comes nearer to a town, wherever the pointer is', () => {
    const block = { y: 0, width: 9, depth: 6, height: 4 };
    const walls = [
      { ...block, x: -20, z: 10, heading: 0.4 },
      { ...block, x: 25, z: -15, heading: 2 },
    ];
    const gap = (camera: ViewCamera): number =>
      Math.min(...walls.map(({ x, z }) => Math.hypot(camera.focus!.x - x, camera.focus!.z - z)));
    const wheel = (camera: ViewCamera, spot: { x: number; y: number }): number => {
      let longest = 0;
      for (let i = 0; i < 480; i += 1) {
        if (i % 30 === 0 && i < 300) camera.nearer(1.6, spot);
        const { focus: from, at } = camera;
        camera.advance(1 / 60);
        camera.pose(ASPECT);
        longest = Math.max(longest, camera.focus!.distanceTo(from!) / at.size);
      }
      return longest;
    };
    for (const spot of [
      { x: 0.5, y: 0.3 },
      { x: 0.95, y: 0.5 },
      { x: 0.1, y: 0.9 },
    ]) {
      const { camera } = over({ walls });
      camera.place(0, 0, 150, 0);
      camera.pose(ASPECT);
      const longest = wheel(camera, spot);
      expect(camera.at.size).toBeLessThan(5);
      expect(gap(camera), JSON.stringify(spot)).toBeLessThan(5.5 + 0.55 * camera.at.size);
      // It gets there as gently as where there is no town.
      const free = over().camera;
      free.place(0, 0, 150, 0);
      free.pose(ASPECT);
      const usual = wheel(free, spot);
      expect(longest).toBeLessThan(Math.max(0.1, 1.2 * usual));
    }
    // Out in the land, nobody is led back to the town.
    const { camera } = over({ walls });
    camera.place(900, 0, 300, 0);
    camera.pose(ASPECT);
    wheel(camera, { x: 0.5, y: 0.5 });
    expect(gap(camera)).toBeGreaterThan(800);
  });

  it('lets the ground run on and come to rest', () => {
    const { camera } = over();
    camera.place(0, 0, 300, 0);
    camera.pose(ASPECT);
    camera.grab({ x: 0.5, y: 0.5 });
    for (let i = 1; i <= 8; i += 1) {
      camera.drag({ x: 0.5 - 0.02 * i, y: 0.5 });
      camera.advance(1 / 60);
    }
    const left = camera.placeUnder({ x: 0.5, y: 0.5 })!;
    camera.drop();
    pass(camera, 0.2);
    const going = camera.placeUnder({ x: 0.5, y: 0.5 })!;
    expect(going.x - left.x).toBeGreaterThan(5);
    pass(camera, 4);
    const rest = camera.placeUnder({ x: 0.5, y: 0.5 })!;
    expect(rest.x - left.x).toBeLessThan(300);
    expect(camera.advance(1 / 60)).toBe(false);
  });
});

describe('an eye that moves', () => {
  it('goes from a window to beyond the last orbit and back without a jump', () => {
    const { camera } = over({ hills: 30 });
    camera.place(50, 50, 3, 200);
    let before = camera.pose(ASPECT)!;
    const sizes: number[] = [];
    for (const factor of [0.9, 1 / 0.9])
      for (let i = 0; i < 260; i += 1) {
        camera.nearer(factor);
        camera.advance(1 / 60);
        const now = camera.pose(ASPECT)!;
        const away = before.position.distanceTo(before.target);
        // No step is larger than a share of the distance, and the view never whirls.
        expect(now.position.distanceTo(before.position)).toBeLessThan(0.75 * away + 1);
        expect(lookOf(now).angleTo(lookOf(before))).toBeLessThan(0.12);
        expect(now.up.angleTo(before.up)).toBeLessThan(0.12);
        expect(Math.abs(now.fieldOfView - before.fieldOfView)).toBeLessThan(1.2);
        before = now;
        sizes.push(camera.at.size);
      }
    expect(Math.max(...sizes)).toBeGreaterThan(2 * PATH.reach);
    expect(camera.at.size).toBeLessThan(5);
    expect(camera.at.scale).toBe('window');
  });

  it('never gets into a hill or a roof', () => {
    const walls = [{ x: 0, y: 0, z: 30, heading: 0.3, width: 12, height: 7, depth: 9 }];
    const { camera, ground } = over({ hills: 25, walls });
    for (let i = 0; i < 400; i += 1) {
      camera.place((i * 13) % 160, (i * 29) % 210, 4 + (i % 40), i * 17, (i % 5) * 8 - 20);
      const { position } = camera.pose(ASPECT)!;
      const from = position.clone().sub(CENTER);
      expect(from.length() - ground(from.clone().normalize(), 2)).toBeGreaterThan(1.55);
      const [dx, dz] = [position.x, position.z - 30];
      const [sin, cos] = [Math.sin(0.3), Math.cos(0.3)];
      const isInside =
        Math.abs(cos * dx - sin * dz) < 6 && Math.abs(sin * dx + cos * dz) < 4.5 && position.y < 7;
      expect(isInside).toBe(false);
    }
  });

  it('passes below what hangs in the air, and above it', () => {
    const envelope = { x: 0, y: 11, z: 0, heading: 0, width: 400, height: 13, depth: 400 };
    const heights = [12, 200].map((size) => {
      const { camera } = over({ walls: [{ ...envelope, hangs: true }] });
      camera.place(0, 0, size, 0);
      return camera.pose(ASPECT)!.position.y;
    });
    expect(heights[0]).toBeLessThan(11);
    expect(heights[1]).toBeGreaterThan(24);
  });

  it('takes over from the film and gives back to it without a jump', () => {
    const { camera } = over();
    let changes = 0;
    camera.onChange = () => (changes += 1);
    camera.turn(0);
    expect(camera.isFree).toBe(true);
    const first = camera.pose(ASPECT)!;
    expect(first.position.distanceTo(FILM.position)).toBeLessThan(0.01);
    expect(lookOf(first).angleTo(lookOf(FILM))).toBeLessThan(1e-4);
    expect(first.fieldOfView).toBeCloseTo(FILM.fieldOfView, 4);
    expect(first.shift[1]).toBeCloseTo(FILM.shift[1], 4);
    pass(camera, 1.5);
    camera.slide(3, 2);
    camera.nearer(0.2);
    pass(camera, 2);
    camera.release();
    let before = camera.pose(ASPECT)!;
    for (let i = 0; i < 900 && camera.isFree; i += 1) {
      camera.advance(1 / 60);
      if (!camera.isFree) break;
      const now = camera.pose(ASPECT)!;
      expect(now.position.distanceTo(before.position)).toBeLessThan(
        0.12 * before.position.distanceTo(before.target) + 1,
      );
      before = now;
    }
    expect(camera.isFree).toBe(false);
    expect(before.position.distanceTo(FILM.position)).toBeLessThan(3);
    expect(changes).toBe(2);
  });

  it('never drops when a hand ends a flight over roofs', () => {
    const walls = Array.from({ length: 9 }, (_, i): Wall => {
      const at = { x: 0, y: 0, z: -80 + 20 * i, heading: 0 };
      return { ...at, width: 30, height: 7, depth: 12 };
    });
    for (const part of [0.3, 0.5, 0.7]) {
      const { camera } = over({ walls });
      camera.place(40, 100, 8, 0);
      camera.goTo({ x: 40, z: -100 });
      let passed = 0;
      while (camera.isFlying) {
        camera.advance(1 / 60);
        passed += 1;
      }
      camera.place(40, 100, 8, 0);
      camera.goTo({ x: 40, z: -100 });
      for (let i = 0; i < passed * part; i += 1) camera.advance(1 / 60);
      const before = camera.pose(ASPECT)!;
      camera.turn(1e-4);
      expect(camera.pose(ASPECT)!.position.distanceTo(before.position)).toBeLessThan(0.05);
      camera.advance(1 / 60);
      expect(camera.pose(ASPECT)!.position.distanceTo(before.position)).toBeLessThan(0.4);
    }
  });

  it('can be taken on its way back to the film without a jump', () => {
    for (const seconds of [0.4, 1.2, 1.8, 2.4]) {
      const { camera } = over();
      camera.place(300, -120, 200, 0.4);
      camera.release();
      pass(camera, seconds);
      if (!camera.isFree) continue;
      let wasFree = false;
      camera.onChange = () => (wasFree = camera.isFree && !camera.isReturning);
      const before = camera.pose(ASPECT)!;
      camera.turn(0);
      const after = camera.pose(ASPECT)!;
      expect(after.position.distanceTo(before.position)).toBeLessThan(0.05);
      expect(lookOf(after).angleTo(lookOf(before))).toBeLessThan(1e-3);
      expect(wasFree).toBe(true);
    }
  });

  it('tells no hand from the film when it stops going along with somebody', () => {
    const { camera } = over({ whereIs: () => ({ position: new Vector3(30, 0, 30), size: 5 }) });
    camera.follow({ person: 3 });
    pass(camera, 6);
    const hands: boolean[] = [];
    camera.onChange = () => hands.push(camera.isFree && !camera.isReturning);
    camera.release();
    expect(hands).toEqual([false]);
  });

  it('says what it looks at once it rests', () => {
    const { camera } = over({ hills: 30 });
    expect(camera.focus).toBeNull();
    camera.place(300, -120, 200, 0.4);
    expect(camera.isAtRest).toBe(true);
    const focus = camera.focus!;
    expect(focus.x).toBeCloseTo(300, 0);
    expect(focus.z).toBeCloseTo(-120, 0);
    expect(camera.pose(ASPECT)!.hand!.focus.distanceTo(focus)).toBeLessThan(0.01);
    camera.nearer(4);
    expect(camera.isAtRest).toBe(false);
    pass(camera, 4);
    expect(camera.isAtRest).toBe(true);
    expect(camera.pose(ASPECT)!.hand!.size).toBeCloseTo(50, 0);
  });

  it('turns with the stars only where they are all around', () => {
    const turned = (size: number): number => {
      const { camera } = over();
      camera.place(0, 0, size, 0);
      const before = lookOf(camera.pose(ASPECT)!);
      camera.carry(0.5);
      return before.angleTo(lookOf(camera.pose(ASPECT)!));
    };
    expect(turned(400)).toBeLessThan(1e-6);
    expect(turned(2e9)).toBeGreaterThan(0.1);
  });

  it('takes hold of the town from the hill beside it, and not of the ground before its feet', () => {
    const film: EyePose = {
      ...FILM,
      position: new Vector3(212, 17, -20),
      target: new Vector3(0, 4, 0),
      shift: [0, 0],
    };
    for (const level of [-40, 0, 15]) {
      const { camera } = over({ level, film: { ...film, ...lifted(film, level) } });
      camera.take();
      expect(camera.at.scale).toBe('town');
      expect(camera.at.size).toBeGreaterThan(100);
      expect(camera.at.size).toBeLessThan(200);
      expect(Math.hypot(camera.focus!.x, camera.focus!.z)).toBeLessThan(2);
    }
  });

  it('brings the town back into the middle, however large it is and whatever the screen', () => {
    // Homes on one side of the landing place, as on Mars, with two huts far out in the fields.
    const town = (homes: number): Vector3[] => [
      ...Array.from({ length: homes }, (_, i) => {
        const [ring, turn] = [30 + 14 * Math.sqrt(i * 7), i * 2.4];
        return new Vector3(180 + ring * Math.cos(turn), 1, -90 + 0.5 * ring * Math.sin(turn));
      }),
      ...(homes > 100 ? [new Vector3(-900, 0, 700), new Vector3(1200, 0, 40)] : []),
    ];
    for (const homes of [1, 10, 60, 200])
      for (const aspect of [0.46, 1, 1.6, 2.2])
        for (const heading of [0, 70, 200]) {
          const among = town(homes);
          const { camera } = over({
            whereIs: () => ({ position: new Vector3(), size: 60, among }),
          });
          camera.place(3000, 2000, 9000, heading);
          camera.pose(aspect);
          expect(camera.goTo('town')).toBe(true);
          pass(camera, 12);
          const pose = camera.pose(aspect)!;
          const seen = among.map((place) => {
            const { x, y } = seenAt(pose, place);
            return { x: 0.5 + ((x - 0.5) * ASPECT) / aspect, y };
          });
          const inside = seen.filter(({ x, y }) => x > 0.02 && x < 0.98 && y > 0.02 && y < 0.98);
          expect(inside.length / seen.length).toBeGreaterThanOrEqual(0.9);
          const mean = (of: (at: { x: number; y: number }) => number): number =>
            inside.reduce((sum, at) => sum + of(at), 0) / inside.length;
          expect(Math.abs(mean(({ x }) => x) - 0.5)).toBeLessThan(0.12);
          expect(Math.abs(mean(({ y }) => y) - 0.5)).toBeLessThan(0.15);
          // It is not lost in empty land either.
          if (homes > 1) {
            const wide = (of: (at: { x: number; y: number }) => number): number =>
              Math.max(...inside.map(of)) - Math.min(...inside.map(of));
            expect(
              Math.max(
                wide(({ x }) => x),
                wide(({ y }) => y),
              ),
            ).toBeGreaterThan(0.5);
          }
        }
  });

  it('stays with somebody who walks, while a visitor turns', () => {
    const walker = new Vector3(20, 1, 10);
    const { camera } = over({ whereIs: () => ({ position: walker.clone(), size: 9 }) });
    camera.place(0, 0, 300, 0);
    expect(camera.follow({ person: 4 })).toBe(true);
    pass(camera, 6);
    for (let i = 0; i < 240; i += 1) {
      walker.x += 1.3 / 60;
      camera.turn(0.004);
      camera.advance(1 / 60);
    }
    const seen = seenAt(camera.pose(ASPECT)!, walker);
    expect(Math.hypot(seen.x - 0.5, seen.y - 0.5)).toBeLessThan(0.08);
    expect(camera.at.followed).toEqual({ person: 4 });
    camera.slide(0.2, 0);
    expect(camera.at.followed).toBeNull();
  });
});

describe('a flight', () => {
  const orbit = (x: number, z: number, size: number, heading: number): Orbit => {
    const { camera } = over();
    camera.place(x, z, size, heading);
    return (camera as unknown as { orbit: Orbit }).orbit;
  };

  it('ends where it should, and rises over a long way', () => {
    const from = orbit(0, 0, 40, 10);
    const to = orbit(4000, 900, 30, 250);
    const { at, seconds } = flight(from, to, RADIUS);
    expect(at(0).up.distanceTo(from.up)).toBeLessThan(1e-9);
    expect(at(0).size).toBeCloseTo(40, 6);
    expect(at(0.9999999).up.distanceTo(to.up)).toBeLessThan(1e-6);
    expect(at(0.9999999).size).toBeCloseTo(30, 2);
    expect(headingOf(at(0.9999999))).toBeCloseTo(headingOf(to), 3);
    expect(at(0.5).size).toBeGreaterThan(800);
    expect(seconds).toBeGreaterThan(2);
    expect(seconds).toBeLessThan(10);
  });

  it('only comes nearer where the place stays the same', () => {
    const { at } = flight(orbit(5, 5, 900, 40), orbit(5, 5, 10, 40), RADIUS);
    const sizes = Array.from({ length: 21 }, (_, i) => at(i / 20).size);
    sizes.slice(1).forEach((size, i) => expect(size).toBeLessThanOrEqual(sizes[i]! + 1e-9));
    expect(sizes.at(-1)).toBeCloseTo(10, 6);
  });

  it('sees as much through a narrow lens from farther away', () => {
    expect(distanceFor(100, 20) / distanceFor(100, 40)).toBeCloseTo(
      Math.tan(Math.PI / 9) / Math.tan(Math.PI / 18),
      6,
    );
  });
});
