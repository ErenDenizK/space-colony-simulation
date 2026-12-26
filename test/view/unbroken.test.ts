/** Nothing may pop into the picture or out of it while the years of a colony pass. */

import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { filmYears, worstOf } from './filmed.ts';

/** The largest jump from one moment to the next that is left today, in pixels of 1,080 lines. */
const LARGEST = 480;

describe('a century as it is told', () => {
  // With `JUMPS=<file>`, the whole list goes there.
  it.each([
    ['mars', 924],
    ['trappist-1e', 3],
    ['undine', 5],
  ] as const)('passes without a break on %s', (id, seed) => {
    const planet = findPreset(id);
    const { state } = runColony(createExperiment(planet, seed, {}, 100));
    const jumps = filmYears(planet, state);
    const file = process.env['JUMPS'];
    if (file) appendFileSync(file, `${id}\n  ${worstOf(jumps, 4).join('\n  ')}\n`);
    expect(worstOf(jumps, LARGEST)).toEqual([]);
  });
});
