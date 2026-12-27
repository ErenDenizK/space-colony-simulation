/**
 * How much of a building the quiet window shows, and what it hides behind it.
 *
 * It only knows boxes, and it looks at some directions side by side. That is enough to tell whether
 * the first houses stand behind each other, and quick enough to ask about every place on the sheet.
 */

import { DEGREES } from '../../core/math.ts';
import type { StructureKind } from '../../core/colony/types.ts';
import { cornersOf, type Box, type Spot } from './plane.ts';
import type { Survey } from './survey.ts';

/** A box on the ground, with the heights of its foot and of its top. All in meters. */
export interface Solid {
  box: Box;
  foot: number;
  top: number;
}

/** Height of most of a building, without its thin parts, in meters. */
const TALL: Partial<Record<StructureKind, number>> = {
  house: 4.6,
  greenhouse: 3.3,
  'oxygen-plant': 5,
  'water-plant': 5.5,
  'heat-well': 6.5,
  workshop: 5.8,
  foundry: 7.8,
  clinic: 4.8,
  school: 5.4,
  'electronics-works': 5.3,
  reactor: 7.8,
  'wind-turbine': 15,
};
const USUAL_TALL = 4;
export const tallOf = (kind: StructureKind): number => TALL[kind] ?? USUAL_TALL;

/** The hull of a ship and its cabins, as a box, in meters. */
const SHIP = { width: 19, depth: 15, height: 30 };
export const shipBox = ({ ship }: Pick<Survey, 'ship'>): Box => ({ ...ship, ...SHIP });
export const SHIP_METERS = SHIP.height;

/**
 * How wide the hull itself looks from its middle to each side, and how much of the picture beside it
 * stays free, in meters at its distance. Its masts and legs reach into that.
 */
const HULL = { half: 6, alone: 10 };

/** Shape of the window for which a sheet is drawn. */
export const WINDOW_ASPECT = 640 / 360;
/** One building is looked at in so many directions, and through one more at each end. */
const COLUMNS = 24;

export class Sight {
  private readonly eye: { x: number; y: number; z: number };
  /** Directions of the picture's edges, as angles around y from the middle. */
  private readonly half: number;
  private readonly ahead: number;

  /** @param y Height of the eye, counted like the feet and tops of whatever it looks at. */
  constructor({ x, z, heading, lens }: Survey['eye'], y: number) {
    this.eye = { x, y, z };
    this.half = Math.atan(Math.tan((lens / 2) * DEGREES) * WINDOW_ASPECT);
    this.ahead = heading * DEGREES;
  }

  /** Clockwise from the middle of the picture, in radians. */
  private aside([x, z]: Spot): number {
    const turn = Math.atan2(x - this.eye.x, this.eye.z - z) - this.ahead;
    return Math.atan2(Math.sin(turn), Math.cos(turn));
  }

  /** Whether one thing may hide a part of another one that stands farther away. */
  isBefore(near: Solid, far: Solid): boolean {
    const { x, z } = this.eye;
    const away = ({ box }: Solid): number => Math.hypot(box.x - x, box.z - z);
    if (away(near) > away(far)) return false;
    const wide = (Math.hypot(near.box.width, near.box.depth) + SHIP.width) / 2 / away(near);
    const turn = this.aside([near.box.x, near.box.z]) - this.aside([far.box.x, far.box.z]);
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < wide;
  }

  /**
   * Which share of the ground to one side of a ship a building fills in the picture, behind it or
   * before it, from 0 to 1. What stands right behind the hull is hidden and does no harm, but a
   * corner that looks out behind it already spoils its outline.
   */
  crowds(of: Solid, { ship }: Pick<Survey, 'ship'>): number {
    const away = Math.hypot(ship.x - this.eye.x, ship.z - this.eye.z);
    const middle = this.aside([ship.x, ship.z]);
    const sides = cornersOf(of.box).map((corner) => this.aside(corner) - middle);
    const [from, to] = [Math.min(...sides), Math.max(...sides)];
    if (to - from > Math.PI) return 0;
    const [inner, outer] = [HULL.half / away, (HULL.half + HULL.alone) / away];
    const shared = (a: number, b: number): number =>
      Math.max(0, Math.min(to, b) - Math.max(from, a)) / (outer - inner);
    const share = Math.max(shared(inner, outer), shared(-outer, -inner));
    return share > 0 ? Math.min(1, 0.6 + 0.4 * share) : 0;
  }

  /**
   * Which share of a building one sees that stands among others, from 0 to 1. What lies beyond the
   * edge of the picture counts as hidden.
   */
  shareSeen(of: Solid, others: readonly Solid[]): number {
    const sides = cornersOf(of.box).map((corner) => this.aside(corner));
    const [from, to] = [Math.min(...sides), Math.max(...sides)];
    // Behind the eye, a box would reach once around it.
    if (to - from > Math.PI) return 0;
    let [seen, all] = [0, 0];
    for (let i = 0; i < COLUMNS; i += 1) {
      const aside = from + ((i + 0.5) / COLUMNS) * (to - from);
      const own = this.through(of, aside);
      if (!own) continue;
      all += own.top - own.foot;
      if (Math.abs(aside) > this.half) continue;
      let hidden = own.foot;
      for (const other of others) {
        const before = this.through(other, aside);
        if (before && before.near < own.near) hidden = Math.max(hidden, before.top);
      }
      seen += Math.max(0, own.top - hidden);
    }
    return all > 0 ? seen / all : 0;
  }

  /** Where a building begins and ends from bottom to top in one direction, as slopes. */
  private through(
    { box, foot, top }: Solid,
    aside: number,
  ): { near: number; foot: number; top: number } | null {
    const { x, y, z } = this.eye;
    const angle = this.ahead + aside;
    const [sin, cos] = [Math.sin(box.heading), Math.cos(box.heading)];
    const [dx, dz] = [x - box.x, z - box.z];
    const [wayX, wayZ] = [Math.sin(angle), -Math.cos(angle)];
    let [near, far] = [0, Infinity];
    for (const [at, way, size] of [
      [cos * dx - sin * dz, cos * wayX - sin * wayZ, box.width / 2],
      [sin * dx + cos * dz, sin * wayX + cos * wayZ, box.depth / 2],
    ] as const) {
      if (Math.abs(way) < 1e-9) {
        if (Math.abs(at) > size) return null;
        continue;
      }
      const [a, b] = [(-size - at) / way, (size - at) / way];
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    if (near >= far || near < 1) return null;
    // From above, one sees the roof up to its far edge.
    return { near, foot: (foot - y) / near, top: (top - y) / (top < y ? far : near) };
  }
}
