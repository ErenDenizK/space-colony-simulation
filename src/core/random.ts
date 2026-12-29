/**
 * Random numbers that are looked up, not drawn from one long sequence.
 *
 * Each stream is keyed by what the number is for: the seed, a system, an
 * entity, and a date. When two runs differ in one decision, everything that the
 * decision does not touch still receives the same luck, so the difference
 * between two futures is a consequence and not noise.
 */

import { TAU, cos, exp, log } from './math.ts';

export type KeyPart = string | number;

/** Mixes the bits of a 32-bit integer (the finalizer of MurmurHash3). */
function mix(value: number): number {
  let h = value | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
}

function absorb(hash: number, value: number): number {
  return mix(Math.imul(hash ^ (value | 0), 0x9e3779b1) + 0x7f4a7c15);
}

function absorbPart(hash: number, part: KeyPart): number {
  if (typeof part === 'number') {
    const low = part | 0;
    const high = Math.floor(part / 4294967296) | 0;
    return absorb(absorb(hash, low), high);
  }
  return absorb(hash, hashText(part));
}

/** Purposes and names repeat millions of times in a run, so each is read only once. */
const textHashes = new Map<string, number>();

function hashText(text: string): number {
  const known = textHashes.get(text);
  if (known !== undefined) return known;
  let h = absorb(0x1b873593, text.length);
  for (let i = 0; i < text.length; i += 1) h = absorb(h, text.charCodeAt(i));
  textHashes.set(text, h);
  return h;
}

/** Returns a 32-bit unsigned integer that depends on every part of the key. */
export function hashKey(...parts: KeyPart[]): number {
  let h = 0x2f0b4c47;
  for (const part of parts) h = absorbPart(h, part);
  return h >>> 0;
}

/** The state of a key that is still open, so that many keys can share their beginning. */
export function openKey(...parts: KeyPart[]): number {
  let h = 0x2f0b4c47;
  for (const part of parts) h = absorbPart(h, part);
  return h;
}

/** A short stream of random numbers for one key. */
export class RandomStream {
  private high: number;
  private low: number;
  private counter = 0;

  constructor(...key: KeyPart[]) {
    this.high = hashKey(...key) | 0;
    this.low = mix(this.high ^ 0x5bd1e995);
  }

  /** The same stream as `new RandomStream(...beginning, last)`, for a beginning from `openKey`. */
  static after(beginning: number, last: number): RandomStream {
    const stream = new RandomStream();
    stream.high = absorbPart(beginning, last);
    stream.low = mix(stream.high ^ 0x5bd1e995);
    return stream;
  }

  /** Returns a number from 0 (included) to 1 (excluded). */
  uniform(): number {
    this.counter += 1;
    const a = mix(this.high + Math.imul(this.counter, 0x9e3779b1)) >>> 5;
    const b = mix(this.low ^ Math.imul(this.counter, 0x6c8e9cf5)) >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  }

  between(minimum: number, maximum: number): number {
    return minimum + (maximum - minimum) * this.uniform();
  }

  /** Returns a number spread evenly on a logarithmic scale. */
  logBetween(minimum: number, maximum: number): number {
    return exp(this.between(log(minimum), log(maximum)));
  }

  integer(minimum: number, maximum: number): number {
    return minimum + Math.floor(this.uniform() * (maximum - minimum + 1));
  }

  chance(probability: number): boolean {
    return this.uniform() < probability;
  }

  normal(mean = 0, deviation = 1): number {
    const u = 1 - this.uniform();
    return mean + deviation * Math.sqrt(-2 * log(u)) * cos(TAU * this.uniform());
  }

  /** Returns how many events happen when `expected` are expected (Poisson). */
  count(expected: number): number {
    if (expected <= 0) return 0;
    if (expected > 30) return Math.max(0, Math.round(this.normal(expected, Math.sqrt(expected))));
    const limit = exp(-expected);
    let events = 0;
    let product = this.uniform();
    while (product > limit) {
      events += 1;
      product *= this.uniform();
    }
    return events;
  }

  pick<T>(items: readonly T[]): T {
    const item = items[this.integer(0, items.length - 1)];
    if (item === undefined) throw new Error('Cannot pick from an empty list.');
    return item;
  }

  /** Picks an index with a chance proportional to its weight. */
  weighted(weights: readonly number[]): number {
    let total = 0;
    for (const weight of weights) total += weight;
    let target = this.uniform() * total;
    for (let i = 0; i < weights.length; i += 1) {
      target -= weights[i] ?? 0;
      if (target < 0) return i;
    }
    return weights.length - 1;
  }
}

/**
 * Whether an event with a yearly rate happens within some days, decided by a number from
 * `uniform`. The same answer as `uniform < chanceWithin(rate, days)`, but the exponential is
 * needed only when the number is close: 1 - exp(-x) is never larger than x.
 */
export function happensWithin(uniform: number, ratePerYear: number, days: number): boolean {
  const expected = (ratePerYear * days) / 365.25;
  if (uniform > expected * 1.000001 + 1e-12) return false;
  return uniform < chanceWithin(ratePerYear, days);
}

/** Returns the chance that an event with a yearly rate happens within some days. */
export function chanceWithin(ratePerYear: number, days: number): number {
  return 1 - exp((-ratePerYear * days) / 365.25);
}
