import { describe, expect, it } from 'vitest';
import { RATE, USUAL, VERSIONS, hitOf, loopOf, type HitName } from '../../src/sound/samples.ts';

const loudness = (values: Float32Array): number =>
  Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);

/** Power around a frequency, from a few hundred places of a loop (Goertzel). */
function powerAt(values: Float32Array, hertz: number): number {
  const long = 4_096;
  let sum = 0;
  let count = 0;
  for (let at = 0; at + long < values.length; at += long, count += 1)
    for (const near of [0.94, 1, 1.06]) {
      const turn = 2 * Math.cos((2 * Math.PI * hertz * near) / RATE);
      let [one, two] = [0, 0];
      for (let i = 0; i < long; i += 1) {
        const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / long);
        [one, two] = [values[at + i]! * window + turn * one - two, one];
      }
      sum += one * one + two * two - turn * one * two;
    }
  return sum / count;
}

describe('loops', () => {
  const wind = loopOf('wind');

  it('are as loud as they should be and never too loud', () => {
    for (const channel of wind.channels) {
      expect(loudness(channel)).toBeCloseTo(USUAL, 1);
      expect(channel.every((value) => Math.abs(value) < 1)).toBe(true);
    }
  });

  it('run from their end into their beginning without a jump', () => {
    const [channel] = wind.channels;
    let usual = 0;
    for (let i = 1; i < channel!.length; i += 1)
      usual = Math.max(usual, Math.abs(channel![i]! - channel![i - 1]!));
    expect(Math.abs(channel![0]! - channel!.at(-1)!)).toBeLessThanOrEqual(usual);
  });

  it('fall with the frequency as whirling air does', () => {
    const [channel] = wind.channels;
    const slope = Math.log10(powerAt(channel!, 2_000) / powerAt(channel!, 125)) / Math.log10(16);
    // -5/3 for the pressure of turbulent air (Kolmogorov 1941).
    expect(slope).toBeLessThan(-1.5);
    expect(slope).toBeGreaterThan(-1.85);
  });
});

describe('single sounds', () => {
  it('begin and end in silence', () => {
    for (const name of Object.keys(VERSIONS) as HitName[])
      for (let version = 0; version < VERSIONS[name]; version += 1) {
        const [values] = hitOf(name, version).channels;
        expect(Math.abs(values![0]!)).toBeLessThan(1e-3);
        expect(Math.abs(values!.at(-1)!)).toBeLessThan(1e-3);
        expect(values!.every((value) => Math.abs(value) < 1)).toBe(true);
      }
  });

  it('are the same on every visit', () => {
    expect(hitOf('creak', 2).channels[0]).toEqual(hitOf('creak', 2).channels[0]);
  });
});
