/** Finds what a visitor points at in the picture: somebody, a stone, or a building. */

import { Vector2, Vector3, type PerspectiveCamera } from 'three';
import type { HeightProbe } from './places.ts';
import type { Errand } from './errands.ts';
import type { RemainKind } from './objects/remains/kinds.ts';

export type Asked =
  | {
      readonly kind: 'walker';
      readonly person: number;
      /** What they are out for, or null if nobody is left whom they could be. */
      readonly errand: Errand | null;
      readonly homeward: boolean;
    }
  | { readonly kind: 'sitters'; readonly people: readonly number[] }
  | { readonly kind: 'stone'; readonly person: number }
  | { readonly kind: 'structure'; readonly structure: number }
  /** What a blow has left in the street, with the number of the line in the log that tells of it. */
  | { readonly kind: 'remain'; readonly event: number; readonly of: RemainKind };

/** Where a camera goes for whoever wants to see more of it, or null if it is not one thing. */
export function targetOf(asked: Asked): { person: number } | { structure: number } | null {
  if (asked.kind === 'walker') return { person: asked.person };
  return asked.kind === 'structure' ? { structure: asked.structure } : null;
}

/** Something in the picture that can be asked about, as a box that stands on the ground. */
export interface Answering {
  readonly asked: Asked;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  /** Width, height, and depth in meters. */
  readonly size: readonly [number, number, number];
}

export interface Pointer {
  /** Pixels from the left and the upper edge of the picture. */
  x: number;
  y: number;
  /** Size of the picture in the same pixels. */
  width: number;
  height: number;
  /** A finger covers what it points at, so it may miss by more. */
  isFinger: boolean;
}

/** How far from somebody, and from a stone, a mouse and a finger may point, in pixels. */
const REACH = { walker: [24, 32], sitters: [40, 48], stone: [10, 20] } as const;
/** A building this much nearer than somebody hides them, in meters. */
const HIDES = 1.5;
/** Ground that rises this much over the line to somebody hides them, in meters. */
const HILL = 1;
/** Places on that line at which the ground is looked at. */
const STEPS = 24;

type Solid = Extract<Asked, { kind: 'structure' | 'remain' }>;
/** What a pointer has to hit, and what hides whatever is behind it. */
const isSolid = (asked: Asked): asked is Solid =>
  asked.kind === 'structure' || asked.kind === 'remain';

/** The nearest thing that a pointer means. People come before stones, and stones before walls. */
export function askAt(
  camera: PerspectiveCamera,
  pointer: Pointer,
  things: readonly Answering[],
  ground: HeightProbe = () => -Infinity,
): Asked | null {
  const from = camera.position;
  const isBehindHill = (to: Vector3): boolean =>
    Array.from({ length: STEPS - 1 }, (_, i) => from.clone().lerp(to, (i + 1) / STEPS)).some(
      ({ x, y, z }) => ground(x, z) > y + HILL,
    );
  const ray = new Vector3(
    (pointer.x / pointer.width) * 2 - 1,
    1 - (pointer.y / pointer.height) * 2,
    0.5,
  )
    .unproject(camera)
    .sub(from)
    .normalize();
  let wall: { asked: Asked; away: number } | null = null;
  for (const thing of things) {
    if (!isSolid(thing.asked) || !passesNear(ray, from, thing)) continue;
    const away = awayAlong(ray, from, thing);
    if (away === null || away >= (wall?.away ?? Infinity)) continue;
    wall = { asked: thing.asked, away };
  }
  // A hill before the nearest wall hides all others on this line as well.
  if (wall && isBehindHill(ray.clone().multiplyScalar(wall.away).add(from))) wall = null;
  const hidden = (wall?.away ?? Infinity) + HIDES;
  let best: { asked: Asked; miss: number } | null = null;
  const point = new Vector2(pointer.x, pointer.y);
  for (const { asked, x, y, z, size } of things) {
    if (isSolid(asked)) continue;
    const middle = new Vector3(x, y + size[1] / 2, z);
    if (middle.distanceTo(from) > hidden) continue;
    const seen = middle.clone().project(camera);
    if (seen.z > 1) continue;
    const at = new Vector2(((seen.x + 1) / 2) * pointer.width, ((1 - seen.y) / 2) * pointer.height);
    // Up close, somebody is larger than the reach of a pointer.
    const tall =
      size[1] / (new Vector3(x, y, z).distanceTo(from) * pixelsToMeters(camera, pointer));
    const reach = Math.max(REACH[asked.kind][pointer.isFinger ? 1 : 0], tall / 2);
    const miss = at.distanceTo(point) / reach + (asked.kind === 'stone' ? 1 : 0);
    if (miss - (asked.kind === 'stone' ? 1 : 0) > 1 || miss >= (best?.miss ?? Infinity)) continue;
    if (isBehindHill(middle)) continue;
    best = { asked, miss };
  }
  return best?.asked ?? wall?.asked ?? null;
}

/** Meters that one pixel covers, one meter in front of the eye. */
const pixelsToMeters = (camera: PerspectiveCamera, { height }: Pointer): number =>
  (2 * Math.tan((camera.fov * Math.PI) / 360)) / height;

/**
 * Whether a ray may meet a box at all. A large town has thousands of them, and this answers for
 * nearly all without turning anything.
 */
function passesNear(ray: Vector3, from: Vector3, { x, y, z, size }: Answering): boolean {
  const dx = x - from.x;
  const dy = y + size[1] / 2 - from.y;
  const dz = z - from.z;
  const along = dx * ray.x + dy * ray.y + dz * ray.z;
  const reach = (size[0] + size[1] + size[2]) / 2;
  return dx * dx + dy * dy + dz * dz - along * along <= reach * reach;
}

/** Meters along a ray to a box, or null if it misses. */
function awayAlong(ray: Vector3, from: Vector3, box: Answering): number | null {
  const up = new Vector3(0, 1, 0);
  const start = from
    .clone()
    .sub(new Vector3(box.x, box.y, box.z))
    .applyAxisAngle(up, -box.heading);
  const along = ray.clone().applyAxisAngle(up, -box.heading);
  const [width, height, depth] = box.size;
  const sides = [
    [start.x, along.x, -width / 2, width / 2],
    [start.y, along.y, 0, height],
    [start.z, along.z, -depth / 2, depth / 2],
  ] as const;
  let [near, far] = [0, Infinity];
  for (const [at, way, low, high] of sides) {
    if (Math.abs(way) < 1e-9) {
      if (at < low || at > high) return null;
      continue;
    }
    const [a, b] = [(low - at) / way, (high - at) / way];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : null;
}
