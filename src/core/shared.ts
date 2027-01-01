/**
 * The shared colony: one colony that lives by the real calendar, the same for everybody.
 *
 * Its state follows from a date alone. Nobody keeps a server running, and nobody can change
 * anything. What it has lived through is stored now and then as a checkpoint, and nothing before
 * a checkpoint is ever computed again, so no later release can rewrite it.
 *
 * There is no clock in here. Whoever asks says what time it is.
 */

import { derivePlanet } from './planet/physics.ts';
import { findPreset } from './planet/presets.ts';
import { hashKey } from './random.ts';
import { isStepping } from './colony/colony.ts';
import { STRUCTURE_TYPES } from './colony/content.ts';
import { foundColony, livingUntil, RULES_VERSION, stepColony } from './colony/engine.ts';
import { changedPast } from './colony/past.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type Experiment,
  type Founding,
  type Party,
  type Project,
} from './colony/types.ts';
import { UPGRADES, upgradeColony, type Saved } from './colony/upgrade.ts';
import { missingPart } from './colony/whole.ts';
import { createExperiment, ENDLESS_YEARS } from './experiment.ts';

/** One real day is a month there. A step of ten days then takes eight hours, without a rest. */
export const COLONY_DAYS_PER_DAY = 30;
const DAY_MILLIS = 86_400_000;
const HOUR_MILLIS = 3_600_000;
/** Without a wish of its own, a ship lands at this hour, UTC. */
const LANDING_HOUR = 18;

/** The real moment at which a ship lands. */
export interface Landing {
  /** The real date of the landing, such as `2027-03-20`. It is also the luck of the colony. */
  begins: string;
  /** The hour of the landing, UTC. Without it, `LANDING_HOUR`. */
  landsAtHour?: number;
}

export interface SharedPlan extends Landing {
  /** The preset that it lands on. */
  world: string;
  crew: number;
  cargoTonnes: number;
  /** Whether people build the town themselves. Without it, robots have done so. */
  founding?: Founding;
  /** Who lands. Without it, a work crew. */
  party?: Party;
  /** Set for a colony that only tries things out. It gets a luck of its own. */
  rehearsal?: number;
  /** Days of the colony in one real day. Without it, `COLONY_DAYS_PER_DAY`. */
  daysPerDay?: number;
  /**
   * Everything that a colony of one's own begins with, its planet and its luck among it. It stands
   * in place of the preset and of the luck of the date, so that no later change of a preset reaches
   * a colony that lives already. See `own.ts`.
   */
  experiment?: Experiment;
}

/** A rehearsal landed 200 real days before its rules were written, so that there is a past. */
const REHEARSAL_BEGINS = '2026-06-08';

/** A colony like the shared one, but with another luck and another date, to try things out. */
export function rehearsalOf(
  { world, crew, cargoTonnes }: Omit<SharedPlan, 'begins'>,
  luck = 0,
): SharedPlan {
  return { begins: REHEARSAL_BEGINS, world, crew, cargoTonnes, rehearsal: luck };
}

/**
 * A first try at a colony of one's own: a week passes there in every real hour. It landed ten real
 * days before this was written, so that it is a small town already.
 */
export const TRIAL: SharedPlan = {
  begins: '2026-12-16',
  world: 'maren',
  crew: 80,
  cargoTonnes: 900,
  rehearsal: 0,
  daysPerDay: 24 * 7,
};

/**
 * The trial that takes its place once the picture can show it. Families arrive with a ship and
 * build their town themselves, and they land in the morning, so that whoever works beside it sees
 * the first houses rise on the first day. The date only holds a place, far enough ahead that nobody
 * lands unseen, and is set when that picture is there.
 *
 * Its luck is its date, written as a number, so both change together. No picture and no test has
 * ever lived with that luck, and none may: they take `FOUNDING_REHEARSAL`.
 */
export const FOUNDING_TRIAL: SharedPlan = {
  ...TRIAL,
  begins: '2027-06-01',
  rehearsal: 2027_06_01,
  landsAtHour: 6,
  founding: 'gradual',
  party: 'families',
};

/** The same founding with another luck, for pictures, tests, and tools that look ahead. */
export const FOUNDING_REHEARSAL: SharedPlan = { ...FOUNDING_TRIAL, rehearsal: 0 };

/** Days from January 1, 1970 to a date in the Gregorian calendar. */
function daysSince1970(year: number, month: number, day: number): number {
  // Years that begin in March put the leap day at their end.
  const shifted = month <= 2 ? year - 1 : year;
  const era = Math.floor(shifted / 400);
  const yearOfEra = shifted - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146_097 + dayOfEra - 719_468;
}

/** The moment of the landing, in milliseconds since 1970. The visitor's time zone has no say. */
export function landingMillis(landing: string | Landing): number {
  const { begins, landsAtHour = LANDING_HOUR } =
    typeof landing === 'string' ? { begins: landing } : landing;
  if (!(landsAtHour >= 0 && landsAtHour < 24)) throw new Error(`${landsAtHour} is not an hour.`);
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(begins);
  const [year = 0, month = 0, day = 0] = (parts ?? []).slice(1).map(Number);
  const next = month === 12 ? daysSince1970(year + 1, 1, 1) : daysSince1970(year, month + 1, 1);
  const inMonth = next - daysSince1970(year, month, 1);
  if (!parts || month < 1 || month > 12 || day < 1 || day > inMonth) {
    throw new Error(`"${begins}" is not a date like 2027-03-20.`);
  }
  return daysSince1970(year, month, day) * DAY_MILLIS + landsAtHour * HOUR_MILLIS;
}

/** The day of the colony at a real moment, with its fraction. 0 until the ship has landed. */
export function sharedDay(
  landing: string | Landing,
  nowMillis: number,
  daysPerDay = COLONY_DAYS_PER_DAY,
): number {
  return Math.max(0, ((nowMillis - landingMillis(landing)) * daysPerDay) / DAY_MILLIS);
}

/** The real moment at which a day of the colony begins. */
export function millisOfDay(
  landing: string | Landing,
  day: number,
  daysPerDay = COLONY_DAYS_PER_DAY,
): number {
  return landingMillis(landing) + (day * DAY_MILLIS) / daysPerDay;
}

/** The last day up to which everything is decided. The next step has not happened yet. */
export function lastStepDay(day: number): number {
  return Math.floor(day / STEP_DAYS) * STEP_DAYS;
}

/** The experiment behind a plan. The date is the luck: nobody picks a colony that turns out well. */
export function sharedExperiment(plan: SharedPlan): Experiment {
  if (plan.experiment) return plan.experiment;
  const seed =
    plan.rehearsal === undefined
      ? hashKey('shared', plan.begins)
      : hashKey('shared', 'rehearsal', plan.rehearsal);
  const { crew, cargoTonnes, founding, party = 'crew' } = plan;
  const planet = findPreset(plan.world);
  const experiment = createExperiment(planet, seed, { crew, cargoTonnes, party }, ENDLESS_YEARS);
  // A plan that says nothing leaves nothing in the experiment, or old ones would not be the same.
  return founding ? { ...experiment, founding } : experiment;
}

/**
 * What a page may show while a step is under way: the colony after its last full step, and the
 * work on its sites up to the end of the step that runs.
 *
 * A step is long for somebody who watches, so the page has to know today who works where until
 * the next one. That is all it learns. Whatever else the running step brings, such as a line of
 * the log, a birth, or a finished house, comes when the step is over, so nobody can list it,
 * count it, or hear it before it happens. `shareDone` and `crewOn` in `colony/sites.ts` read a
 * site at any moment.
 */
export function withWorkUnderWay(context: ColonyContext): ColonyState {
  const { state } = context;
  if (state.outcome || state.projects.length === 0) return state;
  const next = { ...context, state: structuredClone(state) };
  stepColony(next);
  return { ...state, projects: state.projects.map((project) => siteAfter(next.state, project)) };
}

/** A site at the end of the next step. If it is finished by then, all of its work is done. */
function siteAfter({ projects, structures }: ColonyState, project: Project): Project {
  const { plot, id, decision } = project;
  const open = projects.find((other) => other.plot === plot);
  if (open) return open;
  const done = structures.findLast((other) => other.plot === plot);
  if (!done) return project;
  const { kind, number, begunDay, lead, crew, spells, growth } = done;
  const laborDone = STRUCTURE_TYPES[kind].labor;
  const rest = { begunDay, lead, crew, spells, growth, laborDone, haul: 0 };
  return { id, kind, plot, number, decision, ...rest };
}

export function foundShared(plan: SharedPlan): ColonyContext {
  return foundColony(sharedExperiment(plan));
}

/** A stretch of the colony's life under one version of the rules. */
export interface Era {
  /** The day after which these rules hold. */
  from: number;
  rules: number;
  /** The commit whose code lives this stretch. */
  commit: string;
}

/** The whole colony on one day, as it is stored. */
export interface Checkpoint {
  format: 1;
  /** Who has lived which stretch, the oldest first. The last one goes on from here. */
  eras: Era[];
  day: number;
  experiment: Experiment;
  state: ColonyState;
}

/**
 * What is published beside the page, and what the page asks for first: whose code lives the
 * colony now, and where its last checkpoint is.
 */
export interface SharedIndex {
  format: 1;
  plan: SharedPlan;
  rules: number;
  /** Only a page built from this commit may go on with the colony. */
  commit: string;
  /** The day of the checkpoint, or 0 before there is one. */
  day: number;
  /** Null until the first checkpoint. The colony then begins at its landing. */
  file: string | null;
}

/** The rules and the commit that go on from a checkpoint. */
export function currentEra(checkpoint: Pick<Checkpoint, 'eras'>): Era {
  const era = checkpoint.eras.at(-1);
  if (!era) throw new Error('This checkpoint does not say which rules made it.');
  return era;
}

/** Checks what can be checked about a state: it stands between two steps, and it is whole. */
function checkState(state: ColonyState): void {
  if (isStepping(state)) throw new Error('A colony cannot be stored in the middle of a step.');
  const { day, step } = state.clock;
  if (!Number.isInteger(step) || step < 0 || day !== step * STEP_DAYS) {
    throw new Error(`Day ${day} is not the end of step ${step}.`);
  }
  const late = state.log.find((event) => event.day > day);
  if (late) throw new Error(`Event ${late.id} is from day ${late.day}, after day ${day}.`);
}

/** The colony belongs to everybody, so what one visitor wants never gets into it. */
function checkUntouched({ interventions }: Experiment): void {
  if (interventions.length > 0) throw new Error('Nobody can change the shared colony.');
}

/** Writes a colony down. Refuses a number that the text could not give back. */
export function writeCheckpoint({ experiment, state }: Saved, eras: readonly Era[]): string {
  checkUntouched(experiment);
  checkState(state);
  const { day } = state.clock;
  const checkpoint: Checkpoint = { format: 1, eras: [...eras], day, experiment, state };
  if (currentEra(checkpoint).rules !== RULES_VERSION) {
    throw new Error(
      `Rules ${RULES_VERSION} cannot sign for rules ${currentEra(checkpoint).rules}.`,
    );
  }
  return JSON.stringify(checkpoint, (key, value: unknown) => {
    if (value === undefined || (typeof value === 'number' && !Number.isFinite(value))) {
      throw new Error(`"${key}" is ${String(value)} on day ${day} and cannot be stored.`);
    }
    return value;
  });
}

/** Reads a stored colony. Fails where the text is not one. */
export function readCheckpoint(text: string): Checkpoint {
  const checkpoint = JSON.parse(text) as Checkpoint;
  if (checkpoint.format !== 1) {
    throw new Error(`Unknown format of a checkpoint: ${String(checkpoint.format)}.`);
  }
  currentEra(checkpoint);
  checkUntouched(checkpoint.experiment);
  checkState(checkpoint.state);
  if (checkpoint.day !== checkpoint.state.clock.day) {
    throw new Error(`The checkpoint says day ${checkpoint.day}, its colony lives on another day.`);
  }
  return checkpoint;
}

/**
 * Lives on from a checkpoint. A day before it gives the colony as it was stored: that time has
 * passed, whatever a clock may say. Refuses a checkpoint of other rules, because they would tell
 * the days since then in another way than visitors saw them.
 */
export function resume(checkpoint: Checkpoint, untilDay: number): ColonyContext {
  const { rules } = currentEra(checkpoint);
  if (rules !== RULES_VERSION) {
    throw new Error(`This colony lives by rules ${rules}, and these are ${RULES_VERSION}.`);
  }
  const { experiment, state } = structuredClone(checkpoint);
  const facts = derivePlanet(experiment.planet.parameters);
  return livingUntil({ experiment, facts, state }, untilDay);
}

/** Lives a year on a copy, so that rules that break off do so before anyone sees them. */
function tryYear({ experiment, state, day }: Checkpoint): void {
  const facts = derivePlanet(experiment.planet.parameters);
  const copy = { experiment, facts, state: structuredClone(state) };
  try {
    livingUntil(copy, day + DAYS_PER_YEAR);
    writeCheckpoint(copy, [{ from: 0, rules: RULES_VERSION, commit: '' }]);
  } catch (error) {
    // Nothing is said about that year but this.
    throw new Error('The new rules cannot go on with this colony.', { cause: error });
  }
}

/**
 * Hands a colony over to these rules. The old ones must have lived it up to now, because nothing
 * before the checkpoint is computed again. Fails if the way over would change the past or leave
 * out something that these rules need.
 */
export function adopt(checkpoint: Checkpoint, commit: string, ways = UPGRADES): Checkpoint {
  const next = structuredClone(checkpoint);
  upgradeColony(next, currentEra(checkpoint).rules, RULES_VERSION, ways);
  const lacking = missingPart(next);
  if (lacking) throw new Error(`The new rules need ${lacking}, and the colony does not have it.`);
  const changed = changedPast(checkpoint.state, next.state);
  if (changed) throw new Error(`The new rules would change the past, at ${changed}.`);
  if (
    next.state.clock.day !== checkpoint.day ||
    next.experiment.seed !== checkpoint.experiment.seed
  )
    throw new Error('The new rules would move the day or change the luck.');
  tryYear(next);
  // Rules that never saw a step of their own leave no era behind.
  next.eras = next.eras.filter((era) => era.from < checkpoint.day);
  next.eras.push({ from: checkpoint.day, rules: RULES_VERSION, commit });
  return next;
}

/**
 * A shared colony that stays alive between two questions, so that the next step costs
 * milliseconds. Asked for a day before the last answer, it begins again from its source.
 */
export class SharedLife {
  private readonly begin: () => ColonyContext;
  private context: ColonyContext | null = null;

  /** @param source The text of a checkpoint, or the plan of a colony that has none yet. */
  constructor(source: string | SharedPlan) {
    this.begin =
      typeof source === 'string'
        ? () => resume(readCheckpoint(source), 0)
        : () => foundShared(source);
  }

  /**
   * The colony after the last step that is over on a day, or after an earlier one if `isEnough` says
   * so in between. The same question then goes on from there.
   */
  on(day: number, isEnough?: () => boolean): ColonyContext {
    if (!Number.isFinite(day)) throw new Error(`"${day}" is not a day.`);
    if (this.context && this.context.state.clock.day > day) this.context = null;
    const context = this.context ?? this.begin();
    // A step that fails leaves half a state behind, and nobody may go on from that.
    this.context = null;
    livingUntil(context, day, isEnough);
    this.context = context;
    return context;
  }
}
