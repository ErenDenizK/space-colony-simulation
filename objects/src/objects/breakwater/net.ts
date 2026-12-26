/**
 * The net that eats the waves: a bag of cord, stuffed with weed. The weed swells out between the cords.
 */
import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { layRope, SEA, tube, weedTuft } from '../../kit/sea';
import { gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import { bindOval, v3 } from '../raft-stand/pieces';
import { type Bay, hasLost, PAIR, sagAt } from './bay';
import { BOOM, NET } from './plan';

/** Points along and across. One mesh of the net reaches over four of them, from corner to corner. */
const [LONG, WIDE, MESH] = [36, 12, 4];

/** Where the net of the worn length is torn, in its last bay. The weed has washed out of it there. */
const TEAR = { x: 1.05, z: -0.35, reach: 0.62 };

const tornAt = (bay: Bay, x: number, z: number): number =>
  hasLost(bay)
    ? 1 - smoothstep(0.55, 1, Math.hypot((x - TEAR.x) / 1.25, z - TEAR.z) / TEAR.reach)
    : 0;

/** Whether a cord runs through a point: 0 on a cord, and 1 in the middle of a mesh. */
function between(i: number, j: number): number {
  const wrap = (value: number): number => ((value % MESH) + MESH) % MESH;
  const [a, b] = [wrap(i + j), wrap(i - j)];
  if (a === 0 || b === 0) return 0;
  return a === 2 && b === 2 ? 1 : 0.62;
}

function surface(bay: Bay, random: () => number): Vector3[][] {
  // Some lumps are larger, because nobody stuffs a bag evenly.
  const lumps = Array.from({ length: 6 }, () => ({
    x: lerp(-NET.half, NET.half, random()),
    z: lerp(NET.back, NET.front, random()),
    high: lerp(-0.08, 0.13, random()),
  }));
  return Array.from({ length: LONG + 1 }, (_, i) => {
    const u = (2 * i) / LONG - 1;
    return Array.from({ length: WIDE + 1 }, (_, j) => {
      const v = j / WIDE;
      const ends = Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 7));
      const x = u * NET.half;
      const z = lerp(NET.front, NET.back, v) + (1 - ends) * 0.12 * (0.5 - v);
      const crown = Math.sin(Math.PI * lerp(0.04, 0.96, v)) ** 0.55 * lerp(0.35, 1, ends);
      const lump = lumps.reduce(
        (sum, one) => sum + one.high * Math.exp(-((x - one.x) ** 2 + (z - one.z) ** 2) / 0.12),
        0,
      );
      const torn = tornAt(bay, x, z);
      const y = -0.17 + (0.41 + lump) * crown + 0.055 * between(i, j) * crown;
      return v3(x, y - sagAt(bay, x) * v * 0.8 - 0.3 * torn, z);
    });
  });
}

/** The cords, along both diagonals of the points. */
function cordsOf(rows: readonly Vector3[][]): Vector3[][] {
  const cords: Vector3[][] = [];
  for (const way of [1, -1])
    for (let start = -WIDE * 2; start <= LONG + WIDE * 2; start += MESH) {
      const path: Vector3[] = [];
      for (let j = 0; j <= WIDE; j += 1) {
        const i = start + way * j;
        if (i < 0 || i > LONG) continue;
        path.push(rows[i]![j]!.clone().add(v3(0, 0.013, 0)));
      }
      if (path.length > 2) cords.push(path);
    }
  return cords;
}

export function addNet(parts: PartBin, bay: Bay, random: () => number): void {
  const rows = surface(bay, random);
  const fresh = shade(blend(PALETTE.leafDark, PALETTE.woodDark, 0.22), 0.9);
  const dry = shade(blend(PALETTE.leafDark, PALETTE.webbing, 0.5), 1.1);
  const wide = WIDE + 1;
  const keep = (i: number, j: number): boolean => {
    const { x, z } = rows[i]![j]!.clone().lerp(rows[i + 1]![j + 1]!, 0.5);
    return tornAt(bay, x, z) < 0.6;
  };
  parts.add('cloth', gridSurface(rows, { flip: true, keep }), (p, _n, index) => {
    const [i, j] = [Math.floor(index / wide), index % wide];
    const high = smoothstep(0.02, 0.26, p.y);
    const patch = 0.5 + 0.5 * Math.sin(p.x * 2.3 + p.z * 4 + bay.bay * 2.1);
    const tone = blend(fresh, dry, high * lerp(0.25, 0.8, patch));
    // It is darkest where the cord cuts in.
    return tone.multiplyScalar(lerp(0.5, 1.05, between(i, j)) * lerp(0.6, 1, high));
  });
  const cord = blend(SEA.rope, SEA.oldRope, bay.isWorn ? 0.8 : 0.35);
  for (const path of cordsOf(rows)) {
    // Where the net is torn, its cords end.
    let run: Vector3[] = [];
    const lay = (): void => {
      if (run.length > 1)
        parts.add('rope', tube(run, 0.0115, 3), shade(cord, run[0]!.y < -0.05 ? 0.85 : 1));
      run = [];
    };
    for (const point of path) {
      if (tornAt(bay, point.x, point.z) > 0.5) lay();
      else run.push(point);
    }
    lay();
  }
  addEdges(parts, bay, rows);
  const loose = hasLost(bay) ? 9 : 4;
  for (let k = 0; k < loose; k += 1) {
    const [i, j] = [4 + Math.floor(random() * (LONG - 8)), 3 + Math.floor(random() * (WIDE - 5))];
    const root = rows[i]![j]!.clone().add(v3(0, 0.02, 0));
    weedTuft(parts, { root, length: 0.16, count: 6, spread: 0.16 }, random);
  }
}

/** A stout rope runs through the edges. From it, short ties lead to the boom and to the straps. */
function addEdges(parts: PartBin, bay: Bay, rows: readonly Vector3[][]): void {
  const color = SEA.oldRope;
  for (const j of [0, WIDE])
    layRope(
      parts,
      rows.filter((_, i) => i % 3 === 0).map((row) => row[j]!.clone()),
      { radius: 0.021, color: shade(color, 0.6) },
    );
  for (const x of [-1.62, -0.78, 0.36, 1.56]) {
    const i = Math.round(((x / NET.half + 1) / 2) * LONG);
    const knot = rows[i]![WIDE - 1]!;
    const boom = v3(knot.x, BOOM.y - sagAt(bay, knot.x), BOOM.z);
    if (tornAt(bay, knot.x, knot.z) > 0.3) continue;
    layRope(parts, [knot, boom.clone().add(v3(0, 0.03, 0.105))], {
      radius: 0.011,
      color: SEA.rope,
    });
    bindOval(parts, boom, v3(1, 0, 0), PAIR, { radius: 0.012, turns: 1 });
  }
}
