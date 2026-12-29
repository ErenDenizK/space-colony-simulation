import { describe, expect, it } from 'vitest';
import { BONES } from '../../objects/src/body/bones.ts';
import { hoodOf } from '../../src/view/suits.ts';

describe('the hood of a suit', () => {
  it('goes with the head of somebody who walks', () => {
    const bones = [BONES.indexOf('head') - 1, BONES.indexOf('head')];
    const hood = hoodOf({ joints: { bones } as never, height: 1.8 });
    // The shader counts joints from 1.
    expect(hood.x).toBe(2);
    expect(hood.y).toBe(Infinity);
  });

  it('is the uppermost part of somebody who sits and has no joints', () => {
    const hood = hoodOf({ joints: undefined as never, height: 1.3 });
    expect(hood.x).toBe(-1);
    expect(hood.y).toBeGreaterThan(0.9);
    expect(hood.y).toBeLessThan(1.1);
  });
});
