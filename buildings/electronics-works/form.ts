import { Vector2, Vector3 } from 'three';
import { roundedRectangle } from '../../objects/src/kit/shapes';
import { alongLine } from '../hall-parts/outline';
import type { Taut } from '../hall-parts/skin';
import { crateSolid, type Solid } from '../hall-parts/trim';

/** The body stands on feet with dampers, so that no step outside shakes what is made inside. */
export const BODY = {
  x: -0.55,
  z: -0.35,
  halfWidth: 5.95,
  halfDepth: 3.75,
  radius: 1.75,
  bottom: 0.62,
  eave: 3.2,
  top: 4.16,
} as const;
/** How far the roof deck lies inside the walls. */
const INSET = 1.35;
export const DECK = {
  halfWidth: BODY.halfWidth - INSET,
  halfDepth: BODY.halfDepth - INSET,
  radius: BODY.radius - INSET,
  top: BODY.top + 0.1,
} as const;
export const FLOOR_METERS = 0.84;
/** Share of a strap that lies on the wall. The rest bends over the shoulder to the roof deck. */
export const EAVE = 0.6;

const OUTLINE = (() => {
  const points = roundedRectangle(BODY.halfWidth * 2, BODY.halfDepth * 2, BODY.radius, 20);
  // From the middle of the right end, over the front to the left.
  const start = points.reduce(
    (best, p, i) => (p.x > 0 && Math.abs(p.y) < Math.abs(points[best]!.y) - 1e-6 ? i : best),
    points.findIndex((p) => p.x > 0),
  );
  const turned = [...points.slice(start), ...points.slice(0, start)];
  const line = [new Vector2(BODY.halfWidth, 0), ...turned.filter((p) => Math.abs(p.y) > 1e-6)];
  if (line[1]!.y < 0) line.splice(1, line.length - 1, ...line.slice(1).reverse());
  return alongLine([...line, line[0]!.clone()]);
})();
const outlineAt = (t: number): Vector2 => OUTLINE(t - Math.floor(t));

/** A place on the taut skin: `t` runs around from the right over the front, `s` runs up. */
export function pointAt(t: number, s: number): Vector3 {
  const p = outlineAt(t);
  if (s <= EAVE)
    return new Vector3(
      BODY.x + p.x,
      BODY.bottom + (s / EAVE) * (BODY.eave - BODY.bottom),
      BODY.z + p.y,
    );
  const along = outlineAt(t + 0.002)
    .sub(outlineAt(t - 0.002))
    .normalize();
  const bend = ((s - EAVE) / (1 - EAVE)) * (Math.PI / 2);
  const inset = INSET * (1 - Math.cos(bend));
  return new Vector3(
    BODY.x + p.x - along.y * inset,
    BODY.eave + (BODY.top - BODY.eave) * Math.sin(bend),
    BODY.z + p.y + along.x * inset,
  );
}

export const taut: Taut = (t, s) => {
  const e = 0.002;
  const along = pointAt(t + e, s).sub(pointAt(t - e, s));
  const up = pointAt(t, Math.min(1, s + e)).sub(pointAt(t, Math.max(0, s - e)));
  return { point: pointAt(t, s), normal: up.cross(along).normalize() };
};

const shareAt = (y: number): number =>
  (EAVE * (Math.min(BODY.eave, Math.max(BODY.bottom, y)) - BODY.bottom)) /
  (BODY.eave - BODY.bottom);

/** The place on the wall behind a point of the elevation. */
export function frontAt(x: number, y: number): { point: Vector3; normal: Vector3 } {
  let [low, high] = [0, 0.5];
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (pointAt(middle, 0).x > x) low = middle;
    else high = middle;
  }
  return taut(low, shareAt(y));
}

/** The place on the right end at a depth z and a height y. */
export function rightAt(z: number, y: number): { point: Vector3; normal: Vector3 } {
  let [low, high] = [-0.25, 0.25];
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (pointAt(middle, 0).z < z) low = middle;
    else high = middle;
  }
  return taut(low, shareAt(y));
}

/** One long, narrow window, at the height of eyes that look at a bench. */
export const SLIT = {
  x: -0.55,
  y: 2.24,
  width: 8.7,
  height: 1.2,
  radius: 0.3,
  front: 3.78,
  back: 2.55,
} as const;

/** The lock stands at the right end. Nobody comes in with the dust of the road on. */
export const DOOR = {
  x: 6.75,
  front: 2.15,
  depth: 3.5,
  width: 2.5,
  bottom: 0.62,
  top: 3.36,
  floor: 0.84,
} as const;

export const SOLIDS: readonly Solid[] = [
  crateSolid([SLIT.x, SLIT.y], [SLIT.width + 0.1, SLIT.height + 0.1], SLIT.radius + 0.05, [
    SLIT.back,
    SLIT.front,
  ]),
  crateSolid(
    [DOOR.x, (DOOR.bottom + DOOR.top) / 2 - 0.6],
    [DOOR.width + 0.1, DOOR.top - DOOR.bottom + 1.3],
    0.39,
    [DOOR.front - DOOR.depth - 0.05, DOOR.front + 0.05],
  ),
];
