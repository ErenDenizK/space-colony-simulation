import { describe, expect, it } from 'vitest';
import { PARAMETER_DEFINITIONS } from '../../src/core/planet/parameters.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { scaleOf } from '../../src/app/scale.ts';

describe('the scale of a slider', () => {
  it('leads from every value of every planet to a place and back', () => {
    for (const { parameters } of PRESETS)
      for (const definition of PARAMETER_DEFINITIONS) {
        const { shareOf, valueAt } = scaleOf(definition);
        const value = parameters[definition.key];
        const share = shareOf(value);
        expect(share).toBeGreaterThanOrEqual(-1e-9);
        expect(share).toBeLessThanOrEqual(1 + 1e-9);
        const back = valueAt(share);
        expect(Math.abs(back - value)).toBeLessThanOrEqual(Math.abs(value) * 0.006 + 1e-3);
      }
  });

  it('begins at zero where orders of magnitude have none', () => {
    const { shareOf, valueAt } = scaleOf({ minimum: 0, maximum: 200, logarithmic: true });
    expect(shareOf(0)).toBe(0);
    expect(valueAt(0)).toBe(0);
    expect(valueAt(1)).toBe(200);
  });

  it('keeps whole numbers whole', () => {
    expect(scaleOf({ minimum: 4, maximum: 300, whole: true }).valueAt(0.333) % 1).toBe(0);
  });
});
