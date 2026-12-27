/** Short fingerprints of whole runs. The same list has to come out of every JavaScript engine. */

import { RULES_VERSION, runColony } from '../src/core/colony/engine.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../src/core/colony/types.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { generatePlanet } from '../src/core/planet/generate.ts';
import { derivePlanet } from '../src/core/planet/physics.ts';
import { PRESETS } from '../src/core/planet/presets.ts';
import { hashKey } from '../src/core/random.ts';
import { rehearsalOf, SharedLife, writeCheckpoint, type SharedPlan } from '../src/core/shared.ts';

/** The colony that stands for the shared one wherever rules are compared. */
export const REHEARSAL = rehearsalOf({ world: 'maren', crew: 80, cargoTonnes: 900 });

/**
 * The same place, where families build their town themselves. It has a luck of its own, because that
 * of the first rehearsal is the luck of the trial, whose future nobody writes down.
 */
export const GRADUAL_REHEARSAL: SharedPlan = {
  ...REHEARSAL,
  founding: 'gradual',
  party: 'families',
  rehearsal: 1,
};

/** Changes with every digit of a state. */
export function fingerprintOf(state: ColonyState): string {
  return hashKey(JSON.stringify(state)).toString(16);
}

/** The shared colony, stored after ten years and continued for ten more. */
function sharedFingerprint(): string {
  const eras = [{ from: 0, rules: RULES_VERSION, commit: 'this' }];
  const stored = writeCheckpoint(new SharedLife(REHEARSAL).on(10 * DAYS_PER_YEAR), eras);
  return `shared ${fingerprintOf(new SharedLife(stored).on(20 * DAYS_PER_YEAR).state)}`;
}

const IMAGINED = 8;
const YEARS = 60;

/** One line per planet: what physics makes of it, and every detail of one colony on it. The last
 * line is the shared colony. */
export function fingerprints(): string[] {
  const planets = [
    ...PRESETS,
    ...Array.from({ length: IMAGINED }, (_, index) => generatePlanet(index + 1)),
  ];
  const runs = planets.map((planet, index) => {
    const facts = hashKey(JSON.stringify([planet, derivePlanet(planet.parameters)]));
    const { state } = runColony(createExperiment(planet, index + 1, {}, YEARS));
    return `${planet.id} ${facts.toString(16)} ${fingerprintOf(state)}`;
  });
  return [...runs, sharedFingerprint()];
}
