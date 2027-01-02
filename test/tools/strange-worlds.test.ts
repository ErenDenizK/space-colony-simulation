import { describe, expect, it } from 'vitest';
import { atTheEnds, byLot, thrown, type StrangeWorld } from '../../tools/strange/draw.ts';
import { brokenIn, faultsOfNumbers, soundText } from '../../tools/strange/numbers.ts';

const BY_LOT = 200;
const many = (draw: (number: number) => StrangeWorld): StrangeWorld[] =>
  Array.from({ length: BY_LOT }, (_, i) => draw(i + 1));

describe('what the tool calls a fault', () => {
  it('is a number that is none, wherever it lies', () => {
    expect(brokenIn({ a: [1, { b: NaN }], c: new Float32Array([0, Infinity]) })).toHaveLength(2);
    expect(brokenIn({ a: [1, { b: 2 }], moltenKilometers: Infinity })).toEqual([]);
  });

  it('is a sentence with a hole, or one of many', () => {
    for (const text of ['It is NaN °C.', 'Longest eclipse: 1 hours', 'Every undefined'])
      expect(soundText(text)).toBe(false);
    for (const text of ['It is −63 °C.', 'Longest eclipse: 1.1 hours', 'Every 21 hours'])
      expect(soundText(text)).toBe(true);
  });
});

describe('worlds that nobody designed', () => {
  it.each([
    ['at both ends of every dial', atTheEnds],
    ['by lot', () => many(byLot)],
    ['with all dials thrown', () => many(thrown)],
  ] as const)('have sound numbers and whole sentences %s', (_, draw) => {
    expect(draw().flatMap(faultsOfNumbers)).toEqual([]);
  });
});
