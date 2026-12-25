/** What moves between the houses: people in suits, and rovers. Stand-ins, not final objects. */

import type { Rgb } from '../look.ts';
import type { ObjectModel } from './model.ts';
import { Shape, type Paint, type Point } from './shape.ts';

const WHITE: Rgb = [0.62, 0.6, 0.55];
const DARK: Rgb = [0.05, 0.055, 0.065];
const MARKS: readonly Rgb[] = [
  [0.5, 0.16, 0.04],
  [0.06, 0.2, 0.26],
  [0.5, 0.33, 0.06],
];

/** Moments of a step. Playing them in turn makes the figure walk. */
export const STEPS = 8;
export const WALKER_VARIANTS = STEPS * MARKS.length;

/** A person in a suit, 1.85 m tall, who walks toward +z. */
export function walker(variant: number): ObjectModel {
  const step = variant % STEPS;
  const mark = MARKS[Math.floor(variant / STEPS) % MARKS.length]!;
  const swing = Math.sin((step / STEPS) * Math.PI * 2);
  const lift = Math.cos((step / STEPS) * Math.PI * 2);
  const shape = new Shape();
  const use = (color: Rgb, more: Partial<Paint> = {}): Shape =>
    shape.use({ color, gloss: 0.15, soiled: 0.7, ...more });
  const bob = 0.035 * Math.abs(lift);
  for (const side of [-1, 1]) {
    const forward = swing * side;
    const raised = Math.max(0, lift * side) * 0.12;
    const hip: Point = [side * 0.1, 0.92 + bob, 0];
    const knee: Point = [side * 0.12, 0.52 + bob + raised * 0.6, 0.1 + forward * 0.17];
    const foot: Point = [side * 0.12, 0.14 + raised, forward * 0.3 - raised * 0.8];
    use(WHITE).bar(hip, knee, 0.1, 9, 0.085).bar(knee, foot, 0.085, 9, 0.075);
    use(mark).box([foot[0], foot[1] - 0.14, foot[2] + 0.06], [0.16, 0.15, 0.3], 0.05);
    const elbow: Point = [side * 0.32, 1.2 + bob, -forward * 0.12];
    const hand: Point = [side * 0.31, 0.98 + bob, 0.1 - forward * 0.24];
    use(WHITE).bar([side * 0.21, 1.46 + bob, 0], elbow, 0.08, 9, 0.07).bar(elbow, hand, 0.065, 9);
    use(mark).ball(hand, 0.07, 8);
  }
  use(WHITE);
  shape.ball([0, 1.26 + bob, 0], [0.23, 0.31, 0.17], 14).ball([0, 0.96 + bob, 0], [0.19, 0.15, 0.15], 12);
  shape.box([0, 1.02 + bob, -0.23], [0.36, 0.5, 0.2], 0.06);
  use(mark).box([0, 1.42 + bob, -0.24], [0.3, 0.06, 0.21], 0.02);
  use(WHITE).ball([0, 1.68 + bob, 0], [0.17, 0.18, 0.17], 14);
  use([0.03, 0.035, 0.045], { gloss: 0.9, soiled: 0 }).ball([0, 1.69 + bob, 0.05], [0.135, 0.12, 0.14], 12);
  return { geometry: shape.build(), width: 0.7, depth: 0.7, height: 1.85, windows: [] };
}

/** A rover for two, 4.4 m long, that drives toward +z. */
export function rover(): ObjectModel {
  const shape = new Shape();
  const use = (color: Rgb, more: Partial<Paint> = {}): Shape =>
    shape.use({ color, gloss: 0.25, soiled: 1.5, ...more });
  use(WHITE).box([0, 0.75, 0.55], [2.0, 1.45, 2.3], 0.34);
  use([0.03, 0.035, 0.045], { gloss: 0.9, soiled: 0.4 }).box([0, 1.35, 1.52], [1.6, 0.6, 0.4], 0.16);
  use(MARKS[0]!).box([0, 1.02, 0.55], [2.05, 0.14, 2.1], 0.03);
  use(DARK).box([0, 0.55, -0.1], [1.9, 0.24, 4.1], 0.06);
  use(WHITE).box([0, 0.78, -1.45], [1.8, 0.5, 1.1], 0.07);
  use([0.36, 0.2, 0.08]).box([-0.35, 1.28, -1.45], [0.7, 0.42, 0.8], 0.05);
  use(DARK).bar([0.75, 2.1, -0.4], [0.75, 3.1, -0.45], 0.02, 6);
  for (const side of [-1, 1]) {
    for (const z of [-1.55, 0, 1.5]) {
      use(DARK).bar([side * 0.92, 0.42, z], [side * 1.26, 0.42, z], 0.42, 18);
      use([0.3, 0.31, 0.32]).bar([side * 1.2, 0.42, z], [side * 1.29, 0.42, z], 0.2, 12);
    }
  }
  return { geometry: shape.build(), width: 2.6, depth: 4.4, height: 2.4, windows: [] };
}
