import { type BufferGeometry, ExtrudeGeometry, Quaternion, Shape, Vector2, Vector3 } from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { smoothTurned } from '../../kit/hard-space';
import { roundedRectangle } from '../../kit/shapes';

/** Corner of an outline: where it is, and how far it is rounded. */
export type Corner = readonly [a: number, b: number, round?: number];

/**
 * Rounds the corners of an outline. Each arc gets short straight pieces beside it, so that light
 * turns within the arc and leaves the faces flat.
 */
export function roundedOutline(
  corners: readonly Corner[],
  options: { steps?: number; isClosed?: boolean } = {},
): [number, number][] {
  const { steps = 5, isClosed = false } = options;
  const points: [number, number][] = [];
  corners.forEach(([x, y, round = 0], i) => {
    const isEnd = !isClosed && (i === 0 || i === corners.length - 1);
    if (round <= 0 || isEnd) {
      points.push([x, y]);
      return;
    }
    const here = new Vector2(x, y);
    const [px, py] = corners[(i + corners.length - 1) % corners.length]!;
    const [nx, ny] = corners[(i + 1) % corners.length]!;
    const back = new Vector2(px, py).sub(here);
    const on = new Vector2(nx, ny).sub(here);
    const cut = (way: Vector2, meters: number): Vector2 =>
      here.clone().addScaledVector(way.clone().normalize(), Math.min(meters, way.length() * 0.49));
    const [from, to] = [cut(back, round), cut(on, round)];
    const [before, after] = [cut(back, round * 1.25), cut(on, round * 1.25)];
    points.push([before.x, before.y]);
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const [a, b, c] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
      points.push([from.x * a + x * b + to.x * c, from.y * a + y * b + to.y * c]);
    }
    points.push([after.x, after.y]);
  });
  return points;
}

/** A part from a lathe: corners are [radius, distance along the axis]. */
export function lathe(
  corners: readonly Corner[],
  at: Vector3,
  axis: Vector3,
  sides = 28,
  steps = 1,
): BufferGeometry {
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), axis.clone().normalize());
  return smoothTurned(roundedOutline(corners, { steps }), sides)
    .applyQuaternion(turn)
    .translate(at.x, at.y, at.z);
}

/** A forged or milled plate: an outline with thickness and a bevel all around, crisp where it bends. */
export function forged(
  outline: readonly Vector2[] | Shape,
  thickness: number,
  bevel = 0.003,
  options: { curveSegments?: number; bevelSegments?: number } = {},
): BufferGeometry {
  const shape = outline instanceof Shape ? outline : new Shape([...outline]);
  const solid = new ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: options.bevelSegments ?? 1,
    curveSegments: options.curveSegments ?? 16,
  }).translate(0, 0, bevel);
  return toCreasedNormals(solid, 0.55);
}

/** A forged plate with round corners, its back on z = 0. */
export const slab = (
  width: number,
  height: number,
  radius: number,
  thickness: number,
  bevel = 0.003,
  cornerSteps = 6,
): BufferGeometry => forged(roundedRectangle(width, height, radius, cornerSteps), thickness, bevel);

/** Head of a socket screw: a turned cap with a dark hole for the key. Returns both. */
export function screwHead(
  at: Vector3,
  axis: Vector3,
  radius: number,
  height: number,
): { cap: BufferGeometry; hole: BufferGeometry } {
  const cap = lathe(
    [
      [radius, 0],
      [radius, height * 0.8],
      [radius * 0.84, height],
      [radius * 0.5, height],
      [radius * 0.5, height * 0.5],
    ],
    at,
    axis,
    14,
  );
  const hole = lathe(
    [
      [radius * 0.52, 0],
      [0.0002, 0.0001],
    ],
    at.clone().addScaledVector(axis.clone().normalize(), height * 0.62),
    axis,
    6,
    1,
  );
  return { cap, hole };
}
