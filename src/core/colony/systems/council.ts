/** Elections: who leads, what they want, and what a new council changes. */

import { clamp } from '../../math.ts';
import { ageYears, fate, isUndone, living, recentEvents, record } from '../colony.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type Person,
} from '../types.ts';

const TERM_YEARS = 7;
/** Below this, people talk things over at one table. */
const SMALLEST_ELECTORATE = 12;

function candidates(context: ColonyContext, people: readonly Person[]): Person[] {
  return people.filter((person) => {
    const age = ageYears(context.state, person);
    return age >= 28 && age <= 74 && person.id !== context.state.society.council.leader;
  });
}

/** What someone believes in, which is theirs for life. */
function convictions(
  context: ColonyContext,
  person: Person,
): { caution: number; ambition: number } {
  const random = fate(context.experiment, 'convictions', person.id);
  return { caution: random.normal(0, 0.24), ambition: random.normal(0, 0.24) };
}

function promise(caution: number, ambition: number, short: boolean): string {
  // Nobody speaks of hoarding in front of empty stores.
  if (short && caution < -0.12) return 'and wants to risk what is left on new buildings';
  if (short && ambition > 0.17) return 'and promises to build the colony out of its trouble';
  if (caution > 0.17 && ambition > 0.17) return 'and promises fuller stores and more homes';
  if (caution > 0.17) return 'and promises full stores before anything new';
  if (ambition > 0.17 && caution < -0.12) return 'and promises to stop hoarding and build';
  if (ambition > 0.17) return 'and promises more homes and more children';
  if (caution < -0.17) return 'and calls the full stores a waste';
  if (ambition < -0.17) return 'and wants the colony to stay as small as it is';
  return 'and changes little';
}

/** Elects a new leader. Hard years make voters careful, and quiet ones make them bold. */
export function holdElection(
  context: ColonyContext,
  reasons: EventCause[],
  upheaval: boolean,
): void {
  const { state, experiment } = context;
  const { council } = state.society;
  council.nextVoteDay = state.clock.day + TERM_YEARS * DAYS_PER_YEAR;
  const people = living(state);
  if (people.length < SMALLEST_ELECTORATE || isUndone(context, 'election')) return;
  const random = fate(experiment, 'election', state.clock.step);
  const field = candidates(context, people);
  if (field.length === 0) return;
  const hard = clamp(
    Object.keys(state.shortages).length * 0.08 + (state.society.recentLoss / people.length) * 1.5,
    0,
    0.3,
  );
  // Voters choose, out of three, whoever answers best to the last years.
  const running = [0, 1, 2].map(() => random.pick(field));
  const appeal = (person: Person): number => {
    const mind = convictions(context, person);
    return mind.caution * (hard - 0.08) * 4 + person.skill * 0.2 + person.temperament;
  };
  const winner = running.reduce((best, person) => (appeal(person) > appeal(best) ? person : best));
  const mind = convictions(context, winner);
  const caution = clamp(experiment.colony.caution + mind.caution + hard, 0.03, 1);
  const ambition = clamp(experiment.colony.ambition + mind.ambition - hard * 0.5, 0.03, 1);
  const turn = Math.abs(caution - council.caution) + Math.abs(ambition - council.ambition);
  const first = council.leader === null;
  const text = `${winner.name} is elected to lead the council ${promise(
    caution - council.caution,
    ambition - council.ambition,
    emergency(state).length > 0,
  )}.`;
  council.leader = winner.id;
  council.caution = caution;
  council.ambition = ambition;
  record(state, {
    kind: 'election',
    weight: upheaval || first || turn > 0.42 ? 1 : 0,
    text,
    causes: reasons,
    people: [winner.id],
  });
}

/** Shortages in which nobody has time for a vote. */
function emergency(state: ColonyState): EventCause[] {
  const { food, oxygen, water, warmth } = state.shortages;
  return [food, oxygen, water, warmth]
    .filter((shortage) => shortage !== undefined)
    .map((shortage) => ({ event: shortage.event }));
}

/** Whoever knows the work best takes over, and changes nothing about the course. */
function appointDeputy(context: ColonyContext, causes: EventCause[]): void {
  const { state } = context;
  const field = candidates(context, living(state));
  const [first] = field;
  if (!first) return;
  const deputy = field.reduce((best, person) => (person.skill > best.skill ? person : best), first);
  state.society.council.leader = deputy.id;
  record(state, {
    kind: 'election',
    weight: 0,
    text: `${deputy.name} takes over the council without a vote.`,
    causes,
    people: [deputy.id],
  });
}

/** How long a vote can wait for better days. */
const LONGEST_DELAY_YEARS = 3;

export const councilSystem: ColonySystem = {
  id: 'council',
  purpose: 'Holds elections, so that caution and ambition change hands.',
  reads: ['clock', 'people', 'shortages'],
  writes: ['society', 'log'],
  step(context) {
    const { state } = context;
    const { council } = state.society;
    if (state.society.leaving !== null || living(state).length === 0) return;
    const leader = council.leader === null ? null : state.people[council.leader];
    if (leader?.end) {
      council.leader = null;
      const trouble = emergency(state);
      if (trouble.length > 0) {
        appointDeputy(context, [{ event: leader.end.event }, ...trouble]);
        return;
      }
      holdElection(
        context,
        [{ event: leader.end.event }, { fact: 'The council needs someone to lead it.' }],
        false,
      );
      return;
    }
    if (state.clock.day < council.nextVoteDay) return;
    const late = state.clock.day - council.nextVoteDay;
    if (emergency(state).length > 0 && late < LONGEST_DELAY_YEARS * DAYS_PER_YEAR) return;
    const troubles = recentEvents(state, ['death', 'shortage', 'unrest'], 900, 1);
    holdElection(
      context,
      [...troubles, { fact: `The colony votes every ${TERM_YEARS} years.` }],
      false,
    );
  },
};
