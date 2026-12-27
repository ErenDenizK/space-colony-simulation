/** Counts how many of many stretches of time hold on a day, without looking at each of them. */

/** Something that holds from one day to another. The last day no longer belongs to it. */
export interface Span {
  readonly from: number;
  readonly to: number;
}

/** How many entries of a list that is sorted by day do not lie after a day. */
export function upTo<T>(sorted: ArrayLike<T>, day: number, dayOf: (entry: T) => number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (dayOf(sorted[middle]!) <= day) low = middle + 1;
    else high = middle;
  }
  return low;
}

const itself = (day: number): number => day;

/** Days in any order. They are sorted when somebody asks for the first time. */
export class Days {
  private readonly days: number[] = [];
  private sorted: Float64Array | null = null;

  add(day: number): void {
    this.days.push(day);
    this.sorted = null;
  }

  /** How many there are up to a day. */
  until(day: number): number {
    this.sorted ??= Float64Array.from(this.days).sort();
    return upTo(this.sorted, day, itself);
  }

  /** How many there are in some days up to a day, with that day. */
  within(day: number, days: number): number {
    return this.until(day) - this.until(day - days);
  }
}

export class Spans {
  private readonly begins = new Days();
  private readonly ends = new Days();

  add(from: number, to: number): void {
    if (to <= from) return;
    this.begins.add(from);
    if (to < Infinity) this.ends.add(to);
  }

  /** How many hold on a day. */
  on(day: number): number {
    return this.begins.until(day) - this.ends.until(day);
  }

  /** How many have begun up to a day, with those that are over. */
  begun(day: number): number {
    return this.begins.until(day);
  }
}

/** Amounts that come on some days, in any order, and their sum up to a day. */
export class Sums {
  private readonly entries: { readonly day: number; readonly amount: number }[] = [];
  private sorted: { readonly days: Float64Array; readonly sums: Float64Array } | null = null;

  add(day: number, amount: number): void {
    this.entries.push({ day, amount });
    this.sorted = null;
  }

  until(day: number): number {
    const { days, sums } = (this.sorted ??= this.sort());
    return sums[upTo(days, day, itself)]!;
  }

  private sort(): { days: Float64Array; sums: Float64Array } {
    const entries = this.entries.sort((a, b) => a.day - b.day);
    const sums = new Float64Array(entries.length + 1);
    entries.forEach(({ amount }, i) => (sums[i + 1] = sums[i]! + amount));
    return { days: Float64Array.from(entries, ({ day }) => day), sums };
  }
}
