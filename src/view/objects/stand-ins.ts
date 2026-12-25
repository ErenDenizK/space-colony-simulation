/** What is made on the page itself, because no design is needed for it. */

import { RandomStream } from '../../core/random.ts';
import { FINISH } from './model.ts';
import type { StandIn } from './stand-in.ts';
import { Shape, type Point } from './shape.ts';

export const BOULDER_VARIANTS = 5;

/** A loose block of rock, about a meter across. */
export function boulder(variant: number): StandIn {
  const random = new RandomStream('boulder', variant);
  const shape = new Shape().use({ color: [0.4, 0.38, 0.36], finish: FINISH.rock, gloss: 0 });
  // A ball cut by a few planes looks like broken stone.
  const cuts = Array.from({ length: 9 }, () => {
    const y = random.between(-0.3, 1);
    const angle = random.between(0, Math.PI * 2);
    const flat = Math.sqrt(1 - y * y);
    return { n: [flat * Math.cos(angle), y, flat * Math.sin(angle)], d: random.between(0.3, 0.46) };
  });
  const squash = random.between(0.6, 0.95);
  const rows = 9;
  const columns = 14;
  const at = (row: number, column: number): Point => {
    const a = (row / rows) * Math.PI;
    const b = ((column % columns) / columns) * Math.PI * 2;
    const d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)] as const;
    let r = 0.55;
    for (const cut of cuts) {
      const facing = d[0] * cut.n[0]! + d[1] * cut.n[1]! + d[2] * cut.n[2]!;
      if (facing > 0.05) r = Math.min(r, cut.d / facing);
    }
    return [d[0] * r, d[1] * r * squash + 0.16, d[2] * r];
  };
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      const p = at(row, column);
      const q = at(row, column + 1);
      const r = at(row + 1, column + 1);
      const s = at(row + 1, column);
      if (row > 0) shape.face([p, q, r]);
      if (row < rows - 1) shape.face([p, r, s]);
    }
  return { mesh: shape.build(), width: 1, depth: 1, height: 0.8, windows: [] };
}

/** Tops of broken slabs, as height against the middle from the left edge to the right one. */
const BREAKS = [
  [0.86, 0.97, 1, 0.98, 0.94],
  [0.72, 0.8, 0.93, 1, 0.97],
  [0.99, 1, 0.98, 0.99, 0.97],
  [0.95, 1, 0.9, 0.79, 0.74],
  [0.8, 0.98, 1, 0.9, 0.7],
  [0.97, 0.95, 0.99, 1, 0.88],
  [0.9, 0.88, 0.86, 0.95, 1],
  [0.64, 0.9, 1, 0.97, 0.9],
] as const;
export const STONE_VARIANTS = BREAKS.length;

/**
 * A slab from the wall of rock, set upright for somebody who died. Its foot stands in the ground.
 * It broke along the layers of the rock, so its faces are flat and its outline is not.
 */
export function stone(variant: number): StandIn {
  const random = new RandomStream('stone', variant);
  const shape = new Shape().use({ color: [0.4, 0.38, 0.36], finish: FINISH.rock, gloss: 0 });
  const width = random.between(0.58, 0.84);
  const height = random.between(1.1, 1.5);
  const thick = random.between(0.07, 0.11);
  const side = (at: number): number => (width / 2) * random.between(0.9, 1.06) * at;
  const outline: [number, number][] = [
    [side(-0.96), -0.25],
    [side(0.96), -0.25],
    [side(1), height * random.between(0.22, 0.34)],
    [side(1), height * random.between(0.5, 0.64)],
    ...BREAKS[variant % BREAKS.length]!.map((share, i): [number, number] => [
      ((i - 2) / 2) * (width / 2) * random.between(0.86, 0.98),
      height * share,
    ]).toReversed(),
    [side(-1), height * random.between(0.46, 0.6)],
    [side(-1), height * random.between(0.2, 0.3)],
  ];
  const middle = height * 0.4;
  // One face kept more of its layers than the other.
  const ring = (z: number, inset: number): Point[] =>
    outline.map(([x, y]) => [
      x * (1 - inset / width),
      middle + (y - middle) * (1 - inset / height),
      z + (y / height) * -0.025,
    ]);
  const rings = [
    ring(thick, random.between(0.05, 0.11)),
    ring(thick - 0.03, 0),
    ring(-thick + 0.012, 0),
    ring(-thick, 0.03),
  ];
  shape.face(rings[0]!);
  shape.face(rings[3]!.toReversed());
  for (let i = 0; i < 3; i += 1)
    for (let j = 0; j < outline.length; j += 1) {
      const k = (j + 1) % outline.length;
      shape.face([rings[i]![k]!, rings[i]![j]!, rings[i + 1]![j]!, rings[i + 1]![k]!]);
    }
  return { mesh: shape.build(), width: 0.85, depth: 0.3, height, windows: [] };
}
