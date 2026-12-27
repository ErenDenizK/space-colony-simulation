/** Loose blocks of rock. They broke off somewhere, and wind or water has rounded their edges since. */

import { FINISH, type ObjectMesh, type ObjectModel } from './model.ts';
import { rockForm, rockNormal } from './rock-form.ts';
import { Shape } from './shape.ts';
import { modelOf } from './stand-in.ts';

export { BOULDER_VARIANTS } from './rock-form.ts';

/** Rows and columns of the mesh, and how far it may lie off the finest one, in meters. */
const LEVELS = [
  { rows: 30, columns: 50, error: 0 },
  { rows: 15, columns: 24, error: 0.012 },
  { rows: 10, columns: 16, error: 0.025 },
  { rows: 7, columns: 11, error: 0.05 },
  // Hundreds of stones are only a few pixels wide.
  { rows: 4, columns: 6, error: 0.13 },
  { rows: 3, columns: 5, error: 0.2 },
] as const;

/** A loose block of rock, about a meter across. See `RockForm`. */
export function boulder(variant: number): ObjectModel {
  const form = rockForm(variant);
  const build = (rows: number, columns: number): ObjectMesh => {
    const shape = new Shape().use({ color: [0.4, 0.38, 0.36], finish: FINISH.rock, gloss: 0 });
    // It ends below the ground, where nobody looks.
    const deepest = 0.8 * Math.PI;
    const ids = Array.from({ length: rows + 1 }, (_, row) =>
      Array.from({ length: columns + 1 }, (_, column) => {
        const a = 0.02 + (row / rows) * deepest;
        const b = ((column % columns) / columns) * Math.PI * 2;
        return shape.vertex(form(a, b), rockNormal(form, a, b));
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
