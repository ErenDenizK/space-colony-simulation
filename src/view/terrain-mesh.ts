/**
 * One mesh for the whole planet, finest at the settlement.
 *
 * Rings around a focus grow at a constant ratio, so every triangle covers
 * about the same angle seen from the focus. Since a descent always ends at the
 * settlement, this mesh never has to change during one: there are no levels
 * of detail to switch, and so nothing that could pop or crack. A settlement
 * that moves gets a new mesh around its new place.
 */

import { directionFromSite, type SiteFrame, type Terrain } from './terrain.ts';

export interface TerrainMeshData {
  /** Positions relative to the settlement, in meters. */
  positions: Float32Array<ArrayBuffer>;
  normals: Int16Array<ArrayBuffer>;
  /** Rock, dune crest, soft patch, and openness to the sky, from 0 to 255. */
  ground: Uint8Array<ArrayBuffer>;
  /** Height above the sea in meters, cut off at 100. */
  sea: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
}

/** Distance of the first ring from the focus, in meters. */
const FIRST_RING = 1.2;

export function buildTerrainMesh(
  terrain: Terrain,
  frame: SiteFrame,
  segments: number,
): TerrainMeshData {
  const R = terrain.look.radius;
  const ratio = 1 + (Math.PI * 2) / segments;
  const radii: number[] = [];
  for (let r = FIRST_RING; r < R * Math.PI * 0.985; ) {
    radii.push(r);
    // Beyond a quarter of the way around, rings shrink again, so keep the step.
    r += Math.min(r, R * 1.3) * (ratio - 1);
  }
  const rings = radii.length;
  const count = rings * segments + 2;
  const positions = new Float32Array(count * 3);
  const heights = new Float32Array(count);
  const ground = new Uint8Array(count * 4);
  const sea = new Float32Array(count);

  const place = (index: number, x: number, y: number, z: number, spacing: number): void => {
    // The site's frame has its origin at the settlement, so the center is far below.
    const direction = directionFromSite(frame, x, y - frame.distance, z);
    const s = terrain.sample(direction, spacing);
    const distance = R + s.height;
    const length = Math.sqrt(x * x + y * y + z * z);
    positions[index * 3] = (x / length) * distance;
    positions[index * 3 + 1] = (y / length) * distance - frame.distance;
    positions[index * 3 + 2] = (z / length) * distance;
    heights[index] = s.height;
    ground[index * 4] = Math.round(s.rock * 255);
    ground[index * 4 + 1] = Math.round(s.dune * 255);
    ground[index * 4 + 2] = Math.round(s.patch * 255);
    ground[index * 4 + 3] = 255;
    sea[index] = Math.min(s.aboveSea, 100);
  };

  place(0, 0, 1, 0, 1);
  for (let i = 0; i < rings; i += 1) {
    const angle = radii[i]! / R;
    const out = Math.sin(angle);
    const up = Math.cos(angle);
    const spacing = Math.max(radii[i]! * (ratio - 1), 0.5);
    for (let j = 0; j < segments; j += 1) {
      // Every other ring turns by half a step, which keeps triangles even.
      const turn = ((j + (i % 2) * 0.5) / segments) * Math.PI * 2;
      place(1 + i * segments + j, out * Math.cos(turn), up, out * Math.sin(turn), spacing);
    }
  }
  const last = count - 1;
  place(last, 0, -1, 0, 400);

  // Openness: how much of the sky the surrounding ground leaves free.
  for (let i = 0; i < rings; i += 1) {
    const spacing = radii[i]! * (ratio - 1);
    for (let j = 0; j < segments; j += 1) {
      const index = 1 + i * segments + j;
      const own = heights[index]!;
      let blocked = 0;
      for (const reach of [2, 5, 12]) {
        const across = reach * spacing;
        const inner = Math.max(0, i - reach);
        const outer = Math.min(rings - 1, i + reach);
        const left = (j + segments - reach) % segments;
        const right = (j + reach) % segments;
        blocked +=
          Math.max(0, (heights[1 + inner * segments + j]! - own) / across) +
          Math.max(0, (heights[1 + outer * segments + j]! - own) / across) +
          Math.max(0, (heights[1 + i * segments + left]! - own) / across) +
          Math.max(0, (heights[1 + i * segments + right]! - own) / across);
      }
      ground[index * 4 + 3] = Math.round(255 / (1 + blocked * 0.16));
    }
  }

  const indices = new Uint32Array((rings - 1) * segments * 6 + segments * 6);
  let cursor = 0;
  const triangle = (a: number, b: number, c: number): void => {
    indices[cursor] = a;
    indices[cursor + 1] = b;
    indices[cursor + 2] = c;
    cursor += 3;
  };
  for (let j = 0; j < segments; j += 1) triangle(0, 1 + ((j + 1) % segments), 1 + j);
  for (let i = 0; i < rings - 1; i += 1) {
    for (let j = 0; j < segments; j += 1) {
      const next = (j + 1) % segments;
      const a = 1 + i * segments + j;
      const b = 1 + i * segments + next;
      const c = 1 + (i + 1) * segments + j;
      const d = 1 + (i + 1) * segments + next;
      if (i % 2 === 0) {
        triangle(a, b, c);
        triangle(b, d, c);
      } else {
        triangle(a, b, d);
        triangle(a, d, c);
      }
    }
  }
  const outerRing = 1 + (rings - 1) * segments;
  for (let j = 0; j < segments; j += 1)
    triangle(last, outerRing + j, outerRing + ((j + 1) % segments));

  return { positions, normals: smoothNormals(positions, indices), ground, sea, indices };
}

function smoothNormals(
  positions: Float32Array,
  indices: Uint32Array,
): Int16Array<ArrayBuffer> {
  const sums = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3;
    const b = indices[i + 1]! * 3;
    const c = indices[i + 2]! * 3;
    const ux = positions[b]! - positions[a]!;
    const uy = positions[b + 1]! - positions[a + 1]!;
    const uz = positions[b + 2]! - positions[a + 2]!;
    const vx = positions[c]! - positions[a]!;
    const vy = positions[c + 1]! - positions[a + 1]!;
    const vz = positions[c + 2]! - positions[a + 2]!;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) {
      sums[v] = sums[v]! + nx;
      sums[v + 1] = sums[v + 1]! + ny;
      sums[v + 2] = sums[v + 2]! + nz;
    }
  }
  const normals = new Int16Array(positions.length);
  for (let i = 0; i < sums.length; i += 3) {
    const x = sums[i]!;
    const y = sums[i + 1]!;
    const z = sums[i + 2]!;
    const length = Math.sqrt(x * x + y * y + z * z) || 1;
    normals[i] = Math.round((x / length) * 32767);
    normals[i + 1] = Math.round((y / length) * 32767);
    normals[i + 2] = Math.round((z / length) * 32767);
  }
  return normals;
}
