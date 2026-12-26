import { describe, expect, it } from 'vitest';
import { FINISH } from '../../../src/view/objects/model.ts';
import { brightnessOf, opener } from './openness.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';

/** A box of 4 m with walls out of `parts` strips. Its lowest corners lie in the shade. */
function box(parts: number): RawMesh {
  const corners: number[] = [];
  const indices: number[] = [];
  for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const)
    for (let part = 0; part <= parts; part += 1)
      for (const side of [-2, 2]) {
        const at = corners.length;
        corners.push(...new Array<number>(STRIDE).fill(0));
        corners.splice(at, 6, 2 * x + side * z, (4 * part) / parts, 2 * z - side * x, x, 0, z);
        corners.splice(at + AT.color, 3, 0.5, 0.5, 0.5);
        corners[at + AT.finish] = FINISH.solid;
        corners[at + AT.open] = part === 0 ? 0.1 : 0.6;
        if (part < parts && side < 0) {
          const own = at / STRIDE;
          indices.push(own, own + 1, own + 3, own, own + 3, own + 2);
        }
      }
  return { corners: Float32Array.from(corners), indices: Uint32Array.from(indices) };
}

describe('a plainer mesh by day', () => {
  const [first, plain] = [box(16), box(1)];
  const near = brightnessOf(first).outside;

  it('is as bright as the first one', () => {
    expect(brightnessOf(plain).outside).toBeLessThan(0.75 * near);
    expect(brightnessOf(opener(first)(plain)).outside / near).toBeCloseTo(1, 1);
  });

  it('stays in the shade where it was', () => {
    const { corners } = opener(first)(plain);
    expect(corners[AT.open]).toBeLessThan(0.3);
    for (let at = 0; at < corners.length; at += STRIDE)
      expect(corners[at + AT.open]).toBeLessThanOrEqual(1);
  });
});
