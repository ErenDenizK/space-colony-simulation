import { describe, expect, it } from 'vitest';
import { riversOf, type Basin } from '../../src/view/rivers.ts';

const SEGMENTS = 96;
const PLANET = 40_000;
const radii: number[] = [];
for (let r = 200; r < PLANET * 3; r *= 1.066) radii.push(r);
const COUNT = radii.length * SEGMENTS + 2;

/** A world whose sea covers what is farther from the town than `coast`, with land that rises toward it. */
function island(coast: number, more: Partial<Basin> = {}): Basin {
  const heights = new Float32Array(COUNT);
  radii.forEach((r, ring) => {
    for (let turn = 0; turn < SEGMENTS; turn += 1)
      heights[1 + ring * SEGMENTS + turn] =
        (coast - r) * 0.01 + 30 * Math.cos((turn / SEGMENTS) * 2 * Math.PI * 5);
  });
  heights[0] = heights[1]!;
  heights[COUNT - 1] = -500;
  return {
    ...{ radii, segments: SEGMENTS, planet: PLANET, heights, sea: heights },
    rain: () => 1,
    ...more,
  };
}

describe('rivers', () => {
  const basin = island(45_000);
  const rivers = riversOf(basin)!;
  const isOn = (index: number): boolean => rivers[index * 2] === 255;
  const around = (index: number): number[] => {
    const ring = Math.floor((index - 1) / SEGMENTS);
    const turn = (index - 1) % SEGMENTS;
    const side = ring % 2 === 0 ? -1 : 1;
    return [
      [ring, turn - 1],
      [ring, turn + 1],
      [ring - 1, turn],
      [ring - 1, turn + side],
      [ring + 1, turn],
      [ring + 1, turn + side],
    ]
      .filter(([r]) => r! >= 0 && r! < radii.length)
      .map(([r, t]) => 1 + r! * SEGMENTS + ((t! + SEGMENTS) % SEGMENTS));
  };
  const on = Array.from({ length: COUNT - 2 }, (_, i) => i + 1).filter(isOn);

  it('run on some of the land and not on most of it', () => {
    const land = Array.from(basin.sea).filter((height) => height > 0).length;
    expect(on.length).toBeGreaterThan(10);
    expect(on.length).toBeLessThan(land / 4);
  });

  it('never end on land: each corner on one leads to another, and in the end to the sea', () => {
    const reached = new Set(on.filter((index) => basin.sea[index]! <= 0));
    expect(reached.size).toBeGreaterThan(0);
    const next = [...reached];
    for (let index = next.pop(); index !== undefined; index = next.pop())
      for (const other of around(index))
        if (isOn(other) && !reached.has(other)) {
          reached.add(other);
          next.push(other);
        }
    expect(reached.size).toBe(on.length);
  });

  it('stay away from the town', () => {
    for (const index of on)
      expect(radii[Math.floor((index - 1) / SEGMENTS)]).toBeGreaterThanOrEqual(5_000);
  });

  it('are the same each time, and know their size on both banks', () => {
    expect(riversOf(basin)).toEqual(rivers);
    for (const index of on)
      for (const beside of around(index))
        if (radii[Math.floor((beside - 1) / SEGMENTS)]! >= 5_000)
          expect(rivers[beside * 2 + 1]).toBeGreaterThan(0);
  });

  it('need a sea and rain', () => {
    expect(riversOf(island(1e9))).toBeNull();
    expect(riversOf(island(45_000, { rain: () => 0 }))).toBeNull();
  });
});
