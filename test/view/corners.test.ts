import { describe, expect, it } from 'vitest';
import {
  decodeCorners,
  encodeCorners,
  normalBytes,
  paintBytes,
  traitBytes,
  type Corners,
} from '../../src/view/objects/corners.ts';

/** A strip of triangles in which every value differs from its neighbor. */
function strip(count: number): Corners {
  const position = new Float32Array(count * 3);
  const normal = new Int8Array(count * 4);
  const paint = new Uint8Array(count * 4);
  const trait = new Uint8Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    position.set([Math.sin(i) * 7, i / count, Math.cos(i * 0.7) * -3], i * 3);
    normal.set(normalBytes(Math.sin(i), Math.cos(i), 0, (i % 9) / 8), i * 4);
    paint.set(paintBytes((i % 11) / 10, 0.2, 0.9, i % 7), i * 4);
    trait.set(traitBytes(0.4, i % 8, (i % 5) / 2, (i % 3) * 0.02), i * 4);
  }
  const index: number[] = [];
  for (let i = 2; i < count; i += 1) index.push(i - 2, i - 1, i);
  const bars = 30;
  return {
    position,
    normal,
    paint,
    trait,
    index: Uint32Array.from(index),
    parts: [index.length - bars, bars, 0],
  };
}

/** Triangles with their corners in place, wherever these are stored. */
function triangles({ position, normal, paint, trait, index }: Corners): number[][] {
  return Array.from(index, (i) => [
    ...position.subarray(i * 3, i * 3 + 3),
    ...normal.subarray(i * 4, i * 4 + 4),
    ...paint.subarray(i * 4, i * 4 + 4),
    ...trait.subarray(i * 4, i * 4 + 4),
  ]);
}

describe('the file of a mesh', () => {
  it.each([12, 400, 70_000])('gives back what was put in: %i corners', (count) => {
    const mesh = strip(count);
    const back = decodeCorners(encodeCorners(mesh));
    expect(back.parts).toEqual(mesh.parts);
    const [before, after] = [triangles(mesh), triangles(back)];
    expect(after).toHaveLength(before.length);
    let farthest = 0;
    let wrong = 0;
    before.forEach((corner, i) => {
      corner.forEach((value, k) => {
        const off = Math.abs(value - after[i]![k]!);
        if (k < 3) farthest = Math.max(farthest, off);
        else if (off !== 0) wrong += 1;
      });
    });
    expect(farthest).toBeLessThan(0.0003);
    expect(wrong).toBe(0);
  });
});
