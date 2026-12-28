/**
 * What the colony does to its planet, and what the planet does back.
 *
 * Heat, dust, and pits only leave traces: `planet/answer.ts` says how large, and trials showed that
 * a town feels none of them. Life is different, because it multiplies by itself. Once green cells
 * from the greenhouses live in an open sea, nobody can take them back. They feed the town, they eat
 * its rafts and pumps, and after some years they have eaten the sea empty.
 */

import { clamp } from '../../math.ts';
import {
  clearedMetersPerYear,
  greenAfter,
  greenMetersPerYear,
  greenPerDay,
  poisonPerYear,
  shareWithin,
  type TownLoad,
} from '../../planet/answer.ts';
import type { PlanetFacts } from '../../planet/physics.ts';
import { chanceWithin } from '../../random.ts';
import {
  living,
  luck,
  move,
  record,
  recordDeaths,
  shortageCause,
  spokenDays,
  standing,
  structuresOf,
} from '../colony.ts';
import { REACTOR_KILOWATTS } from '../content.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type AnswerState,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type EventCause,
} from '../types.ts';

/**
 * Most of the food that comes out of green water (assumed). People can eat only a little of the
 * cells themselves, but mussels and fish from eggs of the ship live on them. For 300 people, that
 * takes about a square kilometer of water at a yield like that of a rich coast on Earth.
 */
const MOST_FROM_SEA = 0.7;
/** How green the water has to be to give that much (assumed). */
const THICK = 0.5;
/** Nets, frames, and presses for the pens, in kilograms (assumed). */
const PENS = { parts: 3_000, material: 6_000 } as const;
/** Years after which a sea is known well enough to think of pens (assumed). */
const FIRST_YEARS = 3;
/** Years for which a refusal stands while nobody goes hungry (assumed). */
const LAW_YEARS = 30;
/** Escapes for each greenhouse and year, through drains, boots, and broken walls (assumed). */
const ESCAPES = 0.001;
/** Days after which a few cells have become a green shore (from the growth of cultures). */
const SEEN_AFTER_DAYS = 60;

export function blankAnswer(): AnswerState {
  return {
    bareMeters: 0,
    personYears: 0,
    green: null,
    pens: null,
    lean: null,
    whole: null,
    asked: null,
  };
}

/** What a town spends now, as far as its planet notices it. */
export function loadOf({ state }: ColonyContext): TownLoad {
  return {
    people: living(state).length,
    buildings: state.structures.filter(({ status }) => status !== 'ruined').length,
    kilowatts: Math.min(state.power.demand, state.power.generation),
    wasteKilowatts: 3 * REACTOR_KILOWATTS * structuresOf(state, 'reactor').length,
  };
}

/** How green the water beside the town is, from 0 to 1. */
export function greenHere({ state, experiment }: ColonyContext): number {
  const { green } = state.answer;
  if (!green) return 0;
  return greenAfter(experiment.planet.parameters, (state.clock.day - green.day) / DAYS_PER_YEAR);
}

/** Share of the planet that the green front has passed on a day, also after the last people. */
export function greenShare(state: ColonyState, facts: PlanetFacts, day = state.clock.day): number {
  const { green } = state.answer;
  if (!green || day <= green.day) return 0;
  return shareWithin(facts, ((day - green.day) / DAYS_PER_YEAR) * greenMetersPerYear(facts));
}

/** Share of the food that the pens bring in now. */
export function fedBySea(context: ColonyContext): number {
  const { pens } = context.state.answer;
  if (!pens || pens.closedUntil !== null) return 0;
  return MOST_FROM_SEA * clamp(greenHere(context) / THICK, 0, 1);
}

/**
 * Share of the food for which no beds are kept, because the sea gives it. A careful council keeps
 * some of them all the same, a careless one takes the sea for granted. While the water is poison,
 * nobody builds beds for a summer.
 */
export function trustedToSea(context: ColonyContext): number {
  const { answer, society } = context.state;
  if (!answer.pens) return 0;
  const usual = MOST_FROM_SEA * clamp(greenHere(context) / THICK, 0, 1);
  return usual * (1 - 0.6 * society.caution);
}

/** How much faster hulls and pumps wear out where slime grows on them (assumed). */
export const fouling = (context: ColonyContext): number => 1 + 0.6 * greenHere(context);

const nameOf = (state: ColonyState): string => {
  const { leader } = state.society.council;
  const name = leader === null ? undefined : state.people[leader]?.name;
  return name ? `The council of ${name}` : 'The council';
};

/** Whether the sea stays clean by the will of whoever set up the experiment. */
const seaRule = ({ experiment }: ColonyContext): 'council' | 'open' | 'clean' =>
  experiment.colony.sea ?? 'council';

/** Cells get out by themselves, sooner where there are many beds and little care. */
function leak(context: ColonyContext): void {
  const { state } = context;
  const beds = structuresOf(state, 'greenhouse').length;
  const care = seaRule(context) === 'clean' ? 0.1 : 1.5 - state.society.caution;
  if (!luck(context, 'escape').chance(chanceWithin(ESCAPES * beds * care, STEP_DAYS))) return;
  const { refused } = state.answer;
  const event = record(state, {
    kind: 'answer',
    weight: 3,
    text: 'The water at the outflow is green. Something from the greenhouses lives out there now.',
    causes: [
      ...(refused === undefined ? [] : [{ event: refused }]),
      { fact: 'Nothing in this sea eats it, so it doubles every few days.' },
      { fact: `The water of ${beds} greenhouses runs into the sea.` },
    ],
  });
  state.answer.green = { day: state.clock.day - SEEN_AFTER_DAYS, event };
}

/** Whether somebody wants to grow food in the open sea, and whether the council dares to. */
function judgePens(context: ColonyContext): void {
  const { state } = context;
  const { answer, society } = state;
  const rule = seaRule(context);
  if (state.clock.day < FIRST_YEARS * DAYS_PER_YEAR || rule === 'clean') return;
  if (society.leaving !== null || society.strike) return;
  const { parts, material } = PENS;
  if (state.stocks.parts < 1.5 * parts || state.stocks.material < material) return;
  const hungry = society.rationing > 0 || state.shortages.food !== undefined;
  const dark = state.power.farming < 0.9;
  const { council } = society;
  // Each council is asked once, and once more when people go hungry.
  const term = `${council.nextVoteDay}${hungry ? ' in hunger' : ''}`;
  if (rule === 'council' && answer.asked === term) return;
  // A refusal is a law. It falls in hunger, after an escape, or once hardly anybody recalls why.
  if (answer.refused !== undefined && !hungry && !answer.green) {
    const since = state.clock.day - state.log[answer.refused]!.day;
    if (since < LAW_YEARS * DAYS_PER_YEAR) return;
  }
  answer.asked = term;
  const wish =
    0.04 +
    0.8 * (council.ambition - society.caution) +
    (hungry ? 0.3 : 0) +
    (dark ? 0.2 : 0) +
    (answer.green ? 0.4 : 0);
  const asked = luck(context, 'pens');
  const need: EventCause[] = [
    ...(hungry ? shortageCause(state, 'food') : []),
    ...(dark ? shortageCause(state, 'power') : []),
    { fact: 'Plants in open water need no lamps and no walls.' },
  ];
  if (rule === 'council' && !asked.chance(clamp(wish, 0.02, 0.9))) {
    if (answer.green || hungry) return;
    answer.refused = record(state, {
      kind: 'decision',
      weight: 2,
      text:
        answer.refused === undefined
          ? `${nameOf(state)} keeps the sea clean. Nothing alive may leave the greenhouses.`
          : `${nameOf(state)} looks at the old law again, and keeps the sea clean.`,
      causes: [
        ...(answer.refused === undefined ? [] : [{ event: answer.refused }]),
        { fact: 'Whatever gets out there can never be called back.' },
        ...need,
      ],
      people: council.leader === null ? [] : [council.leader],
    });
    return;
  }
  move(state, 'building', { parts: -parts, material: -material });
  const event = record(state, {
    kind: 'decision',
    weight: 3,
    text: answer.green
      ? `${nameOf(state)} sets nets into the green water. What has got out shall feed them.`
      : `${nameOf(state)} opens the sea. Green pens float off the shore, and nobody can ever take back what swims out of them.`,
    causes: [
      ...(answer.green ? [{ event: answer.green.event }] : []),
      ...need,
      ...(answer.refused === undefined ? [] : [{ event: answer.refused }]),
    ],
    people: council.leader === null ? [] : [council.leader],
  });
  answer.pens = { event, since: state.clock.day, best: 0, closedUntil: null, poisoned: null };
  answer.green ??= { day: state.clock.day, event };
}

/** Some summers, the green water is poison. Whoever knows it tastes first. */
function poison(context: ColonyContext): void {
  const { state } = context;
  const { pens } = state.answer;
  if (!pens) return;
  if (pens.closedUntil !== null) {
    if (state.clock.day < pens.closedUntil) return;
    pens.closedUntil = null;
    record(state, {
      kind: 'answer',
      weight: 0,
      text: 'The water is clean again, and the nets go out.',
      causes: [{ event: pens.poisoned ?? pens.event }],
    });
    return;
  }
  const share = fedBySea(context);
  const random = luck(context, 'poison');
  const rate = (poisonPerYear(context.facts) * share) / MOST_FROM_SEA;
  if (share < 0.02 || !random.chance(chanceWithin(rate, STEP_DAYS))) return;
  const days = random.between(120, 300);
  const known = pens.poisoned;
  const event = record(state, {
    kind: 'answer',
    weight: known === null ? 3 : 1,
    text:
      known === null
        ? 'The sea turns brown overnight, and whoever ate from it falls ill. The nets stay on land.'
        : 'The sea turns brown. The clinic had tasted it first, and the nets stay on land.',
    causes: [
      { event: state.answer.green?.event ?? pens.event },
      { fact: 'Some of these cells make a poison when the water is warm and still.' },
    ],
  });
  pens.closedUntil = state.clock.day + days;
  pens.poisoned = event;
  if (known !== null) return;
  const deadly = random.between(0.02, 0.12);
  const caught = living(state).filter((person) => {
    const one = luck(context, 'poisoned', person.id);
    if (!one.chance(0.5)) return false;
    person.health = Math.max(0.1, person.health - one.between(0.1, 0.5));
    return one.chance(deadly);
  });
  if (caught.length > 0)
    recordDeaths(context, caught, 'illness', [{ event }], 'of what they ate from the sea');
}

/** Tells how far the green has come, and that the sea gives less after the first years. */
function watchSea(context: ColonyContext): void {
  const { state, facts } = context;
  const { answer } = state;
  const { green, pens } = answer;
  if (!green) return;
  if (answer.whole === null && greenShare(state, facts) > 0.9) {
    answer.whole = record(state, {
      kind: 'answer',
      weight: 2,
      text: 'The whole sea is green. From far away, one could see that somebody lives here.',
      causes: [
        { event: green.event },
        { fact: `It took ${spokenDays(state.clock.day - green.day)}.` },
      ],
    });
  }
  if (!pens || pens.closedUntil !== null) return;
  const share = fedBySea(context);
  pens.best = Math.max(pens.best, share);
  if (answer.lean !== null || pens.best < 0.05 || share > 0.72 * pens.best) return;
  answer.lean = record(state, {
    kind: 'answer',
    weight: 2,
    text: 'The nets come in lighter every year. The sea gives less than it did.',
    causes: [
      { event: green.event },
      { fact: 'The first green years ate what the water had gathered since the sea was made.' },
      { fact: `${standing(state, 'greenhouse').length} greenhouses are left to make up for it.` },
    ],
  });
}

export const answerSystem: ColonySystem = {
  id: 'answer',
  purpose: 'Follows what the colony does to its planet, and brings back what the planet answers.',
  reads: ['clock', 'structures', 'power', 'shortages', 'supply'],
  writes: ['answer', 'people', 'society', 'stocks', 'flows', 'log'],
  step(context) {
    const { state, facts } = context;
    if (living(state).length === 0) return;
    const years = STEP_DAYS / DAYS_PER_YEAR;
    state.answer.personYears += living(state).length * years;
    if (facts.site.kind !== 'floating')
      state.answer.bareMeters +=
        years * clearedMetersPerYear(facts, loadOf(context), state.answer.bareMeters);
    if (greenPerDay(facts) <= 0) return;
    if (!state.answer.green) leak(context);
    if (!state.answer.pens && state.clock.step % 36 === 0) judgePens(context);
    poison(context);
    watchSea(context);
  },
};
