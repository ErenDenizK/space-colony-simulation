/**
 * Decides which map a picture draws anew, when several of them are out of date and each picture has
 * time for one.
 */

export class Turns {
  /** How many pictures each map has waited, or 0 for one that shows what is there. */
  private readonly waits: number[];
  private readonly weights: readonly number[];

  /** A map with twice the weight gets twice as many turns while all of them are asked for. */
  constructor(weights: readonly number[]) {
    this.weights = weights;
    this.waits = weights.map(() => 1);
  }

  /** Some maps no longer show what is there. */
  ask(...maps: readonly number[]): void {
    for (const map of maps) this.waits[map] ||= 1;
  }

  /** Whether a map is out of date. */
  has(map: number): boolean {
    return this.waits[map]! > 0;
  }

  /** These maps show again what is there. */
  done(...maps: readonly number[]): void {
    for (const map of maps) this.waits[map] = 0;
  }

  /** The one of these maps whose turn it is, or null if none is out of date. The others wait. */
  next(maps: readonly number[]): number | null {
    let next: number | null = null;
    const urge = (map: number): number => this.waits[map]! * this.weights[map]!;
    for (const map of maps)
      if (this.has(map) && (next === null || urge(map) > urge(next))) next = map;
    for (const map of maps) if (this.has(map) && map !== next) this.waits[map]! += 1;
    return next;
  }
}
