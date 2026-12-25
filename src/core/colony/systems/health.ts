/** Aging, illness, accidents, and radiation, for every person separately. */

import { clamp, exp, smoothstep } from '../../math.ts';
import { chanceWithin, happensWithin } from '../../random.ts';
import {
  ageYears,
  eventsOf,
  isSpared,
  living,
  luck,
  luckOfEach,
  record,
  recordDeaths,
  shortageCause,
  standing,
  structuresOf,
} from '../colony.ts';
import { DOSE_INDOORS, HOUSE_CAPACITY } from '../content.ts';
import { LOCKED, nameOfQuarter, quarterOf, remember, seatOf } from '../quarters.ts';
import { DISTANCE_SPREAD, WATCHED_ACCIDENTS, blameLapse, praiseRule, ruleOf } from '../rules.ts';
import { safetyFromKnowledge } from '../trouble.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonySystem,
  type EventCause,
  type Outbreak,
  type Person,
} from '../types.ts';
import { OUTSIDE, WORKING_AGE } from './labor.ts';
import { NO_CHILDREN } from './population.ts';

const ILLNESSES: readonly string[] = [
  'a lung fever',
  'a stomach fever',
  'a new flu',
  'a skin infection',
  'a mold illness',
];

/**
 * Chance that an illness in a large town is a new kind that nobody has any defense against.
 * Germs need many people to keep going and to change (theoretical: the critical community size
 * of crowd diseases). The numbers are invented.
 */
const PLAGUE_CHANCE = 0.14;
/** Survivors and their children keep some defense for this long. */
const PLAGUE_MEMORY_YEARS = 25;

const PLAGUES: readonly string[] = ['a lung fever', 'a blood fever', 'a sleeping sickness'];

/** 0 means no care at all, 1 means a staffed clinic for everyone. */
export function medicalCare(context: ColonyContext): number {
  const { state } = context;
  const clinics = structuresOf(state, 'clinic').length;
  const people = living(state).length;
  const room = clamp((clinics * 160) / Math.max(1, people), 0, 1);
  return clamp((0.35 + 0.65 * room) * state.labor.coverage.medic, 0, 1);
}

export const healthSystem: ColonySystem = {
  id: 'health',
  purpose: 'Decides who falls ill, who recovers, and who dies, and of what.',
  reads: ['clock', 'structures', 'labor', 'shortages', 'rules'],
  writes: ['people', 'society', 'town', 'log'],
  step(context) {
    const { state, facts, experiment } = context;
    const people = living(state);
    if (people.length === 0) return;
    const care = medicalCare(context);
    const years = STEP_DAYS / DAYS_PER_YEAR;
    const dose = facts.site.radiationMilliSievertPerYear * DOSE_INDOORS * years;
    const outsideDanger =
      1 +
      (facts.site.pressureBar < 0.3 ? 0.8 : 0) +
      (facts.site.kind === 'floating' ? 0.8 : 0) +
      0.45 * clamp(Math.abs(facts.site.temperatureKelvin - 285) / 100 - 0.2, 0, 2) +
      clamp((facts.gravity - 9.8) / 10, 0, 1.2);
    const force = state.environment.storm?.force ?? 0;
    const learned = safetyFromKnowledge(state);
    const fatigue = 1 + 1.5 * (1 - state.labor.coverage.engineer);
    const watched = ruleOf(state, 'never-alone') ? WATCHED_ACCIDENTS : 1;
    const fed = 1 - (state.shortages.food?.depth ?? 0);
    const outbreak = runOutbreak(context, people, care);

    const exposure = exposureTo(outbreak);

    const chances = luckOfEach(context, 'life');
    const accidents: Person[] = [];
    const taken: Person[] = [];
    for (const person of people) {
      const age = ageYears(state, person);
      const random = chances(person.id);
      const fate = random.uniform();
      const mishap = random.uniform();
      const infection = random.uniform();
      const survival = random.uniform();

      person.doseMilliSievert += dose;
      const best = clamp(
        1 -
          Math.max(0, age - 45) * 0.008 -
          person.doseMilliSievert / 25_000 -
          // Bones and hearts weaken where nothing weighs much.
          0.12 * clamp(1 - facts.gravity / 3.5, 0, 1),
        0.3,
        1,
      );
      person.health += (best - person.health) * (0.06 + 0.08 * care) * fed;

      const spread = outbreak ? outbreak.spread * exposure(quarterOf(state, person)) : 0;
      if (outbreak && infection < spread) {
        person.health = Math.max(0, person.health - 0.25);
        const frail = 0.5 + (age > 60 || age < 4 ? 1.5 : 0) + (1 - clamp(person.health, 0, 1));
        if (survival < outbreak.lethality * frail * (1.25 - care)) {
          taken.push(person);
          continue;
        }
      }

      // Risk of death doubles about every eight years (Gompertz), and care lowers it.
      const natural = 0.000062 * exp(0.086 * age) * (1.7 - 0.85 * care);
      const infant = age < 1 ? 0.004 + 0.035 * (1 - care) : 0;
      const weakness = person.health < 0.35 ? 0.6 * (0.35 - person.health) : 0;
      // Five percent for each sievert, spread over the fifty years after the age of 28.
      const cancer = age > 28 ? ((person.doseMilliSievert / 1000) * 0.05) / 50 : 0;
      const yearly = natural + infant + weakness + cancer;
      if (happensWithin(fate, yearly, STEP_DAYS)) {
        const cause = cancer > natural + weakness ? 'cancer' : age > 66 ? 'old age' : 'illness';
        const why = explainDeath(context, person, cause, care, weakness);
        const detail =
          cause === 'cancer'
            ? 'of cancer'
            : cause === 'old age'
              ? 'of old age'
              : 'after an illness';
        recordDeaths(context, [person], cause, why, detail);
        continue;
      }
      if (age >= WORKING_AGE && age < 70 && person.occupation) {
        const risky = OUTSIDE.includes(person.occupation) ? 1.5 : 0.4;
        const rate =
          0.0011 *
          risky *
          outsideDanger *
          fatigue *
          (1.5 - 0.5 * person.skill) *
          learned *
          watched *
          (1 + 3 * force);
        if (happensWithin(mishap, rate, STEP_DAYS)) accidents.push(person);
      }
    }
    if (outbreak && taken.length > 0) {
      const blow = [{ event: outbreak.event }];
      const causes = [...blameLapse(state, 'distance', blow), ...blow];
      recordDeaths(context, taken, 'illness', causes, `of ${outbreak.name}`);
    }
    if (outbreak && outbreak.locked !== null) {
      const { locked } = outbreak;
      const inside = state.town.quarters.find(({ id }) => id === locked)?.people ?? Infinity;
      const dead = taken.filter((person) => quarterOf(state, person) === locked).length;
      const bitter = 1 + DEAD_WEIGH * (dead / inside);
      remember(state, 'sickness', (quarter) => (quarter === locked ? bitter : 0), 0);
    }
    for (const person of accidents) {
      if (person.end) continue;
      const causes: EventCause[] = [
        {
          fact:
            experiment.planet.parameters.siteAltitudeKilometers > 0
              ? 'Work on the platform happens above a very long fall.'
              : facts.site.pressureBar < 0.3
                ? 'Every job outside depends on one suit.'
                : 'Heavy work far from help is dangerous.',
        },
      ];
      const { storm } = state.environment;
      if (storm && force > 0.2) causes.unshift({ event: storm.event });
      if (fatigue > 1.3) causes.unshift({ fact: 'Too few engineers do too much work.' });
      causes.unshift(...blameLapse(state, 'never-alone', []));
      recordDeaths(context, [person], 'accident', causes, 'in an accident at work');
    }
  },
};

function explainDeath(
  context: ColonyContext,
  person: Person,
  cause: string,
  care: number,
  weakness: number,
): EventCause[] {
  const { state } = context;
  if (cause === 'cancer') {
    return [
      {
        fact: `${Math.round(person.doseMilliSievert)} mSv of radiation in ${Math.round((state.clock.day - person.arrivedDay) / DAYS_PER_YEAR)} years here.`,
      },
    ];
  }
  const causes: EventCause[] = [];
  if (weakness > 0) causes.push(...shortageCause(state, 'food'), ...shortageCause(state, 'warmth'));
  if (care < 0.5) causes.push({ fact: 'Too few medics and clinics are left for the sick.' });
  if (cause === 'old age') {
    // Where no children came, every old death brings the end closer.
    const silence = eventsOf(state, 'milestone').find((event) => event.text === NO_CHILDREN);
    if (silence) causes.unshift({ event: silence.id });
  }
  causes.push({
    fact: cause === 'old age' ? 'A long life.' : 'Some illnesses cannot be healed here.',
  });
  return causes;
}

/** How much a shut gate slows a fever outside, and speeds it up inside (invented). */
const OUTSIDE_THE_GATE = 0.5;
const INSIDE_THE_GATE = 1.3;

function exposureTo(outbreak: Outbreak | null): (quarter: number | null) => number {
  if (!outbreak || outbreak.locked === null) return () => 1;
  return (quarter) => (quarter === outbreak.locked ? INSIDE_THE_GATE : OUTSIDE_THE_GATE);
}

/** A step in which everyone behind the gate dies weighs as much as this many quiet ones (invented). */
const DEAD_WEIGH = 25;

/** A careful council locks in the quarter where a fever begins, if it is not its own. */
function lockQuarter(context: ColonyContext, name: string, event: number): number | null {
  const { state } = context;
  const { quarters, lots } = state.town;
  if (quarters.length < 2) return null;
  const random = luck(context, 'lock');
  const all = quarters.reduce((sum, { people }) => sum + people, 0);
  let seat = random.uniform() * all;
  const first = quarters.find(({ people }) => (seat -= people) < 0) ?? quarters[0]!;
  const spared = lots === null && first.id === seatOf(state);
  if (spared || !random.chance(0.35 + 0.6 * state.society.council.caution)) return null;
  const fever = name.replace(/^an? /, 'the ');
  record(state, {
    kind: 'quarter',
    weight: 2,
    text: `${LOCKED} of ${nameOfQuarter(first.id)} from outside, with ${first.people} people behind it. There ${fever} began, and there it is to stay.`,
    causes: [{ event }],
  });
  return first.id;
}

function runOutbreak(context: ColonyContext, people: readonly Person[], care: number) {
  const { state } = context;
  const { society } = state;
  if (society.outbreak && state.clock.day >= society.outbreak.endDay) {
    record(state, {
      kind: 'outbreak-ended',
      weight: 0,
      text: `Nobody new falls ill with ${society.outbreak.name}.`,
      causes: [{ event: society.outbreak.event }],
    });
    society.outbreak = null;
  }
  if (society.outbreak) return society.outbreak;

  const beds = standing(state, 'house').length * HOUSE_CAPACITY;
  const crowding = clamp(people.length / Math.max(1, beds), 0.5, 2);
  const lastShip = eventsOf(state, 'ship-arrived').at(-1);
  const fresh = lastShip && state.clock.day - lastShip.day < 60 ? 3 : 1;
  const rate = 0.045 * Math.sqrt(people.length / 30) * crowding * crowding * fresh;
  const random = luck(context, 'outbreak');
  if (people.length < 8 || isSpared(context) || !random.chance(chanceWithin(rate, STEP_DAYS)))
    return null;

  let name = random.pick(ILLNESSES);
  const severity = random.uniform();
  const lastPlague = eventsOf(state, 'outbreak').findLast((event) => event.weight === 3);
  const plague =
    random.chance(PLAGUE_CHANCE * smoothstep(150, 1200, people.length)) &&
    (!lastPlague || state.clock.day - lastPlague.day > PLAGUE_MEMORY_YEARS * DAYS_PER_YEAR);
  if (plague) name = random.pick(PLAGUES);
  const causes: EventCause[] = [];
  if (fresh > 1 && lastShip) causes.push({ event: lastShip.id });
  if (crowding > 1.1) causes.push({ fact: 'People live too close together.' });
  causes.push({
    fact: plague
      ? `Among ${people.length} people in closed rooms, a harmless germ had years to change.`
      : 'In closed air, one cough reaches everyone.',
  });
  const title = `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
  const event = record(state, {
    kind: 'outbreak',
    weight: plague ? 3 : severity > 0.7 ? 2 : 1,
    text: plague
      ? `${title} spreads, of a kind that nobody has ever seen. The doors between the houses are shut.`
      : `${title} spreads through the houses.`,
    causes,
  });
  society.outbreak = plague
    ? {
        event,
        name,
        endDay: state.clock.day + random.between(60, 130),
        // A careful council shuts the doors early.
        spread: random.between(0.3, 0.45) * (1.2 - 0.4 * society.caution),
        lethality: random.between(0.07, 0.24),
        locked: lockQuarter(context, name, event),
      }
    : {
        event,
        name,
        endDay: state.clock.day + random.between(20, 70),
        spread: clamp(0.1 + 0.25 * severity * crowding, 0, 0.6),
        lethality: 0.004 + 0.075 * severity * severity * severity * (1.3 - care),
        locked: null,
      };
  const serious = plague || severity > 0.7;
  if (ruleOf(state, 'distance')) {
    society.outbreak.spread *= DISTANCE_SPREAD;
    const text = `Gauze and closed doors slow ${name.replace(/^an? /, 'the ')}.`;
    if (serious) praiseRule(state, 'distance', text, { event });
  } else if (serious) blameLapse(state, 'distance', [{ event }]);
  return society.outbreak;
}
