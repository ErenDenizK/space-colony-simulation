/** Aging, illness, accidents, and radiation, for every person separately. */

import { clamp, exp, smoothstep } from '../../math.ts';
import { chanceWithin, happensWithin } from '../../random.ts';
import { HOURS_OUTSIDE, HOURS_OUTSIDE_OTHERS, coverAt, doseShare } from '../../planet/rays.ts';
import {
  ageYears,
  countOf,
  eventsOf,
  isSpared,
  living,
  luck,
  luckOfEach,
  ordered,
  record,
  recordDeaths,
  shortageCause,
  standing,
  structureName,
  structuresOf,
} from '../colony.ts';
import { HOUSE_CAPACITY } from '../content.ts';
import { YOURS } from '../events.ts';
import { shipBeds, sickBay } from '../home-ship.ts';
import { DISTANCE_SPREAD, WATCHED_ACCIDENTS, blameLapse, praiseRule, ruleOf } from '../rules.ts';
import { safetyFromKnowledge } from '../trouble.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type Occupation,
  type Person,
  type Site,
} from '../types.ts';
import { lonelyRisk, lossOf } from './ties.ts';
import { OUTSIDE, WORKING_AGE, worksOutside } from './labor.ts';
import { NO_CHILDREN } from './population.ts';

const ILLNESSES: readonly string[] = [
  'a lung fever',
  'a stomach fever',
  'a new flu',
  'a skin infection',
  'a mold illness',
];

/**
 * Chance that an illness in a large town is a kind that nobody here has any defense against.
 * A town of a few hundred is far too small to keep a crowd disease going by itself: on Tristan
 * da Cunha, colds came with the ships (Shibli and others, 1971, excerpt only), and influenza
 * found almost everyone there after nine years without it. So a new germ comes with people, and
 * what grows in a closed town without them is an old one that the last medicines no longer hold.
 * The numbers are invented.
 */
const PLAGUE_CHANCE = 0.14;
/** Days after a ship in which a germ from outside is still new here. */
const FROM_OUTSIDE_DAYS = 3 * DAYS_PER_YEAR;
/** Survivors and their children keep some defense for this long. */
const PLAGUE_MEMORY_YEARS = 25;

/** Fewer people than this pass on nothing for long. */
export const SMALLEST_OUTBREAK = 8;

const PLAGUES: readonly string[] = ['a lung fever', 'a blood fever', 'a sleeping sickness'];
/** Illnesses that were always here, and that stop answering to the medicines that are left. */
const RESISTANT: readonly string[] = ['a wound fever', 'a gut infection', 'a lung infection'];

/** 0 means no care at all, 1 means a staffed clinic for everyone. */
export function medicalCare(context: ColonyContext): number {
  const { state } = context;
  const clinics = structuresOf(state, 'clinic').length;
  const people = living(state).length;
  const room = clamp((clinics * 160) / Math.max(1, people) + sickBay(state), 0, 1);
  return clamp((0.35 + 0.65 * room) * state.labor.coverage.medic, 0, 1);
}

/**
 * In a town that builds itself, nobody dies of an illness out of nowhere. So many times more
 * people fall seriously ill than die of it (invented), and it takes some weeks until it is known.
 */
const SERIOUS = 2.5;
const SICK_DAYS = [20, 50] as const;

/** What each trade does all day, for an accident that happened nowhere else than at work. */
const DAILY_WORK: Readonly<Record<Occupation, string>> = {
  engineer: 'Engineers repair machines that cannot all be stopped.',
  grower: 'Growers work between pumps, tanks, and hot lamps.',
  medic: 'Medics go out to everybody who is hurt.',
  builder: 'Builders lift walls that weigh more than a car.',
  miner: 'Miners work under rock that can fall.',
  teacher: 'Teachers help with the heavy work too.',
};

/** Tells that somebody is seriously ill, and who looks after them. */
function fallIll(context: ColonyContext, person: Person, causes: EventCause[], days: number): void {
  const { state } = context;
  const medic = living(state)
    .filter(({ id, occupation }) => occupation === 'medic' && id !== person.id)
    .sort((a, b) => b.skill - a.skill)[0];
  const age = Math.floor(ageYears(state, person));
  const event = record(state, {
    kind: 'illness',
    weight: 1,
    text: `${person.name}, ${age === 0 ? 'a baby' : age}, is seriously ill.${medic ? ` ${medic.name}, a medic, looks after ${person.female ? 'her' : 'him'}.` : ''}`,
    causes: [...causes, { fact: 'Far from Earth, the body fights illnesses less well.' }],
    people: medic ? [person.id, medic.id] : [person.id],
  });
  state.ship!.sick.push({ person: person.id, event, until: state.clock.day + days });
}

/** Those who were seriously ill long enough live or die now. */
function settleIllnesses(context: ColonyContext, care: number): void {
  const { state } = context;
  const { ship } = state;
  if (!ship || ship.sick.length === 0) return;
  const { day } = state.clock;
  for (const { person: id, event, until } of ship.sick) {
    const person = state.people[id]!;
    if (person.end || until > day) continue;
    if (luck(context, 'illness', id).chance(1 / SERIOUS)) {
      const known = state.log[event]!.causes.filter((cause) => 'event' in cause);
      const why = explainDeath(context, person, 'illness', care, 0);
      recordDeaths(context, [person], 'illness', [{ event }, ...known, ...why], 'after an illness');
    } else {
      record(state, {
        kind: 'illness-ended',
        weight: 0,
        text: `${person.name} is well again.`,
        causes: [{ event }],
        people: [id],
      });
    }
  }
  ship.sick = ship.sick.filter(({ person, until }) => until > day && !state.people[person]!.end);
}

/** The site where somebody worked in this step, as long as it is remembered who came. */
function siteOf({ projects, structures, clock }: ColonyState, person: number): Site | undefined {
  const start = clock.day - STEP_DAYS;
  const isThere = ({ spells }: Site): boolean =>
    spells.some((spell) => spell.person === person && spell.until > start);
  return projects.find(isThere) ?? structures.findLast(isThere);
}

/** Where somebody had an accident, and what they did there, in a town that builds itself. */
function placeOfAccident(
  state: ColonyState,
  person: Person,
): { detail: string; causes: EventCause[] } {
  const detail = 'in an accident at work';
  const site = state.ship ? siteOf(state, person.id) : undefined;
  if (!site) {
    const { occupation } = person;
    return { detail, causes: state.ship && occupation ? [{ fact: DAILY_WORK[occupation] }] : [] };
  }
  let days = 0;
  for (const spell of site.spells) if (spell.person === person.id) days += spell.days;
  const who = person.female ? 'She' : 'He';
  const name = structureName(site);
  const did =
    site.lead === person.id
      ? `${who} led the work on ${name}.`
      : `${who} had worked on ${name} for ${countOf(Math.max(1, Math.round(days)), 'day')}.`;
  return { detail: `in an accident at ${name}`, causes: [{ fact: did }] };
}

/** An illness that takes everybody only once takes more of those whom it finds (fitted). */
const ONCE = 1.8;

export const healthSystem: ColonySystem = {
  id: 'health',
  purpose: 'Decides who falls ill, who recovers, and who dies, and of what.',
  reads: ['clock', 'structures', 'projects', 'labor', 'shortages', 'rules', 'ties', 'environment'],
  writes: ['people', 'society', 'ship', 'log'],
  step(context) {
    const { state, facts, experiment } = context;
    const people = living(state);
    if (people.length === 0) return;
    const care = medicalCare(context);
    const years = STEP_DAYS / DAYS_PER_YEAR;
    const { site } = facts;
    const cover = coverAt(site.kind);
    const [doseAtWork, doseAtHome] = [
      site.radiationMilliSievertPerYear * doseShare(HOURS_OUTSIDE * site.outsideShare, cover) +
        site.beltAtWorkMilliSievertPerYear,
      site.radiationMilliSievertPerYear * doseShare(HOURS_OUTSIDE_OTHERS, cover) +
        site.beltForOthersMilliSievertPerYear,
    ];
    const outsideDanger =
      1 +
      (facts.site.pressureBar < 0.3 ? 0.8 : 0) +
      { ground: 0, floating: 0.8, sea: 0.4 }[facts.site.kind] +
      0.45 * clamp(Math.abs(facts.site.temperatureKelvin - 285) / 100 - 0.2, 0, 2) +
      clamp((facts.gravity - 9.8) / 10, 0, 1.2);
    const force = state.environment.storm?.force ?? 0;
    const learned = safetyFromKnowledge(state);
    const fatigue = 1 + 1.5 * (1 - state.labor.coverage.engineer);
    const watched = ruleOf(state, 'never-alone') ? WATCHED_ACCIDENTS : 1;
    const fed = 1 - (state.shortages.food?.depth ?? 0);
    const outbreak = runOutbreak(context, people, care);
    const immune = outbreak && new Set(outbreak.had);
    settleIllnesses(context, care);
    const sick = new Set(state.ship?.sick.map(({ person }) => person));

    const chances = luckOfEach(context, 'life');
    const accidents: Person[] = [];
    const taken: Person[] = [];
    for (const person of people) {
      if (person.end) continue;
      const age = ageYears(state, person);
      const random = chances(person.id);
      const fate = random.uniform();
      const mishap = random.uniform();
      const infection = random.uniform();
      const survival = random.uniform();

      person.doseMilliSievert += (worksOutside(state, person) ? doseAtWork : doseAtHome) * years;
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

      if (outbreak && infection < outbreak.spread && !immune?.has(person.id)) {
        outbreak.had.push(person.id);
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
      const lonely = lonelyRisk(state, person);
      const yearly = natural * (1 + lonely) + infant + weakness + cancer;
      const cause = cancer > natural + weakness ? 'cancer' : age > 66 ? 'old age' : 'illness';
      const isTold = state.ship !== null && cause === 'illness';
      if (isTold && !sick.has(person.id) && happensWithin(fate, yearly * SERIOUS, STEP_DAYS)) {
        const why = weakness > 0 ? explainDeath(context, person, cause, care, weakness) : [];
        const known = why.filter((one) => 'event' in one);
        fallIll(context, person, known, Math.round(random.between(...SICK_DAYS)));
        continue;
      }
      if (!isTold && happensWithin(fate, yearly, STEP_DAYS)) {
        const why = [
          // Would they have lived with somebody beside them?
          ...(happensWithin(fate, yearly - natural * lonely, STEP_DAYS)
            ? []
            : lossOf(state, person)),
          ...explainDeath(context, person, cause, care, weakness),
        ];
        const detail =
          cause === 'cancer'
            ? 'of cancer'
            : cause === 'old age'
              ? 'of old age'
              : 'after an illness';
        recordDeaths(context, [person], cause, why, detail);
        continue;
      }
      if (age >= WORKING_AGE && age < 70 && person.occupation && !sick.has(person.id)) {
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
    for (const person of accidents) {
      if (person.end) continue;
      const { detail, causes } = placeOfAccident(state, person);
      causes.push({
        fact:
          experiment.planet.parameters.siteAltitudeKilometers > 0
            ? 'Work on the platform happens above a very long fall.'
            : facts.site.pressureBar < 0.3
              ? 'Every job outside depends on one suit.'
              : 'Heavy work far from help is dangerous.',
      });
      const { storm } = state.environment;
      if (storm && force > 0.2) causes.unshift({ event: storm.event });
      if (fatigue > 1.3) causes.unshift({ fact: 'Too few engineers do too much work.' });
      causes.unshift(...blameLapse(state, 'never-alone', []));
      recordDeaths(context, [person], 'accident', causes, detail);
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

  const beds = standing(state, 'house').length * HOUSE_CAPACITY + shipBeds(state);
  const crowding = clamp(people.length / Math.max(1, beds), 0.5, 2);
  const lastShip = eventsOf(state, 'ship-arrived').at(-1);
  const fresh = lastShip && state.clock.day - lastShip.day < 60 ? 3 : 1;
  const rate = 0.045 * Math.sqrt(people.length / 30) * crowding * crowding * fresh;
  const yours = ordered(context, 'start-outbreak') !== undefined;
  const random = luck(context, 'outbreak');
  const comes = random.chance(chanceWithin(rate, STEP_DAYS)) && !isSpared(context, 'outbreak');
  if (people.length < SMALLEST_OUTBREAK || (!yours && !comes)) return null;

  let name = random.pick(ILLNESSES);
  const severity = random.uniform();
  const lastPlague = eventsOf(state, 'outbreak').findLast((event) => event.weight === 3);
  // A germ that nobody has met before comes off a ship, with the people or in their baggage.
  const brought = lastShip !== undefined && state.clock.day - lastShip.day < FROM_OUTSIDE_DAYS;
  const rare = random.chance(PLAGUE_CHANCE * smoothstep(150, 1200, people.length));
  const plague =
    yours ||
    (rare &&
      (!lastPlague || state.clock.day - lastPlague.day > PLAGUE_MEMORY_YEARS * DAYS_PER_YEAR));
  if (plague) name = random.pick(brought ? PLAGUES : RESISTANT);
  const causes: EventCause[] = yours ? [{ fact: YOURS }] : [];
  if (plague && brought && lastShip) causes.push({ event: lastShip.id });
  else if (fresh > 1 && lastShip) causes.push({ event: lastShip.id });
  if (crowding > 1.1) causes.push({ fact: 'People live too close together.' });
  causes.push({
    fact: plague
      ? brought
        ? 'It came with the ship. Nobody here has ever met it.'
        : 'The medicines that are left no longer work on it.'
      : 'In closed air, one cough reaches everyone.',
  });
  const title = `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
  const event = record(state, {
    kind: 'outbreak',
    weight: plague ? 3 : severity > 0.7 ? 2 : 1,
    text: plague
      ? brought
        ? `${title} spreads, of a kind that nobody here has ever seen. The doors between the houses are shut.`
        : `${title} spreads, and no medicine here still touches it. The doors between the houses are shut.`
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
        lethality: random.between(0.05, 0.16) * ONCE,
        had: [],
      }
    : {
        event,
        name,
        endDay: state.clock.day + random.between(20, 70),
        spread: clamp(0.1 + 0.25 * severity * crowding, 0, 0.6),
        lethality: (0.004 + 0.075 * severity * severity * severity * (1.3 - care)) * ONCE,
        had: [],
      };
  const serious = plague || severity > 0.7;
  if (ruleOf(state, 'distance')) {
    society.outbreak.spread *= DISTANCE_SPREAD;
    const text = `Gauze and closed doors slow ${name.replace(/^an? /, 'the ')}.`;
    if (serious) praiseRule(state, 'distance', text, { event });
  } else if (serious) blameLapse(state, 'distance', [{ event }]);
  return society.outbreak;
}
