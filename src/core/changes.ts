/**
 * Writes what someone changed about a planet and its colony as one short text, and reads it back.
 *
 * The text goes into the page's address, so it uses only characters that need no
 * escape there: `massEarth_1.2*air_0.2_0.5_0.3_0_0*crew_40`.
 */

import type { ColonyParameters, Party } from './colony/types.ts';
import { enterable, readPoint, writePoint } from './land/point.ts';
import { clamp } from './math.ts';
import { hasGiant, settle } from './planet/neighbors.ts';
import { PARAMETER_DEFINITIONS, type PlanetParameters, type Point } from './planet/parameters.ts';
import { GAS_NAMES } from './planet/physics.ts';

/** Limits of everything that can be chosen about a colony. */
export const COLONY_LIMITS = {
  crew: { minimum: 4, maximum: 300 },
  cargoTonnes: { minimum: 40, maximum: 4000 },
  caution: { minimum: 0, maximum: 1 },
  ambition: { minimum: 0, maximum: 1 },
  training: { minimum: 0, maximum: 1 },
} as const;

type ColonyKey = keyof typeof COLONY_LIMITS;
/** Who can land, as a link says it: `party_families`. */
export const PARTIES: readonly Party[] = ['crew', 'families'];
const COLONY_KEYS = Object.keys(COLONY_LIMITS) as ColonyKey[];

export interface Choices {
  /** Those of the planet before anybody has chosen a place on it. */
  parameters: PlanetParameters;
  colony: ColonyParameters;
  /** Where to land. A link says it as `at_-12.4_133.1`, in degrees north and east. */
  at?: Point | undefined;
}

/** Everything in `now` that differs from `before`. Empty when nothing does. */
export function writeChanges(before: Choices, now: Choices): string {
  const parts: string[] = [];
  for (const { key } of PARAMETER_DEFINITIONS) {
    // The giant sets the day, so a link does not have to.
    if (key === 'rotationHours' && hasGiant(now.parameters)) continue;
    if (now.parameters[key] !== before.parameters[key]) parts.push(`${key}_${now.parameters[key]}`);
  }
  if (
    now.parameters.tidallyLocked !== before.parameters.tidallyLocked &&
    !hasGiant(now.parameters)
  ) {
    parts.push(`tidallyLocked_${now.parameters.tidallyLocked ? 1 : 0}`);
  }
  if (GAS_NAMES.some((gas) => now.parameters.air[gas] !== before.parameters.air[gas])) {
    parts.push(`air_${GAS_NAMES.map((gas) => now.parameters.air[gas]).join('_')}`);
  }
  for (const key of COLONY_KEYS) {
    if (now.colony[key] !== before.colony[key]) parts.push(`${key}_${now.colony[key]}`);
  }
  if (now.at) parts.push(`at_${writePoint(now.at)}`);
  const { party = 'crew' } = now.colony;
  if (party !== (before.colony.party ?? 'crew')) parts.push(`party_${party}`);
  return parts.join('*');
}

/** Applies a text from `writeChanges`. Whatever makes no sense in it is left out. */
export function readChanges(text: string, before: Choices): Choices {
  const parameters = { ...before.parameters };
  const colony = { ...before.colony };
  let { at } = before;
  for (const part of text.split('*')) {
    const [key = '', ...words] = part.split('_');
    const party = PARTIES.find((one) => one === words[0]);
    if (key === 'at') at = readPoint(words.join('_')) ?? at;
    if (key === 'party' && party && words.length === 1) colony.party = party;
    const values = words.map((word) => (word === '' ? NaN : Number(word)));
    const [value] = values;
    if (value === undefined || !values.every(Number.isFinite)) continue;
    const definition = PARAMETER_DEFINITIONS.find((entry) => entry.key === key);
    const colonyKey = COLONY_KEYS.find((entry) => entry === key);
    if (definition) {
      parameters[definition.key] = clamp(value, definition.minimum, definition.maximum);
    } else if (colonyKey) {
      const { minimum, maximum } = COLONY_LIMITS[colonyKey];
      const chosen = clamp(value, minimum, maximum);
      colony[colonyKey] = colonyKey === 'crew' ? Math.round(chosen) : chosen;
    } else if (key === 'tidallyLocked') {
      parameters.tidallyLocked = value !== 0;
    } else if (key === 'air' && values.length === GAS_NAMES.length) {
      const air = { ...parameters.air };
      GAS_NAMES.forEach((gas, index) => {
        air[gas] = clamp(values[index]!, 0, 1);
      });
      parameters.air = air;
    }
  }
  const settled = settle(parameters);
  return { parameters: settled, colony, ...(at && { at: enterable(at, settled) }) };
}

/** Presets that sent another crew under earlier rules, up to and with the version that is named. */
const EARLIER_CREWS: Readonly<Record<string, { until: number; crew: number }>> = {
  maren: { until: 18, crew: 24 },
};

/** Up to and with these rules, every ship brought a work crew, and no link said so. */
const ONLY_CREWS_UNTIL = 19;

/**
 * Reads the changes of a link as the rules of its day meant them. Such a text leaves out whatever
 * was as usual then, so when a preset has got another crew since, or families land there now, the
 * old way is added.
 */
export function changesUnder(rules: number, planet: string, text: string): string {
  const parts = text ? text.split('*') : [];
  const names = (key: string): boolean => parts.some((part) => part.startsWith(`${key}_`));
  const isFrom = (until: number): boolean => rules >= 1 && rules <= until;
  const before = EARLIER_CREWS[planet];
  if (before && isFrom(before.until) && !names('crew')) parts.push(`crew_${before.crew}`);
  if (isFrom(ONLY_CREWS_UNTIL) && !names('party')) parts.push('party_crew');
  return parts.join('*');
}
