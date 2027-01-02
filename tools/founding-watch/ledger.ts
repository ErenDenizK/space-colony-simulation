/** Counts what may never be seen, so that a hundred pictures of one fault are one line. */

/** What kind of fault it is. See the top of `tools/founding-watch.ts`. */
export type Sort = 'alone' | 'pops' | 'inside' | 'through' | 'floats' | 'leaps';

export interface Fault {
  sort: Sort;
  /** What one sees, such as "walker in a rack". */
  what: string;
  /** Where: a plot, with the kind of building on it, or a part of the town. */
  where: string;
  /** How bad it is, in the unit that `what` names. */
  size: number;
}

/** All that one fault has done in one world. */
export interface Line extends Fault {
  /** Pictures that show it. One picture counts once for each thing. */
  pictures: number;
  /** How often it began anew. */
  cases: number;
  /** The day there on which it was first seen, and when the eye had begun to look. */
  first: number;
  from: number;
}

/** What is seen again within so many seconds is still the same case. */
const SAME_CASE = 10;

export class Ledger {
  private readonly lines = new Map<string, Line>();
  /** When each was last seen, in seconds. */
  private readonly seen = new Map<string, number>();

  /**
   * @param from When the eye has begun to look, as a day there. The same day shows the same again.
   * @param passed Seconds for which somebody has looked so far, over all stretches.
   */
  note({ sort, what, where, size }: Fault, day: number, from: number, passed: number): void {
    const key = `${sort} ${what} ${where}`;
    const line = this.lines.get(key);
    if (!line) {
      this.lines.set(key, { sort, what, where, size, pictures: 1, cases: 1, first: day, from });
      this.seen.set(key, passed);
      return;
    }
    line.pictures += 1;
    if (passed - this.seen.get(key)! > SAME_CASE) line.cases += 1;
    this.seen.set(key, passed);
    line.size = Math.max(line.size, size);
  }

  /** The worst sorts first, as `Sort` lists them, and in each what was seen most. */
  all(): Line[] {
    const order: readonly Sort[] = ['alone', 'pops', 'inside', 'through', 'floats', 'leaps'];
    return [...this.lines.values()].sort(
      (a, b) => order.indexOf(a.sort) - order.indexOf(b.sort) || b.pictures - a.pictures,
    );
  }
}
