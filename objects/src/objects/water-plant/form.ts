import { Vector3 } from 'three';
import { lerp, smoothstep } from '../../kit/shapes';
import type { Spot } from '../../kit/soft-parts';

// Whoever puts this object into the picture reads the places of its openings there.
export { DOOR, melterPlace, MELTER, SIGHT, TAP } from '../../../../buildings/water-plant/form';

export const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Signed distance to a crate that stands in a tank, in meters. */
export type Solid = (point: Vector3) => number;

/** How far the bolted bar around a window holds the cloth off the tank. */
const HELD_METERS = 0.075;

export interface TankSize {
  x: number;
  z: number;
  /** The tank itself. Its coat hangs outside. */
  radius: number;
  /** Where the coat is tied around the neck. */
  throat: { radius: number; y: number };
  /** Straps around it, and so bays of cloth. */
  straps: number;
}

/** Clean water for weeks. */
export const CLEAN: TankSize = {
  x: 3.2,
  z: -1.55,
  radius: 3.16,
  throat: { radius: 0.5, y: 6.17 },
  straps: 11,
};
/** Where sand and salt settle first. */
export const DIRTY: TankSize = {
  x: -3.1,
  z: -2.75,
  radius: 1.94,
  throat: { radius: 0.36, y: 4.02 },
  straps: 7,
};

/** A place on a tank by its angle, as a share of a turn from behind. */
export function around({ x, z }: TankSize, t: number, radius: number, y: number): Vector3 {
  const angle = t * Math.PI * 2;
  return v(x - Math.sin(angle) * radius, y, z - Math.cos(angle) * radius);
}

export const outward = (t: number): Vector3 =>
  v(-Math.sin(t * Math.PI * 2), 0, -Math.cos(t * Math.PI * 2));

/**
 * One course of the coat. It hangs from the tank like a skirt, so that its hem stands out over the
 * course below, and there is shade under it from every side.
 */
export interface Course {
  /** From the hem up: how far out from the axis, and how high. */
  line: readonly (readonly [radius: number, y: number])[];
  /** How far the cloth swells between two straps. */
  swell: number;
  /** Cushions above each other in one bay. */
  cushions?: number;
  /** How far the hem is cut into waves, in meters. */
  waves?: number;
  /** Rows of corners from the hem up, and what each row is made of. */
  rows: readonly (readonly [s: number, cloth: Cloth])[];
  /** Heights at which a strap touches it. */
  held: readonly number[];
}

/** The cloth of the tank, the same laid double, the band that says what is inside, and tape. */
export type Cloth = 'plain' | 'double' | 'sign' | 'tape';

/** A place on a course: `f` runs from strap to strap of one bay, and `s` from the hem up. */
export function onCourse(
  size: TankSize,
  { line, swell, cushions = 1, waves = 0 }: Course,
  bay: number,
  f: number,
  s: number,
  against: readonly Solid[],
): Vector3 {
  const at = s * (line.length - 1);
  const i = Math.min(line.length - 2, Math.floor(at));
  const [a, b] = [line[i]!, line[i + 1]!];
  const free = Math.max(0, 1 - Math.abs(2 * f - 1) ** 2.4);
  // Every cushion is drawn in at its upper and its lower edge. The hem alone hangs loose.
  const within = s === 1 ? 1 : (s * cushions) % 1;
  const drawn = Math.sin(Math.PI * within) ** 0.6;
  const rise = s * cushions < 0.5 ? Math.max(0.45, drawn) : drawn;
  const t = (bay + f) / size.straps;
  const wide = lerp(a[0], b[0], at - i) + swell * free * rise;
  // Between two straps the hem hangs lower.
  const wave = waves * Math.sin(Math.PI * f * 2) ** 2 * Math.max(0, 1 - at) ** 2;
  const y = lerp(a[1], b[1], at - i) - 0.07 * free * (1 - s) ** 3 - wave;
  const loose = around(size, t, wide, Math.max(-0.02, y));
  const away = Math.min(9, ...against.map((solid) => solid(loose)));
  const held = 1 - smoothstep(0.04, 0.5, away);
  return held > 0 ? around(size, t, lerp(wide, size.radius + HELD_METERS, held), y) : loose;
}

/** The place on the front of the tank behind a point of the elevation. */
export function frontAt({ x: cx, z, radius }: TankSize, x: number, y: number): Spot {
  const share = Math.min(0.99, Math.max(-0.99, (x - cx) / radius));
  const normal = v(share, 0, Math.sqrt(1 - share * share));
  return { point: v(cx, y, z).addScaledVector(normal, radius), normal };
}
