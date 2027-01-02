/** The worlds on which a founding can be watched. */

import { readFileSync } from 'node:fs';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment, ENDLESS_YEARS } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import {
  FOUNDING_REHEARSAL,
  sharedExperiment,
  SharedLife,
  withWorkUnderWay,
} from '../../src/core/shared.ts';
import { probeOf } from '../../src/view/ground-probe.ts';
import { shipFor } from '../../src/view/objects/home-ship.ts';
import type { Place } from '../../src/view/reading.ts';
import { laySurvey } from '../../src/view/survey/lay.ts';
import type { Survey } from '../../src/view/survey/survey.ts';
import { placeOn } from '../../test/view/living.ts';

/** Most planets that are drawn until one has firm ground. */
const MOST_DRAWN = 50;

export interface Founding {
  planet: Planet;
  place: Place;
  /** Whether somebody has surveyed the town. Without that, no ship stands in the picture. */
  survey: Survey | null;
  /** The colony after the last step before a day, with the work that is under way. */
  on: (day: number) => ColonyState;
}

const isFirm = ({ world: { look } }: Place): boolean => !look.landless && !look.cloudWorld;

/** "maren", or "lot 7": the first planet from that number on that has firm ground. */
function planetFor(name: string): { planet: Planet; place: Place } {
  if (!name.startsWith('lot')) {
    const planet = findPreset(name);
    return { planet, place: placeOn(planet) };
  }
  const first = Number(name.replace('lot', '').trim());
  if (!Number.isInteger(first)) throw new Error(`"${name}" has no number, as in "lot 1".`);
  for (let seed = first; seed < first + MOST_DRAWN; seed += 1) {
    const planet = generatePlanet(seed);
    const place = placeOn(planet);
    if (isFirm(place)) return { planet, place };
  }
  throw new Error(`None of ${MOST_DRAWN} planets from ${first} on has firm ground.`);
}

/** The founding of the trial, with another luck, and on any planet. */
export function foundingOn(name: string, luck: number): Founding {
  const { planet, place } = planetFor(name);
  const plan = { ...FOUNDING_REHEARSAL, rehearsal: luck };
  const { crew, cargoTonnes, party, world } = plan;
  const seed = sharedExperiment(plan).seed;
  const colony = { crew, cargoTonnes, party: party! };
  const experiment = {
    ...createExperiment(planet, seed, colony, ENDLESS_YEARS),
    founding: plan.founding!,
  };
  let survey: Survey | null = null;
  if (planet.id === world) {
    const file = new URL('shared/founding-trial.json', `file://${process.cwd()}/`);
    survey = JSON.parse(readFileSync(file, 'utf8')) as Survey;
  } else if (isFirm(place)) {
    const site = { probe: probeOf(place.world, place.terrain), front: place.world.front };
    survey = laySurvey(site, { key: `${planet.id} 0`, crew, ship: shipFor(crew) });
  }
  const life = new SharedLife({ ...plan, experiment });
  const states = new Map<number, ColonyState>();
  return {
    ...{ planet, survey, place: { ...place, survey } },
    on: (day) => {
      const known = states.get(day) ?? structuredClone(withWorkUnderWay(life.on(day)));
      states.set(day, known);
      return structuredClone(known);
    },
  };
}
