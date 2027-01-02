/**
 * What somebody asks the leader for, and the reason that they have for it.
 *
 * Every reason stands in the record: what happened to them or to somebody close, and the log entry
 * that tells of it. Nobody disagrees for the sake of it, so a quiet town can stay quiet.
 * `systems/seat.ts` lets the one with the strongest reason speak, and remembers what came of it.
 */

import { berthsFor } from './afloat.ts';
import {
  ageYears,
  countOf,
  currentHome,
  electronicsFor,
  eventsOf,
  living,
  materialFor,
  pluralOf,
  spokenDays,
  standing,
  structureName,
} from './colony.ts';
import { HOUSE_CAPACITY, STRUCTURE_KINDS, STRUCTURE_TYPES } from './content.ts';
import { inWords } from './polar-night.ts';
import { RULE_KINDS, RULE_TYPES, describeCost, ruleOf } from './rules.ts';
import { FIRST_VOTE_DAY, REMEMBERED_DAYS } from './seat.ts';
import { assessNeeds } from './systems/planner.ts';
import { WORKING_AGE, worksOutside } from './systems/labor.ts';
import { OWN_PLACE } from './systems/homes.ts';
import { repairSteps } from './systems/maintenance.ts';
import { RATIONS_FOOD } from './systems/life-support.ts';
import { votesBelow } from './systems/society.ts';
import { named, tiesOf, wordFor } from './ties.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyEvent,
  type ColonyState,
  type DeathCause,
  type EventCause,
  type Matter,
  type Person,
  type Project,
  type ShortageKind,
  type Structure,
  type StructureKind,
} from './types.ts';

/** What happened longer ago is no reason any more to ask for something (invented). */
const FRESH_DAYS = 400;
/** Somebody asks for a second machine, or for full meals, while all still talk of it (invented). */
const TALK_DAYS = 120;
/** In this time, a town with free beds finds one for whoever has none (invented). */
const SETTLES_DAYS = 60;
/**
 * For so long, nobody begins again with what somebody has asked for, in the first years and later
 * (invented). A town that talks of the same thing every year is a form to fill in, and no town.
 */
const AGAIN_DAYS = { first: DAYS_PER_YEAR, later: REMEMBERED_DAYS } as const;
const SPEAKS_FROM = 18;
/** Up to this age, somebody is a child whose meals worry a parent. */
const CHILD = 12;
/** What lies ahead of a reason that the town knows already, for each time it was heard (invented). */
const HEARD_BEFORE = 0.25;
/** Whoever has spoken up before does so more easily (invented). */
const SPOKE_BEFORE = 0.3;

interface Fear {
  /** What runs short, or kills, where there are too few of a kind of building. */
  shortages: readonly ShortageKind[];
  deaths: readonly DeathCause[];
}
const POWER: Fear = { shortages: ['power', 'warmth'], deaths: ['cold'] };
/** What somebody fears who asks for a building. */
export const FEARS: Partial<Record<StructureKind, Fear>> = {
  house: { shortages: ['housing'], deaths: [] },
  greenhouse: { shortages: ['food'], deaths: ['hunger'] },
  'water-plant': { shortages: ['water'], deaths: ['thirst'] },
  'oxygen-plant': { shortages: ['oxygen'], deaths: ['suffocation'] },
  'solar-field': POWER,
  'wind-turbine': POWER,
  'high-kite': POWER,
  'heat-well': POWER,
  'battery-bank': POWER,
  reactor: POWER,
  clinic: { shortages: [], deaths: ['illness', 'accident'] },
  'lifting-envelope': { shortages: ['lift'], deaths: ['the fall of the platform'] },
  raft: { shortages: ['rafts'], deaths: ['drowning'] },
  workshop: { shortages: ['parts'], deaths: [] },
  'electronics-works': { shortages: ['electronics'], deaths: [] },
};

const HOW: Partial<Record<DeathCause, string>> = {
  illness: 'of an illness',
  accident: 'in an accident',
  hunger: 'of hunger',
  thirst: 'of thirst',
  suffocation: 'for want of air',
  cold: 'of the cold',
  decompression: 'when the air left a house',
};
/** What a shortage does to somebody at home. */
const SUFFERS: Partial<Record<ShortageKind, string>> = {
  food: 'does not get enough to eat',
  water: 'does not get enough to drink',
  oxygen: 'breathes bad air',
  power: 'sits without light',
  warmth: 'sleeps in the cold',
  housing: 'sleeps in a house that is too full',
};

const capital = (text: string): string => `${text[0]!.toUpperCase()}${text.slice(1)}`;
export const isHere = (person: Person | undefined): person is Person => person?.end === null;
const pronoun = ({ female }: Person): string => (female ? 'she' : 'he');

export function aBuilding(kind: StructureKind): string {
  const label = STRUCTURE_TYPES[kind].label.toLowerCase();
  return `${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}`;
}

/** A reason to ask for something: who has it, and what happened to them. */
interface Reason {
  person: Person;
  why: string;
  /** The log entry that tells of it. */
  event: number;
  /** What else one has to know to follow it back. */
  fact?: string;
  /** How close it is to them. Whoever has the strongest reason speaks. */
  weight: number;
  sleeper?: Matter['sleeper'];
}

/** What somebody asks for, and what the leader does instead. */
export interface Plea
  extends Reason, Pick<Matter, 'wanted'>, Partial<Pick<Matter, 'ready' | 'broken'>> {
  /** For the middle of a sentence: "for a greenhouse", "who asked for a house". */
  instead: string;
  asked: string;
  /** What speaks for the leader. */
  grounds: EventCause[];
}

/** Those who matter to somebody, and can speak for them, the closest one first. */
export function speakersFor(
  state: ColonyState,
  id: number,
  day = state.clock.day,
): { person: Person; strength: number }[] {
  return tiesOf(state, id, day)
    .map(({ person, strength }) => ({ person: state.people[person]!, strength }))
    .filter(({ person }) => isHere(person) && ageYears(state, person) >= SPEAKS_FROM);
}

const isFresh = (state: ColonyState, event: number, days = FRESH_DAYS): boolean =>
  state.clock.day - state.log[event]!.day < days;

/** How many people sleep in each house. */
export function sleepersIn(state: ColonyState): ReadonlyMap<number, number> {
  const load = new Map<number, number>();
  for (const one of living(state)) {
    const home = currentHome(one);
    if (home !== null) load.set(home, (load.get(home) ?? 0) + 1);
  }
  return load;
}

/** Somebody close to them has died of what the wish is there to prevent. */
function overTheDead(
  state: ColonyState,
  deaths: readonly DeathCause[],
  isMeant: (gone: Person, event: ColonyEvent) => boolean = () => true,
): Reason[] {
  return eventsOf(state, 'death')
    .filter(({ id }) => isFresh(state, id))
    .flatMap((event) =>
      event.people.flatMap((id) => {
        const gone = state.people[id]!;
        const how = HOW[gone.end!.cause!];
        if (!how || !deaths.includes(gone.end!.cause!) || !isMeant(gone, event)) return [];
        // The entry of a day on which many died does not name them all.
        const fact = event.text.includes(gone.name) ? {} : { fact: `${gone.name} was among them.` };
        return speakersFor(state, gone.id, event.day - 1).map(({ person, strength }) => ({
          person,
          why: `${capital(named(person, gone))} died ${how}.`,
          event: event.id,
          ...fact,
          weight: 1 + strength,
        }));
      }),
    );
}

/** Somebody close to them lies ill. */
function forTheSick(state: ColonyState): Reason[] {
  return (state.ship?.sick ?? []).flatMap(({ person: id, event }) =>
    speakersFor(state, id).map(({ person, strength }) => ({
      person,
      why: `${capital(named(person, state.people[id]!))} lies ill.`,
      event,
      weight: 0.8 + strength,
    })),
  );
}

/** They had to mend a machine of this kind. */
function ofWhoMended(state: ColonyState, kind: StructureKind, days = FRESH_DAYS): Reason[] {
  return eventsOf(state, 'repaired')
    .filter(({ id }) => isFresh(state, id, days))
    .flatMap((event) => {
      const [structure, person] = [
        state.structures[event.structures[0]!],
        state.people[event.people[0] ?? -1],
      ];
      if (structure?.kind !== kind || !isHere(person)) return [];
      const why = `${capital(pronoun(person))} had to repair ${structureName(structure)} when it broke down.`;
      return [{ person, why, event: event.id, weight: 0.45 }];
    });
}

/** Something runs short, and it is the weakest of those close to somebody who make them speak. */
function forTheWeak(state: ColonyState, { shortages }: Fear): Reason[] {
  return shortages.flatMap((kind) => {
    const [shortage, suffers] = [state.shortages[kind], SUFFERS[kind]];
    if (!shortage || !suffers || !isFresh(state, shortage.event)) return [];
    const load = sleepersIn(state);
    const feelsIt = (one: Person): boolean =>
      kind !== 'housing' || (load.get(currentHome(one) ?? -1) ?? 0) > HOUSE_CAPACITY;
    const { leader } = state.society.council;
    return living(state)
      .filter((one) => one.id !== leader && feelsIt(one))
      .sort((a, b) => a.health - b.health || b.bornDay - a.bornDay || a.id - b.id)
      .slice(0, 5)
      .flatMap((weak, rank) =>
        speakersFor(state, weak.id).map(({ person, strength }) => ({
          person,
          why: `${capital(named(person, weak))} ${suffers}.`,
          event: shortage.event,
          weight: 0.5 + 0.4 * strength - 0.05 * rank,
          ...(kind === 'housing' ? { sleeper: { person: weak.id, house: currentHome(weak) } } : {}),
        })),
      );
  });
}

/** Others have moved into a house, and they still sleep in the ship. */
function ofWhoWaits(state: ColonyState, leader: Person): Reason[] {
  const moved = state.ship
    ? eventsOf(state, 'moved').findLast(({ text }) => text.includes('from the ship'))
    : undefined;
  if (!moved || !isFresh(state, moved.id)) return [];
  const isAboard = (one: Person): boolean => currentHome(one) === null;
  return living(state)
    .filter((person) => isAboard(person) && ageYears(state, person) >= SPEAKS_FROM)
    .flatMap((person) => {
      const close = tiesOf(state, person.id).filter((tie) => tie.speaking);
      const family = close.find(
        ({ relation, person: id }) =>
          relation !== 'friend' && isAboard(state.people[id]!) && relation !== 'sibling',
      );
      const friend = close.find(({ person: id }) => !isAboard(state.people[id]!));
      const reason = family
        ? family.person === leader.id
          ? `with ${leader.female ? 'her' : 'him'}`
          : `with ${named(person, state.people[family.person]!)}`
        : friend &&
          `and ${friend.person === leader.id ? pronoun(leader) : named(person, state.people[friend.person]!)} has a house`;
      if (!reason) return [];
      const why = `${capital(pronoun(person))} still sleeps in the ship ${reason}.`;
      const aboard = close.filter(({ person: id }) => isAboard(state.people[id]!)).length;
      return [
        {
          person,
          why,
          event: moved.id,
          weight: (family ? 0.5 : 0.4) + 0.02 * aboard,
          sleeper: { person: person.id, house: null },
        },
      ];
    });
}

/** A child was born, and now more people sleep in their house than it has beds. */
function ofFullHouse(state: ColonyState): Reason[] {
  const load = sleepersIn(state);
  return eventsOf(state, 'birth')
    .filter(({ id }) => isFresh(state, id))
    .flatMap((event) => {
      const child = state.people[event.people[0]!]!;
      const house = currentHome(child);
      const there = load.get(house ?? -1) ?? 0;
      if (!isHere(child) || house === null || there <= HOUSE_CAPACITY) return [];
      const age = state.clock.day - child.bornDay;
      // First the others try to make room.
      if (age < SETTLES_DAYS) return [];
      const beds = inWords(HOUSE_CAPACITY);
      return speakersFor(state, child.id)
        .filter(({ person }) => person.children.includes(child.id) && currentHome(person) === house)
        .map(({ person }) => ({
          person,
          why: `${capital(named(person, child))} is ${spokenDays(age)} old, and ${inWords(there)} people sleep in a house for ${beds}.`,
          event: event.id,
          weight: 0.4 + 0.05 * (there - HOUSE_CAPACITY),
          sleeper: { person: child.id, house },
        }));
    });
}

/**
 * They are grown up and have slept in the house of their parents since the landing, because no
 * house is free. They say so after a year, or when a new house has gone to others.
 */
function ofWhoIsGrown(state: ColonyState): Reason[] {
  const landing = eventsOf(state, 'landing')[0];
  if (!landing || state.ship) return [];
  const built = eventsOf(state, 'built').findLast(
    ({ id, structures }) =>
      state.structures[structures[0]!]?.kind === 'house' && isFresh(state, id, TALK_DAYS),
  );
  if (!built && isFresh(state, landing.id, DAYS_PER_YEAR)) return [];
  return living(state).flatMap((person) => {
    const age = Math.floor(ageYears(state, person));
    const house = currentHome(person);
    const isSettled = person.arrivedDay <= landing.day && person.homes.length === 1;
    if (age < OWN_PLACE || house === null || !isSettled) return [];
    const parent = person.parents
      ?.map((id) => state.people[id]!)
      .find((one) => isHere(one) && currentHome(one) === house);
    if (!parent) return [];
    return [
      {
        person,
        why: `${capital(pronoun(person))} is ${age}, and has slept in the house of ${named(person, parent)} since the landing.`,
        event: (built ?? landing).id,
        weight: 0.3 + 0.01 * Math.min(10, age - OWN_PLACE),
        sleeper: { person: person.id, house },
      },
    ];
  });
}

/** Why somebody here needs a house. */
function forABed(state: ColonyState, leader: Person): Reason[] {
  return [...ofWhoWaits(state, leader), ...ofFullHouse(state), ...ofWhoIsGrown(state)];
}

function reasonsFor(state: ColonyState, kind: StructureKind, leader: Person): Reason[] {
  const fear = FEARS[kind];
  if (!fear) return [];
  return [
    ...overTheDead(state, fear.deaths),
    ...(kind === 'clinic' ? forTheSick(state) : []),
    ...ofWhoMended(state, kind),
    ...forTheWeak(state, fear),
    ...(kind === 'house' ? forABed(state, leader) : []),
  ];
}

/**
 * The first day on which a building could stand that somebody asks for now, next to all that is
 * begun. Null where there is nothing to build it of, so that nobody could have.
 */
function readyOn(context: ColonyContext, kind: StructureKind, instead?: Project): number | null {
  const { state } = context;
  const { stocks, labor } = state;
  const type = STRUCTURE_TYPES[kind];
  const given = instead && STRUCTURE_TYPES[instead.kind];
  const has = {
    material: stocks.material + (instead ? materialFor(context, instead.kind) : 0),
    parts: stocks.parts + (given?.parts ?? 0),
    electronics: stocks.electronics + (instead ? electronicsFor(state, instead.kind) : 0),
  };
  if (
    has.material < materialFor(context, kind) ||
    has.parts < type.parts ||
    has.electronics < electronicsFor(state, kind) ||
    (kind === 'reactor' && state.supply.reactorKits < 1) ||
    berthsFor(context, kind) < 1
  )
    return null;
  const sites = state.projects.length + (instead ? 0 : 1);
  const hands = Math.min(40 + type.labor * 0.12, labor.spare / sites);
  return hands < 1 ? null : state.clock.day + STEP_DAYS * Math.ceil(type.labor / hands);
}

/** The council has begun something, and somebody would rather have had something else. */
function insteadOf(context: ColonyContext, chosen: Project, leader: Person): Plea[] {
  const { state } = context;
  const begun = new Set(state.projects.map(({ kind }) => kind));
  const reason = state.log[chosen.decision!]!.causes.find((cause) => 'fact' in cause);
  const grounds = [...(reason ? [reason] : []), { event: chosen.decision! }];
  return assessNeeds(context)
    .filter(({ kind }) => !begun.has(kind))
    .flatMap(({ kind }) =>
      reasonsFor(state, kind, leader).map((one) => ({
        ...one,
        wanted: kind,
        ready: readyOn(context, kind, chosen),
        instead: aBuilding(chosen.kind),
        asked: aBuilding(kind),
        grounds,
      })),
    );
}

/** A machine on which all depended stood still, or somebody died, and the council adds nothing. */
function oneMore(context: ColonyContext, leader: Person): Plea[] {
  const { state } = context;
  const begun = new Set(state.projects.map(({ kind }) => kind));
  const needed = new Set(assessNeeds(context).map(({ kind }) => kind));
  const people = living(state).length;
  return STRUCTURE_KINDS.flatMap((kind) => {
    const fear = FEARS[kind];
    // Whoever plans for it already has nothing against it. They only wait for the means.
    if (!fear || begun.has(kind) || needed.has(kind)) return [];
    const wasLast = ofWhoMended(state, kind, TALK_DAYS).filter(({ event }) => {
      const [cause] = state.log[event]!.causes;
      return cause && 'event' in cause && state.log[cause.event]!.weight > 0;
    });
    const reasons = [
      ...overTheDead(state, fear.deaths),
      ...wasLast,
      ...(kind === 'house' ? forABed(state, leader) : []),
    ];
    if (reasons.length === 0) return [];
    const ready = readyOn(context, kind);
    // Nobody asks for what cannot be built here.
    if (ready === null) return [];
    const have = standing(state, kind).length;
    const { label } = STRUCTURE_TYPES[kind];
    const names = have === 1 ? label.toLowerCase() : pluralOf(label);
    return reasons.map((one) => ({
      ...one,
      wanted: kind,
      ready,
      instead:
        have === 0
          ? 'what the town has'
          : `the ${have === 1 ? 'one' : have} ${names} that they have`,
      asked: have === 0 ? aBuilding(kind) : 'one more',
      grounds: [
        {
          fact:
            have === 0
              ? `The council plans no ${label.toLowerCase()} for ${countOf(people, 'person', 'people')}.`
              : `For ${countOf(people, 'person', 'people')}, the council counts on ${have === 1 ? 'one' : have} ${names}.`,
        },
      ],
    }));
  });
}

/**
 * Two things stand still, and what keeps all alive should run again before the house of somebody. The
 * town works on both, so it can still turn out the other way, and the log says so then.
 */
function repairFirst({ state }: ColonyContext): Plea[] {
  const broken = state.structures.filter(({ status }) => status === 'broken');
  if (broken.length < 2) return [];
  const steps = new Map(
    broken.map((one) => [one, repairSteps(one, state.labor.coverage.engineer)] as const),
  );
  return broken
    .filter(({ kind, brokenBy }) => kind === 'house' && brokenBy !== null)
    .flatMap((house) => {
      const [first] = broken
        .filter(
          (one) =>
            STRUCTURE_TYPES[one.kind].priority < STRUCTURE_TYPES.house.priority &&
            steps.get(one)! < steps.get(house)!,
        )
        .sort((a, b) => steps.get(a)! - steps.get(b)! || a.id - b.id);
      if (!first) return [];
      const family = living(state).filter(
        (one) => currentHome(one) === house.id || one.claim === house.id,
      );
      return family
        .filter((person) => ageYears(state, person) >= SPEAKS_FROM)
        .map((person) => {
          const child = family
            .filter(({ id }) => person.children.includes(id))
            .sort((a, b) => b.bornDay - a.bornDay)[0];
          const age = child ? Math.floor(ageYears(state, child)) : 0;
          return {
            person,
            why: child
              ? `${capital(named(person, child))} sleeps there, ${age < 1 ? 'not yet a year old' : `who is ${age}`}.`
              : `${capital(pronoun(person))} lives there.`,
            event: house.brokenBy!,
            weight: child && age < CHILD ? 0.6 : 0.45,
            wanted: 'repair' as const,
            broken: house.id,
            instead: `the repair of ${structureName(first)}`,
            asked: `${structureName(house)} to come first`,
            grounds: [
              ...(first.brokenBy === null ? [] : [{ event: first.brokenBy }]),
              { fact: 'People work on both, and nobody can live long without the first.' },
            ],
          };
        });
    });
}

/** Somebody has died, and no rule was made of it, because it was not yet enough for that. */
function forARule({ state }: ColonyContext): Plea[] {
  const { rationing, outbreak } = state.society;
  if (outbreak || rationing > 0 || state.shortages.food) return [];
  return RULE_KINDS.filter((kind) => !ruleOf(state, kind)).flatMap((kind) => {
    const isMeant = (gone: Person, event: ColonyEvent): boolean => {
      if (kind === 'never-alone')
        // Whoever had somebody beside them was not alone.
        return (
          worksOutside(state, gone) &&
          !eventsOf(state, 'tie').some(
            ({ causes, text }) =>
              text.includes(' who was beside ') &&
              causes.some((cause) => 'event' in cause && cause.event === event.id),
          )
        );
      return (
        kind !== 'distance' ||
        event.causes.some(
          (cause) => 'event' in cause && state.log[cause.event]!.kind === 'outbreak',
        )
      );
    };
    return overTheDead(state, RULE_TYPES[kind].causes, isMeant).map((one) => ({
      ...one,
      weight: one.weight + 0.1,
      wanted: kind,
      instead: 'things as they are',
      asked: `a rule that ${RULE_TYPES[kind].asks}`,
      grounds: [{ fact: describeCost(state, kind) }],
    }));
  });
}

/** Somebody has had enough, and most of the others have not. */
function forTheShip({ state }: ColonyContext): Plea[] {
  if (state.supply.nextShipDay === null || state.society.leaving !== null) return [];
  const people = living(state);
  const limit = votesBelow(state, people.length);
  const grown = people.filter((person) => ageYears(state, person) >= WORKING_AGE);
  const tired = new Set(grown.filter(({ morale }) => morale < limit));
  if (tired.size === 0 || tired.size * 2 > grown.length) return [];
  const isMissed = Object.keys(HOW) as DeathCause[];
  return overTheDead(state, [...isMissed, 'old age', 'cancer'])
    .filter(({ person }) => tired.has(person))
    .map((one) => ({
      ...one,
      wanted: 'way-home' as const,
      instead: 'staying',
      asked: 'the ship home for everybody',
      grounds: [
        {
          fact: `Of ${countOf(grown.length, 'grown-up')}, ${tired.size} would vote to leave.`,
        },
      ],
    }));
}

/** The food is rationed, and everybody gets the same share, a child as well. */
function forTheChildren({ state }: ColonyContext): Plea[] {
  if (state.society.rationing === 0) return [];
  const rations = eventsOf(state, 'decision').findLast(({ text }) => text === RATIONS_FOOD);
  if (!rations || !isFresh(state, rations.id, TALK_DAYS)) return [];
  return living(state)
    .filter((one) => ageYears(state, one) < CHILD && ageYears(state, one) >= 1)
    .sort((a, b) => a.health - b.health || a.id - b.id)
    .slice(0, 5)
    .flatMap((child, rank) =>
      speakersFor(state, child.id)
        .filter(({ person }) => person.children.includes(child.id))
        .map(({ person, strength }) => ({
          person,
          why: `${capital(named(person, child))} is ${Math.floor(ageYears(state, child))}.`,
          event: rations.id,
          weight: 0.4 + 0.4 * strength - 0.05 * rank,
          wanted: 'full-meals' as const,
          instead: 'the same ration for everybody',
          asked: 'full meals for the children',
          grounds: rations.causes.filter((cause) => 'fact' in cause).slice(0, 1),
        })),
    );
}

/** The log entries that stood behind a dispute before. Each is a reason once, and not for years. */
function reasonsHeard(state: ColonyState): ReadonlySet<number> {
  const heard = new Set<number>();
  for (const { causes, people } of eventsOf(state, 'decision')) {
    const [cause] = causes;
    if (people.length === 2 && cause && 'event' in cause) heard.add(cause.event);
  }
  return heard;
}

/** Whether somebody has asked for the same thing before, however long ago. */
function hasAsked(state: ColonyState, { person, asked }: Plea): boolean {
  return eventsOf(state, 'decision').some(
    ({ people, text }) => people[1] === person.id && text.includes(`, who asked for ${asked}.`),
  );
}

/** The strongest reason in the town to want something else than the leader does, if there is one. */
export function strongestPlea(context: ColonyContext, leader: Person): Plea | undefined {
  const { state } = context;
  const { matters } = state.society.council;
  // The council has met in this step, so what it chose is a site without any work yet.
  const chosen = state.projects.find(
    ({ decision }) => decision !== null && state.log[decision]!.day === state.clock.day,
  );
  const pleas = [
    ...(chosen ? insteadOf(context, chosen, leader) : []),
    ...oneMore(context, leader),
    ...repairFirst(context),
    ...forARule(context),
    ...forTheShip(context),
    ...forTheChildren(context),
  ];
  if (pleas.length === 0) return undefined;
  const sick = new Set(state.ship?.sick.map(({ person }) => person));
  const before = new Set(matters.map(({ opponent }) => opponent));
  const heard = reasonsHeard(state);
  // The town has just talked about it, or still waits for what comes of it.
  const again = state.clock.day < FIRST_VOTE_DAY ? AGAIN_DAYS.first : AGAIN_DAYS.later;
  const isOpen = ({ day, until }: Matter): boolean =>
    until === null || state.clock.day - day < again;
  const open = new Set(matters.filter(isOpen).map(({ wanted }) => wanted));
  const weigh = ({ person, weight, wanted }: Plea): number =>
    weight +
    (before.has(person.id) ? SPOKE_BEFORE : 0) -
    HEARD_BEFORE * matters.filter((one) => one.wanted === wanted).length;
  return pleas
    .filter(({ person, event }) => person !== leader && !sick.has(person.id) && !heard.has(event))
    .filter(({ wanted }) => !open.has(wanted))
    .filter(
      ({ person, wanted }) =>
        !matters.some((one) => one.opponent === person.id && one.wanted === wanted),
    )
    .sort((a, b) => weigh(b) - weigh(a) || a.person.id - b.person.id)
    .find((plea) => !hasAsked(state, plea));
}

/** What the one who disagrees is to the leader, if they are family, as a sentence. */
export function kinship(leader: Person, opponent: Person): string {
  const word = wordFor(leader, opponent);
  const isOver = word === 'partner' && leader.partner !== opponent.id;
  if (!word || word === 'friend' || isOver) return '';
  return ` ${capital(pronoun(opponent))} is ${leader.female ? 'her' : 'his'} own ${word}.`;
}

/**
 * The house that somebody lives in now, if that is what the opponent had asked for. A house that is
 * too full is no answer, also for whoever had to leave the ship. Nor is one for a grown-up into which
 * a parent has moved along.
 */
export function bedFound(
  state: ColonyState,
  { sleeper }: Matter,
): { person: Person; house: Structure } | null {
  if (!sleeper) return null;
  const person = state.people[sleeper.person]!;
  const home = currentHome(person);
  if (!isHere(person) || home === null || home === sleeper.house) return null;
  if (sleepersIn(state).get(home)! > HOUSE_CAPACITY) return null;
  const isWithParent = person.parents?.some(
    (id) => isHere(state.people[id]!) && currentHome(state.people[id]!) === home,
  );
  if (isWithParent && ageYears(state, person) >= OWN_PLACE) return null;
  return { person, house: state.structures[home]! };
}
