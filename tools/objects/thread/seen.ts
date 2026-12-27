/** How much of the lit rooms an eye outside can see, for a mesh and a direction. */

import { FINISH } from '../../../src/view/objects/model.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';

/** Side of a cell of the picture, in meters. */
const CELL = 0.05;

/**
 * Square meters of rooms and lamps that show from far away, for an eye on the ground that looks
 * along `heading`. Whatever stands before them hides them, but for glass and films.
 */
export function roomsSeen({ corners, indices }: RawMesh, heading: number): number {
  // From afar, nothing at all may be left of a thin thing.
  if (indices.length === 0) return 0;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const count = corners.length / STRIDE;
  const flat = new Float32Array(count * 3);
  const low = [Infinity, Infinity];
  const high = [-Infinity, -Infinity];
  for (let i = 0; i < count; i += 1) {
    const [x, y, z] = [corners[i * STRIDE]!, corners[i * STRIDE + 1]!, corners[i * STRIDE + 2]!];
    const across = (cos * x - sin * z) / CELL;
    flat.set([across, y / CELL, sin * x + cos * z], i * 3);
    [across, y / CELL].forEach((value, k) => {
      low[k] = Math.min(low[k]!, value);
      high[k] = Math.max(high[k]!, value);
    });
  }
  const [left, foot] = [Math.floor(low[0]!), Math.floor(low[1]!)];
  const wide = Math.ceil(high[0]!) - left + 1;
  const tall = Math.ceil(high[1]!) - foot + 1;
  const depth = new Float32Array(wide * tall).fill(-Infinity);
  const isRoom = new Uint8Array(wide * tall);
  for (let i = 0; i < indices.length; i += 3) {
    const finish = corners[indices[i]! * STRIDE + AT.finish]!;
    if (finish === FINISH.film) continue;
    const isLit = finish === FINISH.room || finish === FINISH.lamp ? 1 : 0;
    const [a, b, c] = [indices[i]! * 3, indices[i + 1]! * 3, indices[i + 2]! * 3];
    const [ax, ay, bx, by, cx, cy] = [flat[a]!, flat[a + 1]!, flat[b]!, flat[b + 1]!, flat[c]!, flat[c + 1]!];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (area === 0) continue;
    for (let y = Math.ceil(Math.min(ay, by, cy) - 0.5); y + 0.5 <= Math.max(ay, by, cy); y += 1)
      for (let x = Math.ceil(Math.min(ax, bx, cx) - 0.5); x + 0.5 <= Math.max(ax, bx, cx); x += 1) {
        const [px, py] = [x + 0.5, y + 0.5];
        const u = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area;
        const v = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const near = u * flat[a + 2]! + v * flat[b + 2]! + (1 - u - v) * flat[c + 2]!;
        const at = (y - foot) * wide + x - left;
        if (near <= depth[at]!) continue;
        depth[at] = near;
        isRoom[at] = isLit;
      }
  }
  return isRoom.reduce((sum, one) => sum + one, 0) * CELL * CELL;
}

/** From this error on, an object is so far away that all of its light is a few pixels. */
const FAR = 1;
/** In a mesh as plain as this, a home is about twenty pixels wide, and more may show. */
const COARSE = 0.5;
/** Square meters of light that nobody misses at a wall: a pane that a curtain half covers. */
const PANE = 0.2;
/** Directions from which a home is looked at. */
export const HEADINGS = [0, 1, -1, 2, -2, 4].map((k) => (k * Math.PI) / 4);

/** How much of the lit rooms a mesh with some error may show at most, where the finest one shows `near`. */
export const mostSeen = (near: number, error: number): number =>
  error >= FAR ? Infinity : 1.35 * near + PANE + (error >= COARSE ? 4 : 2) * error;
