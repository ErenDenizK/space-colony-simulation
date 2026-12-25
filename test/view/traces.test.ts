/** What feet and wheels leave on the ground. */

import { describe, expect, it } from 'vitest';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import type { WornPath } from '../../src/view/paths.ts';
import { planTraces, STAMP_NUMBERS, TRACE } from '../../src/view/traces.ts';

const { parameters } = findPreset('trappist-1e');
const FOOTING = deriveFooting(parameters, derivePlanet(parameters));
/** One straight path past the middle of the yard. */
const PATH: WornPath = {
  placement: 0,
  points: new Float32Array([-20, 4, 0, 4, 20, 4]),
  width: 3,
};

/** How many stamps of one kind lie there after prints last for some days and are so deep. */
function count(kind: number, printDays: number, sinkMillimeters: number): number {
  const footing = { ...FOOTING, printDays, sinkMillimeters };
  const { stamps } = planTraces([], [PATH], () => true, null, footing, 9.8);
  return stamps.filter((_, i) => i % STAMP_NUMBERS === 3).filter((k) => k === kind).length;
}

describe('traces on the ground', () => {
  it('are more where the ground keeps them longer', () => {
    expect(count(TRACE.boot, 0.2, 20)).toBeGreaterThan(0);
    expect(count(TRACE.boot, 1e6, 20)).toBeGreaterThan(2 * count(TRACE.boot, 0.2, 20));
  });

  it('are a trench in deep snow, and single prints elsewhere', () => {
    expect(count(TRACE.trench, 10, 20)).toBe(0);
    expect(count(TRACE.trench, 10, 250)).toBeGreaterThan(20);
  });
});
