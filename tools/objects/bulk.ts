/** Measures how high an object reaches over each square meter of its lot. */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { packBulk } from '../../src/view/objects/bulk.ts';
import { decodeCorners } from '../../src/view/objects/corners.ts';
import type { ObjectEntry } from '../../src/view/objects/manifest.ts';

/** Smaller things need no scaffold. */
const LEAST_METERS = 3;
/** Distance between two places on a triangle that are measured, in meters. */
const SAMPLED = 0.3;
/** Where only ropes and rails are, they count as something this high, which needs no cover. */
const THIN_METERS = 0.25;

/** The measure of an object whose files lie in `folder`, or undefined for what is small or moves. */
export function bulkIn(folder: string, { low, high, levels, joints }: ObjectEntry): string | undefined {
  if (Math.max(high[0] - low[0], high[2] - low[2]) < LEAST_METERS || joints?.bones) return undefined;
  const known = path.join(folder, 'bulk-2.txt');
  if (existsSync(known)) return readFileSync(known, 'utf8');
  // Plainer meshes have lost what is slim, such as a pipe on a roof.
  const { file, start, length } = levels[0]!;
  const packed = readFileSync(path.join(folder, file)).subarray(start, start + length);
  const { position, index, parts } = decodeCorners(new Uint8Array(gunzipSync(packed)));
  const [x, z] = [Math.floor(low[0]), Math.floor(low[2])];
  const [columns, rows] = [Math.ceil(high[0]) - x, Math.ceil(high[2]) - z];
  const heights = Array<number>(columns * rows).fill(0);
  const cornerAt = (i: number): [number, number, number] => {
    const at = index[i]! * 3;
    return [position[at]!, position[at + 1]!, position[at + 2]!];
  };
  // Thin bars and clear films come after the solid parts. They are only covered with these.
  for (let i = 0; i < index.length; i += 3) {
    const isSolid = i < parts[0];
    const [a, b, c] = [cornerAt(i), cornerAt(i + 1), cornerAt(i + 2)];
    const longest = Math.max(
      ...[a, b, c].map((p, k) => Math.hypot(...p.map((v, axis) => v - [b, c, a][k]![axis]!))),
    );
    const steps = Math.max(1, Math.ceil(longest / SAMPLED));
    for (let u = 0; u <= steps; u += 1)
      for (let v = 0; v <= steps - u; v += 1) {
        const [s, t] = [u / steps, v / steps];
        const [px, py, pz] = a.map((value, axis) => value * (1 - s - t) + b[axis]! * s + c[axis]! * t);
        const column = Math.min(columns - 1, Math.max(0, Math.floor(px! - x)));
        const row = Math.min(rows - 1, Math.max(0, Math.floor(pz! - z)));
        const cell = row * columns + column;
        if (isSolid || heights[cell]! > THIN_METERS) heights[cell] = Math.max(heights[cell]!, py!);
        else if (py! > 0) heights[cell] = Math.max(heights[cell]!, Math.min(py!, THIN_METERS));
      }
  }
  const text = packBulk({ x, z, columns, rows, heights });
  writeFileSync(known, text);
  return text;
}
