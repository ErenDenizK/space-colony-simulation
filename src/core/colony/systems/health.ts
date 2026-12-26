/** Aging, illness, accidents, and radiation, for every person separately. */

import { clamp, exp, smoothstep } from '../../math.ts';
import { chanceWithin, happensWithin } from '../../random.ts';
import { HOURS_OUTSIDE, HOURS_OUTSIDE_OTHERS, coverAt, doseShare } from '../../planet/rays.ts';
import {
  ageYears,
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
  type ColonySystem,
  type EventCause,
  type Person,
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

export const healthSystem: ColonySystem = {
  id: 'health',
  purpose: 'Decides who falls ill, who recovers, and who dies, and of what.',
  reads: ['clock', 'structures', 'labor', 'shortages', 'rules', 'ties', 'environment', 'ship'],
  writes: ['people', 'society', 'log'],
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

      if (outbreak && infection < outbreak.spread) {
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
      if (happensWithin(fate, yearly, STEP_DAYS)) {
        const cause = cancer > natural + weakness ? 'cancer' : age > 66 ? 'old age' : 'illness';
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
  const comes = random.chance(chanceWithin(rate, STEP_DAYS)) && !isSpared(context);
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
        lethality: random.between(0.05, 0.16),
      }
    : {
        event,
        name,
        endDay: state.clock.day + random.between(20, 70),
        spread: clamp(0.1 + 0.25 * severity * crowding, 0, 0.6),
        lethality: 0.004 + 0.075 * severity * severity * severity * (1.3 - care),
      };
  const serious = plague || severity > 0.7;
  if (ruleOf(state, 'distance')) {
    society.outbreak.spread *= DISTANCE_SPREAD;
    const text = `Gauze and closed doors slow ${name.replace(/^an? /, 'the ')}.`;
    if (serious) praiseRule(state, 'distance', text, { event });
  } else if (serious) blameLapse(state, 'distance', [{ event }]);
  return society.outbreak;
}
