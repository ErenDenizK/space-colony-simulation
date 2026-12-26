/** Colonies that have lived on imagined planets, shared by the tests that look for a certain fate. */

import { runColony } from '../../src/core/colony/engine.ts';
import type { ColonyContext } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';

const runs: ColonyContext[] = [];

/** A hundred years on one planet after another. Each is lived through only once. */
export function lived(index: number): ColonyContext {
  while (runs.length <= index)
    runs.push(runColony(createExperiment(generatePlanet(runs.length + 1), 1)));
  return runs[index]!;
}

/** The first colony with a certain fate. Fails when none of the first planets has one. */
export function findLived(fate: string, fits: (context: ColonyContext) => boolean): ColonyContext {
  for (let i = 0; i < 40; i += 1) if (fits(lived(i))) return lived(i);
  throw new Error(`Among 40 colonies, none ${fate}.`);
}
