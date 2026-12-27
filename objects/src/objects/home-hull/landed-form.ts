import { Matrix4, type Vector3 } from 'three';
import type { HomeDoorway } from '../../homes/doorway';
import { v3 } from './furnish';
import type { WeightClass } from './born-form';
import { shiftBy } from './moved-bin';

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
/** How far the porch stands from where it is drawn, to leave the bellows room. */
const ASIDE = 0.8;

/**
 * Two ways to put one ship together again. `long` lies across, with its window in the side and half
 * of the nose as its porch. `end` was sawn open, so that one looks down the whole hold, and lies
 * behind a door of the cargo bay.
 */
export type LandedPlan = 'long' | 'end';
/** Where the sawn end of the hold stands, and the wall between its living room and the bunks. */
export const END = { z: 2.7, wall: -1.75 } as const;

interface Build {
  /** How far the floor of the ship hangs above the height at which it is drawn. */
  lift: number;
  /** Half the thickness of a frame of the hull. */
  rib: number;
  leg: number;
  noseTop: number;
  /** Height at which the nose was sawn off, or 0. */
  sawn: number;
  /** Closed panels of the nose, from the left edge to the right one, one row for each ring. */
  panels: readonly string[];
}

/**
 * They know one way to build, and thin it or prop it up until it holds. The hull hangs in slings
 * between the ship's own legs, as a boat hangs in its hoist, so that a tilting deck does not wrench
 * it. Where much weighs, the slings tore. It lies on its belly between props, and they sawed the
 * nose off before it could fall. All over the nose, panels that carry nothing were cut out and dropped.
 */
const BUILDS: Record<WeightClass, Build> = {
  0: {
    lift: 1.5,
    rib: 0.03,
    leg: 0.075,
    noseTop: 6.7,
    sawn: 0,
    panels: ['xxxxxx', 'xo..ox', 'o.oo.o', '.oooo.', 'xoooox'],
  },
  1: {
    lift: 0.85,
    rib: 0.036,
    leg: 0.1,
    noseTop: 5.95,
    sawn: 0,
    panels: ['xxxxxx', 'xxxxxx', 'xoxxox', 'ooxxoo', 'xxxxxx'],
  },
  2: {
    lift: -0.12,
    rib: 0.055,
    leg: 0.15,
    noseTop: 5.95,
    sawn: 3.42,
    panels: ['xxxxxx', 'xxxxxx', 'xxxxxx'],
  },
};

export class LandedForm {
  readonly build: Build;
  readonly left: number;
  /** From the middle of what is drawn to the middle of the ground that the home takes. */
  readonly shift: Vector3;
  /** Half outline of the nose: radius and height, from the deck to the tip. */
  readonly nose: readonly (readonly [number, number])[];
  readonly isLong: boolean;

  constructor(
    readonly weight: WeightClass,
    size: number,
    readonly smallWindows: number,
    readonly plan: LandedPlan,
  ) {
    this.build = BUILDS[weight];
    this.isLong = plan === 'long';
    this.left = -5.2 + (1 - size) * 0.55;
    this.shift = this.isLong ? v3(-(this.left - TANK.dome + 7.05) / 2, 0, 0) : v3(1.87, 0, -0.1);
    this.nose = noseOutline(this.build.noseTop);
  }

  /** From the space in which the tank is drawn, along x, to the home. */
  tank(hangs = true): Matrix4 {
    const up = shiftBy(0, hangs ? this.build.lift : 0, this.isLong ? 0 : END.z - TANK.right);
    return this.isLong ? up : up.multiply(new Matrix4().makeRotationY(-Math.PI / 2));
  }

  /** From the space in which lock and porch are drawn. In the other home they stand at the left. */
  porchMatrix(hangs = true): Matrix4 {
    const y = hangs ? this.build.lift : 0;
    if (this.isLong) return shiftBy(ASIDE, y, 0);
    return shiftBy(-1.3, y, -1).multiply(new Matrix4().makeScale(-1, 1, 1));
  }

  get porthole(): Vector3 {
    return v3(this.left + 1.35, 2.16, 1.9);
  }

  /** Hung where one sees it through the porthole. */
  get bunkLamp(): Vector3 {
    return this.isLong ? v3(this.left + 1.3, 2.34, 0.55) : v3(0.75, 2.4, END.wall - 0.75);
  }

  noseRadius(y: number): number {
    const at = this.nose.findIndex(([, height]) => height >= y);
    if (at <= 0) return at === 0 ? this.nose[0]![0] : 0;
    const [[r0, y0], [r1, y1]] = [this.nose[at - 1]!, this.nose[at]!];
    return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0);
  }

  /** Up the stairs, across the platform, and over the sill. No straight way where stairs lead aside. */
  get doorway(): HomeDoorway | undefined {
    if (this.weight === 0 && this.isLong) return undefined;
    const { x, y, z } = this.porch(v3(LOCK.x, DECK, LOCK.doorZ)).add(this.shift);
    const floorMeters = PORCH.front - LOCK.doorZ;
    return {
      motion: 'door',
      at: [x, y, z],
      heading: 0,
      floorMeters,
      outMeters: floorMeters + [2.9, 2.35, 2.35][this.weight]!,
      inMeters: 1.2,
      sillMeters: FLOOR - DECK,
    };
  }

  /** Where the shell of the nose ends. */
  get noseEnd(): number {
    return this.build.sawn || this.build.noseTop;
  }

  /** Where the neck of the lock runs. The round side of the sawn hold lets it meet the middle. */
  get neckZ(): number {
    return this.isLong ? LOCK.neckZ : LOCK.z;
  }

  get lantern(): Vector3 {
    if (!this.isLong) return v3(3.85, 2.55, 2.15);
    return v3(4.35, Math.min(this.build.noseTop - 2.05, this.noseEnd - 0.62), 0.7);
  }

  /** From the space in which the rooms are drawn. */
  up(point: Vector3): Vector3 {
    return point.clone().add(v3(0, this.build.lift, 0));
  }

  porch(point: Vector3): Vector3 {
    return point.clone().applyMatrix4(this.porchMatrix());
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
