/**
 * Who leads, who disagrees, and what comes of it.
 *
 * Somebody asks for another building than the one the council has begun, because of what happened
 * to them or to somebody close. The leader decides. If the blow that the other one feared comes
 * first, people remember both names, and whoever leads can lose the seat over it.
 */

import { HOUSE_CAPACITY, STRUCTURE_TYPES } from '../content.ts';
import {
  ageYears,
  countOf,
  currentHome,
  eventsOf,
  living,
  record,
  spokenDays,
  structureName,
} from '../colony.ts';
import {
  FIRST_VOTE_DAY,
  REMEMBERED_DAYS,
  SMALLEST_ELECTORATE,
  askSomebody,
  candidates,
  grownUps,
  voicesFor,
  whyThem,
} from '../seat.ts';
import { named, tiesOf } from '../ties.ts';
import { emergency } from './council.ts';
import { assessNeeds } from './planner.ts';
import {
  type ColonyContext,
  type ColonyEvent,
  type ColonyState,
  type ColonySystem,
  type DeathCause,
  type Mark,
  type Matter,
  type Person,
  type ShortageKind,
  type StructureKind,
} from '../types.ts';

/** The log tells of no more than one dispute in this time, in the first years and later. */
const DISPUTE_DAYS = { first: 110, later: 720 } as const;
/** What happened longer ago is no reason any more to ask for something (invented). */
const FRESH_DAYS = 400;
/** After this time without a blow, nobody speaks of it any more, and nobody gets any thanks. */
const MATTER_DAYS = 500;
/** People ask themselves four times a year who should lead. */
const REVIEW_STEPS = 9;
/** Whoever has spoken up before does so more easily (invented). */
const SPOKE_BEFORE = 0.3;
const SPEAKS_FROM = 18;

interface Fear {
  /** What runs short, or kills, where there are too few of a kind of building. */
  shortages: readonly ShortageKind[];
  deaths: readonly DeathCause[];
}
const POWER: Fear = { shortages: ['power', 'warmth'], deaths: ['cold'] };
const FEARS: Partial<Record<StructureKind, Fear>> = {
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
};

const HOW: Partial<Record<DeathCause, string>> = {
  illness: 'of an illness',
  accident: 'in an accident',
  hunger: 'of hunger',
  thirst: 'of thirst',
  suffocation: 'for want of air',
  cold: 'of the cold',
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
const WHEN: Partial<Record<ShortageKind, string>> = {
  food: 'When the food ran short',
  water: 'When the water ran short',
  oxygen: 'When the air ran short',
  power: 'When the power ran short',
  warmth: 'When it got cold in the houses',
  housing: 'When the homes ran short',
  lift: 'When the platform began to sink',
  rafts: 'When the rafts became too few',
};

const capital = (text: string): string => `${text[0]!.toUpperCase()}${text.slice(1)}`;
const isHere = (person: Person | undefined): person is Person => person?.end === null;

function aBuilding(kind: StructureKind): string {
  const label = STRUCTURE_TYPES[kind].label.toLowerCase();
  return `${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}`;
}

/** A reason to ask for a building: who has it, and what happened to them. */
interface Plea {
  person: Person;
  why: string;
  event: number;
  /** How close it is to them. Whoever has the strongest reason speaks. */
  weight: number;
}

/** Those who matter to somebody, and can speak for them, the closest one first. */
function speakersFor(state: ColonyState, id: number, day = state.clock.day) {
  return tiesOf(state, id, day)
    .map(({ person, strength }) => ({ person: state.people[person]!, strength }))
    .filter(({ person }) => isHere(person) && ageYears(state, person) >= SPEAKS_FROM);
}

/** Somebody close to them has died of what the building is there to prevent. */
function overTheDead(state: ColonyState, { deaths }: Fear): Plea[] {
  return eventsOf(state, 'death')
    .filter(({ day }) => state.clock.day - day < FRESH_DAYS)
    .flatMap((event) => {
      const gone = state.people[event.people[0]!]!;
      const how = HOW[gone.end!.cause!];
      if (!how || !deaths.includes(gone.end!.cause!)) return [];
      return speakersFor(state, gone.id, event.day - 1).map(({ person, strength }) => ({
        person,
        why: `${capital(named(person, gone))} died ${how}.`,
        event: event.id,
        weight: 1 + strength,
      }));
    });
}

/** Somebody close to them lies ill. */
function forTheSick(state: ColonyState): Plea[] {
  return (state.ship?.sick ?? []).flatMap(({ person: id, event }) =>
    speakersFor(state, id).map(({ person, strength }) => ({
      person,
      why: `${capital(named(person, state.people[id]!))} lies ill.`,
      event,
      weight: 0.8 + strength,
    })),
  );
}

/** They had to mend the last machine of this kind that broke. */
function ofWhoMended(state: ColonyState, kind: StructureKind): Plea[] {
  return eventsOf(state, 'repaired')
    .filter(({ day }) => state.clock.day - day < FRESH_DAYS)
    .flatMap((event) => {
      const [structure, person] = [
        state.structures[event.structures[0]!],
        state.people[event.people[0] ?? -1],
      ];
      if (structure?.kind !== kind || !isHere(person)) return [];
      const why = `${person.female ? 'She' : 'He'} had to repair ${structureName(structure)} when it broke down.`;
      return [{ person, why, event: event.id, weight: 0.45 }];
    });
}

/** Something runs short, and it is the weakest of those close to somebody who make them speak. */
function forTheWeak(state: ColonyState, { shortages }: Fear): Plea[] {
  return shortages.flatMap((kind) => {
    const [shortage, suffers] = [state.shortages[kind], SUFFERS[kind]];
    if (!shortage || !suffers) return [];
    const load = new Map<number, number>();
    for (const one of living(state)) {
      const home = currentHome(one);
      if (home !== null) load.set(home, (load.get(home) ?? 0) + 1);
    }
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
        })),
      );
  });
}

/** Others have moved into a house, and they still sleep in the ship. */
function ofWhoWaits(state: ColonyState): Plea[] {
  const moved = state.ship
    ? eventsOf(state, 'moved').findLast(({ text }) => text.includes('from the ship'))
    : undefined;
  if (!moved) return [];
  const isAboard = (one: Person): boolean => currentHome(one) === null;
  return living(state)
    .filter((person) => isAboard(person) && ageYears(state, person) >= SPEAKS_FROM)
    .flatMap((person) => {
      const she = person.female ? 'She' : 'He';
      const close = tiesOf(state, person.id).filter((tie) => tie.speaking);
      const family = close.find(
        ({ relation, person: id }) =>
          relation !== 'friend' && isAboard(state.people[id]!) && relation !== 'sibling',
      );
      const friend = close.find(({ person: id }) => !isAboard(state.people[id]!));
      const reason = family
        ? `with ${named(person, state.people[family.person]!)}`
        : friend && `and ${named(person, state.people[friend.person]!)} has a house`;
      if (!reason) return [];
      const why = `${she} still sleeps in the ship ${reason}.`;
      const aboard = close.filter(({ person: id }) => isAboard(state.people[id]!)).length;
      return [{ person, why, event: moved.id, weight: (family ? 0.5 : 0.4) + 0.02 * aboard }];
    });
}

function pleasFor(state: ColonyState, kind: StructureKind): Plea[] {
  const fear = FEARS[kind];
  if (!fear) return [];
  return [
    ...overTheDead(state, fear),
    ...(kind === 'clinic' ? forTheSick(state) : []),
    ...ofWhoMended(state, kind),
    ...forTheWeak(state, fear),
    ...(kind === 'house' ? ofWhoWaits(state) : []),
  ];
}

/** Somebody would rather have had something else, and the leader decides. */
function hearOthers(context: ColonyContext, leader: Person): void {
  const { state } = context;
  const { matters } = state.society.council;
  const { day } = state.clock;
  const isEarly = day < FIRST_VOTE_DAY;
  const last = matters.at(-1);
  if (last && day - last.day < (isEarly ? DISPUTE_DAYS.first : DISPUTE_DAYS.later)) return;
  // The council has met in this step, so what it chose is a site without any work yet.
  const chosen = state.projects.find(({ decision }) => state.log[decision]!.day === day);
  if (!chosen) return;
  const sick = new Set(state.ship?.sick.map(({ person }) => person));
  const begun = new Set(state.projects.map(({ kind }) => kind));
  const before = new Set(matters.map(({ opponent }) => opponent));
  const [plea] = assessNeeds(context)
    .filter(({ kind }) => !begun.has(kind))
    .flatMap(({ kind }) =>
      pleasFor(state, kind)
        .filter(({ person }) => person !== leader && !sick.has(person.id))
        .filter(({ person }) => !matters.some((o) => o.opponent === person.id && o.wanted === kind))
        .map((one) => ({
          ...one,
          kind,
          weight: one.weight + (before.has(one.person.id) ? SPOKE_BEFORE : 0),
        })),
    )
    .sort((a, b) => b.weight - a.weight || a.person.id - b.person.id);
  if (!plea) return;
  const { person, why, kind } = plea;
  const reason = state.log[chosen.decision]!.causes.find((cause) => 'fact' in cause);
  const event = record(state, {
    kind: 'decision',
    weight: isEarly ? 1 : 0,
    text: `${leader.name} decides for ${aBuilding(chosen.kind)}, against ${person.name}, who asked for ${aBuilding(kind)}. ${why}`,
    causes: [{ event: plea.event }, ...(reason ? [reason] : []), { event: chosen.decision }],
    people: [leader.id, person.id],
  });
  matters.push({
    event,
    day,
    leader: leader.id,
    opponent: person.id,
    wanted: kind,
    until: null,
  });
}

/** A person with all grown-ups who are close to them. */
function circleOf(state: ColonyState, id: number): number[] {
  return [id, ...speakersFor(state, id).map(({ person }) => person.id)];
}

function remember(state: ColonyState, mark: Omit<Mark, 'day'>): void {
  state.society.council.marks.push({ ...mark, day: state.clock.day });
}

/** How people begin to speak of a blow that the opponent had feared, or null if it is another. */
function fearedBlow(state: ColonyState, { wanted }: Matter, event: ColonyEvent): string | null {
  const fear = FEARS[wanted]!;
  if (event.kind === 'shortage' && fear.shortages.includes(event.shortage!))
    return state.shortages[event.shortage!]?.opened === event.id
      ? (WHEN[event.shortage!] ?? null)
      : 'When it got worse';
  const dead = event.kind === 'death' ? state.people[event.people[0]!]! : null;
  if (!dead || !fear.deaths.includes(dead.end!.cause!)) return null;
  return event.people.length > 1
    ? `When ${event.people.length} people died`
    : `When ${dead.name} died`;
}

/** Closes what the log has decided since the last step: the blow came, or the building stands. */
function settleMatters(state: ColonyState, news: readonly ColonyEvent[]): void {
  const { council } = state.society;
  const { day } = state.clock;
  const begun = new Set(state.projects.map(({ kind }) => kind));
  /** One blow is one mistake, however many had warned of it. */
  const blamed = new Set<number>();
  for (const matter of council.matters) {
    if (matter.until !== null) continue;
    const [leader, opponent] = [state.people[matter.leader]!, state.people[matter.opponent]!];
    if (matter.leader !== council.leader || !isHere(leader) || !isHere(opponent)) {
      matter.until = day;
      continue;
    }
    for (const event of news) {
      if (event.id <= matter.event) continue;
      const building = STRUCTURE_TYPES[matter.wanted].label.toLowerCase();
      const stands =
        event.kind === 'built' &&
        event.structures.some((id) => state.structures[id]!.kind === matter.wanted);
      if (stands) {
        record(state, {
          kind: 'tie',
          weight: 0,
          text: `${opponent.name} has the ${building} that ${opponent.female ? 'she' : 'he'} asked for, after ${spokenDays(day - matter.day)}.`,
          causes: [{ event: event.id }, { event: matter.event }],
          people: [opponent.id, leader.id],
        });
        matter.until = day;
        break;
      }
      const blow = fearedBlow(state, matter, event);
      // Nobody can say that the leader did not listen while people build just that.
      if (!blow || begun.has(matter.wanted)) continue;
      matter.until = day;
      if (blamed.has(event.id)) break;
      blamed.add(event.id);
      const by = new Set(circleOf(state, opponent.id));
      if (event.kind === 'death')
        for (const id of event.people)
          for (const one of speakersFor(state, id, event.day - 1)) by.add(one.person.id);
      const entry = record(state, {
        kind: 'tie',
        weight: living(state).length < 150 ? 1 : 0,
        text: `${blow}, people remembered that ${opponent.name} had asked for ${aBuilding(matter.wanted)}, and that ${leader.name} had decided against it.`,
        causes: [{ event: event.id }, { event: matter.event }],
        people: [opponent.id, leader.id],
      });
      const mark = { event: entry, isForAll: true };
      remember(state, { ...mark, person: opponent.id, isGood: true, by: [...by] });
      by.delete(leader.id);
      remember(state, { ...mark, person: leader.id, isGood: false, by: [...by] });
      break;
    }
    if (day - matter.day > MATTER_DAYS) matter.until ??= day;
  }
  council.matters = council.matters.filter((one) => day - one.day < REMEMBERED_DAYS);
  council.marks = council.marks.filter(
    (one) => day - one.day < REMEMBERED_DAYS && isHere(state.people[one.person]),
  );
}

/** Whoever nursed somebody back to health, or got a machine to run on which all depended. */
function thankHelpers(state: ColonyState, news: readonly ColonyEvent[]): void {
  for (const event of news) {
    const [cause] = event.causes;
    const behind = cause && 'event' in cause ? state.log[cause.event]! : null;
    if (event.kind === 'illness-ended') {
      const medic = behind?.people[1];
      const by = circleOf(state, event.people[0]!).filter((id) => id !== medic);
      if (medic !== undefined)
        // The first line about the illness names whoever looked after them.
        remember(state, { person: medic, isGood: true, event: behind!.id, by, isForAll: false });
    }
    const [mender] = event.kind === 'repaired' ? event.people : [];
    if (mender !== undefined && behind?.kind === 'failure' && behind.weight > 0)
      remember(state, {
        person: mender,
        isGood: true,
        event: event.id,
        by: [],
        isForAll: true,
      });
  }
}

/** The seat changes hands once more than half of the grown-ups would rather have somebody else. */
function askWhoShouldLead(state: ColonyState, leader: Person): void {
  const { council } = state.society;
  const thanked = new Set(council.marks.filter((mark) => mark.isGood).map(({ person }) => person));
  const rivals = candidates(state).filter(({ id }) => id !== leader.id && thanked.has(id));
  if (rivals.length === 0) return;
  const voters = grownUps(state);
  const [best] = rivals
    .map((person) => ({ person, voices: voicesFor(state, person, leader, voters) }))
    .sort((a, b) => b.voices - a.voices || a.person.id - b.person.id);
  if (!best || best.voices * 2 <= voters.length) return;
  const { person, voices } = best;
  const against = council.marks.findLast((mark) => mark.person === leader.id && !mark.isGood);
  council.leader = person.id;
  record(state, {
    kind: 'election',
    weight: 1,
    text: `${person.name} takes the lead of the council from ${leader.name}. Of ${countOf(voters.length, 'grown-up')}, ${voices} want it so.`,
    causes: [
      ...(against ? [{ event: against.event }] : []),
      ...whyThem(state, person).filter(
        (cause) => !('event' in cause) || cause.event !== against?.event,
      ),
    ],
    people: [person.id],
  });
}

export const seatSystem: ColonySystem = {
  id: 'seat',
  purpose: 'Lets somebody disagree with whoever leads, and remembers who was right and who helped.',
  // Whoever wants something else compares the same needs as the council.
  reads: [
    'clock',
    'people',
    'structures',
    'projects',
    'society',
    'supply',
    'site',
    'labor',
    'shortages',
    'rules',
    'air',
    'environment',
    'power',
    'farm',
    'ties',
    'ship',
    'stocks',
    'flows',
    'metal',
    'afloat',
  ],
  writes: ['society', 'log'],
  step(context) {
    const { state } = context;
    const { council, leaving, strike } = state.society;
    const news = state.log.slice(council.heard);
    settleMatters(state, news);
    thankHelpers(state, news);
    if (leaving === null && !strike && living(state).length >= SMALLEST_ELECTORATE) {
      if (council.leader === null) {
        const landing = eventsOf(state, 'landing')[0];
        askSomebody(context, landing ? [{ event: landing.id }] : []);
      }
      const leader = state.people[council.leader ?? -1];
      if (isHere(leader)) {
        hearOthers(context, leader);
        const isTime = state.clock.step % REVIEW_STEPS === 0;
        if (isTime && emergency(state).length === 0) askWhoShouldLead(state, leader);
      }
    }
    council.heard = state.log.length;
  },
};
