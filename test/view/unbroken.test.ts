/** Nothing may pop into the picture or out of it while the years of a colony pass. */

import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ColonyState, Person } from '../../src/core/colony/types.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { filmYears, worstOf } from './filmed.ts';

/** The largest jump from one moment to the next that is left today, in pixels of 1,080 lines. */
const LARGEST = 25;
/** The same behind a window from four meters away, where somebody is as high as half the picture. */
const IN_ROOM = 25;
/** What may change more, and why. */
const KNOWN: readonly string[] = [
  // The body that walks cannot sit down yet, so somebody sits in one picture and stands in the next.
  'somebody at the bench',
  // It comes down from 2,600 meters in a few seconds.
  'landing-ship',
  // The joint of a bridge tears at one blow, and it falls on one side.
  'raft-link turns into another',
];

/** A century has thousands of moments. The one on Mars takes two minutes, and longer on a busy machine. */
const PATIENCE_MILLISECONDS = 600_000;

/** Whoever came with the ship and lived there for the longest time. */
function eldest({ people, clock }: ColonyState): number {
  const years = ({ arrivedDay, end }: Person): number => (end?.day ?? clock.day) - arrivedDay;
  return people.reduce((a, b) => (b.arrivedDay === 0 && years(b) > years(a) ? b : a)).id;
}

describe('a life behind one window', () => {
  it(
    'passes without a break on mars',
    () => {
      const planet = findPreset('mars');
      const { state } = runColony(createExperiment(planet, 924, {}, 100));
      const jumps = filmYears(planet, state, eldest(state));
      const file = process.env['JUMPS'];
      if (file) appendFileSync(file, `window\n  ${worstOf(jumps, 4).join('\n  ')}\n`);
      expect(worstOf(jumps, IN_ROOM)).toEqual([]);
    },
    PATIENCE_MILLISECONDS,
  );
});

describe('a century as it is told', () => {
  // With `JUMPS=<file>`, the whole list goes there.
  it.each([
    ['mars', 924],
    ['trappist-1e', 3],
    ['undine', 5],
  ] as const)(
    'passes without a break on %s',
    (id, seed) => {
      const planet = findPreset(id);
      const { state } = runColony(createExperiment(planet, seed, {}, 100));
      const jumps = filmYears(planet, state);
      const file = process.env['JUMPS'];
      if (file) appendFileSync(file, `${id}\n  ${worstOf(jumps, 4).join('\n  ')}\n`);
      const unknown = jumps.filter(
        ({ what, change }) => !KNOWN.includes(what) && !KNOWN.includes(`${what} ${change}`),
      );
      expect(worstOf(unknown, LARGEST)).toEqual([]);
    },
    PATIENCE_MILLISECONDS,
  );
});
