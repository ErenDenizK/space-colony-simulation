import type { Vector3 } from 'three';

/** Repeatable number for one cell of space, from 0 to 1. */
function hash(x: number, y: number, z: number, salt: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + salt * 53.3) * 43758.5453;
  return value - Math.floor(value);
}

export interface Clump {
  /** 1 on top of a clump of leaves, 0 in the hollow between two. */
  rise: number;
  /** Differs from clump to clump, from 0 to 1. */
  own: number;
}

/**
 * Leaves crowd around the ends of shoots, so a bush is a heap of round clumps with dark hollows
 * between them. Every place in space belongs to the nearest of many scattered middles, so clumps
 * run over edges and around ends without a seam.
 */
export function clumpAt({ x, y, z }: Vector3, size: number, seed: number): Clump {
  const [cx, cy, cz] = [x, y, z].map((value) => Math.floor(value / size)) as [
    number,
    number,
    number,
  ];
  let nearest = Infinity;
  let own = 0;
  for (let i = cx - 1; i <= cx + 1; i += 1)
    for (let j = cy - 1; j <= cy + 1; j += 1)
      for (let k = cz - 1; k <= cz + 1; k += 1) {
        const at = (cell: number, salt: number): number =>
          (cell + 0.2 + 0.6 * hash(i, j, k, seed + salt)) * size;
        const away = Math.hypot(at(i, 1) - x, at(j, 2) - y, at(k, 3) - z);
        if (away >= nearest) continue;
        nearest = away;
        own = hash(i, j, k, seed + 4);
      }
  return { rise: Math.max(0, 1 - (nearest / (size * 0.92)) ** 2), own };
}
