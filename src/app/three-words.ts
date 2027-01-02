/**
 * What became of three people whom one meets again, as a small story in two paragraphs.
 *
 * It begins with what has changed the most since the last visit, and joins it with what led there:
 * who had asked whom for what, and what was said to them. Then it goes on to the others, and ends on
 * what is still open. Every sentence is read from the record. Where nothing has happened to somebody,
 * little is said of them.
 */

import { ageYears, currentHome, listOf } from '../core/colony/colony.ts';
import { HOUSE_CAPACITY, STRUCTURE_TYPES } from '../core/colony/content.ts';
import { inWords } from '../core/colony/polar-night.ts';
import { quarrelOf, tiesOf, wordFor } from '../core/colony/ties.ts';
import { FIRST_VOTE_DAY } from '../core/colony/seat.ts';
import { placesUntil, type Place } from '../core/colony/three.ts';
import { turnsUntil, type Dispute, type Turn, type TurnKind } from '../core/colony/turns.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import { lastStepDay } from '../core/shared.ts';
import {
  ago,
  askedFor,
  becauseOf,
  capital,
  countInWords,
  fearsOf,
  first,
  her,
  homeOf,
  howTheyDied,
  isForHouseFirst,
  isMissing,
  kinWord,
  later,
  lengthOf,
  lostHow,
  placeOfDeath,
  promiseOf,
  refusalOf,
  repairedBy,
  she,
  sleeperIn,
  standingOf,
  stillMissing,
  wantsAnother,
  whom,
  wishOf,
} from './three-phrases.ts';
import { Voice, type Part } from './three-voice.ts';

export type { Part } from './three-voice.ts';

export interface ThreeNews {
  /** The three people of today, in the order in which one came to know them. */
  readonly people: readonly number[];
  /** The day that it tells of: today. */
  readonly day: number;
  readonly paragraphs: readonly (readonly Part[])[];
}

/** So many words can be read in the time that somebody has who has only just come back. */
const ENOUGH_WORDS = 75;
/** Days before a vote from which on the town talks of it. */
const VOTE_IS_NEAR = 400;
/** Whoever had nobody for a shorter time than this had only just arrived. */
const LONELY_DAYS = 300;

/** How much something in somebody's life is worth telling first. */
const WEIGHT: Record<TurnKind, number> = {
  unseated: 9,
  'was-right': 9,
  silent: 8.5,
  'speaks-again': 8.5,
  loses: 8,
  leads: 7.5,
  asks: 7,
  gets: 7,
  ill: 7,
  alone: 6,
  stays: 6,
  rule: 6,
  'sees-off': 5,
  'gives-bed': 5,
  couple: 4.5,
  parent: 4,
  refuses: 2,
  well: 0,
  builds: 1.2,
  mends: 1,
  yields: 0,
  'was-wrong': 0,
  'leads-again': 1,
  dies: 0,
  'goes-home': 0,
};
const NEAR = { partner: 1, child: 1.1, parent: 0.7, sibling: 0.5, friend: 0.25 } as const;

type Loss = Turn & { readonly kind: 'loses' };
type Silence = Turn & { readonly kind: 'silent' | 'speaks-again' };
type Seat = Turn & { readonly kind: 'leads' | 'unseated' };

/** What happens to others that is worth telling of somebody close to them. */
const THROUGH: ReadonlySet<TurnKind> = new Set<TurnKind>([
  'asks',
  'was-right',
  'gets',
  'silent',
  'speaks-again',
  'ill',
  'stays',
  'rule',
  'leads',
]);

const pair = (a: number, b: number): string => `${Math.min(a, b)} ${Math.max(a, b)}`;

class Storyteller {
  private readonly state: ColonyState;
  private readonly from: number | null;
  private readonly today: number;
  private readonly turns: readonly Turn[];
  private readonly places: readonly Place[];
  private readonly three: readonly number[];
  private readonly voice: Voice;
  /** What is being told now, so that no reminder says the same. */
  private current: Turn | null = null;
  /** Whether it has been said already that something is still missing. Once is enough. */
  private hasLack = false;
  /** Somebody close to one of the three, while their news stands for that of the other. */
  private through: { person: number; of: number; word: string } | null = null;
  /** Those of whom there is nothing new, for one short sentence. */
  private readonly quiet: number[] = [];

  constructor(state: ColonyState, from: number | null) {
    this.state = state;
    this.from = from;
    this.today = state.clock.day;
    this.turns = turnsUntil(state, this.today);
    this.places = placesUntil(state, this.today, this.turns);
    this.three = this.places.filter(({ until }) => until === null).map(({ person }) => person);
    this.voice = new Voice(state, new Set(this.three));
    this.voice.whoIs = (id) => this.whoIs(id);
  }

  private person(id: number): Person {
    return this.state.people[id]!;
  }

  private get leader(): number | null {
    return this.state.society.council.leader;
  }

  private isOne(id: number): boolean {
    return this.three.includes(id);
  }

  private isNew(day: number): boolean {
    return this.from === null || day > this.from;
  }

  private ago(day: number): string {
    return ago(this.today - day);
  }

  /** One of several ways to say the same. It stays the same for one thing on one day. */
  private one(seed: number, ...ways: readonly string[]): string {
    const turn = Math.imul(seed * 7 + Math.floor(this.today / 90) + 1, 2654435761) >>> 16;
    return ways[turn % ways.length]!;
  }

  // -------------------------------------------------------------------------
  // Who somebody is

  private whoIs(id: number): string | null {
    if (this.through?.person === id) {
      const { of, word } = this.through;
      const name = this.voice.name(of);
      return word === 'friend' ? `a friend of ${name}` : `${name}’s ${word}`;
    }
    if (id === this.leader) {
      const since = this.turns.findLast(({ kind, person }) => kind === 'leads' && person === id);
      const isNew = this.from !== null && since !== undefined && since.day > this.from;
      return isNew
        ? `who has led the council for ${lengthOf(this.today - since.day)}`
        : 'who leads the council';
    }
    const kin = this.newBondOf(id) ?? this.voice.kinOfNamed(id);
    if (kin) return kin;
    if (!this.isOne(id)) return null;
    return this.from === null ? this.friendOf(id) : this.reminder(id);
  }

  /** What somebody of whom one hears for the first time was to the one before them, or null. */
  private newBondOf(id: number): string | null {
    const place = this.places.find(({ person, until }) => person === id && until === null);
    if (!place?.bond || this.from === null || place.since <= this.from) return null;
    const other = this.person(place.bond.to);
    if (!this.voice.named.has(other.id)) return null;
    const word = wordFor(other, this.person(id));
    if (place.bond.kind === 'friend') return `a friend of ${first(other)}`;
    return place.bond.kind === 'family' && word ? `${first(other)}’s ${word}` : null;
  }

  private friendOf(id: number): string | null {
    const friend = [...this.voice.named].find(
      (other) =>
        other !== id &&
        this.isOne(other) &&
        tiesOf(this.state, other).some((tie) => tie.person === id && tie.relation === 'friend'),
    );
    return friend === undefined ? null : `a friend of ${first(this.person(friend))}`;
  }

  /** What somebody who was here before may remember of a person, where it is not told anyway. */
  private reminder(id: number): string | null {
    const { current, voice } = this;
    const wish = current && 'dispute' in current ? current.dispute : null;
    const dead =
      current?.kind === 'silent' ? current.over : current?.kind === 'loses' ? current.whom : null;
    const old = this.turns
      .filter((turn) => turn.person === id && !this.isNew(turn.day) && turn !== current)
      .filter((turn) => !this.isTold(turn) || turn.kind === 'unseated')
      .sort((a, b) => WEIGHT[b.kind] - WEIGHT[a.kind] || b.day - a.day);
    for (const turn of old)
      switch (turn.kind) {
        case 'unseated':
          if (current?.kind !== 'unseated') return 'who once led the council';
          break;
        case 'asks': {
          const isSame = wish !== null || isForHouseFirst(turn.dispute);
          const isSmall = repairedBy(turn.dispute) !== null;
          const isOver = dead !== null && this.wishOver(dead, id) === turn.dispute;
          if (isSame || isSmall || isOver || !isMissing(this.state, turn.dispute)) break;
          voice.tell(`wish ${turn.dispute.event}`);
          return `who once ${askedFor(turn.dispute)}`;
        }
        case 'loses': {
          const gone = this.person(turn.whom);
          if (turn.relation === 'friend' || dead === gone.id || wish?.why.includes(gone.name))
            break;
          voice.tell(`loss ${id} ${gone.id}`);
          return `who lost ${kinWord(this.person(id), gone)} ${this.ago(turn.day)}`;
        }
        default:
      }
    return null;
  }

  // -------------------------------------------------------------------------
  // Wishes

  private disputes(): Dispute[] {
    return this.turns.flatMap((turn) => (turn.kind === 'asks' ? [turn.dispute] : []));
  }

  private answerTo(dispute: Dispute): Turn | null {
    for (const turn of this.turns)
      if (
        (turn.kind === 'gets' || turn.kind === 'was-right') &&
        turn.dispute.event === dispute.event
      )
        return turn;
    return null;
  }

  private wishOver(dead: number, person: number): Dispute | undefined {
    const { end, name } = this.person(dead);
    return this.disputes().findLast(
      ({ opponent, reason, why }) =>
        opponent === person && reason === end?.event && why.includes(name),
    );
  }

  private tellWish(dispute: Dispute): void {
    if (!this.voice.tell(`wish ${dispute.event}`)) return;
    const answer = this.answerTo(dispute);
    const isNews = this.isNew(dispute.day);
    if (this.hasMovedSince(dispute)) this.tellMove(dispute);
    else if (this.builtSince(dispute) !== null) this.tellBuilt(dispute);
    else if (!isNews && answer && this.isNew(answer.day)) this.tellAnswer(dispute, answer);
    else if (isNews) this.tellDispute(dispute, answer);
    else this.recallWish(dispute, answer);
  }

  /** Who decided against a wish. */
  private refuser({ leader }: Dispute): string {
    const { voice } = this;
    if (leader === this.leader || !(this.isOne(leader) || voice.named.has(leader)))
      return leader === this.leader ? voice.known(leader) : 'the leader of that time';
    const name = voice.explain(leader).name(leader);
    return voice.tell(`led then ${leader}`) ? `${name}, who led the council then,` : name;
  }

  /** The reason behind "asked for a clinic", or nothing where it has just been told. */
  private reasonFor(dispute: Dispute): string {
    const { opponent } = dispute;
    const reason = this.state.log[dispute.reason ?? -1];
    const dead =
      reason?.kind === 'death'
        ? reason.people.find((id) => dispute.why.includes(this.person(id).name))
        : undefined;
    if (dead !== undefined && !this.voice.tell(`loss ${opponent} ${dead}`)) return '';
    const because = becauseOf(this.state, dispute, this.person(opponent));
    if (!because) return '';
    // One of the three stays recognizable also where they are only a reason.
    const meant = this.three.find(
      (id) => id !== opponent && dispute.why.includes(this.person(id).name),
    );
    if (meant === undefined) return ` ${because}`;
    const word = `${her(this.person(opponent))} ${wordFor(this.person(opponent), this.person(meant))}`;
    if (!because.includes(word)) return ` ${because}`;
    const name = this.voice.explain(meant).name(meant);
    this.voice.tell(`couple ${pair(opponent, meant)}`);
    return ` ${because.replace(word, `${word} ${name}`)}`;
  }

  /** The whole story of a wish, the first time that somebody reads it. */
  private tellDispute(dispute: Dispute, answer: Turn | null): void {
    const { voice } = this;
    const broken = repairedBy(dispute);
    if (broken) voice.tell(`mends ${dispute.reason}`);
    const isHouse = isForHouseFirst(dispute);
    const isOverDead = voice.has(`over ${dispute.opponent} ${dispute.reason}`);
    if (isHouse) {
      const sleeper = sleeperIn(dispute);
      const opponent = this.person(dispute.opponent);
      const its = sleeper ? `the house in which ${sleeper} slept` : `${her(opponent)} house`;
      voice.pause();
      this.say(
        `When ${its} broke down, ${voice.known(opponent.id)} asked for it to be repaired first.`,
      );
    } else if (broken) {
      const wish = !wantsAnother(dispute)
        ? wishOf(dispute)
        : dispute.asked === 'one more'
          ? this.withoutLabel(dispute)
          : 'another one';
      const only = broken.replace(/^the only /, '');
      if (only !== broken) {
        voice.pause();
        this.say(
          `The town had only one ${only}, and ${voice.known(dispute.opponent)} had to repair it.`,
          `Then ${she(this.person(dispute.opponent))} asked for ${wish}.`,
        );
      } else
        this.say(
          `${voice.begin(dispute.opponent)} had to repair ${broken}, and then asked for ${wish}.`,
        );
    } else {
      const begin = voice.begin(dispute.opponent);
      const reason = this.reasonFor(dispute);
      this.say(`${begin}${isOverDead ? ' then' : ''} ${askedFor(dispute)}${reason}.`);
    }
    this.tellRefusal(dispute);
    if (answer?.kind === 'was-right') this.tellBlow(dispute, answer);
    else if (answer?.kind === 'gets') {
      const after = capital(later(answer.day - dispute.day));
      const bed = this.bedOf(answer.event!);
      if (bed) this.say(`${after}, ${bed.who} moved into ${bed.house}.`);
      else if (isHouse) this.say(`${after}, the house was whole again.`);
      else if (!dispute.kind) this.say(`${after}, the town had that rule.`);
      else {
        const label = STRUCTURE_TYPES[dispute.kind].label.toLowerCase();
        this.say(
          dispute.asked === 'one more'
            ? `${after}, there was one more.`
            : `${after}, the ${label} stood as well.`,
        );
      }
    } else this.tellToday(dispute);
  }

  /** "a second one" where the label of the machine has just been said. */
  private withoutLabel(dispute: Dispute): string {
    const label = dispute.kind ? STRUCTURE_TYPES[dispute.kind].label.toLowerCase() : '';
    return wishOf(dispute).replace(` ${label}`, ' one').replace('one more one', 'one more');
  }

  private tellRefusal(dispute: Dispute): void {
    const [leader, opponent] = [this.person(dispute.leader), this.person(dispute.opponent)];
    const word = wordFor(leader, opponent);
    const isKin = word !== '' && word !== 'friend';
    const own = isKin ? `, although it was ${her(leader)} own ${word} who asked` : '';
    this.voice.tell(`refused by ${leader.id}`);
    const who = this.refuser(dispute);
    this.say(`But ${who} ${refusalOf(dispute)}${own}.`);
    this.tellSameLoss(dispute);
  }

  /** Whoever refused had lost somebody on the same day, by the same blow. */
  private tellSameLoss({ leader, reason }: Dispute): void {
    const same = this.turns.find(
      (turn): turn is Loss =>
        turn.kind === 'loses' && turn.person === leader && turn.event === reason,
    );
    if (!same || !this.voice.tell(`loss ${leader} ${same.whom}`)) return;
    const { cause } = this.person(same.whom).end!;
    if (cause !== 'accident' && cause !== 'decompression') return;
    const dispute = this.disputes().find((one) => one.leader === leader && one.reason === reason);
    const isSame = dispute?.why.includes(this.person(same.whom).name) ?? false;
    const who = this.voice.explain(leader).name(leader);
    const word = kinWord(this.person(leader), this.person(same.whom));
    const lost = !isSame ? word : word === 'a friend' ? 'the same friend' : `${word} that day`;
    this.say(
      isSame
        ? `${who} had lost ${lost}.`
        : `${who} had lost ${lost} ${cause === 'accident' ? 'in the same accident' : 'on the same day'}.`,
    );
  }

  /** What somebody had feared has come, and people remembered what had been said. */
  private tellBlow(dispute: Dispute, answer: Turn): void {
    const { text } = this.state.log[answer.event!]!;
    const blow = text.slice(0, text.indexOf(', people remembered'));
    const when = (blow === 'When it got worse' ? 'When things got worse' : blow).replace(
      /^When (\d+)/,
      (_, count: string) => `When ${inWords(Number(count))}`,
    );
    const { opponent, leader } = dispute;
    const { voice } = this;
    const event = this.state.log[answer.kind === 'was-right' ? answer.blow : -1];
    const [dead, another] = event?.kind === 'death' ? event.people : [];
    const how =
      dead === undefined || another !== undefined ? '' : ` ${howTheyDied(this.person(dead))}`;
    if (this.isNew(dispute.day)) {
      this.say(
        `${when}${/ died$/.test(when) ? how : ''}, ${this.ago(answer.day)}, people remembered that ${voice.name(opponent)} had asked.`,
      );
    } else {
      voice.pause();
      const name = voice.known(opponent);
      const reason = this.reasonFor(dispute);
      voice.tell(`refused by ${leader}`);
      this.say(
        `${when}${/ died$/.test(when) ? how : ''}, ${this.ago(answer.day)}, people remembered that ${name} had ${askedFor(dispute)}${reason}, and that ${this.refuser(dispute)} had refused.`,
      );
    }
    this.tellToday(dispute);
  }

  /** A wish that somebody has read of before, and what has come of it since. */
  private tellAnswer(dispute: Dispute, answer: Turn): void {
    if (answer.kind === 'was-right') {
      this.tellBlow(dispute, answer);
      return;
    }
    const { voice } = this;
    const person = this.person(dispute.opponent);
    const after = lengthOf(answer.day - dispute.day);
    const bed = this.bedOf(answer.event!);
    const begin = voice.begin(person.id);
    if (bed) {
      const who = bed.who.replace(/^(?:her|his) (\w+) \S+$/, `${her(person)} $1`);
      this.say(
        `${begin} ${askedFor(dispute)}${this.reasonFor(dispute)}, and ${this.refuser(dispute)} refused. ${capital(after)} later, ${who} moved into ${bed.house}.`,
      );
      return;
    }
    if (isForHouseFirst(dispute)) {
      this.say(
        `${begin} once asked for a house to be repaired before all else, and ${this.refuser(dispute)} refused. It is whole again.`,
      );
      return;
    }
    const wish = wishOf(dispute).replace(/^an? /, `${her(person)} `);
    const reason = this.reasonFor(dispute);
    const isLong = this.today - answer.day > 120;
    this.say(
      isLong
        ? `${begin} got ${wish} ${this.ago(answer.day)}, ${after} after ${she(person)} had asked for it.`
        : `${begin} has ${wish} now, ${after} after ${she(person)} asked for it.`,
      `${this.refuser(dispute)} had refused it at first${reason && ', when'}${reason.replace(/^ (?:after|while|because|when) /, ' ')}.`,
    );
  }

  /** What somebody asked for stands there now, although nobody says that it was for them. */
  private tellBuilt(dispute: Dispute): void {
    const { voice } = this;
    voice.pause();
    const wish = wishOf(dispute);
    const name = voice.known(dispute.opponent);
    const reason = this.reasonFor(dispute);
    this.say(
      this.one(dispute.event, `The town has ${wish} now.`, `The town has built ${wish}.`),
      `${name} asked for it ${this.ago(dispute.day)}${reason && ','}${reason}, and ${this.refuser(dispute)} refused.`,
    );
  }

  /** The same wish at a later visit, in one breath. */
  private recallWish(dispute: Dispute, answer: Turn | null): void {
    const { voice } = this;
    const { opponent } = dispute;
    const isOverDead = voice.has(`over ${opponent} ${dispute.reason}`);
    const lack = answer?.kind === 'gets' || this.hasLack ? null : stillMissing(this.state, dispute);
    voice.tell(`refused by ${dispute.leader}`);
    if (isOverDead) {
      const begin = voice.begin(opponent);
      this.say(
        `${begin} then ${askedFor(dispute)}, and ${this.refuser(dispute)} refused.`,
        lack && `${lack}.`,
      );
    } else if (this.sleepsAtHomeStill(dispute)) {
      const person = this.person(opponent);
      voice.pause();
      this.say(
        `${voice.known(opponent)} asked for a house of ${her(person)} own ${this.ago(dispute.day)}, and ${this.refuser(dispute)} refused.`,
        `${capital(she(person))} is ${Math.floor(ageYears(this.state, person))} now, and still sleeps in the house of ${her(person)} ${this.parentAtHome(person)!}.`,
      );
    } else if (lack && standingOf(this.state, dispute) === 'missing') {
      voice.pause();
      const isKnown = opponent === this.leader || voice.kinOfNamed(opponent) !== null;
      const name = isKnown ? voice.known(opponent) : voice.explain(opponent).name(opponent);
      const reason = this.reasonFor(dispute);
      const since = lengthOf(this.today - dispute.day);
      this.say(
        `${name} ${askedFor(dispute)}${reason}.`,
        `${this.refuser(dispute)} refused, and ${since} later ${lack}.`,
      );
    } else {
      voice.pause();
      const isKnown = opponent === this.leader || voice.kinOfNamed(opponent) !== null;
      const name = isKnown ? voice.known(opponent) : voice.explain(opponent).name(opponent);
      const reason = this.reasonFor(dispute);
      this.say(
        `${name} ${askedFor(dispute)} ${this.ago(dispute.day)}${reason && ','}${reason}, and ${this.refuser(dispute)} refused.`,
        lack && `${lack}.`,
      );
    }
    this.hasLack ||= lack !== null;
  }

  /** Who has found a bed, and where, or null where the log tells of something else. */
  private bedOf(event: number): { who: string; house: string } | null {
    const bed = / Now (.+?) moves into (.+)\.$/.exec(this.state.log[event]!.text);
    if (!bed) return null;
    return { who: bed[1]!.replace(/^((?:her|his) \w+ \S+) .+$/, '$1'), house: bed[2]! };
  }

  /** How things stand today with a wish. */
  private tellToday(dispute: Dispute): void {
    const { state, voice } = this;
    const person = this.person(dispute.opponent);
    if (dispute.why.includes(' still sleeps in the ship')) {
      if (currentHome(person) === null && state.ship?.aboard)
        this.say(`${voice.begin(person.id)} still sleeps there.`);
      else this.tellCrowd(person.id, true);
      return;
    }
    const lack = stillMissing(state, dispute);
    if (lack) {
      if (!this.hasLack) this.say(`${lack}.`);
      this.hasLack = true;
    } else if (standingOf(state, dispute) === 'there' && dispute.kind !== 'house')
      this.say(dispute.kind ? 'The town has built it since.' : 'The town has that rule now.');
  }

  /** The day since the last visit on which the town got what somebody had asked for, or null. */
  private builtSince(dispute: Dispute): number | null {
    const { from } = this;
    const { kind, day } = dispute;
    if (from === null || day > from || kind === null || kind === 'house') return null;
    if (this.answerTo(dispute)?.kind === 'gets') return null;
    const built = this.state.structures.find((one) => one.kind === kind && one.builtDay > day);
    return built && built.builtDay > from ? built.builtDay : null;
  }

  // -------------------------------------------------------------------------
  // Homes

  /** Whether somebody asked for a house because of where they slept, and has left that place. */
  private hasMovedSince({ kind, opponent, why, day }: Dispute): boolean {
    if (kind !== 'house') return false;
    const isOwn = /^(?:She|He) (?:still sleeps in the ship|is \d+, and has slept)/.test(why);
    if (!isOwn) return false;
    const person = this.person(opponent);
    const move = person.homes.find((home) => home.day > day && home.house !== null);
    if (!move || currentHome(person) === null || !this.isNew(move.day)) return false;
    return this.today - move.day < 2 * DAYS_PER_YEAR && !this.livesWithParents(person);
  }

  private livesWithParents(person: Person): boolean {
    return this.parentAtHome(person) !== null;
  }

  /** "mother" or "father", where somebody still lives with one of them. */
  private parentAtHome(person: Person): string | null {
    const home = currentHome(person);
    const parent = (person.parents ?? [])
      .map((id) => this.person(id))
      .find((one) => one.end === null && home !== null && currentHome(one) === home);
    return parent ? wordFor(person, parent) : null;
  }

  /** Somebody grown asked for a house, and sleeps where they slept as a child. */
  private sleepsAtHomeStill({ opponent, why }: Dispute): boolean {
    return (
      / and has slept in the house of /.test(why) &&
      this.parentAtHome(this.person(opponent)) !== null
    );
  }

  private tellMove(dispute: Dispute): void {
    const { voice } = this;
    const person = this.person(dispute.opponent);
    const begin = voice.begin(person.id);
    const isShip = dispute.why.includes(' in the ship');
    const place = isShip ? 'the ship' : 'the house in which the family has lived since the landing';
    this.say(
      `${begin} asked for a house ${this.ago(dispute.day)}, and ${this.refuser(dispute)} ${refusalOf(dispute)}.`,
      `Now ${voice.name(person.id)} has left ${place}${this.withWhom(person)}.`,
    );
    this.tellCrowd(person.id, false);
  }

  /** ", and lives in House 6 with her partner and her son". */
  private withWhom(person: Person): string {
    const house = homeOf(this.state, person);
    if (!house) return '';
    const family = this.familyAt(person);
    return `, and lives in ${house}${family && ` with ${family}`}`;
  }

  /** Partner and children under the same roof, those left out who have been named. */
  private familyAt(person: Person): string {
    const home = currentHome(person);
    const isThere = (id: number): boolean =>
      this.person(id).end === null &&
      currentHome(this.person(id)) === home &&
      !this.voice.named.has(id);
    const mate = person.partner !== null && isThere(person.partner) ? `${her(person)} partner` : '';
    const children = person.children.filter(isThere).map((id) => this.person(id));
    const [child] = children;
    const word = child?.female ? 'daughter' : 'son';
    const young = !child
      ? ''
      : children.length === 1
        ? `${her(person)} ${word}`
        : `${her(person)} ${inWords(children.length)} children`;
    return [mate, young].filter(Boolean).join(' and ');
  }

  /** How many sleep in a house that was built for fewer. Returns whether there was that to say. */
  private tellCrowd(id: number, isAlways: boolean): boolean {
    const { state, voice } = this;
    const person = this.person(id);
    const home = state.structures[currentHome(person) ?? -1];
    if (!home || home.kind !== 'house') return false;
    const count = state.people.filter((one) => !one.end && currentHome(one) === home.id).length;
    const name = homeOf(state, person)!;
    if (count <= HOUSE_CAPACITY + 1) {
      if (isAlways) this.say(`${voice.begin(id)} lives in ${name} now.`);
      return isAlways;
    }
    // One full house is enough to tell of.
    if (!voice.tell('crowd')) return false;
    this.say(
      `${name} was built for ${inWords(HOUSE_CAPACITY)}, and ${countInWords(count)} people sleep there now, ${voice.explain(id).name(id)} among them.`,
    );
    return true;
  }

  // -------------------------------------------------------------------------
  // Losses and silence

  /** Whom somebody has lost, and if they had once refused what might have helped, that as well. */
  private tellLoss(turn: Loss): void {
    const { voice, turns } = this;
    const { person, day } = turn;
    const losses = turns.filter(
      (one): one is Loss =>
        one.kind === 'loses' &&
        one.person === person &&
        one.day === day &&
        (one.relation !== 'friend' || one === turn),
    );
    const one = this.person(person);
    const gone = this.person(turn.whom);
    const refused = this.refusedBefore(turn);
    if (refused) {
      voice.tell(`wish ${refused.event}`);
      voice.tell(`refused by ${person}`);
      const reason = this.reasonFor(refused);
      this.say(
        `${voice.begin(person)} once refused ${voice.known(refused.opponent)} ${wishOf(refused)}, ${ago(this.today - refused.day)}${reason && ','}${reason}.`,
      );
    }
    const mate = this.three.find(
      (id) =>
        id === one.partner &&
        losses.length === 1 &&
        gone.parents?.includes(id) &&
        gone.parents.includes(person),
    );
    for (const loss of losses) voice.tell(`loss ${person} ${loss.whom}`);
    const place = placeOfDeath(this.state, gone);
    const how = place ? `in an accident at ${place}` : howTheyDied(gone);
    const lost = place ? how : lostHow(gone);
    if (mate !== undefined) {
      voice.tell(`loss ${mate} ${gone.id}`);
      const both = `${voice.begin(person)} and ${her(one)} partner ${voice.explain(mate).name(mate)}`;
      const child = gone.female ? 'daughter' : 'son';
      this.say(`${both} lost their ${child} ${first(gone)} ${this.ago(day)}, ${lost}.`);
      voice.pause();
    } else {
      // Somebody whom one may have met here before is named.
      const isMet = this.places.some((place) => place.person === turn.whom);
      const words = losses.map((loss) => kinWord(one, this.person(loss.whom)));
      if (isMet && losses.length === 1) words[0] += ` ${voice.name(turn.whom)}`;
      const count = new Map(words.map((word) => [word, words.filter((w) => w === word).length]));
      const kin = [...count].map(([word, many]) =>
        many === 1 ? word : `${word.replace(/^(her|his) /, `$1 ${inWords(many)} `)}s`,
      );
      this.say(
        refused
          ? `${capital(this.ago(day))}, ${her(one)} own ${words[0]!.replace(/^(?:her|his) /, '')} died ${how}.`
          : `${voice.begin(person)} lost ${kin.join(' and ')} ${this.ago(day)}, ${lost}.`,
      );
    }
    const silence = turns.find(
      (each): each is Silence =>
        each.kind === 'silent' && each.person === person && each.isOwn && each.over === turn.whom,
    );
    if (silence) this.tellSilence(silence);
    this.tellWishOver(turn.whom, person);
  }

  /** What somebody had refused others before it was missing for one of their own, or undefined. */
  private refusedBefore({ person, whom: dead, relation, day }: Loss): Dispute | undefined {
    const { cause } = this.person(dead).end!;
    if (relation === 'friend' || !cause) return undefined;
    return this.disputes().findLast(
      (one) =>
        one.leader === person &&
        one.day < day &&
        this.isNew(day) &&
        this.person(one.opponent).end === null &&
        fearsOf(one).includes(cause) &&
        !this.voice.has(`wish ${one.event}`) &&
        // Once the town had it, nobody can say that it was missing.
        !this.state.structures.some(
          ({ kind, builtDay }) => kind === one.kind && builtDay > one.day && builtDay <= day,
        ) &&
        !this.state.rules.some(({ since }) => since > one.day && since <= day),
    );
  }

  /** What somebody asked for because of a death that has just been told. */
  private tellWishOver(dead: number, person: number): void {
    const wish = this.wishOver(dead, person);
    if (!wish || this.voice.words > ENOUGH_WORDS - 20) return;
    this.voice.tell(`over ${person} ${wish.reason}`);
    this.tellWish(wish);
  }

  /** Two who do not speak to each other, and why. */
  private tellSilence(turn: Silence): void {
    const { state, voice } = this;
    const [own, other] = turn.isOwn ? [turn.person, turn.whom] : [turn.whom, turn.person];
    if (!voice.tell(`silence ${pair(own, other)}`)) return;
    const [griever, blamed, dead] = [this.person(own), this.person(other), this.person(turn.over)];
    const { text } = state.log[turn.event!]!;
    const hasHeard = !voice.tell(`loss ${own} ${dead.id}`);
    const isOver = quarrelOf(state, own, other) === null;
    const kin = kinWord(griever, dead);
    const how = text.includes(' had cared for ')
      ? 'had cared for'
      : text.includes(' was beside ')
        ? 'was beside'
        : null;
    const areWalls = text.includes(' those walls');
    if (!isOver && !this.isNew(turn.day) && (how || areWalls)) {
      const begin = voice.begin(own);
      const name = voice.explain(other).name(other);
      const why = areWalls
        ? `had looked after the walls when a house lost its air and ${kin} died`
        : `${how} ${kin} ${how === 'was beside' ? 'when' : 'before'} ${she(dead)} died`;
      this.say(
        `${begin} still does not speak to ${name}, who ${why}. That was ${this.ago(turn.day)}.`,
      );
      return;
    }
    const isMet = this.places.some((place) => place.person === dead.id);
    if (!hasHeard)
      this.say(
        `${voice.begin(own)} lost ${kin}${isMet ? ` ${voice.name(dead.id)}` : ''} ${this.ago(turn.day)}, ${lostHow(dead)}.`,
      );
    const why =
      how === 'was beside'
        ? `was beside ${hasHeard ? kin : whom(dead)} that day`
        : how
          ? `had cared for ${hasHeard ? kin : whom(dead)}`
          : areWalls
            ? 'had looked after the walls'
            : 'led the council then';
    const begin = voice.explain(other).begin(other);
    const name = voice.name(own);
    const object = griever.female === blamed.female ? voice.name(other) : whom(blamed);
    this.say(
      isOver
        ? `${begin} ${why}, and ${name} stopped speaking to ${object}.`
        : `${begin} ${why}, and ${name} has not spoken to ${object} since.`,
    );
  }

  // -------------------------------------------------------------------------
  // Who leads

  private tellSeat(turn: Seat): void {
    const { state, voice } = this;
    if (!voice.tell(`lead ${turn.event}`)) return;
    const winner = turn.kind === 'leads' ? turn.person : turn.by;
    const loser = turn.kind === 'leads' ? turn.before : turn.person;
    const event = state.log[turn.event!]!;
    const rise = this.turns.find((one) => one.event === event.id && one.kind === 'leads');
    const how = rise?.kind === 'leads' ? rise.how : 'elected';
    if (how === 'asked') {
      voice.explain(winner);
      const when = turn.day <= 30 ? 'soon after the landing' : this.ago(turn.day);
      if (!voice.named.has(winner) && turn.day <= 30) {
        voice.pause();
        voice.tell(`lead ${turn.event}`);
        this.tellArrival(winner);
        if (voice.named.has(winner)) return;
      }
      voice.pause();
      this.say(`${when}, the others asked ${voice.name(winner)} to lead the council.`);
      return;
    }
    const isLoserThere = loser !== null && this.person(loser).end === null;
    const isFresh = this.isNew(turn.day) && this.today - turn.day < 3 * DAYS_PER_YEAR;
    if (isLoserThere && isFresh && (this.isOne(loser) || this.isOne(winner)))
      this.tellChange(turn, winner, loser, how === 'taken');
    else if (turn.kind === 'unseated') {
      const began = this.turns.findLast(
        (one) => one.kind === 'leads' && one.person === turn.person && one.day < turn.day,
      );
      const begin = voice.explain(turn.person).begin(turn.person);
      const span = lengthOf(turn.day - (began?.day ?? 0));
      this.say(`${begin} led the council for ${span}, until ${this.ago(turn.day)}.`);
      return;
    } else if (winner === this.leader) {
      const begin = voice.explain(winner).begin(winner);
      const since = lengthOf(this.today - turn.day);
      this.say(
        how === 'deputy'
          ? `${begin} took over the council ${since} ago, without a vote.`
          : `${begin} has led the council for ${since}.`,
      );
    }
    const promise = promiseOf(event.text);
    if (promise && winner === this.leader && voice.named.has(winner))
      this.say(`Before the vote, ${voice.middle(winner)} ${promise}.`);
  }

  /** One came to lead instead of the other, and what there was between them before. */
  private tellChange(turn: Seat, winner: number, loser: number, isTaken: boolean): void {
    const { voice } = this;
    const before = this.disputes().findLast(
      ({ leader, opponent, day }) => leader === loser && opponent === winner && day < turn.day,
    );
    const then = capital(this.ago(turn.day));
    voice.explain(loser, winner);
    const word = wordFor(this.person(loser), this.person(winner));
    const own = word && word !== 'friend' ? `${her(this.person(loser))} own ${word} ` : '';
    if (before && voice.tell(`wish ${before.event}`)) {
      voice.tell(`refused by ${loser}`);
      const begin = voice.begin(winner);
      const reason = this.reasonFor(before);
      const sick = before.why.endsWith(' lies ill.')
        ? this.person(this.state.log[before.reason!]!.people[0]!)
        : null;
      const died = sick?.end?.kind === 'died' && sick.end.day < turn.day ? sick : null;
      this.say(
        `${begin} once ${askedFor(before)}${reason}, and ${voice.name(loser)}, who led the council then, ${refusalOf(before)}.`,
        died && `${capital(kinWord(this.person(winner), died))} died.`,
        isTaken
          ? `${then}, most of the grown-ups wanted ${voice.object(winner)} to lead instead.`
          : `${then}, the town elected ${voice.object(winner)} instead.`,
      );
      const lack = stillMissing(this.state, before);
      if (winner === this.leader && lack) {
        this.say(`Now ${voice.middle(winner)} leads, and ${lack}.`);
        this.hasLack = true;
      } else if (winner === this.leader && standingOf(this.state, before) === 'there')
        this.say(
          before.kind && before.kind !== 'house' ? `The town has ${wishOf(before)} now.` : null,
        );
      return;
    }
    const begin = voice.begin(loser);
    this.say(
      `${begin} no longer leads the council.`,
      isTaken
        ? `${then}, most of the grown-ups wanted ${own}${voice.name(winner)} instead.`
        : `${then}, the town elected ${own}${voice.name(winner)}.`,
    );
  }

  /** Whom the leader has refused something since, as their story and not as one of a list. */
  private tellOtherWish(dispute: Dispute): void {
    const { voice } = this;
    if (!voice.tell(`wish ${dispute.event}`)) return;
    const [leader, opponent] = [this.person(dispute.leader), this.person(dispute.opponent)];
    const word = wordFor(leader, opponent);
    const isKin = word !== '' && word !== 'friend';
    const isAgain = !voice.tell(`refused by ${leader.id}`);
    const then = this.ago(dispute.day);
    if (isForHouseFirst(dispute)) {
      this.tellDispute(dispute, this.answerTo(dispute));
      return;
    }
    if (isKin) {
      const begin = voice.begin(leader.id);
      voice.explain(opponent.id);
      const reason = this.reasonFor(dispute);
      this.say(
        `${begin} ${isAgain ? 'also ' : ''}refused ${her(leader)} own ${word} ${voice.name(opponent.id)} ${wishOf(dispute)} ${then}${reason && ','}${reason}.`,
      );
      return;
    }
    voice.pause();
    const name = voice.known(opponent.id);
    const reason = this.reasonFor(dispute);
    const who = voice.known(leader.id);
    this.say(
      `${name} ${askedFor(dispute)} ${then}${reason && ','}${reason}, and ${who} ${refusalOf(dispute)}.`,
    );
    this.tellSameLoss(dispute);
  }

  // -------------------------------------------------------------------------
  // One life

  private tellTurn(turn: Turn): void {
    const before = this.current;
    this.current = turn;
    this.tellOne(turn);
    this.current = before;
  }

  private tellOne(turn: Turn): void {
    const { state, voice } = this;
    const person = this.person(turn.person);
    switch (turn.kind) {
      case 'asks':
      case 'gets':
      case 'was-right':
        this.tellWish(turn.dispute);
        return;
      case 'refuses':
        this.tellOtherWish(turn.dispute);
        return;
      case 'loses':
        this.tellLoss(turn);
        return;
      case 'silent':
        this.tellSilence(turn);
        if (turn.isOwn) this.tellWishOver(turn.over, turn.person);
        return;
      case 'speaks-again':
        if (!voice.tell(`silence ${pair(turn.person, turn.whom)}`)) return;
        this.say(
          `${voice.begin(turn.person)} and ${voice.known(turn.whom)} speak to each other again.`,
        );
        return;
      case 'leads':
      case 'unseated':
        this.tellSeat(turn);
        return;
      case 'alone': {
        voice.tell(`alone ${turn.person} ${turn.day}`);
        const begin = voice.begin(turn.person);
        this.say(
          turn.until === null
            ? `${begin} has had nobody here for ${lengthOf(this.today - turn.day)}, no family and no friend.`
            : `${begin} had nobody here for ${lengthOf(turn.until - turn.day)}, no family and no friend.`,
        );
        return;
      }
      case 'couple': {
        voice.tell(`couple ${pair(turn.person, turn.whom)}`);
        const since = this.today - turn.day;
        if (this.isOne(turn.whom)) voice.explain(turn.person);
        const begin = voice.begin(turn.person);
        const isKnown = voice.named.has(turn.whom);
        const mate = voice.explain(turn.whom).name(turn.whom);
        this.say(
          since >= 1.5 * DAYS_PER_YEAR
            ? `${begin} and ${mate} have been a couple for ${lengthOf(since)}.`
            : isKnown
              ? `${begin} and ${mate} have found each other.`
              : `${begin} has found somebody: ${mate}.`,
        );
        return;
      }
      case 'parent':
        this.tellChild(person, this.person(turn.whom));
        return;
      case 'ill': {
        voice.tell(`ill ${turn.event}`);
        const end = this.turns.find(
          (one) => one.kind === 'well' && one.person === turn.person && one.day >= turn.day,
        );
        const begin = voice.begin(turn.person);
        if (end) {
          this.say(`${begin} was seriously ill ${this.ago(turn.day)}, and is well again.`);
          return;
        }
        const care =
          turn.medic === null || this.person(turn.medic).end
            ? ''
            : `, and ${voice.known(turn.medic)} looks after ${whom(person)}`;
        const isSilent = turn.medic !== null && quarrelOf(state, turn.person, turn.medic) !== null;
        this.say(
          `${begin} is seriously ill${care}.`,
          isSilent && 'The two do not speak to each other.',
        );
        return;
      }
      case 'stays': {
        voice.tell(`stays ${turn.event}`);
        const other = this.person(turn.whom);
        const begin = voice.begin(turn.person);
        const word = wordFor(person, other);
        const who = this.isOne(other.id)
          ? voice.known(other.id)
          : `${word === 'friend' ? 'a friend' : word ? `${her(person)} ${word}` : first(other)}`;
        this.say(
          `${begin} could have gone home on a ship ${this.ago(turn.day)}, and stayed with ${who}.`,
        );
        return;
      }
      case 'sees-off': {
        voice.tell(`left ${turn.whom}`);
        const other = this.person(turn.whom);
        const kin = capital(kinWord(person, other)).replace(/^(?:Her|His) /, '');
        voice.pause();
        const whose = voice.name(turn.person);
        this.say(
          kin.startsWith('A ')
            ? `${kin} of ${whose} went home by ship ${this.ago(turn.day)}, and ${first(person)} stayed.`
            : `${whose}’s ${kin} went home by ship ${this.ago(turn.day)}, and ${first(person)} stayed.`,
        );
        return;
      }
      case 'rule':
        voice.tell(`rule ${turn.event}`);
        this.say(
          `${voice.begin(turn.person)} asked for a rule ${this.ago(turn.day)}, and got it: ${turn.asks}.`,
        );
        return;
      case 'gives-bed': {
        voice.tell(`bed ${turn.event} ${turn.person}`);
        const isSilent = quarrelOf(state, turn.person, turn.whom, turn.day) !== null;
        const isOwnHome = [turn.whom, turn.to].some(
          (id) => wordFor(person, this.person(id)) !== '',
        );
        const comes = this.person(turn.whom);
        if (isSilent) {
          const silence = this.turns.findLast(
            (one): one is Silence =>
              one.kind === 'silent' &&
              one.person === turn.person &&
              one.whom === turn.whom &&
              one.day <= turn.day,
          );
          if (silence) this.tellSilence(silence);
          const giver = voice.name(turn.person);
          this.say(
            `Yet ${this.ago(turn.day)}, when no bed was free, ${giver} gave up ${her(person)} own so that ${voice.name(turn.whom)} could live with ${kinWord(comes, this.person(turn.to))}.`,
          );
        } else
          this.say(
            `${voice.begin(turn.person)} gave up ${her(person)} bed ${this.ago(turn.day)}, so that ${isOwnHome ? 'the family' : 'another couple'} could live together.`,
          );
        return;
      }
      case 'mends': {
        voice.tell(`mends ${turn.event}`);
        const broken = state.structures[turn.structure]!;
        const label = STRUCTURE_TYPES[broken.kind].label;
        const failure = state.log[turn.event!]!.causes[0];
        const text = failure && 'event' in failure ? state.log[failure.event]!.text : '';
        const all = /No .+ runs now\./.test(text) ? ', on which the whole town depended' : '';
        this.say(
          `${voice.begin(turn.person)} repaired ${label} ${broken.number} ${this.ago(turn.day)}${all}.`,
        );
        return;
      }
      case 'builds': {
        voice.tell(`builds ${turn.person}`);
        const done = this.turns.filter(
          (one) => one.kind === 'builds' && one.person === turn.person && this.isNew(one.day),
        );
        const built = state.structures[turn.structure]!;
        const name = `${STRUCTURE_TYPES[built.kind].label} ${built.number}`;
        this.say(
          done.length > 1
            ? `${voice.begin(turn.person)} has led the work on ${inWords(done.length)} buildings${this.from === null ? '' : ' since'}, and ${name} was the last of them.`
            : `${voice.begin(turn.person)} led the work on ${name}.`,
        );
        return;
      }
      default:
    }
  }

  private tellChild(person: Person, child: Person): void {
    const { voice } = this;
    for (const id of person.children) voice.tell(`child ${id}`);
    voice.tell(`age ${child.id}`);
    const here = person.children.filter((id) => !this.person(id).end);
    const word = child.female ? 'daughter' : 'son';
    const old = lengthOf(this.today - child.bornDay);
    const mate = this.otherParent(person, child);
    const begin = mate === null ? voice.begin(person.id) : voice.name(person.id);
    const both = mate === null ? begin : `${begin} and ${voice.explain(mate).name(mate)}`;
    const has = mate === null ? 'has' : 'have';
    const lost = person.children.some((id) => this.person(id).end?.kind === 'died');
    this.say(
      here.length === 1 && !lost
        ? `${both} ${has} a ${word} now, ${first(child)}, who is ${old} old.`
        : `${both} ${has} another child, ${first(child)}, who is ${old} old.`,
    );
    if (mate !== null) voice.pause();
  }

  /** The other parent of a child, where that is one of the three as well, or null. */
  private otherParent(person: Person, child: Person): number | null {
    return child.parents?.find((id) => id !== person.id && this.isOne(id)) ?? null;
  }

  // -------------------------------------------------------------------------
  // Small things that say more than large ones

  /** What holds two of the three together or keeps them apart today, beside what was told. */
  private tellBetween(a: number, b: number): void {
    const { state, voice } = this;
    const [one, other] = [this.person(a), this.person(b)];
    const word = wordFor(one, other);
    const isFamily = word !== '' && word !== 'friend';
    const isSilent = quarrelOf(state, a, b) !== null;
    const both = (): string => `${voice.name(a)} and ${voice.name(b)}`;
    const between = this.disputes().findLast(
      ({ leader, opponent }) =>
        (leader === a && opponent === b) || (leader === b && opponent === a),
    );
    const home = currentHome(one);
    if (home !== null && home === currentHome(other) && !isFamily) {
      const began = Math.max(one.homes.at(-1)!.day, other.homes.at(-1)!.day);
      if (!this.isNew(began) || (!isSilent && !between) || !voice.tell('same house')) return;
      if (isSilent) {
        this.say(`Today ${both()} sleep in the same house, and still do not speak.`);
        return;
      }
      const { leader, opponent, kind } = between!;
      const had = kind === 'house' ? 'had made' : 'had refused';
      const end =
        kind === 'house'
          ? `${whom(this.person(opponent))} wait for one`
          : `${whom(this.person(opponent))} ${wishOf(between!)}`;
      this.say(
        `Today ${voice.name(opponent)} lives under one roof with ${voice.name(leader)}, who ${had} ${end}.`,
      );
      return;
    }
    if (isSilent || isFamily) return;
    const grandchild = one.children
      .flatMap((id) => this.person(id).children)
      .find(
        (id) =>
          !this.person(id).end &&
          other.children.some((child) => this.person(child).children.includes(id)),
      );
    if (grandchild !== undefined && voice.tell(`grandchild ${pair(a, b)}`)) {
      const child = this.person(grandchild);
      this.say(
        `${both()} have a grand${child.female ? 'daughter' : 'son'} in common, ${first(child)}.`,
      );
      return;
    }
    const isFriend = tiesOf(state, a).some((tie) => tie.person === b && tie.speaking);
    const isFresh = between !== undefined && this.isNew(between.day);
    const isTold = between !== undefined && voice.has(`wish ${between.event}`);
    if (isFriend && isFresh && isTold && voice.tell(`friends ${pair(a, b)}`))
      this.say(`${both()} are friends all the same.`);
  }

  /** Somebody lives where a person of theirs has died. */
  private tellPlace(id: number): void {
    const { state, voice } = this;
    const person = this.person(id);
    const home = homeOf(state, person);
    const since = person.homes.at(-1)?.day ?? 0;
    const dead = this.turns.find(
      (turn): turn is Loss =>
        turn.kind === 'loses' &&
        turn.person === id &&
        turn.relation !== 'friend' &&
        home !== null &&
        placeOfDeath(state, this.person(turn.whom)) === home,
    );
    if (!dead || !this.isNew(since) || !voice.tell(`place ${id}`)) return;
    this.say(
      `${voice.begin(id)} lives in ${home} now, where ${kinWord(person, this.person(dead.whom))} had the accident.`,
    );
  }

  /** How somebody came here, for whoever hears of them for the first time. */
  private tellArrival(id: number): void {
    const { voice } = this;
    const person = this.person(id);
    if (!this.isFounder(id) || !voice.tell(`arrival ${id}`)) return;
    const bond = person.partners.find(({ from, id: mate }) => from <= 0 && this.isFounder(mate));
    const children = person.children.filter((one) => this.isFounder(one));
    const parents = (person.parents ?? []).filter((one) => this.isFounder(one));
    const isAlone = !bond && children.length === 0 && parents.length === 0;
    // One who came alone is a story, and three are a list.
    if (isAlone && !voice.tell('landed alone')) return;
    const begin = voice.begin(id);
    const named = (word: string, one: number): string => {
      if (!this.isOne(one)) return word;
      voice.tell(`arrival ${one}`);
      return `${word} ${voice.explain(one).name(one)}`;
    };
    const theirs = bond ? 'their' : her(person);
    const family = [
      ...(bond ? [named(`${her(person)} partner`, bond.id)] : []),
      ...(children.length > 1
        ? [`${theirs} ${inWords(children.length)} children`]
        : children.map((one) =>
            named(`${theirs} ${this.person(one).female ? 'daughter' : 'son'}`, one),
          )),
      ...(parents.length > 0 &&
      (children.length + (bond ? 1 : 0) === 0 || parents.some((one) => this.isOne(one)))
        ? parents.map((one) =>
            named(`${her(person)} ${this.person(one).female ? 'mother' : 'father'}`, one),
          )
        : []),
    ];
    const mate = person.partner;
    const end =
      isAlone && mate !== null && this.isOne(mate)
        ? `, and found ${voice.explain(mate).name(mate)} here`
        : '';
    if (end) voice.tell(`couple ${pair(id, mate!)}`);
    // Whoever they look to was asked to lead in the same weeks.
    const isAsked = this.turns.some(
      (turn) =>
        turn.kind === 'leads' && turn.person === id && turn.how === 'asked' && turn.day <= 30,
    );
    const asked = isAsked && id === this.leader;
    if (asked) {
      const lead = this.turns.find(({ kind, person: one }) => kind === 'leads' && one === id)!;
      voice.tell(`lead ${lead.event}`);
    }
    this.say(
      `${begin} landed ${isAlone ? 'alone' : `with ${listOf(family)}`}${end}${asked ? `${end ? '. Soon' : ', and soon'} the others asked ${whom(person)} to lead the council` : ''}.`,
    );
  }

  private isFounder(id: number): boolean {
    const { bornHere, arrivedDay } = this.person(id);
    return !bornHere && arrivedDay <= 0;
  }

  /**
   * What has happened to somebody close to one of the three, where nothing has happened to them.
   * Returns whether there was anything.
   */
  private tellThrough(of: number): boolean {
    if (this.from === null) return false;
    const person = this.person(of);
    const near = new Set(tiesOf(this.state, of).map((tie) => tie.person));
    const [best] = this.turns
      .filter((turn) => near.has(turn.person) && !this.isOne(turn.person))
      .filter((turn) => THROUGH.has(turn.kind) && turn.day > this.from!)
      .filter((turn) => !this.isTold(turn) && !this.voice.named.has(turn.person))
      .sort((a, b) => this.worthOf(b) - this.worthOf(a) || a.person - b.person);
    if (!best) return false;
    this.through = { person: best.person, of, word: wordFor(person, this.person(best.person)) };
    this.voice.pause();
    this.tellTurn(best);
    this.through = null;
    return this.voice.named.has(of);
  }

  /** What there is to say of somebody to whom nothing has happened. */
  private tellQuiet(id: number): void {
    const { state, voice } = this;
    const person = this.person(id);
    if (!voice.tell(`quiet ${id}`)) return;
    const site = state.projects.find(({ lead, begunDay }) => lead === id && begunDay !== null);
    if (site) {
      const label = STRUCTURE_TYPES[site.kind].label;
      this.say(`${voice.begin(id)} leads the work on ${label} ${site.number} now.`);
      return;
    }
    if (currentHome(person) === null && state.ship?.aboard) {
      const family = this.familyAt(person);
      this.say(`${voice.begin(id)} still sleeps in the ship${family && ` with ${family}`}.`);
      return;
    }
    if (!voice.named.has(id) && this.tellThrough(id)) return;
    const youngest = person.children
      .map((one) => this.person(one))
      .filter((one) => !one.end && ageYears(state, one) < 16)
      .at(-1);
    const age = youngest ? Math.floor(ageYears(state, youngest)) : 0;
    const then =
      youngest && this.from !== null ? (this.from - youngest.bornDay) / DAYS_PER_YEAR : 0;
    if (youngest && age >= 1 && age > then && voice.tell(`age ${youngest.id}`)) {
      const word = youngest.female ? 'daughter' : 'son';
      voice.pause();
      const mate = this.otherParent(person, youngest);
      if (mate !== null) {
        const both = `${voice.explain(id).name(id)} and ${voice.explain(mate).name(mate)}`;
        this.say(`${first(youngest)}, the ${word} of ${both}, is ${inWords(age)} now.`);
        return;
      }
      this.say(
        `${voice.explain(id).name(id)}’s ${word} ${first(youngest)} is ${inWords(age)} now.`,
      );
      return;
    }
    if (this.tellCrowd(id, false)) return;
    // Nothing has happened to them that the record knows of.
    if (!voice.named.has(id)) this.quiet.push(id);
  }

  // -------------------------------------------------------------------------
  // The whole

  private say(...sentences: readonly (string | null | false)[]): void {
    this.voice.say(...sentences);
  }

  private isNews(turn: Turn): boolean {
    if (this.from === null) return false;
    if (turn.day > this.from) return true;
    if (turn.kind !== 'asks') return false;
    return this.builtSince(turn.dispute) !== null || this.hasMovedSince(turn.dispute);
  }

  private worthOf(turn: Turn): number {
    const isShort = turn.kind === 'alone' && (turn.until ?? this.today) - turn.day < LONELY_DAYS;
    if (isShort) return 0;
    const age = (this.today - turn.day) / DAYS_PER_YEAR;
    const near = turn.kind === 'loses' || turn.kind === 'sees-off' ? NEAR[turn.relation] : 1;
    const isAnswered =
      turn.kind === 'asks' && this.answerTo(turn.dispute)?.kind === 'gets' && this.isNew(turn.day);
    const isSmall =
      turn.kind === 'asks' && (isAnswered || repairedBy(turn.dispute) !== null) ? 0.6 : 1;
    const isArc = turn.kind === 'loses' && this.refusedBefore(turn) !== undefined ? 1.5 : 1;
    return (
      (WEIGHT[turn.kind] * near * isSmall * isArc * (this.isNews(turn) ? 3 : 1)) / (1 + age / 6)
    );
  }

  private bestOf(id: number): { turn: Turn | null; worth: number } {
    let [turn, worth]: [Turn | null, number] = [null, 0];
    for (const one of this.turns) {
      if (one.person !== id) continue;
      const value = this.worthOf(one);
      if (value > worth && !this.isTold(one) && this.isWorthTelling(one))
        [turn, worth] = [one, value];
    }
    return { turn, worth };
  }

  /** At a later visit, something old is only told once more while it is still open. */
  private isWorthTelling(turn: Turn): boolean {
    const isRecent = this.from === null || this.isNews(turn);
    switch (turn.kind) {
      case 'silent':
        return isRecent || quarrelOf(this.state, turn.person, turn.whom) !== null;
      case 'alone':
        return turn.until === null || isRecent;
      case 'asks':
        if (isRecent) return true;
        // Nobody talks for years of a machine that runs again.
        if (repairedBy(turn.dispute) && this.today - turn.day > DAYS_PER_YEAR) return false;
        return this.sleepsAtHomeStill(turn.dispute) || isMissing(this.state, turn.dispute);
      case 'refuses':
        // A list of all that somebody refused would tell of nobody.
        return isRecent && this.isCloseWish(turn.dispute);
      case 'sees-off':
        return isRecent && turn.relation !== 'friend';
      case 'couple':
        return isRecent && this.person(turn.person).partner === turn.whom;
      case 'parent':
        return isRecent && !this.person(turn.whom).end && this.today - turn.day < 1000;
      default:
        return isRecent;
    }
  }

  /** Whether somebody had a reason for a wish that one can feel with. */
  private isCloseWish({ leader, opponent, why }: Dispute): boolean {
    const word = wordFor(this.person(leader), this.person(opponent));
    return word !== '' || this.isOne(opponent) || !/ had to repair | lives there\./.test(why);
  }

  private isTold(turn: Turn): boolean {
    const { voice } = this;
    switch (turn.kind) {
      case 'asks':
      case 'gets':
      case 'was-right':
      case 'refuses':
        return voice.has(`wish ${turn.dispute.event}`);
      case 'loses':
        return voice.has(`loss ${turn.person} ${turn.whom}`);
      case 'silent':
      case 'speaks-again':
        return voice.has(`silence ${pair(turn.person, turn.whom)}`);
      case 'leads':
      case 'unseated':
        // Only the last change at the top is news.
        return (
          voice.has(`lead ${turn.event}`) ||
          this.turns.some(
            (one) =>
              one.person === turn.person &&
              (one.kind === 'leads' || one.kind === 'unseated') &&
              one.day > turn.day,
          )
        );
      case 'alone':
        return voice.has(`alone ${turn.person} ${turn.day}`);
      case 'couple':
        return voice.has(`couple ${pair(turn.person, turn.whom)}`);
      case 'parent':
        return voice.has(`child ${turn.whom}`);
      case 'ill':
        return voice.has(`ill ${turn.event}`);
      case 'gives-bed':
        return voice.has(`bed ${turn.event} ${turn.person}`);
      case 'builds':
        return voice.has(`builds ${turn.person}`);
      case 'mends':
        return voice.has(`mends ${turn.event}`);
      case 'stays':
        return voice.has(`stays ${turn.event}`);
      case 'sees-off':
        return voice.has(`left ${turn.whom}`) || voice.has(`gone ${turn.whom}`);
      case 'rule':
        return voice.has(`rule ${turn.event}`);
      default:
        return true;
    }
  }

  /** Who of them died or left since somebody was here. */
  private tellGone(): void {
    const { from, voice } = this;
    if (from === null) return;
    const gone = this.places
      .filter(({ since, until }) => since <= from && until !== null && until > from)
      .filter(({ person, until }) => (this.person(person).end?.day ?? Infinity) <= until!)
      .map(({ person }) => this.person(person));
    for (const { id } of gone) {
      for (const other of this.three) voice.tell(`loss ${other} ${id}`);
      voice.tell(`gone ${id}`);
    }
    for (const day of new Set(gone.map(({ end }) => end!.day))) {
      const left = gone.filter(({ end }) => end!.day === day && end!.kind === 'left');
      if (left.length === 0) continue;
      const names = left.map(({ id }) => voice.explain(id).name(id));
      this.say(`${listOf(names)} went home by ship ${this.ago(day)}.`);
    }
    for (const person of gone) {
      const { end, id, bornDay } = person;
      if (end!.kind !== 'died') continue;
      const age = Math.floor((end!.day - bornDay) / DAYS_PER_YEAR);
      this.say(`${voice.known(id)} died ${howTheyDied(person)} ${this.ago(end!.day)}, at ${age}.`);
    }
  }

  /** Whether the best that there is to tell of somebody is still waiting for its end. */
  private isOpen(id: number): boolean {
    const { turn } = this.bestOf(id);
    if (turn?.kind === 'ill') return true;
    return turn !== null && 'dispute' in turn && isMissing(this.state, turn.dispute);
  }

  /** The vote is near, and everybody there knows the day. */
  private tellVote(): void {
    const { voice } = this;
    const { nextVoteDay, leader } = this.state.society.council;
    const days = nextVoteDay - this.today;
    if (leader === null || !this.isOne(leader) || days > VOTE_IS_NEAR || days < 10) return;
    const name = voice.explain(leader).name(leader);
    // Whoever was only asked to lead can be voted for, and whoever was elected cannot a second time.
    const isFirst = nextVoteDay <= FIRST_VOTE_DAY;
    const wishes = this.disputes().filter(
      (one) =>
        one.leader === leader &&
        this.isOne(one.opponent) &&
        !one.asked.endsWith(' to come first') &&
        this.answerTo(one)?.kind !== 'gets' &&
        standingOf(this.state, one) !== 'there',
    );
    const wish = wishes.findLast((one) => repairedBy(one) === null) ?? wishes.at(-1);
    const who = wish
      ? `, who refused ${voice.explain(wish.opponent).name(wish.opponent)} ${wishOf(wish)},`
      : '';
    this.say(
      isFirst
        ? `In ${lengthOf(days)}, the town votes on whether ${name.replace(/,$/, '')}${who} goes on leading.`
        : `In ${lengthOf(days)}, the town elects somebody else in the place of ${name}.`,
    );
  }

  /** Where little has happened, what there was before is worth a sentence more than that all is well. */
  private remindOfOld(): void {
    const { from, voice } = this;
    if (from === null || voice.words > ENOUGH_WORDS / 2) return;
    const [best] = this.turns
      .filter((turn) => this.isOne(turn.person) && !this.isNews(turn) && !this.isTold(turn))
      .filter((turn) => turn.kind === 'asks' || turn.kind === 'silent' || turn.kind === 'loses')
      .filter((turn) => turn.kind !== 'loses' || turn.relation !== 'friend')
      .filter((turn) => turn.kind !== 'asks' || repairedBy(turn.dispute) === null)
      .sort((a, b) => this.worthOf(b) - this.worthOf(a) || a.person - b.person);
    if (!best) return;
    voice.pause();
    this.tellTurn(best);
  }

  tellAll(): ThreeNews {
    const { voice } = this;
    this.tellGone();
    const ranked = this.three
      .map((person) => ({ person, ...this.bestOf(person) }))
      .sort((a, b) => b.worth - a.worth);
    const [lead] = ranked;
    if (!lead) return { people: [], day: this.today, paragraphs: [] };
    if (lead.turn) this.tellTurn(lead.turn);
    else this.tellQuiet(lead.person);
    this.tellPlace(lead.person);
    const bed = this.turns.findLast(
      (turn) =>
        turn.kind === 'gives-bed' &&
        turn.person === lead.person &&
        this.isNews(turn) &&
        !this.isTold(turn),
    );
    if (bed && voice.words < ENOUGH_WORDS - 15) this.tellTurn(bed);
    const rest = ranked.slice(1).map(({ person }) => person);
    // Whoever has just been named goes on with the story, and what is still open comes last.
    rest.sort(
      (a, b) =>
        Number(this.isOpen(a)) - Number(this.isOpen(b)) ||
        Number(voice.named.has(b)) - Number(voice.named.has(a)),
    );
    voice.paragraph();
    for (const person of rest) {
      const isNew = !voice.named.has(person);
      const hasRoom = voice.words < ENOUGH_WORDS - 20;
      const { turn } = this.bestOf(person);
      const isStory = turn !== null && !['couple', 'parent', 'builds', 'mends'].includes(turn.kind);
      if (this.from === null && isNew && hasRoom && !isStory) this.tellArrival(person);
      if (turn && (isNew || hasRoom)) this.tellTurn(turn);
      else if (!voice.named.has(person) || (hasRoom && this.from !== null)) this.tellQuiet(person);
      for (const before of this.three)
        if (before !== person && voice.named.has(before) && voice.named.has(person))
          this.tellBetween(before, person);
    }
    this.remindOfOld();
    if (this.quiet.length > 0) {
      const names = this.quiet.filter((id) => !voice.named.has(id)).map((id) => voice.known(id));
      voice.pause();
      if (names.length > 0)
        this.say(`${listOf(names)} ${names.length === 1 ? 'is' : 'are'} still there.`);
    }
    if (voice.words < ENOUGH_WORDS) this.tellVote();
    return { people: this.three, day: this.today, paragraphs: voice.parts() };
  }
}

/** The news of three people since a day, or from the beginning for whoever has never been there. */
export function newsOfThree(state: ColonyState, from: number | null): ThreeNews {
  return new Storyteller(state, from).tellAll();
}

/**
 * The news for the page, by the moment at which somebody was last there. Null in a town that has come
 * to its end, because then everything that there is to say is why.
 */
export function threeSince(state: ColonyState, since: number | null): ThreeNews | null {
  if (state.outcome !== null && state.outcome.kind !== 'alive') return null;
  return newsOfThree(state, since === null ? null : lastStepDay(since));
}

/** The same as plain text, one line for each paragraph. */
export const plainWords = ({ paragraphs }: ThreeNews): string[] =>
  paragraphs.map((parts) =>
    parts.map((part) => (typeof part === 'string' ? part : part.name)).join(''),
  );
