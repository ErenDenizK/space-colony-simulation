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
