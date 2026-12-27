import { describe, expect, it } from 'vitest';
import { PI, acos, atan, atan2, cos, exp, log, power, sin } from '../../src/core/math.ts';
import { RandomStream, hashKey } from '../../src/core/random.ts';

function relativeError(actual: number, expected: number): number {
  return Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-300);
}

describe('deterministic math', () => {
  it('matches the engine closely over a wide range', () => {
    for (let i = 0; i <= 4000; i += 1) {
      const x = -300 + (i * 600) / 4000 + 0.0137;
      expect(relativeError(exp(x), Math.exp(x))).toBeLessThan(5e-14);
      const positive = Math.exp(x);
      expect(Math.abs(log(positive) - Math.log(positive))).toBeLessThan(1e-12);
      expect(Math.abs(sin(x) - Math.sin(x))).toBeLessThan(1e-14);
      expect(Math.abs(cos(x) - Math.cos(x))).toBeLessThan(1e-14);
      expect(Math.abs(atan(x) - Math.atan(x))).toBeLessThan(1e-15);
    }
  });

  it('holds known values', () => {
    expect(exp(0)).toBe(1);
    expect(log(1)).toBe(0);
    expect(power(2, 10)).toBeCloseTo(1024, 9);
    expect(atan2(1, -1)).toBeCloseTo((3 * PI) / 4, 14);
    expect(acos(-1)).toBeCloseTo(PI, 14);
    expect(exp(1000)).toBe(Infinity);
    expect(exp(-1000)).toBe(0);
  });

  it('returns the exact bits on record', () => {
    // A change here means that old experiments no longer replay.
    expect([exp(1.2345), log(1.2345), sin(1.2345), cos(1.2345), atan(1.2345)])
      .toMatchInlineSnapshot(`
      [
        3.4366597611704632,
        0.21066602980309712,
        0.9439833239445111,
        0.32999315767856785,
        0.8899605964361799,
      ]
    `);
  });
});

describe('keyed random numbers', () => {
  it('gives the same numbers for the same key and others for another', () => {
    const a = new RandomStream(7, 'power', 12, 340);
    const b = new RandomStream(7, 'power', 12, 340);
    const c = new RandomStream(7, 'power', 13, 340);
    const first = [a.uniform(), a.uniform(), a.uniform()];
    expect([b.uniform(), b.uniform(), b.uniform()]).toEqual(first);
    expect(c.uniform()).not.toBe(first[0]);
    expect(hashKey('ab', 'c')).not.toBe(hashKey('a', 'bc'));
  });

  it('is uniform across neighboring keys', () => {
    const buckets = new Array<number>(10).fill(0);
    const samples = 50_000;
    let previous = 0;
    let correlation = 0;
    for (let i = 0; i < samples; i += 1) {
      const value = new RandomStream(1, 'test', i, 5).uniform();
      buckets[Math.floor(value * 10)]! += 1;
      correlation += (value - 0.5) * (previous - 0.5);
      previous = value;
    }
    for (const count of buckets) expect(Math.abs(count - samples / 10)).toBeLessThan(300);
    expect(Math.abs((correlation * 12) / samples)).toBeLessThan(0.02);
  });

  it('has the right mean for normal and Poisson draws', () => {
    let normal = 0;
    let events = 0;
    const samples = 20_000;
    for (let i = 0; i < samples; i += 1) {
      const stream = new RandomStream(3, 'mean', i);
      normal += stream.normal(5, 2);
      events += stream.count(1.7);
    }
    expect(normal / samples).toBeCloseTo(5, 1);
    expect(events / samples).toBeCloseTo(1.7, 1);
  });
});
