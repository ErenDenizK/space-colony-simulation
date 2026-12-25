import type { Vector3 } from 'three';
import { v3 } from './furnish';
import type { WeightClass } from './born-form';

/** The tank of the lander, lying on its side: middle, radius, and what is left of it inside. */
export const TANK = { y: 2.05, radius: 1.85, liner: 1.7, right: 0.6, dome: 0.86 } as const;
export const FLOOR = 0.8;
export const DECK = 0.65;
/** The window was cut to the width that the ship's own glass has. */
export const WINDOW = {
  x: -1.15,
  y: 1.98,
  z: 1.9,
  width: 2.3,
  height: 1.55,
  radius: 0.28,
} as const;
/** Half of the nose that once stood over the cargo. It stands around the lock now. */
export const NOSE = { x: 3.35, z: 0.55, radius: 2, wall: 0.09, bend: 2.7 } as const;
export const LOCK = { x: 2.72, z: 0.35, doorZ: 1.62, width: 0.95, height: 1.98 } as const;
export const PORCH = { left: -2.62, right: 5.12, front: 3.2 } as const;
/** The wall between the living room and the bunk. */
export const PARTITION = -3.05;
export const TABLE = { x: -0.42, z: 0.4 } as const;
export const MAIN_LAMP = v3(-0.75, 2.46, 0.3);

/** They thicken or thin what they know, and leave the rest as it was on Earth. */
const BUILDS = {
  0: { tubes: 9, leg: 0.075, saddles: 2, noseTop: 6.5, posts: 3, straps: 2 },
  1: { tubes: 13, leg: 0.1, saddles: 2, noseTop: 5.95, posts: 4, straps: 3 },
  2: { tubes: 17, leg: 0.135, saddles: 4, noseTop: 4.95, posts: 6, straps: 4 },
} as const;

export class LandedForm {
  readonly build: (typeof BUILDS)[WeightClass];
  readonly left: number;
  readonly shift: number;
  /** Half outline of the nose: radius and height, from the deck to the tip. */
  readonly nose: readonly (readonly [number, number])[];

  constructor(
    readonly weight: WeightClass,
    size: number,
    readonly smallWindows: number,
  ) {
    this.build = BUILDS[weight];
    this.left = -5.2 + (1 - size) * 0.55;
    this.shift = -(this.left - TANK.dome + 6.65) / 2;
    this.nose = noseOutline(this.build.noseTop);
  }

  get porthole(): Vector3 {
    return v3(this.left + 1.35, 2.16, 1.9);
  }

  get bunkLamp(): Vector3 {
    return v3(this.left + 0.95, 2.6, 0.2);
  }

  noseRadius(y: number): number {
    const at = this.nose.findIndex(([, height]) => height >= y);
    if (at <= 0) return at === 0 ? this.nose[0]![0] : 0;
    const [[r0, y0], [r1, y1]] = [this.nose[at - 1]!, this.nose[at]!];
    return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0);
  }

  get lantern(): Vector3 {
    return v3(3.62, this.build.noseTop - 2.05, 0.7);
  }
}

/**
 * A straight barrel, then two arcs that would meet in a point, and a blunt tip, as heating demands
 * of a real nose.
 */
function noseOutline(top: number): [number, number][] {
  const blunt = 0.38;
  const [r, h] = [NOSE.radius - blunt, top - NOSE.bend - blunt];
  const rho = (r * r + h * h) / (2 * r);
  const end = Math.asin(Math.min(1, h / rho));
  const points: [number, number][] = [];
  for (let i = 0; i < 6; i += 1) points.push([NOSE.radius, 0.02 + (i / 6) * (NOSE.bend - 0.02)]);
  for (let i = 0; i <= 16; i += 1) {
    const angle = (i / 16) * end;
    points.push([
      (rho + blunt) * Math.cos(angle) + r - rho,
      NOSE.bend + (rho + blunt) * Math.sin(angle),
    ]);
  }
  for (let i = 1; i <= 7; i += 1) {
    const angle = end + (i / 7) * (Math.PI / 2 - end);
    points.push([
      Math.max(0.004, blunt * Math.cos(angle)),
      NOSE.bend + h + blunt * Math.sin(angle),
    ]);
  }
  return points;
}
