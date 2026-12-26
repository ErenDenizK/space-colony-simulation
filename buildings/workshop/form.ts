import { Vector2, Vector3 } from 'three';
import { lerp } from '../../objects/src/kit/shapes';
import { RoundEnd } from '../hall-parts/ends';
import { alongLine, roundCorners } from '../hall-parts/outline';
import type { Taut } from '../hall-parts/skin';
import { crateSolid, type Solid } from '../hall-parts/trim';

/** The mouth of the hall, and how far it reaches back from there. */
export const MOUTH = { x: -0.7, z: 3.6 } as const;
/** The straight part of the hall, its round end, and the way over that end. */
const LONG = { straight: 7.4, cap: 2.1, turn: 3.0 } as const;
const END = new RoundEnd(LONG);
const WAY_METERS = END.wayMeters;
/** Where the round end begins, as a share of the way to the back. */
export const CAP = LONG.straight / WAY_METERS;
export const FLOOR_METERS = 0.12;

/** Outline of the mouth as seen from the front: high on the left, where the crane is. */
const OUTLINE = alongLine(
  roundCorners([
    { at: new Vector2(-6.0, 0), radius: 0 },
    { at: new Vector2(-5.35, 7.75), radius: 1.35 },
    { at: new Vector2(5.2, 5.5), radius: 1.25 },
    { at: new Vector2(5.95, 0), radius: 0 },
  ]),
);

/** A place on the outline of the mouth, from the foot on the left over the top to the right. */
export const outlineAt = (s: number): Vector2 => OUTLINE(s);

/** Direction away from the mouth in its plane. */
export function outwardAt(s: number): Vector2 {
  const along = outlineAt(Math.min(1, s + 0.004)).sub(outlineAt(Math.max(0, s - 0.004)));
  return new Vector2(-along.y, along.x).normalize();
}

/** Where the outline turns from the left wall into the roof, and from the roof into the right wall. */
export const LEFT_EAVE = 0.355;
export const RIGHT_EAVE = 0.76;

/** Height of a section as a share of the mouth: it falls steeply at first, like a raised lid. */
export function heightShare(t: number): number {
  return END.sizeAt(t * WAY_METERS, 2.4) * (0.62 + 0.38 * Math.max(0, 1 - t / CAP) ** 1.7);
}

const widthShare = (t: number): number => END.sizeAt(t * WAY_METERS, 2.8) * lerp(1, 0.92, t);
const depthAt = (t: number): number => MOUTH.z - END.distanceAt(t * WAY_METERS);

/** The share of the way from the mouth to the back at a depth z. */
export const placeOf = (z: number): number => END.wayTo(MOUTH.z - z) / WAY_METERS;

/** A place on the taut skin: `t` runs from the mouth to the back, `s` from left over to the right. */
export function pointAt(t: number, s: number): Vector3 {
  const { x, y } = outlineAt(s);
  return new Vector3(MOUTH.x + x * widthShare(t), y * heightShare(t), depthAt(t));
}

export const taut: Taut = (t, s) => {
  const e = 0.003;
  const back = pointAt(Math.min(0.9998, t + e), s).sub(pointAt(Math.max(0, t - e), s));
  // At its last point the hall has no width, so that is measured a little before.
  const near = Math.min(0.996, t);
  const over = pointAt(near, Math.min(1, s + e)).sub(pointAt(near, Math.max(0, s - e)));
  const point = pointAt(t, s);
  const normal = over.cross(back).normalize();
  return { point, normal };
};

/** Height of the skin above a place on the floor. */
export function heightAt(x: number, z: number): number {
  const t = placeOf(z);
  let [low, high] = [0.02, 0.98];
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (pointAt(t, middle).x < x) low = middle;
    else high = middle;
  }
  return pointAt(t, low).y;
}

/** The place on the right wall at a depth z and a height y. */
export function rightAt(z: number, y: number): { point: Vector3; normal: Vector3 } {
  const t = placeOf(z);
  let [low, high] = [RIGHT_EAVE, 1];
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (pointAt(t, middle).y > y) low = middle;
    else high = middle;
  }
  return taut(t, low);
}

/** The beam over the gate. Below it hangs the curtain, above it is lit cloth. */
export const LINTEL = { y: 5.02, height: 0.3 } as const;
/** The rail of the crane runs below the lintel and far out in front of the gate. */
export const RAIL = { x: -2.35, y: 4.68, from: 0.4, to: 7.0 } as const;

/** The crate with the door for people stands in the right wall. */
export const DOOR = {
  x: 6.2,
  front: 2.75,
  depth: 3.3,
  width: 2.5,
  bottom: 0.18,
  top: 2.95,
} as const;
export const DOOR_SOLID: Solid = crateSolid(
  [DOOR.x, (DOOR.bottom + DOOR.top) / 2 - 0.6],
  [DOOR.width + 0.1, DOOR.top - DOOR.bottom + 1.3],
  0.39,
  [DOOR.front - DOOR.depth - 0.05, DOOR.front + 0.05],
);
