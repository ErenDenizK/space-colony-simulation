/**
 * Finds what a ray meets first in a mesh of many triangles.
 *
 * Triangles are sorted into nested boxes, all in flat arrays, because millions
 * of rays go through here whenever the objects are made.
 */

const LEAF = 4;

export class RayTree {
  /** Lower and upper corner of each box. */
  private readonly boxes: Float32Array;
  /** For a leaf the first triangle, otherwise the second child. The first child follows its parent. */
  private readonly next: Int32Array;
  /** Triangles in a leaf, or 0. */
  private readonly held: Uint8Array;
  /** First corner and two sides of each triangle. */
  private readonly triangles: Float32Array;
  private readonly stack = new Int32Array(64);

  /** `places` holds nine numbers for each triangle. */
  constructor(places: Float32Array) {
    const count = places.length / 9;
    const order = Uint32Array.from({ length: count }, (_, i) => i);
    const middles = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1)
      for (let k = 0; k < 3; k += 1)
        middles[i * 3 + k] = (places[i * 9 + k]! + places[i * 9 + 3 + k]! + places[i * 9 + 6 + k]!) / 3;
    const boxes: number[] = [];
    const next: number[] = [];
    const held: number[] = [];
    const divide = (from: number, to: number): void => {
      const node = next.length;
      const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      const spread = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = from; i < to; i += 1) {
        const t = order[i]!;
        for (let k = 0; k < 9; k += 1) {
          const value = places[t * 9 + k]!;
          const axis = k % 3;
          if (value < box[axis]!) box[axis] = value;
          if (value > box[axis + 3]!) box[axis + 3] = value;
        }
        for (let axis = 0; axis < 3; axis += 1) {
          const value = middles[t * 3 + axis]!;
          if (value < spread[axis]!) spread[axis] = value;
          if (value > spread[axis + 3]!) spread[axis + 3] = value;
        }
      }
      boxes.push(...box);
      next.push(from);
      held.push(to - from);
      if (to - from <= LEAF) return;
      const sides = [0, 1, 2].map((axis) => spread[axis + 3]! - spread[axis]!);
      const axis = sides.indexOf(Math.max(...sides));
      // Half of the triangles go to each side. The best cut by cost would gain little here.
      const half = (from + to) >> 1;
      order.subarray(from, to).sort((a, b) => middles[a * 3 + axis]! - middles[b * 3 + axis]!);
      held[node] = 0;
      divide(from, half);
      next[node] = next.length;
      divide(half, to);
    };
    if (count > 0) divide(0, count);
    this.boxes = Float32Array.from(boxes);
    this.next = Int32Array.from(next);
    this.held = Uint8Array.from(held);
    this.triangles = new Float32Array(places.length);
    order.forEach((t, i) => {
      for (let k = 0; k < 3; k += 1) {
        const corner = places[t * 9 + k]!;
        this.triangles[i * 9 + k] = corner;
        this.triangles[i * 9 + 3 + k] = places[t * 9 + 3 + k]! - corner;
        this.triangles[i * 9 + 6 + k] = places[t * 9 + 6 + k]! - corner;
      }
    });
  }

  /** Distance to the first triangle in the direction d, or `farthest` if there is none before it. */
  distance(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    farthest: number,
  ): number {
    const { boxes, next, held, triangles, stack } = this;
    if (next.length === 0) return farthest;
    const ix = 1 / (dx || 1e-9);
    const iy = 1 / (dy || 1e-9);
    const iz = 1 / (dz || 1e-9);
    let nearest = farthest;
    let top = 0;
    let node = 0;
    for (;;) {
      const b = node * 6;
      const x0 = (boxes[b]! - ox) * ix;
      const x1 = (boxes[b + 3]! - ox) * ix;
      const y0 = (boxes[b + 1]! - oy) * iy;
      const y1 = (boxes[b + 4]! - oy) * iy;
      const z0 = (boxes[b + 2]! - oz) * iz;
      const z1 = (boxes[b + 5]! - oz) * iz;
      const enter = Math.max(x0 < x1 ? x0 : x1, y0 < y1 ? y0 : y1, z0 < z1 ? z0 : z1, 0);
      const leave = Math.min(x0 < x1 ? x1 : x0, y0 < y1 ? y1 : y0, z0 < z1 ? z1 : z0, nearest);
      if (enter <= leave) {
        const many = held[node]!;
        if (many === 0) {
          stack[top] = next[node]!;
          top += 1;
          node += 1;
          continue;
        }
        for (let t = next[node]! * 9, end = t + many * 9; t < end; t += 9) {
          const ax = triangles[t + 3]!;
          const ay = triangles[t + 4]!;
          const az = triangles[t + 5]!;
          const bx = triangles[t + 6]!;
          const by = triangles[t + 7]!;
          const bz = triangles[t + 8]!;
          const px = dy * bz - dz * by;
          const py = dz * bx - dx * bz;
          const pz = dx * by - dy * bx;
          const area = ax * px + ay * py + az * pz;
          if (area > -1e-12 && area < 1e-12) continue;
          const scale = 1 / area;
          const sx = ox - triangles[t]!;
          const sy = oy - triangles[t + 1]!;
          const sz = oz - triangles[t + 2]!;
          const u = (sx * px + sy * py + sz * pz) * scale;
          if (u < 0 || u > 1) continue;
          const qx = sy * az - sz * ay;
          const qy = sz * ax - sx * az;
          const qz = sx * ay - sy * ax;
          const v = (dx * qx + dy * qy + dz * qz) * scale;
          if (v < 0 || u + v > 1) continue;
          const away = (bx * qx + by * qy + bz * qz) * scale;
          if (away > 0 && away < nearest) nearest = away;
        }
      }
      if (top === 0) return nearest;
      top -= 1;
      node = stack[top]!;
    }
  }
}
