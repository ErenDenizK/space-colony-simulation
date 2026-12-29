/**
 * Where there is no ground, nobody has a grave. The names of the dead hang at the rail of the first
 * raft instead, on small plates of bright metal.
 */

import { RandomStream } from '../../core/random.ts';
import type { ObjectModel } from './model.ts';
import { Shape } from './shape.ts';
import { modelOf } from './stand-in.ts';

/** Size of a plate, in meters. */
export const PLATE = { width: 0.24, height: 0.07 };
export const PLATE_VARIANTS = 6;

/** One plate, seen from +z, with its origin in the middle of its top edge. */
export function namePlate(variant: number): ObjectModel {
  const random = new RandomStream('name plate', variant);
  const shape = new Shape();
  const { width, height } = PLATE;
  shape.use({ color: [0.6, 0.6, 0.57], gloss: 0.62 });
  shape.box([0, -height, 0], [width, height, 0.005], 0.0015);
  // Two loops of wire hold it.
  shape.use({ color: [0.3, 0.29, 0.27], gloss: 0.4 });
  for (const x of [-0.085, 0.085])
    shape.cord(
      [
        [x, -0.008, 0.004],
        [x, 0.012, 0.003],
        [x, 0.03, 0],
        [x, 0.012, -0.003],
        [x, -0.008, -0.004],
      ],
      0.0012,
      4,
    );
  // From where people stand, a name is a line of cuts of uneven width.
  shape.use({ color: [0.07, 0.07, 0.075], gloss: 0.1 });
  const first = random.integer(3, 6);
  const letters = first + 1 + random.integer(4, 8);
  const step = 0.0145;
  for (let i = 0; i < letters; i += 1) {
    if (i === first) continue;
    const x = (i - (letters - 1) / 2) * step;
    const cut = (dx: number, y: number, w: number, h: number): void => {
      shape.face([
        [x + dx, y, 0.0031],
        [x + dx + w, y, 0.0031],
        [x + dx + w, y + h, 0.0031],
        [x + dx, y + h, 0.0031],
      ]);
    };
    const [low, tall] = [-0.047, 0.024];
    if (random.uniform() < 0.8) cut(-0.0045, low, 0.0021, tall);
    if (random.uniform() < 0.55) cut(0.003, low, 0.0021, tall);
    if (random.uniform() < 0.6) cut(-0.0045, low + tall - 0.0021, 0.0096, 0.0021);
    if (random.uniform() < 0.5) cut(-0.0045, low + tall * 0.46, 0.0085, 0.0021);
    if (random.uniform() < 0.45) cut(-0.0045, low, 0.0096, 0.0021);
  }
  const mesh = shape.build();
  return modelOf({ width, depth: 0.01, height: 0.03, mesh, windows: [] });
}
