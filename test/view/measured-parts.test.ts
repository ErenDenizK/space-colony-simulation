import { describe, expect, it } from 'vitest';
import { OBJECT_FRAGMENT, OBJECT_VERTEX } from '../../src/view/shaders/object.ts';
import { TERRAIN_FRAGMENT, TERRAIN_VERTEX } from '../../src/view/shaders/terrain.ts';
import { GROUND_PARTS, OBJECT_PARTS, shaderWithout } from '../../tools/measure/parts.ts';

const shaders = [
  ...Object.entries(GROUND_PARTS).map((one) => [...one, TERRAIN_FRAGMENT, TERRAIN_VERTEX] as const),
  ...Object.entries(OBJECT_PARTS).map((one) => [...one, OBJECT_FRAGMENT, OBJECT_VERTEX] as const),
];

/** How many values a call has between its brackets. Commas within inner brackets separate none of them. */
function valuesIn(text: string): number {
  let [depth, count] = [0, 1];
  for (const sign of text) {
    if (sign === '(') depth += 1;
    else if (sign === ')' && depth === 0) break;
    else if (sign === ')') depth -= 1;
    else if (sign === ',' && depth === 0) count += 1;
  }
  return count;
}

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
  // A card refuses such a program, draws nothing, and the part would seem to cost all of it.
  it.each(shaders)('fill every field of what they return, for a picture %s', (_, part, pixels) => {
    for (const [, cut] of part.pixels ?? [])
      for (const [head, name] of cut.matchAll(/\b([A-Z]\w+)\(/g)) {
        const body = new RegExp(`struct ${name} \\{([^}]*)\\}`).exec(pixels)?.[1];
        expect(body, name).toBeDefined();
        const fields = body!.replace(/\/\/.*/g, '').match(/;/g)!.length;
        expect(valuesIn(cut.slice(cut.indexOf(head) + head.length))).toBe(fields);
      }
  });
});
