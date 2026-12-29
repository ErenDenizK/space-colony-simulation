import { describe, expect, it } from 'vitest';
import { createRandom } from '../../../objects/src/kit/random';
import { FINISH } from '../../../src/view/objects/model.ts';
import { withBeds } from './leaves.ts';
import { areaOf } from './levels.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';

const GREEN = [0.05, 0.2, 0.04] as const;
const BROWN = [0.1, 0.06, 0.03] as const;

/** Triangles of 5 cm, spread over a bed of 6 m by 1 m, up to a meter high. */
function scattered(count: number, color: readonly number[]): RawMesh {
  const corners = new Float32Array(count * 3 * STRIDE);
  const random = createRandom(7);
  for (let i = 0; i < count; i += 1) {
    const middle = [random(), random(), random()];
    for (let c = 0; c < 3; c += 1) {
      const at = (i * 3 + c) * STRIDE;
      corners.set([middle[0]! * 6, middle[1]!, middle[2]!], at);
      corners[at + ((i + c) % 3)]! += 0.05 * c;
      corners.set([1, 0, 0], at + AT.facing);
      corners.set(color, at + AT.color);
      corners[at + AT.finish] = FINISH.room;
      corners[at + AT.open] = 0.5;
    }
  }
  return { corners, indices: Uint32Array.from({ length: count * 3 }, (_, i) => i) };
}

describe('beds of plants seen from afar', () => {
  const leaves = scattered(20_000, GREEN);
  const bed = withBeds(leaves, 0.25);

  it('become one surface that covers the bed', () => {
    expect(areaOf(leaves)).toBeGreaterThan(10);
    expect(bed.indices.length / 3).toBeLessThan(500);
    // The area as seen from above, where a hole or a face turned down would be missing.
    let covered = 0;
    for (let i = 0; i < bed.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const at = bed.indices[i + k]! * STRIDE;
        return [bed.corners[at]!, bed.corners[at + 2]!];
      }) as [[number, number], [number, number], [number, number]];
      covered += ((c[0] - a[0]) * (b[1] - a[1]) - (b[0] - a[0]) * (c[1] - a[1])) / 2;
    }
    expect(covered).toBeGreaterThan(6);
    expect(covered).toBeLessThan(8);
  });

  it('stay as green as they are, and as high', () => {
    for (let i = 0; i < bed.corners.length; i += STRIDE) {
      GREEN.forEach((value, k) => expect(bed.corners[i + AT.color + k]).toBeCloseTo(value, 4));
      expect(bed.corners[i + 1]).toBeGreaterThan(-0.05);
      expect(bed.corners[i + 1]).toBeLessThan(1.15);
    }
  });

  it('leave everything else as it is', () => {
    const soil = scattered(20_000, BROWN);
    expect(withBeds(soil, 0.25)).toBe(soil);
    const pot = scattered(200, GREEN);
    expect(withBeds(pot, 0.25)).toBe(pot);
  });
});
