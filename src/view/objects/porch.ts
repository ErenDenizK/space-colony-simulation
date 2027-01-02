/**
 * A small room of cloth before a site. People go into it from both sides, so whatever they carry
 * into a closed site leaves no hole in its cloth for the dust. It is made on the page.
 */

import type { Rgb } from '../look.ts';
import { FINISH } from './model.ts';
import { outOfPlane, type RaisedModel } from './raising.ts';
import { raisedAlone } from './scaffold.ts';
import type { Point } from './shape.ts';

/**
 * In meters. Its back is open and stands at the cloth of the site, at z = 0. It is deep enough for
 * somebody who turns around in it with a dolly in their hand.
 */
export const PORCH = { width: 3.7, depth: 1.75, height: 2.95, front: 2.75 } as const;

const POLE: Rgb = [0.24, 0.18, 0.11];
const CLOTH: Rgb = [0.4, 0.3, 0.17];
/** Lengths of cloth beside each other that hang or lie as one, as shares of its width. */
const SEAMS = [0.34, 0.67] as const;

/** The porch, which goes up with its poles first and its cloth last. */
export function porch(): RaisedModel {
  return raisedAlone((raising, isFine) => {
    const { width, depth, height, front } = PORCH;
    const half = width / 2;
    const sides = isFine ? 7 : 4;
    raising.shape.use({ color: POLE, gloss: 0.1 });
    for (const x of [-half, half]) {
      raising.bar(0, [x, -0.4, depth], [x, front, depth], 0.045, sides);
      raising.bar(front, [x, front - 0.05, depth], [x, height - 0.05, 0.1], 0.035, sides);
    }
    raising.bar(front, [-half, front - 0.04, depth], [half, front - 0.04, depth], 0.035, sides);
    const tinted = (light: number): Rgb => CLOTH.map((c) => c * light) as unknown as Rgb;
    /** A length of cloth that hangs in shallow folds, seen from both sides. */
    const hang = (begins: number, root: Point, way: Point, at: (s: number, t: number) => Point): void => {
      const steps = isFine ? 22 : 6;
      raising.part(begins, outOfPlane(root, way), (shape) => {
        for (let i = 0; i < steps; i += 1)
          for (let j = 0; j < 3; j += 1) {
            const [s, t] = [i / steps, j / 3];
            const four = [
              at(s, t),
              at(s + 1 / steps, t),
              at(s + 1 / steps, t + 1 / 3),
              at(s, t + 1 / 3),
            ];
            // Each length has faded in its own way.
            const light = [1, 0.86, 1.08][SEAMS.filter((seam) => s >= seam).length]!;
            shape.use({ color: tinted(light), gloss: 0.05, finish: FINISH.membrane });
            shape.face(four).face(four.toReversed());
          }
      });
    };
    const x = (s: number): number => -half - 0.05 + s * (width + 0.1);
    const long = height + 0.4;
    hang(front + width, [0, front, depth], [0, -1, 0], (s, t) => [
      x(s),
      front + 0.02 - t * (front + 0.12),
      depth + 0.06 + 0.03 * Math.sin(s * 34) * t,
    ]);
    hang(front + width + long, [0, height, 0.1], [0, front - height, depth], (s, t) => [
      x(s),
      height + (front - height) * t - 0.05 * Math.sin(Math.PI * t) + 0.03,
      0.1 + (depth - 0.04) * t,
    ]);
  });
}
