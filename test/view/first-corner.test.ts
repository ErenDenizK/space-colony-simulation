/** Which corner of a triangle the graphics card reads. */

import { describe, expect, it } from 'vitest';
import { takeFirstCorner } from '../../src/view/first-corner.ts';

describe('the corner that speaks for a triangle', () => {
  it('is the first one where a card can be told, and nothing happens elsewhere', () => {
    const asked: number[] = [];
    const extension = {
      FIRST_VERTEX_CONVENTION_WEBGL: 0x8e4d,
      provokingVertexWEBGL: (convention: number) => asked.push(convention),
    };
    takeFirstCorner({
      getExtension: (name: string) => (name.includes('provoking') ? extension : null),
    });
    takeFirstCorner({ getExtension: () => null });
    expect(asked).toEqual([0x8e4d]);
  });
});
