/**
 * The cart on which people pull wall panels from the yard to a site. It is made on the page, as the
 * racks of the yard are, so it costs nothing to bake.
 */

import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import type { ObjectModel } from './model.ts';
import { Shape, type Point } from './shape.ts';
import { modelOf } from './stand-in.ts';

/**
 * A low cart with a frame in its middle. A panel leans on each side of it, on edge, as in the yard.
 * It has a bar for two hands at both ends, so nobody ever has to turn it around. Its long side lies
 * along z. All sizes are in meters.
 */
export const CART = {
  width: 1.06,
  length: 2.3,
  /** From its middle to the bars at its ends, and their height. */
  bar: 1.62,
  barHeight: 0.92,
  bed: 0.34,
} as const;
/** Most pieces on one cart, one on each side. */
export const CART_HOLDS = 2;
/** How far from the middle of the cart the foot of a piece stands. */
export const CART_SLOT = 0.24;

const IRON: Rgb = [0.075, 0.09, 0.085];
const RUBBER: Rgb = [0.035, 0.034, 0.033];
const SIGNAL: Rgb = [0.78, 0.17, 0.04];
const WOOD: Rgb = [0.24, 0.18, 0.11];
const PALE: Rgb = [0.55, 0.53, 0.47];

const WHEEL = { radius: 0.27, thick: 0.1, ahead: 0.72 };

/** The cart alone. What lies on it is drawn piece by piece, because people take it off again. */
export function cart(): ObjectModel {
  const random = new RandomStream('cart');
  const shape = new Shape();
  const { width, length, bar, barHeight, bed } = CART;
  const half = width / 2;
  shape.use({ color: IRON, gloss: 0.3 });
  for (const side of [-1, 1]) {
    shape.box([side * (half - 0.2), bed - 0.08, 0], [0.07, 0.08, length], 0.01);
    // The frame that everything leans on.
    shape.bar([side * 0.16, bed, side * 0.8], [side * 0.015, 1.72, side * 0.62], 0.028, 6);
    shape.bar([-side * 0.16, bed, side * 0.8], [-side * 0.015, 1.72, side * 0.62], 0.028, 6);
    // The bar at this end, on two arms.
    for (const arm of [-0.24, 0.24])
      shape.bar([arm, bed - 0.03, side * (length / 2 - 0.1)], [arm, barHeight, side * bar], 0.02, 6);
  }
  shape.bar([0, 1.72, -0.68], [0, 1.72, 0.68], 0.028, 6);
  shape.use({ color: SIGNAL, gloss: 0.2 });
  for (const side of [-1, 1])
    shape.bar([-0.3, barHeight, side * bar], [0.3, barHeight, side * bar], 0.024, 7);
  // Boards lie across.
  for (let i = 0; i < 7; i += 1) {
    const light = random.between(0.8, 1.25);
    shape
      .use({ color: [WOOD[0] * light, WOOD[1] * light, WOOD[2] * light], gloss: 0.1 })
      .box([0, bed - 0.035, (i - 3) * 0.32], [width - 0.16, 0.035, 0.29], 0.006);
  }
  for (const side of [-1, 1])
    for (const along of [-WHEEL.ahead, WHEEL.ahead]) {
      const at = (out: number): Point => [side * out, WHEEL.radius, along];
      shape.use({ color: RUBBER, gloss: 0.12 });
      shape.bar(at(half - WHEEL.thick - 0.12), at(half - 0.12), WHEEL.radius, 14, WHEEL.radius);
      shape.use({ color: PALE, gloss: 0.3 });
      shape.bar(at(half - 0.14), at(half - 0.105), 0.11, 10, 0.1);
    }
  return modelOf({ mesh: shape.build(), width, depth: 2 * bar, height: 1.75, windows: [] });
}
