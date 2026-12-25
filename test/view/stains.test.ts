import { describe, expect, it } from 'vitest';
import { removeStains } from '../../src/view/objects/stains.ts';

describe('stains', () => {
  it('disappear from a corner that is dark among bright ones', () => {
    const normal = new Int8Array([0, 127, 0, 100, 0, 127, 0, 100, 0, 127, 0, 0]);
    const index = new Uint16Array([0, 1, 2]);
    const four = new Uint8Array(12);
    removeStains({
      position: new Float32Array(9),
      normal,
      paint: four,
      trait: four,
      index,
      parts: [3, 0, 0],
    });
    expect(normal[11]).toBe(72);
    expect(normal[3]).toBeGreaterThanOrEqual(100);
  });
});
