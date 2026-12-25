import { CubicBezierCurve3, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { lerp, smoothstep } from '../../kit/shapes';

/**
 * The master shape, in meters. The rover drives toward +x and its door is on +z, so that its long
 * side is the front, as with the house. Every part asks here where its neighbors are.
 */

/** The cab is a crate that lies across the rover: the open end of the crate frames the door. */
export const CAB = {
  center: new Vector3(1.29, 1.94, 0),
  width: 2.26,
  height: 2.04,
  depth: 2.1,
  radius: 0.3,
  wall: 0.1,
  /** From the lip to the wall that carries the door. */
  recess: 0.14,
} as const;
export const CAB_BACK = CAB.center.x - CAB.width / 2;
export const CAB_FRONT = CAB.center.x + CAB.width / 2;
export const CAB_FLOOR = CAB.center.y - CAB.height / 2 + CAB.wall;
export const DOOR_WALL = CAB.depth / 2 - CAB.recess;

/** The heads of the front window and of the door leaf share one line. */
export const HEAD_LINE = 2.63;
export const DOOR = { x: 1.0, width: 0.86, height: 1.42, radius: 0.24 } as const;
/** The port sits high enough that the lever turns in clear space below it. */
export const PORT_Y = HEAD_LINE - 0.47;
export const LEVER_BELOW = 0.1;
export const DOOR_CENTER = new Vector3(DOOR.x, HEAD_LINE - DOOR.height / 2, DOOR_WALL);
export const WINDOW = { width: 1.44, height: 1.08, radius: 0.24, reach: 0.13 } as const;
export const WINDOW_CENTER = new Vector3(
  CAB_FRONT,
  HEAD_LINE - WINDOW.reach - WINDOW.height / 2,
  0,
);

/** The bed behind the cab, on which the load lies. */
export const BED = { front: 0.15, back: -2.32, halfWidth: 1.05, top: 0.98 } as const;
/** The clamp of the cover fills the space from here to the back wall of the cab. */
export const LOAD_FRONT = 0.1;
export const LOAD_BACK = -2.22;
export const LOAD_HALF_WIDTH = 0.98;

export const WHEEL = { radius: 0.57, width: 0.36, hub: 0.24 } as const;
/** The tread, shared by the wheels and by the prints that they leave. */
const CLEAT = 0.019;
export const TREAD = {
  plates: 28,
  pitchMeters: (Math.PI * 2 * WHEEL.radius) / 28,
  /** Meters along the tread for each meter toward its edge. */
  slant: 0.62,
  cleatMeters: CLEAT,
  /** One plate along the tread: share of its length, height, and whether it is the cleat. */
  along: [
    [0, -0.007, false],
    [0.24, 0.0, false],
    [0.36, CLEAT, true],
    [0.56, CLEAT, true],
    [0.7, 0.003, false],
    [1, 0.006, false],
    [1, -0.007, false],
  ],
  /** One row from the middle to the rim: place, and how much of the cleat stands there. */
  across: [
    { z: 0.005, pressed: 0 },
    { z: 0.022, pressed: 1 },
    { z: 0.142, pressed: 1 },
    { z: 0.16, pressed: 0 },
  ],
} as const;
/** Above ground that does not give. The cleats lift the band, and the springs let it down a little. */
export const AXLE_HEIGHT = 0.572;
/** How deep the whole rover stands in the ground. */
export const sinkMeters = (footing: Footing): number => (footing === 'soil' ? 0.034 : 0);
export const TRACK_HALF = CAB.depth / 2 + 0.09 + WHEEL.width / 2;
/** Far enough ahead that the steered wheel stays clear of the door and its step. */
export const FRONT_AXLE = 2.24;
export const REAR_AXLE = -1.55;

/** The cover over the load is a low loaf that falls from the cab to the tail. */
export interface LoadShape {
  /** Height of the ridge above the ground. */
  ridgeAt: (x: number) => number;
  /** A point on the cover: `across` runs from the door side (0) over the ridge (0.5) to the far side (1). */
  coverAt: (x: number, across: number) => Vector3;
}

export function loadShape(load: number): LoadShape {
  const front = lerp(0.16, 1.75, load);
  const back = lerp(0.14, 0.9, load);
  const riseAt = (x: number): number => {
    const u = (LOAD_FRONT - x) / (LOAD_FRONT - LOAD_BACK);
    // Full behind the cab, then one long fall.
    return lerp(front, back, 0.35 * u + 0.65 * smoothstep(0, 1.15, u));
  };
  const power = lerp(5, 3.1, load);
  // Even steps along the outline, so that quilting and straps do not crowd at the shoulders.
  const outline = (rise: number): Vector3[] => {
    const points: Vector3[] = [];
    for (let i = 0; i <= 120; i += 1) {
      const angle = (i / 120) * Math.PI;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const z = Math.sign(c) * Math.abs(c) ** (2 / power) * LOAD_HALF_WIDTH;
      const tent = 0.05 * load * (1 - Math.abs(z) / LOAD_HALF_WIDTH);
      points.push(new Vector3(0, BED.top + Math.abs(s) ** (2 / power) * rise + tent, z));
    }
    return points;
  };
  const cache = new Map<number, { points: Vector3[]; lengths: number[] }>();
  const sectionAt = (x: number): { points: Vector3[]; lengths: number[] } => {
    const known = cache.get(x);
    if (known) return known;
    const points = outline(riseAt(x));
    const lengths = [0];
    for (let i = 1; i < points.length; i += 1)
      lengths.push(lengths[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
    const section = { points, lengths };
    cache.set(x, section);
    return section;
  };
  return {
    ridgeAt: (x) => BED.top + riseAt(x) + 0.05 * load,
    coverAt: (x, across) => {
      const { points, lengths } = sectionAt(x);
      const wanted = Math.min(1, Math.max(0, across)) * lengths.at(-1)!;
      let next = 1;
      while (next < lengths.length - 1 && lengths[next]! < wanted) next += 1;
      const share =
        (wanted - lengths[next - 1]!) / Math.max(1e-6, lengths[next]! - lengths[next - 1]!);
      return points[next - 1]!.clone().lerp(points[next]!, share).setX(x);
    },
  };
}

/** Where the lantern hangs: above the ground in front of the door, which is where people work. */
export const LANTERN = new Vector3(1.6, 3.3, 1.42);
/** Top of the straight part of the mast, close behind the cab. */
const MAST_X = 0.085;
const CROOK_FOOT = 3.12;

/**
 * The one gesture: a single dark spar that starts at the tail, runs up the ridge of the load, stands
 * up behind the cab, and bends over the door like a crook with its lantern.
 */
export function spinePath(shape: LoadShape): Vector3[] {
  const above = 0.075;
  const tail = shape.ridgeAt(LOAD_BACK) + above;
  const shoulder = shape.ridgeAt(-0.28) + above;
  const over = new Vector3(LANTERN.x - MAST_X, 0, LANTERN.z);
  const reach = over.length();
  over.normalize();
  const crook = (along: number, y: number): Vector3 =>
    new Vector3(MAST_X, y, 0).addScaledVector(over, along);
  const ridge = roundCorners([
    { at: new Vector3(LOAD_BACK - 0.14, BED.top - 0.12, 0), radius: 0 },
    { at: new Vector3(LOAD_BACK - 0.14, tail + 0.01, 0), radius: 0.24 },
    // A full load leaves less room for the bend.
    {
      at: new Vector3(MAST_X, shoulder + 0.1, 0),
      radius: Math.min(0.42, CROOK_FOOT - shoulder - 0.13),
    },
    { at: crook(0, CROOK_FOOT), radius: 0 },
  ]);
  // One curve without a straight run, so that it reads as a single stroke from every side.
  const stroke = new CubicBezierCurve3(
    crook(0, CROOK_FOOT),
    crook(-0.02, CROOK_FOOT + 1.34),
    crook(reach, CROOK_FOOT + 1.5),
    crook(reach, LANTERN.y + 0.3),
  );
  return [...ridge, ...stroke.getSpacedPoints(34).slice(1)];
}

/** A bent tube: straight runs with a smooth bend at each corner. */
export function roundCorners(corners: readonly { at: Vector3; radius: number }[]): Vector3[] {
  const path: Vector3[] = [];
  corners.forEach(({ at, radius }, index) => {
    const before = corners[index - 1]?.at;
    const after = corners[index + 1]?.at;
    if (!before || !after || radius <= 0) {
      path.push(at.clone());
      return;
    }
    const enter = at.clone().add(before.clone().sub(at).setLength(radius));
    const leave = at.clone().add(after.clone().sub(at).setLength(radius));
    const steps = Math.max(radius < 0.05 ? 3 : 8, Math.ceil(radius * 30));
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      path.push(
        enter
          .clone()
          .multiplyScalar((1 - u) ** 2)
          .addScaledVector(at, 2 * u * (1 - u))
          .addScaledVector(leave, u * u),
      );
    }
  });
  return path;
}
