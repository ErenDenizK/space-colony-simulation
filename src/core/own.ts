/**
 * A colony of one's own. It lives by the real calendar like the shared one, but on a planet that
 * somebody has chosen or shaped, from the moment at which they founded it.
 *
 * It is kept as a checkpoint after every step, and goes on from there. So what somebody has read
 * stays as it was, even when the rules have changed since: the old ones have lived the days up to
 * the checkpoint, and the new ones only live the days that nobody has seen. See decision 0090.
 *
 * There is no clock in here and no storage. Whoever founds one says when it lands.
 */

import { RULES_VERSION } from './colony/engine.ts';
import type { ColonyContext, ColonyParameters } from './colony/types.ts';
import { UPGRADES } from './colony/upgrade.ts';
import { createExperiment, ENDLESS_YEARS } from './experiment.ts';
import type { Planet } from './planet/parameters.ts';
import {
  adopt,
  currentEra,
  lastStepDay,
  readCheckpoint,
  SharedLife,
  writeCheckpoint,
  type Checkpoint,
  type Era,
  type Landing,
  type SharedPlan,
} from './shared.ts';

/**
 * Days that pass there in one real day: a week in every hour, as in the trial. One night is some
 * weeks, a day without a visit is about half a year, and a century takes seven months.
 */
export const OWN_DAYS_PER_DAY = 24 * 7;

/** What somebody has chosen before they found a colony. */
export interface Beginning {
  planet: Planet;
  colony: ColonyParameters;
  /** The luck. It should be one that nobody has seen a century of. */
  seed: number;
}

/** The plan of a colony whose people land at some moment. */
export function ownPlan({ planet, colony, seed }: Beginning, landing: Landing): SharedPlan {
  const experiment = createExperiment(planet, seed, colony, ENDLESS_YEARS);
  return {
    ...landing,
    world: planet.id,
    crew: colony.crew,
    cargoTonnes: colony.cargoTonnes,
    daysPerDay: OWN_DAYS_PER_DAY,
    experiment: structuredClone(experiment),
  };
}

/** A colony as it is kept after a step. */
export interface Kept {
  day: number;
  eras: Era[];
  /** The day of its end, or null while somebody lives there. */
  ended: number | null;
  /** The checkpoint. */
  text: string;
}

/** These rules cannot go on with a colony without changing what somebody has read. */
export class CannotGoOn extends Error {}

/** Reads what a browser has kept. Somebody may have changed it, or only a part of it is left. */
function readWhole(stored: string): Checkpoint {
  try {
    return readCheckpoint(stored);
  } catch (error) {
    throw new CannotGoOn('What was kept is not a colony.', { cause: error });
  }
}

/** One's own colony while a page shows it. */
export class OwnLife {
  private readonly life: SharedLife;
  private readonly eras: Era[];

  /**
   * @param stored The last checkpoint, or null if there is none.
   * @param readUntil The last day that somebody has seen.
   */
  constructor(plan: SharedPlan, stored: string | null, readUntil: number, ways = UPGRADES) {
    if (stored === null) {
      const rules = plan.experiment?.version;
      if (rules !== RULES_VERSION && lastStepDay(readUntil) > 0)
        throw new CannotGoOn(`Rules ${rules} have lived this colony, and nobody has kept it.`);
      this.eras = [{ from: 0, rules: RULES_VERSION, commit: '' }];
      this.life = new SharedLife(plan);
      return;
    }
    const checkpoint = readWhole(stored);
    const { rules } = currentEra(checkpoint);
    if (rules === RULES_VERSION) {
      this.eras = checkpoint.eras;
      this.life = new SharedLife(stored);
      return;
    }
    // Nobody lives any day after the end, so a colony that has ended is kept whole.
    if (!checkpoint.state.outcome && checkpoint.day < lastStepDay(readUntil))
      throw new CannotGoOn(`Rules ${rules} have lived days that nobody has kept.`);
    try {
      const adopted = adopt(checkpoint, '', ways);
      this.eras = adopted.eras;
      this.life = new SharedLife(JSON.stringify(adopted));
    } catch (error) {
      throw new CannotGoOn(`Rules ${RULES_VERSION} cannot go on.`, { cause: error });
    }
  }

  /** The colony after the last step that is over on a day. See `SharedLife.on`. */
  on(day: number, isEnough?: () => boolean): ColonyContext {
    return this.life.on(day, isEnough);
  }

  /** The colony of a day as it has to be kept. */
  keep(context: ColonyContext): Kept {
    const { eras } = this;
    const { clock, outcome } = context.state;
    const ended = outcome && outcome.kind !== 'alive' ? outcome.day : null;
    return { day: clock.day, eras, ended, text: writeCheckpoint(context, eras) };
  }
}
