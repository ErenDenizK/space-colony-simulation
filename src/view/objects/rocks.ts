/** Loose blocks of rock. They broke off somewhere, and wind or water has rounded their edges since. */

import { RandomStream } from '../../core/random.ts';
import { Noise } from '../noise.ts';
import { FINISH, type ObjectMesh, type ObjectModel } from './model.ts';
import { Shape, type Point } from './shape.ts';
import { modelOf } from './stand-in.ts';

export const BOULDER_VARIANTS = 6;

/** Rows and columns of the mesh, and how far it may lie off the finest one, in meters. */
const LEVELS = [
  { rows: 30, columns: 50, error: 0 },
  { rows: 15, columns: 24, error: 0.012 },
  { rows: 7, columns: 11, error: 0.05 },
] as const;

/** How sharp its edges are. */
const EDGE = 85;

/** A loose block of rock, about a meter across. Its lowest part is meant to be in the ground. */
export function boulder(variant: number): ObjectModel {
  const random = new RandomStream('boulder', variant);
  const noise = new Noise('boulder', variant);
  // A ball cut by a few planes looks like broken stone. Rock breaks along its layers, so the
  // largest planes lie flat or stand upright.
  const lean = random.between(-0.35, 0.35);
  const cuts = Array.from({ length: 13 }, (_, i) => {
    const y = i === 0 ? 0.97 : i < 7 ? random.between(-0.25, 0.3) : random.between(0.2, 0.95);
    const angle = i < 7 ? (i / 6) * Math.PI * 2 + random.between(-0.4, 0.4) : random.between(0, 7);
    const flat = Math.sqrt(1 - y * y);
    const n = [flat * Math.cos(angle) + lean * 0.3, y, flat * Math.sin(angle)] as const;
    return { n, d: random.between(i < 7 ? 0.36 : 0.34, i < 7 ? 0.47 : 0.44) };
  });
  const squash = random.between(0.62, 0.95);
  const layers = random.between(5, 9);
  const at = (a: number, b: number): Point => {
    const d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)] as const;
    // A soft minimum rounds the edges.
    let sum = Math.exp(-0.56 * EDGE);
    for (const { n, d: off } of cuts) {
      const facing = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
      if (facing > 0.08) sum += Math.exp((-off / facing) * EDGE);
    }
    let r = -Math.log(sum) / EDGE;
    // Softer layers have weathered back.
    r += 0.008 * Math.sin((d[1] * r + lean * d[0] * r) * layers * Math.PI * 2);
    r += 0.018 * noise.value(d[0] * 2.1 + 5, d[1] * 2.1, d[2] * 2.1);
    r += 0.007 * noise.value(d[0] * 6.3, d[1] * 6.3 + 9, d[2] * 6.3);
    return [d[0] * r, d[1] * r * squash + 0.14, d[2] * r];
  };
  const build = (rows: number, columns: number): ObjectMesh => {
    const shape = new Shape().use({ color: [0.4, 0.38, 0.36], finish: FINISH.rock, gloss: 0 });
    // It ends below the ground, where nobody looks.
    const deepest = 0.8 * Math.PI;
    const ids = Array.from({ length: rows + 1 }, (_, row) =>
      Array.from({ length: columns + 1 }, (_, column) => {
        const a = 0.02 + (row / rows) * deepest;
        const b = ((column % columns) / columns) * Math.PI * 2;
        const e = 0.02;
        const [p, u, v, w, x] = [at(a, b), at(a + e, b), at(a - e, b), at(a, b + e), at(a, b - e)];
        const down = [u[0] - v[0], u[1] - v[1], u[2] - v[2]] as const;
        const side = [w[0] - x[0], w[1] - x[1], w[2] - x[2]] as const;
        const n = [
          side[1] * down[2] - side[2] * down[1],
          side[2] * down[0] - side[0] * down[2],
          side[0] * down[1] - side[1] * down[0],
        ] as const;
        return shape.vertex(p, row === 0 ? [0, 1, 0] : n);
      }),
    );
    for (let row = 0; row < rows; row += 1)
      for (let column = 0; column < columns; column += 1) {
        const [p, q] = [ids[row]![column]!, ids[row]![column + 1]!];
        const [s, r] = [ids[row + 1]![column]!, ids[row + 1]![column + 1]!];
        shape.triangle(p, q, r).triangle(p, r, s);
      }
    return shape.build();
  };
  const [first, ...rest] = LEVELS.map(({ rows, columns, error }) => ({
    error,
    mesh: build(rows, columns),
    request: () => {},
  }));
  const model = modelOf({ mesh: first!.mesh, width: 0.95, depth: 0.95, height: 0.6, windows: [] });
  return { ...model, levels: [first!, ...rest] };
}
