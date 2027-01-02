/**
 * What happened to people, read from the record: who was asked to lead, who wanted something else,
 * whom somebody lost, who does not speak to whom. Nothing here changes a colony, and every turn
 * has its day, so that the past up to any day can be told without what came after it.
 *
 * The record keeps some of it only as a sentence, such as who asked the leader for what. Those
 * sentences are written in `systems/seat.ts` and `systems/council.ts`, and read here alone.
 */

import { eventsOf } from './colony.ts';
import { STRUCTURE_KINDS, STRUCTURE_TYPES } from './content.ts';
import { tiesOf, type Relation } from './ties.ts';
import type { ColonyEvent, ColonyState, Person, StructureKind } from './types.ts';

/** Somebody asked the leader for something else, and the leader decided against it. */
export interface Dispute {
  readonly event: number;
  readonly day: number;
  readonly leader: number;
  readonly opponent: number;
  /** As the log says it: "a clinic", "one more", "a rule that nobody works outside alone". */
  readonly asked: string;
  /** What the leader put first: "a house", "the one clinic that they have". */
  readonly instead: string;
  /** The building that was asked for, also where the log only says "one more". */
  readonly kind: StructureKind | null;
  /** Whether the town had one already, where the log says "a clinic" and not "one more". */
  readonly isAnother: boolean;
  /** The log entry of what had happened to them, and what the log says about it. */
  readonly reason: number | null;
  readonly why: string;
}

const DISPUTE =
  /^(.+?) decides for (.+), against (.+?), who asked for (.+?)\. (?:(?:She|He) is (?:her|his) own [a-z]+\. )?(.+)$/;

/** The longest first, because there is a house in every greenhouse. */
const LABELS = STRUCTURE_KINDS.map(
  (kind) => [STRUCTURE_TYPES[kind].label.toLowerCase(), kind] as const,
).sort((a, b) => b[0].length - a[0].length);

function kindIn(words: string): StructureKind | null {
  const found = LABELS.find(
    ([label]) => words.includes(label) || words.includes(label.replace(/y$/, 'ies')),
  );
  return found?.[1] ?? null;
}

const reasonOf = ({ causes: [first] }: ColonyEvent): number | null =>
  first && 'event' in first ? first.event : null;

/** The dispute that a decision of the log tells of, or null for the decisions of a whole council. */
export function disputeOf(event: ColonyEvent): Dispute | null {
  const [leader, opponent] = event.people;
  const found = event.kind === 'decision' ? DISPUTE.exec(event.text) : null;
  if (!found || leader === undefined || opponent === undefined) return null;
  const [, , instead, , asked, why] = found as unknown as string[];
  const isRule = asked!.startsWith('a rule ');
  const isRepair = asked!.endsWith(' to come first');
  return {
    event: event.id,
    day: event.day,
    leader,
    opponent,
    asked: asked!,
    instead: instead!,
    kind: isRule || isRepair ? null : kindIn(asked === 'one more' ? instead! : asked!),
    isAnother: false,
    reason: reasonOf(event),
    why: why!,
  };
}

/** How somebody came to lead. */
export type Rise = 'asked' | 'elected' | 'taken' | 'deputy';

interface Common {
  readonly person: number;
  readonly day: number;
  /** The entry of the log that tells of it, or null where none does. */
  readonly event: number | null;
}

export type Turn = Common &
  (
    | { readonly kind: 'leads'; readonly how: Rise; readonly before: number | null }
    | { readonly kind: 'leads-again' }
    | { readonly kind: 'unseated'; readonly by: number }
    | { readonly kind: 'asks' | 'refuses'; readonly dispute: Dispute }
    /** What somebody asked for has come. For the one who leads, it came after all. */
    | { readonly kind: 'gets' | 'yields'; readonly dispute: Dispute }
    /** What somebody had warned of has come, and people remembered who had decided against it. */
    | { readonly kind: 'was-right' | 'was-wrong'; readonly dispute: Dispute; readonly blow: number }
    | { readonly kind: 'loses'; readonly whom: number; readonly relation: Relation }
    | { readonly kind: 'sees-off'; readonly whom: number; readonly relation: Relation }
    /** `isOwn` is set for the one who stopped speaking. */
    | {
        readonly kind: 'silent' | 'speaks-again';
        readonly whom: number;
        readonly over: number;
        readonly isOwn: boolean;
      }
    /** Nobody here mattered to them any more, or not yet, until that day. */
    | { readonly kind: 'alone'; readonly until: number | null }
    | { readonly kind: 'couple' | 'parent'; readonly whom: number }
    | { readonly kind: 'ill'; readonly medic: number | null }
    | { readonly kind: 'well' }
    | { readonly kind: 'stays'; readonly whom: number }
    /** Somebody left their bed to `whom`, who could then live with `to`. */
    | { readonly kind: 'gives-bed'; readonly whom: number; readonly to: number }
    | { readonly kind: 'rule'; readonly asks: string }
    | { readonly kind: 'mends'; readonly structure: number }
    | { readonly kind: 'builds'; readonly structure: number }
    | { readonly kind: 'dies' | 'goes-home' }
  );

export type TurnKind = Turn['kind'];

/** Written in `moving.ts`, as the reason for which somebody else could move in. */
const GIVES_BED = / (?:gave them this one|left a bed in .+)\./;
const TAKEN = / takes the lead of the council from /;

function turnsAtTheTop(state: ColonyState): Turn[] {
  let before: number | null = null;
  return eventsOf(state, 'election').flatMap(({ id, day, people, text }): Turn[] => {
    const [person] = people;
    if (person === undefined) return [];
    const common = { event: id, day };
    const last = before;
    before = person;
    if (last === person) return [{ ...common, person, kind: 'leads-again' }];
    const how: Rise = text.startsWith('The others ask')
      ? 'asked'
      : TAKEN.test(text)
        ? 'taken'
        : text.endsWith('without a vote.')
          ? 'deputy'
          : 'elected';
    const end = last === null ? null : state.people[last]!.end;
    const isStillThere = last !== null && (end === null || end.day > day);
    return [
      { ...common, person, kind: 'leads', how, before: last },
      ...(isStillThere ? [{ ...common, person: last, kind: 'unseated', by: person } as const] : []),
    ];
  });
}

/** Whether the town had a building of a kind on a day, in whatever state. */
function stoodOn(state: ColonyState, kind: StructureKind, day: number): boolean {
  return state.structures.some(
    (one) =>
      one.kind === kind &&
      one.builtDay <= day &&
      !one.timeline.some((change) => change.status === 'ruined' && change.day <= day),
  );
}

function turnsOfWishes(state: ColonyState): Turn[] {
  const disputes = new Map<number, Dispute>();
  const turns: Turn[] = [];
  for (const event of eventsOf(state, 'decision')) {
    const read = disputeOf(event);
    if (!read) continue;
    const isAnother = read.kind !== null && stoodOn(state, read.kind, event.day);
    const dispute = { ...read, isAnother };
    disputes.set(event.id, dispute);
    const common = { event: event.id, day: event.day, dispute };
    turns.push({ ...common, person: dispute.opponent, kind: 'asks' });
    turns.push({ ...common, person: dispute.leader, kind: 'refuses' });
  }
  for (const { id, day, people, causes, text } of eventsOf(state, 'tie')) {
    const named = causes.flatMap((cause) => ('event' in cause ? [cause.event] : []));
    const dispute = disputes.get(named.at(-1) ?? -1);
    if (!dispute || people[0] !== dispute.opponent) continue;
    const common = { event: id, day, dispute };
    const [opponent, leader] = [dispute.opponent, dispute.leader];
    if (text.includes(' people remembered that ')) {
      const blow = named[0]!;
      turns.push({ ...common, person: opponent, kind: 'was-right', blow });
      turns.push({ ...common, person: leader, kind: 'was-wrong', blow });
    } else {
      turns.push({ ...common, person: opponent, kind: 'gets' });
      turns.push({ ...common, person: leader, kind: 'yields' });
    }
  }
  return turns;
}

const isThereOn = ({ arrivedDay, end }: Person, day: number): boolean =>
  arrivedDay <= day && (end === null || end.day > day);

/** Who of those that somebody was close to is still there after they have gone. */
function turnsOfLoss(state: ColonyState, day: number): Turn[] {
  const turns: Turn[] = [];
  for (const gone of state.people) {
    const { end, id } = gone;
    if (!end || end.day > day) continue;
    const hasDied = end.kind === 'died';
    const common = { event: end.event, day: end.day };
    turns.push({ ...common, person: id, kind: hasDied ? 'dies' : 'goes-home' });
    for (const tie of tiesOf(state, id, end.day - 1)) {
      if (!isThereOn(state.people[tie.person]!, end.day)) continue;
      turns.push({
        ...common,
        person: tie.person,
        kind: hasDied ? 'loses' : 'sees-off',
        whom: id,
        relation: OPPOSITE[tie.relation],
      });
    }
  }
  return turns;
}

/** What the gone one was to the other, from what the other was to the gone one. */
const OPPOSITE: Record<Relation, Relation> = {
  partner: 'partner',
  child: 'parent',
  parent: 'child',
  sibling: 'sibling',
  friend: 'friend',
};

function turnsOfTies(state: ColonyState): Turn[] {
  const turns: Turn[] = [];
  for (const { a, b, since, until, event, over } of state.ties.quarrels) {
    const pairs = [
      [a, b, true],
      [b, a, false],
    ] as const;
    for (const [person, whom, isOwn] of pairs) {
      turns.push({ person, whom, over, isOwn, day: since, event, kind: 'silent' });
      if (until === null) continue;
      const peace = eventsOf(state, 'tie').find(
        ({ day, text, people }) =>
          day === until && text.includes(' speak again') && people.includes(person),
      );
      // Whoever died before they spoke again has made no peace.
      if (peace)
        turns.push({
          person,
          whom,
          over,
          isOwn,
          day: until,
          event: peace.id,
          kind: 'speaks-again',
        });
    }
  }
  for (const event of eventsOf(state, 'tie')) {
    const [person, whom] = event.people;
    if (!event.text.includes(' could go home on this ship, and stays with ')) continue;
    if (person === undefined || whom === undefined) continue;
    turns.push({ person, whom, day: event.day, event: event.id, kind: 'stays' });
  }
  for (const { id: person, partners, children, alone, bornHere, arrivedDay } of state.people) {
    const beginning = bornHere ? -Infinity : arrivedDay;
    for (const { id: whom, from } of partners)
      if (from > beginning) turns.push({ person, whom, day: from, event: null, kind: 'couple' });
    for (const whom of children) {
      const child = state.people[whom]!;
      if (child.bornHere)
        turns.push({ person, whom, day: child.bornDay, event: null, kind: 'parent' });
    }
    for (const { since, until } of alone)
      if (since > beginning) turns.push({ person, until, day: since, event: null, kind: 'alone' });
  }
  return turns;
}

function turnsOfBeds(state: ColonyState): Turn[] {
  return eventsOf(state, 'moved').flatMap(({ id, day, people, causes }): Turn[] => {
    if (!causes.some((cause) => 'fact' in cause && GIVES_BED.test(cause.fact))) return [];
    const turns: Turn[] = [];
    // Whoever stays, whoever comes, and whoever made room, one after the other.
    for (let i = 0; i + 2 < people.length; i += 3)
      turns.push({
        person: people[i + 2]!,
        whom: people[i + 1]!,
        to: people[i]!,
        day,
        event: id,
        kind: 'gives-bed',
      });
    return turns;
  });
}

function turnsOfWork(state: ColonyState): Turn[] {
  const turns: Turn[] = [];
  for (const { id, day, people, text } of eventsOf(state, 'illness')) {
    const [person, medic] = people;
    if (person === undefined || !text.includes('seriously ill')) continue;
    turns.push({ person, day, event: id, medic: medic ?? null, kind: 'ill' });
  }
  for (const { id, day, people } of eventsOf(state, 'illness-ended')) {
    const [person] = people;
    if (person !== undefined) turns.push({ person, day, event: id, kind: 'well' });
  }
  for (const event of eventsOf(state, 'repaired')) {
    const [[person], [structure]] = [event.people, event.structures];
    const failure = state.log[reasonOf(event) ?? -1];
    // Only what all depended on. Every town repairs something in every month.
    if (person === undefined || structure === undefined || !failure || failure.weight === 0)
      continue;
    turns.push({ person, structure, day: event.day, event: event.id, kind: 'mends' });
  }
  for (const { lead, doneDay, id, begunDay } of state.structures)
    if (lead !== null && begunDay !== null)
      turns.push({ person: lead, structure: id, day: doneDay, event: null, kind: 'builds' });
  for (const { author, since, event } of state.rules) {
    const asks = /^.+? asks for a rule and gets it: (.+)\.$/.exec(state.log[event]?.text ?? '');
    if (author !== null && asks)
      turns.push({ person: author, day: since, event, asks: asks[1]!, kind: 'rule' });
  }
  return turns;
}

/** Everything of this kind that happened to anybody up to a day, the first thing first. */
export function turnsUntil(state: ColonyState, day: number): Turn[] {
  return [
    ...turnsAtTheTop(state),
    ...turnsOfWishes(state),
    ...turnsOfLoss(state, day),
    ...turnsOfTies(state),
    ...turnsOfBeds(state),
    ...turnsOfWork(state),
  ]
    .filter((turn) => turn.day <= day)
    .sort((a, b) => a.day - b.day || (a.event ?? 1e9) - (b.event ?? 1e9) || a.person - b.person);
}
