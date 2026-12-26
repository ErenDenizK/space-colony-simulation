/** What is made on the page itself, because no design is needed for it. */

import { RandomStream } from '../../core/random.ts';
import { FINISH } from './model.ts';
import type { StandIn } from './stand-in.ts';
import { Shape, type Point } from './shape.ts';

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
