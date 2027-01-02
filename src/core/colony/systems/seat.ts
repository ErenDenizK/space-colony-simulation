/**
 * Who leads, who disagrees, and what comes of it.
 *
 * Somebody asks for something else than the council wants, because of what happened to them or to
 * somebody close (`../wishes.ts`). The leader decides. If the blow that the other one feared comes
 * first, people remember both names, and whoever leads can lose the seat over it.
 */

import { STRUCTURE_TYPES } from '../content.ts';
import {
  ageYears,
  countOf,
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
import { RULE_TYPES } from '../rules.ts';
import { named } from '../ties.ts';
import {
  FEARS,
  aBuilding,
  bedFound,
  isHere,
  kinship,
  speakersFor,
  strongestPlea,
} from '../wishes.ts';
import { emergency } from './council.ts';
import { worksOutside } from './labor.ts';
import {
  type ColonyContext,
  type ColonyEvent,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type Mark,
  type Matter,
  type Person,
  type RuleKind,
  type ShortageKind,
  type StructureKind,
  type Wish,
} from '../types.ts';

/** The log tells of no more than one dispute in this time, in the first years and later. */
const DISPUTE_DAYS = { first: 110, later: 720 } as const;
/** After this time without a blow, nobody speaks of it any more, and nobody gets any thanks. */
const MATTER_DAYS = 500;
/** People ask themselves four times a year who should lead. */
const REVIEW_STEPS = 9;

const WHEN: Partial<Record<ShortageKind, string>> = {
  food: 'When the food ran short',
  water: 'When the water ran short',
  oxygen: 'When the air ran short',
  power: 'When the power ran short',
  warmth: 'When it got cold in the houses',
  housing: 'When the homes ran short',
  lift: 'When the platform began to sink',
  rafts: 'When the rafts became too few',
  parts: 'When the spare parts ran short',
  electronics: 'When the electronics ran short',
};
/** Up to this age, people call somebody a child who did not get enough to eat. */
const CHILD_UNTIL = 16;

/** Somebody would rather have had something else, and the leader decides. */
function hearOthers(context: ColonyContext, leader: Person): void {
  const { state } = context;
  const { matters } = state.society.council;
  const { day } = state.clock;
  const isEarly = day < FIRST_VOTE_DAY;
  const last = matters.at(-1);
  if (last && day - last.day < (isEarly ? DISPUTE_DAYS.first : DISPUTE_DAYS.later)) return;
  const plea = strongestPlea(context, leader);
  if (!plea) return;
  // What nobody has to build could be had at once.
  const { person, why, fact, wanted, ready = day, sleeper = null, broken = null } = plea;
  const kin = kinship(leader, person);
  const event = record(state, {
    kind: 'decision',
    weight: isEarly || kin ? 1 : 0,
    text: `${leader.name} decides for ${plea.instead}, against ${person.name}, who asked for ${plea.asked}.${kin} ${why}`,
    causes: [{ event: plea.event }, ...(fact ? [{ fact }] : []), ...plea.grounds],
    people: [leader.id, person.id],
  });
  matters.push({
    event,
    day,
    leader: leader.id,
    opponent: person.id,
    wanted,
    until: null,
    ready,
    sleeper,
    broken,
  });
}

/** A person with all grown-ups who are close to them. */
function circleOf(state: ColonyState, id: number): number[] {
  return [id, ...speakersFor(state, id).map(({ person }) => person.id)];
}

function remember(state: ColonyState, mark: Omit<Mark, 'day'>): void {
  state.society.council.marks.push({ ...mark, day: state.clock.day });
}

const isStructure = (wanted: Wish): wanted is StructureKind => wanted in STRUCTURE_TYPES;
const isRule = (wanted: Wish): wanted is RuleKind => wanted in RULE_TYPES;

/** What somebody had asked for, for the middle of a sentence. */
function askedFor(state: ColonyState, { wanted, broken, day }: Matter): string {
  if (isStructure(wanted)) {
    const isAnother = state.structures.some(
      ({ kind, builtDay, timeline }) =>
        kind === wanted &&
        builtDay <= day &&
        !timeline.some((change) => change.status === 'ruined' && change.day <= day),
    );
    return isAnother ? `another ${STRUCTURE_TYPES[wanted].label.toLowerCase()}` : aBuilding(wanted);
  }
  if (isRule(wanted)) return 'a rule against it';
  if (wanted === 'repair') return `the repair of ${structureName(state.structures[broken!]!)}`;
  return wanted === 'way-home' ? 'the ship home' : 'full meals for the children';
}

/** Whether people could have had it by now, if the leader had listened. */
function isLate({ clock, structures }: ColonyState, matter: Matter): boolean {
  const { wanted, ready, day } = matter;
  if (ready === null || clock.day < ready) return false;
  // Nobody can say that the leader did not listen once it stands.
  return !structures.some(({ kind, builtDay }) => kind === wanted && builtDay > day);
}

/** How people begin to speak of a blow that the opponent had feared, or null if it is another. */
function fearedBlow(state: ColonyState, matter: Matter, event: ColonyEvent): string | null {
  const { wanted } = matter;
  if (wanted === 'way-home')
    return event.id === state.society.leaving ? 'When the town voted to go home' : null;
  const gone = event.kind === 'death' ? event.people.map((id) => state.people[id]!) : [];
  const [dead] = gone;
  const whenTheyDied =
    gone.length > 1 ? `When ${gone.length} people died` : `When ${dead?.name} died`;
  if (wanted === 'full-meals') {
    const isChild = (one: Person): boolean => ageYears(state, one) < CHILD_UNTIL;
    const child = dead?.end!.cause === 'hunger' ? gone.find(isChild) : undefined;
    return child ? `When ${child.name} died of hunger` : null;
  }
  if (isRule(wanted)) {
    if (!dead || !RULE_TYPES[wanted].causes.includes(dead.end!.cause!)) return null;
    const isMeant =
      wanted === 'never-alone'
        ? worksOutside(state, dead)
        : wanted !== 'distance' || state.society.outbreak !== null;
    return isMeant ? whenTheyDied : null;
  }
  if (!isStructure(wanted)) return null;
  const fear = FEARS[wanted]!;
  if (event.kind === 'shortage' && fear.shortages.includes(event.shortage!))
    return state.shortages[event.shortage!]?.opened === event.id
      ? (WHEN[event.shortage!] ?? null)
      : 'When it got worse';
  return dead && fear.deaths.includes(dead.end!.cause!) ? whenTheyDied : null;
}

/** What the log says when somebody gets what they asked for, or null while they have not. */
function granted(
  state: ColonyState,
  matter: Matter,
  news: readonly ColonyEvent[],
): { text: string; causes: EventCause[] } | null {
  const { wanted, broken } = matter;
  const opponent = state.people[matter.opponent]!;
  const since = spokenDays(state.clock.day - matter.day);
  const she = opponent.female ? 'she' : 'he';
  if (matter.sleeper) {
    const found = bedFound(state, matter);
    if (!found) return null;
    const { person, house } = found;
    const who = person === opponent ? she : named(opponent, person);
    const move = news.find(({ kind, people }) => kind === 'moved' && people.includes(person.id));
    return {
      text: `${opponent.name} asked for a house ${since} ago. Now ${who} moves into ${structureName(house)}.`,
      causes: move ? [{ event: move.id }] : [],
    };
  }
  const event = news.find(({ id, kind, structures, text }) => {
    if (id <= matter.event) return false;
    if (isStructure(wanted))
      return kind === 'built' && structures.some((one) => state.structures[one]!.kind === wanted);
    if (isRule(wanted)) return kind === 'rule' && text.endsWith(`: ${RULE_TYPES[wanted].asks}.`);
    return wanted === 'repair' && kind === 'repaired' && structures.includes(broken!);
  });
  if (!event) return null;
  // The leader had put something else first, and it took longer.
  const waits = state.structures.find(
    ({ kind, status, brokenBy }) =>
      wanted === 'repair' &&
      status === 'broken' &&
      STRUCTURE_TYPES[kind].priority < STRUCTURE_TYPES.house.priority &&
      brokenBy !== null &&
      state.log[brokenBy]!.day <= matter.day,
  );
  const sooner = waits ? `, and sooner than ${structureName(waits)}` : '';
  const text = isStructure(wanted)
    ? `The town has the ${STRUCTURE_TYPES[wanted].label.toLowerCase()} that ${opponent.name} asked for, after ${since}.`
    : isRule(wanted)
      ? `The town has the rule that ${opponent.name} asked for, after ${since}.`
      : `${structureName(state.structures[broken!]!)} is whole again, ${since} after ${opponent.name} asked for it${sooner}.`;
  return { text, causes: [{ event: event.id }] };
}

/** Closes what the log has decided since the last step: the blow came, or the wish came true. */
function settleMatters(state: ColonyState, news: readonly ColonyEvent[]): void {
  const { council } = state.society;
  const { day } = state.clock;
  const begun = new Set<Wish>(state.projects.map(({ kind }) => kind));
  /** One blow is one mistake, however many had warned of it. */
  const blamed = new Set<number>();
  for (const matter of council.matters) {
    if (matter.until !== null) continue;
    const [leader, opponent] = [state.people[matter.leader]!, state.people[matter.opponent]!];
    if (matter.leader !== council.leader || !isHere(leader) || !isHere(opponent)) {
      matter.until = day;
      continue;
    }
    const gift = granted(state, matter, news);
    if (gift) {
      record(state, {
        kind: 'tie',
        weight: 0,
        text: gift.text,
        causes: [...gift.causes, { event: matter.event }],
        people: [opponent.id, leader.id],
      });
      matter.until = day;
      continue;
    }
    // Nobody can say that the leader did not listen while people build just that.
    const isFair = !begun.has(matter.wanted) && isLate(state, matter);
    for (const event of isFair ? news : []) {
      if (event.id <= matter.event) continue;
      const blow = fearedBlow(state, matter, event);
      if (!blow) continue;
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
        text: `${blow}, people remembered that ${opponent.name} had asked for ${askedFor(state, matter)}, and that ${leader.name} had decided against it.`,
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
    'history',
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
