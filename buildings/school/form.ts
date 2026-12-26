import { Vector2, Vector3 } from 'three';
import { lerp } from '../../objects/src/kit/shapes';
import { alongLine } from '../hall-parts/outline';
import { crateSolid } from '../hall-parts/trim';
import type { Taut } from '../hall-parts/skin';

/** Middle of the tent on the ground, and of the lantern that pulls it up. */
export const TENT = { x: 3, z: -0.55, halfWidth: 7.9, halfDepth: 5.8 } as const;
export const LANTERN = { x: 0.6, z: -0.7, half: 1.3, bottom: 6.05, top: 8.3 } as const;
export const EAVE_METERS = 2.65;
export const COLLAR_METERS = 6.12;
/** The eave, as a share of the way up a strap. */
export const EAVE = 0.34;
/** From here to the collar, light shines through the skin. */
export const LIT_FROM = 0.8;
export const FLOOR_METERS = 0.4;

/** The crate that opens the classroom to the town. */
export const SHOW = {
  x: 2.9,
  width: 5.9,
  bottom: 0.2,
  top: 3.9,
  radius: 0.42,
  front: 6.1,
  back: 2.6,
} as const;
export const SHOW_MIDDLE = (SHOW.bottom + SHOW.top) / 2;

/** The crate with the door. */
export const DOOR = {
  x: 10.6,
  front: 5.0,
  depth: 3.7,
  width: 2.7,
  bottom: 0.18,
  top: 2.95,
} as const;

/** A rounded outline by the share of its length, so that straps stand at even distances. */
function outlineOf(halfX: number, halfZ: number, power: number): (t: number) => Vector2 {
  const count = 720;
  const line = alongLine(
    Array.from({ length: count + 1 }, (_, i) => {
      const angle = (i / count) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const r = (Math.abs(c / halfX) ** power + Math.abs(s / halfZ) ** power) ** (-1 / power);
      return new Vector2(c * r, s * r);
    }),
  );
  return (t) => line(t - Math.floor(t));
}

const foot = outlineOf(TENT.halfWidth, TENT.halfDepth, 2.7);
const collar = outlineOf(LANTERN.half + 0.12, LANTERN.half + 0.12, 7);

/** Height on the roof for a share of the way in, like cloth that hangs from a pole. */
const rise = (w: number): number => 0.42 * w + 0.58 * w ** 2.7;

/** A place on the taut skin: `t` runs around from the right over the front, `s` runs up. */
export function pointAt(t: number, s: number): Vector3 {
  const { x: fx, y: fz } = foot(t);
  if (s <= EAVE) {
    const share = s / EAVE;
    const out = 1 + 0.045 * (1 - share) ** 1.4;
    return new Vector3(TENT.x + fx * out, share * EAVE_METERS, TENT.z + fz * out);
  }
  const w = 1 - Math.max(0, 1 - (s - EAVE) / (1 - EAVE)) ** 1.12;
  const { x: cx, y: cz } = collar(t);
  return new Vector3(
    lerp(TENT.x + fx, LANTERN.x + cx, w),
    lerp(EAVE_METERS, COLLAR_METERS, rise(w)),
    lerp(TENT.z + fz, LANTERN.z + cz, w),
  );
}

export const taut: Taut = (t, s) => {
  const e = 0.0015;
  const [s0, s1] = s > 1 - e ? [s - e, s] : s < e ? [s, s + e] : [s - e / 2, s + e / 2];
  const along = pointAt(t + 0.0006, s).sub(pointAt(t - 0.0006, s));
  const up = pointAt(t, s1).sub(pointAt(t, s0));
  return { point: pointAt(t, s), normal: up.cross(along).normalize() };
};

/** Finds the place on the front of the skin that lies behind a point (x, y) of the elevation. */
export function frontAt(x: number, y: number): { t: number; s: number } {
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (pointAt(0.25, middle).y < y) low = middle;
    else high = middle;
  }
  const s = low;
  [low, high] = [0, 0.5];
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (pointAt(middle, s).x > x) low = middle;
    else high = middle;
  }
  return { t: low, s };
}

/** What the skin ends at: the crates, and the bars around them. */
export const SOLIDS = [
  crateSolid(
    [SHOW.x, SHOW_MIDDLE - 0.6],
    [SHOW.width + 0.1, SHOW.top - SHOW.bottom + 1.3],
    SHOW.radius + 0.05,
    [SHOW.back - 0.05, SHOW.front],
  ),
  crateSolid(
    [DOOR.x, (DOOR.bottom + DOOR.top) / 2 - 0.6],
    [DOOR.width + 0.1, DOOR.top - DOOR.bottom + 1.3],
    0.39,
    [DOOR.front - DOOR.depth - 0.05, DOOR.front],
  ),
] as const;

/** Finds the place on the right end of the skin at a depth z and a height y. */
export function rightAt(z: number, y: number): { t: number; s: number } {
  const { s } = frontAt(TENT.x, y);
  const isBehind = z < pointAt(0, s).z;
  let [low, high] = isBehind ? [0.75, 1] : [0, 0.25];
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (pointAt(middle, s).z < z) low = middle;
    else high = middle;
  }
  return { t: low, s };
}

/** Height of the skin above a point on the ground in front of the lantern. */
export function heightAt(x: number, z: number): number {
  let [low, high] = [0.02, COLLAR_METERS - 0.02];
  for (let i = 0; i < 20; i += 1) {
    const middle = (low + high) / 2;
    const { t, s } = frontAt(x, middle);
    if (pointAt(t, s).z > z) low = middle;
    else high = middle;
  }
  return low;
}
