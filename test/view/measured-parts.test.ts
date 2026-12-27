import { describe, expect, it } from 'vitest';
import { OBJECT_FRAGMENT, OBJECT_VERTEX } from '../../src/view/shaders/object.ts';
import { TERRAIN_FRAGMENT, TERRAIN_VERTEX } from '../../src/view/shaders/terrain.ts';
import { GROUND_PARTS, OBJECT_PARTS, shaderWithout } from '../../tools/measure/parts.ts';

const shaders = [
  ...Object.entries(GROUND_PARTS).map((one) => [...one, TERRAIN_FRAGMENT, TERRAIN_VERTEX] as const),
  ...Object.entries(OBJECT_PARTS).map((one) => [...one, OBJECT_FRAGMENT, OBJECT_VERTEX] as const),
];

describe('the parts that the measurement leaves out', () => {
  it.each(shaders)('have a place in the shader for a picture %s', (_, part, pixels, corners) => {
    for (const [cuts, shader] of [
      [part.pixels, pixels],
      [part.corners, corners],
    ] as const) {
      const text = shaderWithout(shader, cuts ?? []);
      for (const [head, cut] of cuts ?? []) expect(text).toContain(`${head}\n  ${cut}`);
    }
  });
});
