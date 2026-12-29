/** Default settings for a run on a given planet. */

import { RULES_VERSION } from './colony/engine.ts';
import type { ColonyParameters, Experiment } from './colony/types.ts';
import { settle } from './planet/neighbors.ts';
import { deriveSupply } from './planet/orbits.ts';
import type { Planet } from './planet/parameters.ts';
import { RandomStream } from './random.ts';

const COLONY_NAMES: readonly string[] = [
  'Lantern',
  'Harbor',
  'Ember',
  'Thornfield',
  'Halden',
  'Ostra',
  'Winterlight',
  'Kestrel',
  'Longwatch',
  'Marrow',
  'Saltmarsh',
  'Fairlee',
  'Hollow Hill',
  'Perch',
  'Tern',
  'Undine',
  'Quiet Point',
  'Vesper',
];

/** Longer than anyone will watch, so the shared colony ends only when its people do. */
export const ENDLESS_YEARS = 1_000_000;

/** Whether this is the one colony that belongs to everybody, and that nobody can change. */
export function isShared({ years }: Pick<Experiment, 'years'>): boolean {
  return years >= ENDLESS_YEARS;
}

/**
 * A colony that suits the planet: larger and better stocked where nobody can help. Families go
 * where no ship can ever come or go, because the first one is all that there will ever be. Where
 * ships fly, whoever wants to work goes first and can go home again.
 */
export function defaultColony(planet: Planet, seed: number): ColonyParameters {
  const alone = deriveSupply(planet.parameters) === null;
  const random = new RandomStream(seed, 'colony-name', planet.id);
  return {
    name: random.pick(COLONY_NAMES),
    crew: planet.mission?.crew ?? (alone ? 80 : 24),
    cargoTonnes: planet.mission?.cargoTonnes ?? (alone ? 900 : 260),
    caution: 0.5,
    ambition: 0.5,
    training: 0.7,
    party: alone ? 'families' : 'crew',
  };
}

export function createExperiment(
  planet: Planet,
  seed: number,
  changes: Partial<ColonyParameters> = {},
  years = 100,
): Experiment {
  return {
    version: RULES_VERSION,
    seed,
    planet: { ...planet, parameters: settle(planet.parameters) },
    colony: { ...defaultColony(planet, seed), ...changes },
    years,
    interventions: [],
  };
}
