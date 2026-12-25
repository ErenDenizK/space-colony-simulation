import type { Corners } from './corners.ts';

/** A corner that gets less than this share of the light around its neighbors counts as buried. */
const LEAST = 0.72;

/**
 * Takes stains off the light that each corner of a mesh stores. Where a strap or a bolt goes
 * through cloth, one corner of the cloth lies inside it and is dark, although all around it are
 * bright. On a large smooth wall, that looks like mold. Changes the mesh.
 */
export function removeStains({ normal, index, parts }: Corners): void {
  const count = normal.length / 4;
  const sum = new Float32Array(count);
  const seen = new Uint16Array(count);
  for (let i = 0; i < parts[0]; i += 3) {
    const [a, b, c] = [index[i]!, index[i + 1]!, index[i + 2]!];
    const [la, lb, lc] = [normal[a * 4 + 3]!, normal[b * 4 + 3]!, normal[c * 4 + 3]!];
    sum[a]! += lb + lc;
    sum[b]! += la + lc;
    sum[c]! += la + lb;
    seen[a]! += 2;
    seen[b]! += 2;
    seen[c]! += 2;
  }
  for (let i = 0; i < count; i += 1) {
    if (seen[i] === 0) continue;
    const least = Math.round((LEAST * sum[i]!) / seen[i]!);
    if (normal[i * 4 + 3]! < least) normal[i * 4 + 3] = least;
  }
}
