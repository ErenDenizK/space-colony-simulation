/** Nothing may pop into the picture or out of it while the years of a colony pass. */

import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { filmYears, worstOf } from './filmed.ts';

/** The largest jump from one moment to the next that is left today, in pixels of 1,080 lines. */
const LARGEST = 25;
/** What may change more, and why. */
const KNOWN: readonly string[] = [
  // The body that walks cannot sit down yet, so somebody sits in one picture and stands in the next.
  'somebody at the bench',
  // It comes down from 2,600 meters in a few seconds.
  'landing-ship',
];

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
    const unknown = jumps.filter(({ what }) => !KNOWN.includes(what));
    expect(worstOf(unknown, LARGEST)).toEqual([]);
  });
});
