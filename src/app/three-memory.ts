/**
 * What the record holds about three people and those around them, as a storyteller looks it up: who
 * asked whom for what, whether it came, who still sleeps where, who speaks to whom. It has no words.
 */

import { currentHome } from '../core/colony/colony.ts';
import { FIRST_VOTE_DAY } from '../core/colony/seat.ts';
import { placesUntil, type Place } from '../core/colony/three.ts';
import { quarrelOf, wordFor } from '../core/colony/ties.ts';
import { turnsUntil, type Dispute, type Turn } from '../core/colony/turns.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import { isForHouseFirst, isMissing, repairedBy, standingOf } from './three-phrases.ts';

/** Days before a vote from which on the town talks of it. */
const VOTE_IS_NEAR = 400;
/** The same, where somebody was refused who will have a voice in it. */
const VOTE_IS_IN_SIGHT = 800;

export type Loss = Turn & { readonly kind: 'loses' };
export type Silence = Turn & { readonly kind: 'silent' | 'speaks-again' };
export type Seat = Turn & { readonly kind: 'leads' | 'unseated' };

/** The record of a town as of today, for somebody who was last there on a day, or never. */
export class Memory {
  protected readonly state: ColonyState;
  protected readonly from: number | null;
  protected readonly today: number;
  protected readonly turns: readonly Turn[];
  protected readonly places: readonly Place[];
  protected readonly three: readonly number[];
  /** Who gave up a place since somebody was here, and still lives there. */
  protected readonly faded: readonly number[];

  constructor(state: ColonyState, from: number | null) {
    this.state = state;
    this.from = from;
    this.today = state.clock.day;
    this.turns = turnsUntil(state, this.today);
    this.places = placesUntil(state, this.today, this.turns);
    this.three = this.places.filter(({ until }) => until === null).map(({ person }) => person);
    this.faded = this.places
      .filter(
        ({ since, until }) => from !== null && since <= from && until !== null && until > from,
      )
      .map(({ person }) => person)
      .filter((id) => this.person(id).end === null);
  }

  protected person(id: number): Person {
    return this.state.people[id]!;
  }

  protected get leader(): number | null {
    return this.state.society.council.leader;
  }

  protected isOne(id: number): boolean {
    return this.three.includes(id);
  }

  protected isNew(day: number): boolean {
    return this.from === null || day > this.from;
  }

  protected disputes(): Dispute[] {
    return this.turns.flatMap((turn) => (turn.kind === 'asks' ? [turn.dispute] : []));
  }

  protected answerTo(dispute: Dispute): Turn | null {
    for (const turn of this.turns)
      if (
        (turn.kind === 'gets' || turn.kind === 'was-right') &&
        turn.dispute.event === dispute.event
      )
        return turn;
    return null;
  }

  protected wishOver(dead: number, person: number): Dispute | undefined {
    const { end, name } = this.person(dead);
    return this.disputes().findLast(
      ({ opponent, reason, why }) =>
        opponent === person && reason === end?.event && why.includes(name),
    );
  }

  /** The day since the last visit on which the town got what somebody had asked for, or null. */
  protected builtSince(dispute: Dispute): number | null {
    const { from } = this;
    const { kind, day } = dispute;
    if (from === null || day > from || kind === null || kind === 'house') return null;
    if (this.answerTo(dispute)?.kind === 'gets') return null;
    const built = this.state.structures.find((one) => one.kind === kind && one.builtDay > day);
    return built && built.builtDay > from ? built.builtDay : null;
  }

  /** Whether somebody asked for a house because of where they slept, and has left that place. */
  protected hasMovedSince({ kind, opponent, why, day }: Dispute): boolean {
    if (kind !== 'house') return false;
    const isOwn = /^(?:She|He) (?:still sleeps in the ship|is \d+, and has slept)/.test(why);
    if (!isOwn) return false;
    const person = this.person(opponent);
    const move = person.homes.find((home) => home.day > day && home.house !== null);
    if (!move || currentHome(person) === null || !this.isNew(move.day)) return false;
    return this.today - move.day < 2 * DAYS_PER_YEAR && !this.livesWithParents(person);
  }

  protected livesWithParents(person: Person): boolean {
    return this.parentAtHome(person) !== null;
  }

  /** "mother" or "father", where somebody still lives with one of them. */
  protected parentAtHome(person: Person): string | null {
    const home = currentHome(person);
    const parent = (person.parents ?? [])
      .map((id) => this.person(id))
      .find((one) => one.end === null && home !== null && currentHome(one) === home);
    return parent ? wordFor(person, parent) : null;
  }

  /** Somebody grown asked for a house, and sleeps where they slept as a child. */
  protected sleepsAtHomeStill({ opponent, why, day }: Dispute): boolean {
    return (
      / and has slept in the house of /.test(why) &&
      (this.person(opponent).homes.at(-1)?.day ?? 0) <= day &&
      this.parentAtHome(this.person(opponent)) !== null
    );
  }

  /** What somebody was to another on a day, in one word, or "" where they were no family then. */
  protected kinOn(person: number, other: number, day: number): string {
    const word = wordFor(this.person(person), this.person(other));
    if (word === 'friend') return '';
    if (word !== 'partner') return word;
    const isCouple = this.person(person).partners.some(
      ({ id, from, until }) => id === other && from <= day && (until === null || until > day),
    );
    return isCouple ? word : '';
  }

  /** Whether a reader may have met somebody, because they once were one of the three. */
  protected isFamiliar(id: number): boolean {
    return this.places.some(({ person }) => person === id);
  }

  /** Whether both are there, and do not speak to each other. Whoever has gone is not silent. */
  protected areSilent(a: number, b: number): boolean {
    const isThere = this.person(a).end === null && this.person(b).end === null;
    return isThere && quarrelOf(this.state, a, b) !== null;
  }

  /** The other parent of a child, where that is one of the three as well, or null. */
  protected otherParent(person: Person, child: Person): number | null {
    return child.parents?.find((id) => id !== person.id && this.isOne(id)) ?? null;
  }

  protected isFounder(id: number): boolean {
    const { bornHere, arrivedDay } = this.person(id);
    return !bornHere && arrivedDay <= 0;
  }

  protected isNews(turn: Turn): boolean {
    if (this.from === null) return false;
    if (turn.day > this.from) return true;
    // Whoever lay ill at the last visit, and is well again.
    if (turn.kind === 'ill')
      return this.turns.some(
        (one) => one.kind === 'well' && one.person === turn.person && one.day > this.from!,
      );
    if (turn.kind !== 'asks') return false;
    return this.builtSince(turn.dispute) !== null || this.hasMovedSince(turn.dispute);
  }

  /** Whether somebody had a reason for a wish that one can feel with. */
  protected isCloseWish({ leader, opponent, why }: Dispute): boolean {
    const word = wordFor(this.person(leader), this.person(opponent));
    return word !== '' || this.isOne(opponent) || !/ had to repair | lives there\./.test(why);
  }

  /** The vote is near, and everybody there knows the day. */
  /** The vote that is near, if one of the three leads. Everybody there knows the day. */
  protected get daysToVote(): number | null {
    const { nextVoteDay, leader } = this.state.society.council;
    const days = nextVoteDay - this.today;
    const isNear = days <= VOTE_IS_IN_SIGHT && days >= 10;
    return leader !== null && this.isOne(leader) && isNear ? days : null;
  }

  /** What the town lacks today that somebody would fear for, in the words of the log, or null. */
  protected get dangerToday(): string | null {
    const { log, shortages } = this.state;
    for (const kind of ['oxygen', 'water', 'food', 'warmth', 'lift', 'rafts', 'power'] as const) {
      const shortage = shortages[kind];
      const text = shortage && log[shortage.opened]?.text;
      if (text) return /^.+?\.(?= |$)/.exec(text)?.[0] ?? null;
    }
    return null;
  }

  /** Whether the vote is near enough that the town talks of it, whoever was refused. */
  protected get isVoteNear(): boolean {
    return (this.daysToVote ?? Infinity) <= VOTE_IS_NEAR;
  }

  /** What the one who leads has refused one of the other two, and what is still not there. */
  protected get wishBeforeVote(): Dispute | undefined {
    if (this.daysToVote === null || this.state.society.council.nextVoteDay > FIRST_VOTE_DAY)
      return undefined;
    const wishes = this.disputes().filter(
      (one) =>
        one.leader === this.leader &&
        this.isOne(one.opponent) &&
        !isForHouseFirst(one) &&
        this.answerTo(one)?.kind !== 'gets' &&
        (this.sleepsAtHomeStill(one) || standingOf(this.state, one) !== 'there'),
    );
    return wishes.findLast((one) => repairedBy(one) === null) ?? wishes.at(-1);
  }

  /** Whether somebody still waits for what they asked for, as far as the record says. */
  protected isOpenWish(dispute: Dispute): boolean {
    if (this.answerTo(dispute)?.kind === 'gets') return false;
    return this.sleepsAtHomeStill(dispute) || isMissing(this.state, dispute);
  }

  /** The same, but for the wishes that one still talks of after years. */
  protected isStillOpen(dispute: Dispute): boolean {
    return repairedBy(dispute) === null && this.isOpenWish(dispute);
  }
}
