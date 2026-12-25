/** Short fingerprints of whole runs. The same list has to come out of every JavaScript engine. */

import { runColony } from '../src/core/colony/engine.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { generatePlanet } from '../src/core/planet/generate.ts';
import { derivePlanet } from '../src/core/planet/physics.ts';
import { PRESETS } from '../src/core/planet/presets.ts';
import { hashKey } from '../src/core/random.ts';

const IMAGINED = 8;
const YEARS = 60;

/** One line per planet: what physics makes of it, and every detail of one colony on it. */
export function fingerprints(): string[] {
  const planets = [
    ...PRESETS,
    ...Array.from({ length: IMAGINED }, (_, index) => generatePlanet(index + 1)),
  ];
  return planets.map((planet, index) => {
    const facts = hashKey(JSON.stringify([planet, derivePlanet(planet.parameters)]));
    const { state } = runColony(createExperiment(planet, index + 1, {}, YEARS));
    return `${planet.id} ${facts.toString(16)} ${hashKey(JSON.stringify(state)).toString(16)}`;
  });
}
