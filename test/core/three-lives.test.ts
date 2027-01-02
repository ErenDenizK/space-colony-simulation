import { expect, it } from 'vitest';
import { apart, signTest, type Life } from '../../tools/three-lives.ts';

const lives = (of: (i: number) => Partial<Life>): Life[] =>
  Array.from({ length: 24 }, (_, i) => ({
    ...{ planet: 'mars', place: 0, point: { latitude: 0, longitude: 0 }, seed: i + 1 },
    ...{ years: 60, isAlive: true, people: 100, deaths: 20 },
    ...{ causes: {}, structures: {}, kilowatts: 10, served: 1 },
    ...of(i),
  }));

it('knows the chance of a fair coin', () => {
  // 1, 5, and 10 of 32 ways, on both sides.
  expect(signTest([1, 1, 1, 1, 1])).toBeCloseTo(2 / 32);
  expect(signTest([1, 1, 1, 1, -1])).toBeCloseTo(12 / 32);
  expect(signTest([1, -1])).toBe(1);
  expect(signTest([0, 0, 0])).toBe(1);
});

it('tells places apart only by what is both large and no luck', () => {
  const usual = lives(() => ({}));
  expect(apart(usual, usual)).toEqual([]);
  // Surely fewer, but by less than a fifth.
  expect(
    apart(
      usual,
      lives(() => ({ people: 90 })),
    ),
  ).toEqual([]);
  expect(
    apart(
      usual,
      lives(() => ({ people: 70, deaths: 40 })),
    ),
  ).toEqual(['people', 'deaths']);
  // Half as many on average, but by one piece of luck.
  expect(
    apart(
      usual,
      lives((i) => ({ deaths: i === 0 ? 1000 : 20 })),
    ),
  ).toEqual([]);
  expect(
    apart(
      usual,
      lives((i) => ({ isAlive: i % 3 === 0 })),
    ),
  ).toEqual(['alive']);
});
