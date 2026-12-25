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
/** The lowest edge of the shell. It hangs from the platform and never touches the deck. */
export const NOSE_FOOT = 0.5;
export const LOCK = {
  x: 2.72,
  z: 0.35,
  doorZ: 1.62,
  width: 0.95,
  height: 1.98,
  /** The round neck that leads to the tank: its radius, and where its middle runs. */
  neck: 0.82,
  neckY: 1.86,
  neckZ: -0.24,
} as const;
/** The platform reaches from beside the big window to the far edge of the nose, and no farther. */
export const PORCH = { left: 1.42, right: 5.34, front: 2.95 } as const;
/** The wall between the living room and the bunk. */
export const PARTITION = -3.05;
export const TABLE = { x: -0.42, z: 0.4 } as const;
/** High enough that nobody who stands at the table has it before the face. */
export const MAIN_LAMP = v3(-0.62, 2.78, 0.25);
/** The lock and the nose stand this far to the right of where they are drawn, to leave the bellows room. */
export const ASIDE = 0.8;

interface Build {
  /** How far the floor of the ship hangs above the height at which it is drawn. */
  lift: number;
  tubes: number;
  leg: number;
  noseTop: number;
  /** Height at which the nose was sawn off, or 0. */
  sawn: number;
  /** Closed panels of the nose, from the left edge to the right one, one row for each ring. */
  panels: readonly string[];
}

/**
 * They know one way to build, and thin it or prop it up until it holds. Where little weighs, the
 * tank stands high on thin legs, for the wind to pass below, and stairs from Earth lead up to it.
 * Where much weighs, its legs buckled. It lies on its belly between props, and they sawed the nose
 * off before it could fall. All over the nose, panels that carry nothing were cut out and dropped.
 */
const BUILDS: Record<WeightClass, Build> = {
  0: {
    lift: 1.5,
    tubes: 9,
    leg: 0.06,
    noseTop: 6.7,
    sawn: 0,
    panels: ['xxxxxx', 'xo..ox', 'o.oo.o', '.oooo.', 'xoooox'],
  },
  1: {
    lift: 0.45,
    tubes: 13,
    leg: 0.1,
    noseTop: 5.95,
    sawn: 0,
    panels: ['xxxxxx', 'xxxxxx', 'xoxxox', 'ooxxoo', 'xxxxxx'],
  },
  2: {
    lift: -0.12,
    tubes: 17,
    leg: 0.15,
    noseTop: 5.95,
    sawn: 3.42,
    panels: ['xxxxxx', 'xxxxxx', 'xxxxxx'],
  },
};

export class LandedForm {
  readonly build: Build;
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
    this.shift = -(this.left - TANK.dome + 7.05) / 2;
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

  /** Where feet reach the deck. */
  get wayUp(): readonly [number, number, number] {
    const { left, front } = PORCH;
    if (this.weight === 0) return [left + ASIDE - 3.1, 0, front - 0.5];
    return [LOCK.x + ASIDE, 0, front + (this.weight === 1 ? 1.75 : 2.35)];
  }

  /** Where the shell of the nose ends. */
  get noseEnd(): number {
    return this.build.sawn || this.build.noseTop;
  }

  get lantern(): Vector3 {
    return v3(4.35, Math.min(this.build.noseTop - 2.05, this.noseEnd - 0.62), 0.7);
  }

  /** From the space in which tank and rooms are drawn to the deck. */
  up(point: Vector3): Vector3 {
    return point.clone().add(v3(0, this.build.lift, 0));
  }

  /** The same for porch, lock, and nose. */
  porch(point: Vector3): Vector3 {
    return point.clone().add(v3(ASIDE, this.build.lift, 0));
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
  for (let i = 0; i < 6; i += 1)
    points.push([NOSE.radius, NOSE_FOOT + (i / 6) * (NOSE.bend - NOSE_FOOT)]);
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
