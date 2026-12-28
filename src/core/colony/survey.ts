/**
 * What home knows of a place before anybody has stood on it, and what is really there.
 *
 * The parameters of a planet are what probes have measured from above. The spot where a town will
 * stand can differ, and nobody can know by how much. The spreads are invented, but each has a
 * reason: ice and heat lie out of sight, wind is measured from orbit for a short time, and dust
 * comes and goes over decades.
 */

import { clamp, exp } from '../math.ts';
import { isDug, type PlanetFacts } from '../planet/physics.ts';
import { fate } from './colony.ts';
import { generatorOutput } from './systems/power.ts';
import type { EventCause, Experiment, StructureKind } from './types.ts';

export type Doubt = 'ice' | 'heat' | 'wind' | 'light' | 'storms';

/** How wrong a survey can be, as the spread of a factor, with the least and the most. */
export const DOUBTS: Readonly<
  Record<Doubt, { spread: number; least: number; most: number; about: string }>
> = {
  ice: { spread: 0.42, least: 0.5, most: 2.6, about: 'the work for a liter of water' },
  heat: { spread: 0.24, least: 0.55, most: 1.6, about: 'the heat of the rock' },
  wind: { spread: 0.11, least: 0.75, most: 1.3, about: 'the speed of the wind' },
  light: { spread: 0.1, least: 0.7, most: 1.1, about: 'the light on the panels' },
  storms: { spread: 0.6, least: 0.3, most: 3, about: 'how often storms come' },
};

/** What is really there, as a factor on what the survey says. Only the rules may ask. */
export function truthOf(experiment: Pick<Experiment, 'seed' | 'planet'>, doubt: Doubt): number {
  const { spread, least, most } = DOUBTS[doubt];
  return clamp(exp(fate(experiment, 'survey', doubt).normal(0, spread)), least, most);
}

/** The place as it really is, from the place as home knows it. */
export function trueFacts(experiment: Experiment, facts: PlanetFacts): PlanetFacts {
  const { site } = facts;
  return {
    ...facts,
    geothermalGradient: facts.geothermalGradient * truthOf(experiment, 'heat'),
    stormsPerYear: facts.stormsPerYear * truthOf(experiment, 'storms'),
    site: {
      ...site,
      panelLight: site.panelLight * truthOf(experiment, 'light'),
      windMetersPerSecond: site.windMetersPerSecond * truthOf(experiment, 'wind'),
    },
  };
}

/** Which doubt stands behind each source of power. */
const BEHIND: Partial<Record<StructureKind, Doubt>> = {
  'heat-well': 'heat',
  'wind-turbine': 'wind',
  'solar-field': 'light',
};
const NAMES: Partial<Record<StructureKind, string>> = {
  'heat-well': 'well',
  'wind-turbine': 'turbine',
  'solar-field': 'field of panels',
};
/** From this difference on, people speak of it. */
const NOTEWORTHY = 0.12;

/** What people find on their first days that the survey had not said, the worst first. */
export function findings(
  survey: PlanetFacts,
  truth: PlanetFacts,
  waterLuck: number,
  kinds: ReadonlySet<StructureKind>,
): { text: string; causes: EventCause[]; bad: boolean }[] {
  const found: { text: string; causes: EventCause[]; ratio: number }[] = [];
  for (const kind of Object.keys(BEHIND) as StructureKind[]) {
    if (!kinds.has(kind)) continue;
    const [said, is] = [generatorOutput(survey, kind), generatorOutput(truth, kind)];
    if (said < 1) continue;
    const { about } = DOUBTS[BEHIND[kind]!];
    found.push({
      ratio: is / said,
      text: `The first ${NAMES[kind]!} gives ${Math.round(is)} kilowatts. At home they had reckoned with ${Math.round(said)}.`,
      causes: [{ fact: `A survey from above can only guess ${about}.` }],
    });
  }
  if (isDug(survey.water))
    found.push({
      ratio: 1 / waterLuck,
      text:
        waterLuck > 1
          ? `The ice lies deeper than the survey said. A liter takes ${waterLuck.toFixed(1)} times the work.`
          : `The ice lies closer than the survey said. A liter takes ${Math.round(waterLuck * 100)}% of the work.`,
      causes: [{ fact: 'Nobody had drilled here before.' }],
    });
  return found
    .filter(({ ratio }) => Math.max(ratio, 1 / ratio) > 1 + NOTEWORTHY)
    .sort((a, b) => a.ratio - b.ratio)
    .map(({ ratio, ...rest }) => ({ ...rest, bad: ratio < 1 }));
}
