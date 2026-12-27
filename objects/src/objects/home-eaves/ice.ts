import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { blend, shade } from '../../kit/palette';
import { clamp01, lerp } from '../../kit/shapes';
import type { LitParts } from './lit';
import { freeSpans, type Hole, ticks } from './shapes';
import { at } from './things';
import { FROST, ICE, ICE_DEEP } from './tints';

/** Sawn ice stands this thick, and always clear of whatever is warm. */
export const ICE_THICK = 0.15;
const BEVEL = 0.014;
const GRID = 0.1;

export interface IceWall {
  axis: 'x' | 'z';
  /** Which way is out along the other axis, and where the outer face lies there. */
  out: -1 | 1;
  face: number;
  thick?: number;
  /** Places of the posts behind it. Their shade shows in the blocks. */
  posts?: readonly number[];
  /** How much light of the rooms arrives behind a place, from 0 to 1. */
  light: (along: number, y: number) => number;
}

/** One block with crisp sawn edges, its face fine enough to carry a gradient. */
function addBlock(
  ice: LitParts,
  wall: IceWall,
  [a, b, y0, y1]: readonly [number, number, number, number],
  own: number,
): void {
  const { axis, out, face, thick = ICE_THICK, posts = [], light } = wall;
  const lay = (along: number, y: number, deep: number): Vector3 =>
    axis === 'x' ? at(along, y, face - out * deep) : at(face - out * deep, y, along);
  const us = [a, ...ticks(a + BEVEL, b - BEVEL, GRID), b];
  const vs = [y0, ...ticks(y0 + BEVEL, y1 - BEVEL, GRID), y1];
  const positions: number[] = [];
  const indices: number[] = [];
  const sheet = (rows: Vector3[][], flip: boolean): void => {
    const first = positions.length / 3;
    const wide = rows[0]!.length;
    for (const row of rows) for (const p of row) positions.push(p.x, p.y, p.z);
    for (let r = 0; r + 1 < rows.length; r += 1)
      for (let c = 0; c + 1 < wide; c += 1) {
        const i = first + r * wide + c;
        if (flip) indices.push(i, i + wide, i + 1, i + 1, i + wide, i + wide + 1);
        else indices.push(i, i + 1, i + wide, i + 1, i + wide + 1, i + wide);
      }
  };
  const flip = (axis === 'x') !== out > 0;
  const isRim = (i: number, all: readonly number[]): boolean => i === 0 || i === all.length - 1;
  sheet(
    vs.map((y, r) => us.map((u, c) => lay(u, y, isRim(r, vs) || isRim(c, us) ? BEVEL : 0))),
    flip,
  );
  // The sawn sides show wherever a wall ends, above all around a window.
  sheet(
    [thick, BEVEL].map((deep) => us.map((u) => lay(u, y1, deep))),
    !flip,
  );
  sheet(
    [thick, BEVEL].map((deep) => us.map((u) => lay(u, y0, deep))),
    flip,
  );
  for (const [u, turn] of [
    [a, flip],
    [b, !flip],
  ] as const)
    sheet(
      vs.map((y) => [lay(u, y, thick), lay(u, y, BEVEL)]),
      turn,
    );
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const alongOf = (p: Vector3): number => (axis === 'x' ? p.x : p.z);
  const edge = (p: Vector3): number => {
    const u = alongOf(p);
    return clamp01(1 - Math.min(u - a, b - u, p.y - y0, y1 - p.y) / (BEVEL * 1.1));
  };
  // Bubbles scatter the light in clouds, a little lower than the middle of a block.
  const cloud = (p: Vector3): number =>
    0.5 + 0.5 * Math.sin(alongOf(p) * 5.1 + p.y * 3.3 + own * 40) * Math.sin(p.y * 6.7 + own * 23);
  ice.add(
    geometry,
    (p) =>
      shade(
        blend(blend(ICE_DEEP, ICE, 0.45 + cloud(p) * 0.4), FROST, 0.16 + 0.2 * own),
        (0.95 + own * 0.08) * (1 - 0.3 * edge(p)),
      ),
    (p) => {
      const u = alongOf(p);
      const post = posts.reduce((dark, x) => dark + Math.exp(-(((u - x) / 0.055) ** 2)), 0);
      const through = 0.74 + 0.2 * cloud(p) - 0.3 * edge(p);
      return light(u, p.y) * (0.78 + 0.34 * own) * through * (1 - 0.62 * Math.min(1, post));
    },
  );
}

/**
 * A wall of blocks around openings. `topAt` ends it at a height, by whole or cut blocks, and
 * `stopAt` leaves out what was never laid.
 */
export function layIce(
  ice: LitParts,
  wall: IceWall,
  area: { from: number; to: number; low: number; high: number },
  options: {
    holes?: readonly Hole[];
    topAt?: (along: number) => number;
    keep?: (along: number, y: number) => boolean;
    random: () => number;
  },
): void {
  const { holes = [], topAt, keep, random } = options;
  const { from, to, low, high } = area;
  // Whoever saws blocks lays the joints so that they meet the openings.
  const marks = holes
    .flatMap(({ y0, y1 }) => [y0, y1])
    .sort((a, b) => a - b)
    .filter((mark, i, all) => i === 0 || mark - all[i - 1]! > 0.05);
  const levels = ticks(low, high, 0.58, marks);
  const count = Math.max(1, Math.round((to - from) / 1.35));
  for (let course = 0; course + 1 < levels.length; course += 1) {
    const [y0, y1] = [levels[course]!, levels[course + 1]!];
    const shift = course % 2 ? 0.5 : 0;
    // No two blocks came out of the ice equally long.
    const joints = Array.from(
      { length: count + 2 },
      (_, i) =>
        lerp(from, to, (i - 1 + shift) / count) + (i === 1 && !shift ? 0 : 0.3 * (random() - 0.5)),
    );
    for (const [c, d] of freeSpans(from, to, y0, y1, holes))
      for (let i = -1; i < count; i += 1) {
        const a = Math.max(c, i + 1 === 0 ? from : joints[i + 1]!);
        const b = Math.min(d, i === count - 1 ? to : joints[i + 2]!);
        if (b - a < 0.05) continue;
        const middle = (a + b) / 2;
        if (keep && !keep(middle, (y0 + y1) / 2)) continue;
        const top = topAt ? Math.min(y1, topAt(a), topAt(b)) : y1;
        if (top - y0 < 0.06) continue;
        addBlock(ice, wall, [a + 0.002, b - 0.002, y0 + 0.002, top - 0.002], random());
      }
  }
}
