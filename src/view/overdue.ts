/**
 * What maps of shadows still lack after something has changed in the town.
 *
 * To draw one of them anew costs as much as the picture itself. So while years pass, each picture
 * brings one map up to date and leaves the others to the next ones, which are there before the town
 * changes again.
 */

import type { Sphere } from 'three';

/** One map, and what is out of date in it: everything, or whatever lies in some balls. */
export interface Late {
  map: number;
  whole: boolean;
  balls: readonly Sphere[];
}

export class Overdue {
  private readonly maps: { whole: boolean; balls: Sphere[] }[];
  /** The map that was brought up to date last. */
  private last = -1;

  constructor(count: number) {
    this.maps = Array.from({ length: count }, () => ({ whole: false, balls: [] }));
  }

  /** Something has changed within some balls, which every map may show. */
  add(balls: readonly Sphere[]): void {
    for (const map of this.maps) if (!map.whole) map.balls.push(...balls);
  }

  /** The first maps are out of date as a whole. */
  addWhole(count: number): void {
    this.settle(count);
    for (const map of this.maps.slice(0, count)) map.whole = true;
  }

  /** Some maps have been drawn anew: from one of them to the one before another. */
  settle(end: number, from = 0): void {
    for (const map of this.maps.slice(from, end)) [map.whole, map.balls] = [false, []];
  }

  /** The map that has waited longest, or null if none waits. It counts as drawn. */
  next(): Late | null {
    const { maps, last } = this;
    for (let k = 1; k <= maps.length; k += 1) {
      const map = (last + k) % maps.length;
      const { whole, balls } = maps[map]!;
      if (!whole && balls.length === 0) continue;
      this.last = map;
      maps[map] = { whole: false, balls: [] };
      return { map, whole, balls };
    }
    return null;
  }

  get isAny(): boolean {
    return this.maps.some(({ whole, balls }) => whole || balls.length > 0);
  }
}
