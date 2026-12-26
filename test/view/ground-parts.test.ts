import { describe, expect, it } from 'vitest';
import { TERRAIN_FRAGMENT } from '../../src/view/shaders/terrain.ts';
import { GROUND_PARTS, shaderWithout } from '../../tools/measure/ground.ts';

describe('the parts of the ground that the measurement leaves out', () => {
  it.each(Object.entries(GROUND_PARTS))('has a place in the shader for a picture %s', (_, cuts) => {
    const shader = shaderWithout(TERRAIN_FRAGMENT, cuts);
    for (const [head, cut] of cuts) expect(shader).toContain(`${head}\n  ${cut}`);
  });
});
