/**
 * What people put up in front of their homes, because of the world outside. Stand-ins, not final.
 *
 * It shares the origin of its house and covers neither the window nor the door.
 */

import type { Rgb } from '../look.ts';
import { FINISH, type ObjectModel } from './model.ts';
import { Shape, type Paint } from './shape.ts';

/** Suits for thin air, shutters for deep cold, slats against the sun, a porch, or a deck in the clouds. */
export const FACADES = ['suits', 'shutters', 'slats', 'porch', 'deck'] as const;
export type Facade = (typeof FACADES)[number];
export const FACADE_VARIANTS = FACADES.length * 2;

export function facadeVariant(facade: Facade, mirrored: boolean): number {
  return FACADES.indexOf(facade) + (mirrored ? FACADES.length : 0);
}

const FRONT = 5.25;
const WINDOW = { x: -0.85, y: 1.92, w: 2.5, h: 1.42 };
const DOOR = { x: 1.95, y: 1.3, h: 1.95 };
const TRIM: Rgb = [0.13, 0.135, 0.145];
const WHITE: Rgb = [0.62, 0.6, 0.55];
const ORANGE: Rgb = [0.5, 0.17, 0.045];
const OAK: Rgb = [0.27, 0.16, 0.08];

export function facade(variant: number): ObjectModel {
  const style = FACADES[variant % FACADES.length]!;
  const m = variant >= FACADES.length ? -1 : 1;
  const shape = new Shape();
  const use = (color: Rgb, more: Partial<Paint> = {}): Shape =>
    shape.use({ color, gloss: 0.2, soiled: 0.6, ...more });
  const top = WINDOW.y + WINDOW.h / 2;
  if (style === 'suits') {
    // A suit waits on its rack beside the door, with the helmet on top.
    const x = 2.98 * m;
    const z = FRONT + 0.2;
    use(TRIM).bar([x - 0.3, 2.0, z - 0.12], [x + 0.3, 2.0, z - 0.12], 0.025);
    use(WHITE, { gloss: 0.1, soiled: 1.3 });
    shape.ball([x, 1.42, z], [0.23, 0.33, 0.16], 14).ball([x, 1.08, z], [0.2, 0.18, 0.15], 12);
    for (const side of [-1, 1]) {
      shape.bar([x + side * 0.19, 1.64, z], [x + side * 0.31, 1.12, z + 0.04], 0.075, 10, 0.06);
      shape.bar([x + side * 0.1, 1.05, z], [x + side * 0.12, 0.42, z], 0.095, 10, 0.08);
    }
    use(ORANGE, { soiled: 1.3 });
    for (const side of [-1, 1]) {
      shape.bar([x + side * 0.31, 1.12, z + 0.04], [x + side * 0.32, 0.98, z + 0.05], 0.06, 10);
      shape.box([x + side * 0.12, 0.27, z + 0.05], [0.17, 0.16, 0.32], 0.05);
    }
    use(WHITE).ball([x, 1.86, z], [0.17, 0.18, 0.17], 16);
    use([0.03, 0.035, 0.045], { gloss: 0.9, soiled: 0 });
    shape.ball([x, 1.87, z + 0.055], [0.135, 0.12, 0.14], 14);
    use(TRIM).box([WINDOW.x * m, 0.02, FRONT + 0.5], [1.9, 0.34, 0.5], 0.06);
    use(ORANGE).box([(WINDOW.x - 0.45) * m, 0.36, FRONT + 0.5], [0.5, 0.26, 0.38], 0.05);
  } else if (style === 'shutters') {
    for (const x of [WINDOW.x - WINDOW.w / 2 - 0.42, WINDOW.x + WINDOW.w / 2 + 0.44]) {
      use(ORANGE, { soiled: 1.6 });
      shape.box([x * m, WINDOW.y - WINDOW.h / 2 - 0.06, FRONT + 0.07], [0.54, WINDOW.h + 0.12, 0.13], 0.035);
      use([0.34, 0.11, 0.035]);
      for (const y of [-0.42, 0.16])
        shape.box([x * m, WINDOW.y + y, FRONT + 0.14], [0.36, 0.42, 0.03], 0.01);
    }
    // A warm pipe keeps the wall and the step free of ice.
    use(TRIM, { gloss: 0.4 });
    const y = 0.72;
    shape.bar([-2.95 * m, y, FRONT + 0.12], [1.25 * m, y, FRONT + 0.12], 0.075, 12);
    shape.bar([-2.95 * m, y, FRONT + 0.12], [-2.95 * m, 0, FRONT + 0.12], 0.075, 12);
    shape.bar([1.25 * m, y, FRONT + 0.12], [1.25 * m, 0, FRONT + 0.12], 0.075, 12);
    for (const x of [-2.1, -0.85, 0.4])
      shape.box([x * m, y - 0.12, FRONT + 0.07], [0.09, 0.24, 0.2], 0.02);
  } else if (style === 'slats') {
    const out = 1.35;
    use(TRIM);
    for (const x of [WINDOW.x - 1.5, WINDOW.x + 1.5]) {
      shape.bar([x * m, top + 0.34, FRONT], [x * m, top + 0.2, FRONT + out], 0.035);
      shape.bar([x * m, top - 0.3, FRONT], [x * m, top + 0.22, FRONT + out * 0.8], 0.025);
    }
    use(WHITE, { soiled: 0.3 });
    for (let i = 0; i < 8; i += 1) {
      const t = (i + 0.5) / 8;
      shape.box([WINDOW.x * m, top + 0.35 - 0.14 * t, FRONT + out * t], [3.25, 0.025, 0.1], 0.004);
    }
    use(OAK).box([(DOOR.x + 0.02) * m, DOOR.y + DOOR.h / 2 + 0.2, FRONT + 0.4], [1.45, 0.05, 0.8], 0.015);
  } else if (style === 'porch') {
    const out = 1.9;
    const y = 2.86;
    use(OAK, { gloss: 0.1 });
    for (let i = 0; i < 9; i += 1)
      shape.box([0.2 * m, y, FRONT + 0.12 + (i * out) / 8.6], [5.6, 0.06, 0.19], 0.012);
    for (const x of [-2.5, 2.9]) {
      shape.bar([x * m, 0, FRONT + out - 0.1], [x * m, y, FRONT + out - 0.1], 0.055, 10);
      shape.bar([x * m, y - 0.45, FRONT + out - 0.1], [(x - Math.sign(x) * 0.45) * m, y, FRONT + out - 0.1], 0.03);
    }
    // A bench below the window, and a lantern by the door.
    shape.box([WINDOW.x * m, 0.44, FRONT + 0.42], [1.7, 0.06, 0.4], 0.015);
    for (const x of [-1.55, -0.15])
      shape.box([x * m, 0, FRONT + 0.42], [0.08, 0.44, 0.36], 0.015);
    use(TRIM).bar([0.98 * m, y, FRONT + 0.45], [0.98 * m, y - 0.32, FRONT + 0.45], 0.008, 5);
    use([1, 0.86, 0.6], { finish: FINISH.lamp, slot: 0, soiled: 0 });
    shape.ball([0.98 * m, y - 0.42, FRONT + 0.45], [0.09, 0.11, 0.09], 12);
  } else {
    // Rain that bites runs off a hood, and a line keeps everyone on the deck.
    use(TRIM, { gloss: 0.4 });
    for (const [x, wide, y] of [
      [WINDOW.x, 3.0, top + 0.26],
      [DOOR.x, 1.4, DOOR.y + DOOR.h / 2 + 0.24],
    ] as const) {
      shape.box([x * m, y, FRONT + 0.24], [wide, 0.05, 0.5], 0.015);
      shape.box([x * m, y - 0.12, FRONT + 0.47], [wide, 0.14, 0.035], 0.01);
    }
    shape.bar([0.86 * m, 0, FRONT + 0.1], [0.86 * m, top + 0.3, FRONT + 0.1], 0.045, 10);
    const x = 2.98 * m;
    use(ORANGE, { gloss: 0.3 });
    const loops = 40;
    for (let i = 0; i < loops; i += 1) {
      const a = (i / loops) * Math.PI * 2;
      const b = ((i + 1) / loops) * Math.PI * 2;
      const at = (angle: number): [number, number, number] => [
        x + Math.cos(angle) * 0.24,
        1.55 + Math.sin(angle) * 0.27,
        FRONT + 0.1,
      ];
      shape.bar(at(a), at(b), 0.055, 8);
    }
    use(WHITE).bar([x, 1.85, FRONT + 0.02], [x, 1.85, FRONT + 0.16], 0.03);
  }
  return { geometry: shape.build(), width: 0, depth: 0, height: 3, windows: [], lamp: [0, 2.2, 4] };
}
