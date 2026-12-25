/**
 * Carries a stored colony over to newer rules.
 *
 * The shared colony outlives the rules that founded it. New rules go on from the day on which
 * the old ones stopped. They may add what they need and change what is in the stores today, but
 * never what has happened; `past.ts` checks that.
 */

import { clamp } from '../math.ts';
import { PRESETS } from '../planet/presets.ts';
import { runColonyUntil } from './engine.ts';
import type { ColonyState, Experiment, PastBlight } from './types.ts';

/** A stored colony: what was started, and what became of it. */
export interface Saved {
  experiment: Experiment;
  state: ColonyState;
}
type Way = (saved: Saved) => void;
type Ways = Readonly<Record<number, Way>>;

/**
 * The way from one version of the rules to the next, by the version that it starts from.
 *
 * Whoever raises `RULES_VERSION` adds an entry. It gives every new part of the state or of the
 * planet a value for a colony that has lived without it. If nothing is new, the entry is an
 * empty function. `test/core/shared.test.ts` fails without it.
 */
export const UPGRADES: Ways = {
  13: keepSigns,
};

/** Rules 14 write down what the picture needs to show how a colony fares. */
function keepSigns({ state }: Saved): void {
  const { farm, history, log } = state;
  // Of the crop diseases before, only the last one and one that is still there are known.
  const past = [farm.lastBlight, farm.blight]
    .filter((blight) => blight !== null)
    .map((blight) => ({ ...blight, startDay: log[blight.event]!.day }));
  // This is the shape of rules 14, not of today. The ways after this one bring it up to date.
  farm.past = past as unknown as PastBlight[];
  for (const sample of history) {
    // Nobody wrote down who was served first, so everybody got the same share.
    const met = clamp(sample.powerGeneration / Math.max(sample.powerDemand, 1e-9), 0, 1);
    sample.lifeSupport ??= met;
    sample.farming ??= met;
    sample.industry ??= met;
  }
  state.tally = { steps: 0, lifeSupport: 0, farming: 0, industry: 0 };
}

/** Changes a stored colony in place, one version of the rules after the other. */
export function upgradeColony(saved: Saved, from: number, to: number, ways = UPGRADES): void {
  if (from > to) {
    throw new Error(
      `The colony already lives by rules ${from}, and these are ${to}. Rules only go forward, so raise the version.`,
    );
  }
  for (let version = from; version < to; version += 1) {
    const way = ways[version];
    if (!way) {
      throw new Error(
        `No way leads from rules ${version} to ${version + 1}. Add one in src/core/colony/upgrade.ts.`,
      );
    }
    way(saved);
  }
}

/** Books whose entries depend on what has happened, so that a new colony has other ones. */
const OPEN_BOOKS: readonly string[] = ['flows', 'shortages', 'log'];

function missing(model: unknown, value: unknown, path: string): string | null {
  if (typeof model !== 'object' || model === null) return value === undefined ? path : null;
  // A part can be null today and hold something tomorrow.
  if (typeof value !== 'object' || value === null) return value === undefined ? path : null;
  if (Array.isArray(model)) {
    const [first] = model as unknown[];
    if (first === undefined || !Array.isArray(value)) return null;
    for (const [index, entry] of (value as unknown[]).entries()) {
      const found = missing(first, entry, `${path}.${index}`);
      if (found) return found;
    }
    return null;
  }
  for (const [key, part] of Object.entries(model)) {
    if (OPEN_BOOKS.includes(key)) continue;
    const found = missing(part, (value as Record<string, unknown>)[key], `${path}.${key}`);
    if (found) return found;
  }
  return null;
}

/** Long enough for a new colony to have its first line of statistics. */
const MODEL_DAYS = 100;

/**
 * Says which part a stored colony lacks although today's rules give it to every new one, or
 * null. A forgotten part would turn into "not a number" years later.
 */
export function missingPart({ experiment, state }: Saved): string | null {
  const { id, parameters } = experiment.planet;
  const preset = PRESETS.find((planet) => planet.id === id);
  return (
    (preset ? missing(preset.parameters, parameters, 'planet') : null) ??
    missing(runColonyUntil(experiment, MODEL_DAYS).state, state, 'state')
  );
}
