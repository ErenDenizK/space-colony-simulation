/**
 * What became of three people whom one meets again, as a small story in two paragraphs.
 *
 * It begins with the one to whom the most has happened since the last visit, and goes on to the
 * others by what ties them: a wish that one refused the other, a silence, a house that they share.
 * It ends on what is still open, if anything is. Every sentence is read from the record, and where
 * the record says nothing, nothing is said.
 */

import { ageYears, currentHome, tradeOn } from '../core/colony/colony.ts';
import { HOUSE_CAPACITY, STRUCTURE_TYPES } from '../core/colony/content.ts';
import { inWords } from '../core/colony/polar-night.ts';
import { quarrelOf, tiesOf, wordFor } from '../core/colony/ties.ts';
import { placesUntil, type Place } from '../core/colony/three.ts';
import { turnsUntil, type Dispute, type Turn } from '../core/colony/turns.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import {
  ago,
  askedFor,
  becauseOf,
  capital,
  first,
  her,
  homeOf,
  howTheyDied,
  isForHouseFirst,
  kinWord,
  later,
  lengthOf,
  listOf,
  placeOfDeath,
  promiseOf,
  refusalOf,
  she,
  standingOf,
  stillMissing,
  whom,
  wishOf,
} from './three-phrases.ts';

/** A piece of a sentence. One of the three people leads to where they are now. */
export type Part = string | { readonly person: number; readonly name: string };

export interface ThreeNews {
  /** The three people of today, in the order in which one came to know them. */
  readonly people: readonly number[];
  readonly paragraphs: readonly (readonly Part[])[];
}

/** So many words can be read in the time that somebody has who has only just come back. */
const ENOUGH_WORDS = 85;
/** Marks a name in a text until it is cut into parts. No name holds these signs. */
const [OPEN, MIDDLE, CLOSE] = ['\u0001', '\u0002', '\u0003'];

/** How much a turn of somebody's life is worth telling first. */
const WEIGHT: Partial<Record<Turn['kind'], number>> = {
  'was-right': 9,
  silent: 8.5,
  'speaks-again': 8,
  loses: 7.5,
  leads: 7,
  unseated: 7,
  asks: 7,
  refuses: 1.8,
  gets: 6.5,
  alone: 6,
  stays: 6,
  'gives-bed': 6,
  ill: 6,
  'sees-off': 5,
  rule: 6,
  couple: 4,
  parent: 3.5,
  well: 3.5,
  mends: 2,
  builds: 1.5,
};
const NEAR: Record<string, number> = {
  partner: 1,
  child: 1.1,
  parent: 0.8,
  sibling: 0.5,
  friend: 0.3,
};

type Loss = Turn & { readonly kind: 'loses' };
type Silence = Turn & { readonly kind: 'silent' | 'speaks-again' };

class Storyteller {
  private readonly state: ColonyState;
  private readonly from: number | null;
  private readonly today: number;
  private readonly turns: readonly Turn[];
  private readonly three: readonly Place[];
  /** Everybody who has been named, and what has been told of. */
  private readonly named = new Set<number>();
  private readonly told = new Set<string>();
  private readonly explained = new Set<number>();
  /** Who a "she" would be understood as, and who else of the same kind has been named since. */
  private subject: number | null = null;
  private readonly others = new Set<number>();
  private readonly paragraphs: string[][] = [[]];
  /** What is being told now, so that no reminder says the same. */
  private current: Turn | null = null;

  constructor(state: ColonyState, from: number | null) {
    this.state = state;
    this.from = from;
    this.today = state.clock.day;
    this.turns = turnsUntil(state, this.today);
    this.places = placesUntil(state, this.today, this.turns);
    this.three = this.places.filter(({ until }) => until === null);
  }
  private readonly places: readonly Place[];

  // -------------------------------------------------------------------------
  // Names

  private person(id: number): Person {
    return this.state.people[id]!;
  }

  private get leader(): number | null {
    return this.state.society.council.leader;
  }

  private isOne(id: number): boolean {
    return this.three.some(({ person }) => person === id);
  }

  /** The whole name the first time, and then the first one, unless two people have it. */
  private name(id: number): string {
    const person = this.person(id);
    const isClear = [...this.named].every(
      (other) => other === id || first(this.person(other)) !== first(person),
    );
    const said = this.named.has(id) && isClear ? first(person) : person.name;
    this.named.add(id);
    if (id !== this.subject) this.others.add(id);
    return this.isOne(id) ? `${OPEN}${id}${MIDDLE}${said}${CLOSE}` : said;
  }

  /** The name with who that is, the first time that somebody is named. */
  private known(id: number): string {
    const isNew = !this.named.has(id);
    const name = this.name(id);
    const who = isNew && !this.explained.has(id) ? this.whoIs(id) : null;
    this.explained.add(id);
    return who ? `${name}, ${who},` : name;
  }

  /** In a few words, what the town or one of the others knows somebody for. */
  private whoIs(id: number): string | null {
    const person = this.person(id);
    if (id === this.leader) return 'who leads the council';
    for (const other of this.named) {
      if (other === id || !this.isOne(other)) continue;
      const word = wordFor(this.person(other), person);
      if (word && word !== 'friend') return `${first(this.person(other))}’s ${word}`;
    }
    if (this.isOne(id) && this.from !== null) return this.reminder(id);
    const friend = [...this.named].find(
      (other) =>
        other !== id &&
        this.isOne(other) &&
        tiesOf(this.state, other).some((tie) => tie.person === id && tie.relation === 'friend'),
    );
    return friend === undefined ? null : `a friend of ${first(this.person(friend))}`;
  }

  /** What somebody who was here before may remember of a person, where it is not told anyway. */
  private reminder(id: number): string | null {
    const person = this.person(id);
    const old = this.turns
      .filter((turn) => turn.person === id && !this.isNew(turn.day) && turn !== this.current)
      .filter((turn) => !this.isTold(turn) || turn.kind === 'unseated')
      .sort((a, b) => (WEIGHT[b.kind] ?? 0) - (WEIGHT[a.kind] ?? 0) || b.day - a.day);
    const wish = this.current && 'dispute' in this.current ? this.current.dispute.event : null;
    const { current } = this;
    const dead =
      current?.kind === 'silent' ? current.over : current?.kind === 'loses' ? current.whom : null;
    for (const turn of old)
      switch (turn.kind) {
        case 'unseated':
          return 'who once led the council';
        case 'asks':
          if (turn.dispute.event === wish || isForHouseFirst(turn.dispute)) break;
          if (dead !== null && this.wishOver(dead, id) === turn.dispute) break;
          this.tell(`wish ${turn.dispute.event}`);
          return `who once ${askedFor(turn.dispute)}`;
        case 'loses': {
          if (turn.relation === 'friend') break;
          const gone = this.person(turn.whom);
          const isReason = wish !== null && this.state.log[wish]!.text.includes(gone.name);
          if (isReason || dead === gone.id) break;
          this.tell(`loss ${id} ${gone.id}`);
          return `who lost ${this.kin(person, gone)} ${this.ago(turn.day)}`;
        }
        case 'stays':
          return `who once could have gone home, and stayed`;
        default:
      }
    return null;
  }

  /** Begins a sentence about somebody: "She" where that is clear, and else the name. */
  private begin(id: number, isNamed = false): string {
    const person = this.person(id);
    const isClear =
      this.subject === id &&
      [...this.others].every((other) => this.person(other).female !== person.female);
    if (isClear && !isNamed) return capital(she(person));
    this.subject = id;
    this.others.clear();
    return this.known(id);
  }

  /** Somebody in the middle of a sentence: "her" where that can only be the one it is about. */
  private object(id: number): string {
    const person = this.person(id);
    const isClear =
      this.subject === id &&
      [...this.others].every((other) => this.person(other).female !== person.female);
    return isClear ? whom(person) : this.name(id);
  }

  // -------------------------------------------------------------------------
  // Sentences

  private get words(): number {
    return this.paragraphs.flat().join(' ').split(' ').length;
  }

  private say(...sentences: (string | null | false)[]): void {
    for (const one of sentences) {
      if (!one) continue;
      const text = one.replace(/,([,.])/g, '$1').replace(/ +/g, ' ');
      this.paragraphs.at(-1)!.push(text.startsWith(OPEN) ? text : capital(text));
    }
  }

  private isNew(day: number): boolean {
    return this.from === null || day > this.from;
  }

  private ago(day: number): string {
    return ago(this.today - day);
  }

  private tell(key: string): boolean {
    if (this.told.has(key)) return false;
    this.told.add(key);
    return true;
  }

  private has(key: string): boolean {
    return this.told.has(key);
  }

  /** One of several ways to say the same, which stays the same for one thing and one visit. */
  private one(seed: number, ...ways: readonly string[]): string {
    const turn = Math.imul(seed * 7 + Math.floor(this.today / 90) + 1, 2654435761) >>> 16;
    return ways[turn % ways.length]!;
  }

  /** What somebody asked for, why, what the leader did, and what has come of it. */
  private tellWish(dispute: Dispute): void {
    if (!this.tell(`wish ${dispute.event}`)) return;
    const outcome = this.turns.find(
      (turn) =>
        (turn.kind === 'gets' || turn.kind === 'was-right') && turn.dispute.event === dispute.event,
    );
    const isNews = this.isNew(dispute.day);
    if (this.builtSince(dispute) !== null) {
      this.tellBuilt(dispute);
      return;
    }
    if (!isNews && outcome && this.isNew(outcome.day)) this.tellAnswer(dispute, outcome);
    else if (isNews) this.tellDispute(dispute, outcome);
    else this.recallWish(dispute, outcome);
  }

  /** Who decided against a wish, as the beginning of a sentence or the middle of one. */
  private refuser(dispute: Dispute): string {
    const { leader } = dispute;
    if (this.isOne(leader) || leader === this.leader) return this.known(leader);
    return this.named.has(leader) ? this.name(leader) : 'the leader of that time';
  }

  /** The reason behind "asked for a clinic", or nothing where it has just been told. */
  private reasonFor(dispute: Dispute): string {
    const opponent = this.person(dispute.opponent);
    const reason = this.state.log[dispute.reason ?? -1];
    const dead =
      reason?.kind === 'death' &&
      reason.people.find((id) => dispute.why.includes(this.person(id).name));
    if (typeof dead === 'number' && this.has(`loss ${opponent.id} ${dead}`)) return '';
    if (typeof dead === 'number') this.tell(`loss ${opponent.id} ${dead}`);
    const because = becauseOf(this.state, dispute, opponent);
    return because ? ` ${because}` : '';
  }

  /** The whole story of a wish, the first time that somebody reads it. */
  private tellDispute(dispute: Dispute, outcome: Turn | undefined): void {
    const { state } = this;
    const begin = this.begin(dispute.opponent);
    const reason = this.reasonFor(dispute);
    const then = this.has(`over ${dispute.opponent} ${dispute.reason}`) ? ' then' : '';
    this.say(`${begin}${then} ${askedFor(dispute)}${reason}.`);
    const [leader, opponent] = [this.person(dispute.leader), this.person(dispute.opponent)];
    const word = wordFor(leader, opponent);
    const own =
      word !== '' && word !== 'friend'
        ? `, although it was ${her(leader)} own ${word} who asked`
        : '';
    this.say(`But ${this.refuser(dispute)} ${refusalOf(dispute)}${own}.`);
    if (outcome?.kind === 'was-right') {
      this.say(
        `${this.blowOf(outcome.event!)}, ${this.ago(outcome.day)}, people remembered that ${this.name(opponent.id)} had asked, and who had refused.`,
      );
      this.tellToday(dispute);
    } else if (outcome?.kind === 'gets') {
      const after = capital(later(outcome.day - dispute.day));
      const bed = this.bedOf(outcome.event!);
      if (bed) this.say(`${after}, ${bed.who} moved into ${bed.house}.`);
      else if (isForHouseFirst(dispute)) this.say(`${after}, the house was whole again.`);
      else this.say(`${after}, ${dispute.kind ? 'it was there' : 'the town had that rule'}.`);
    } else if (!state.outcome) this.tellToday(dispute);
  }

  /** A wish that somebody has read of before, and what has come of it since. */
  private tellAnswer(dispute: Dispute, outcome: Turn): void {
    const { opponent } = dispute;
    if (outcome.kind === 'was-right') {
      const blow = this.blowOf(outcome.event!);
      this.subject = null;
      const name = this.known(opponent);
      const reason = this.reasonFor(dispute);
      const who = this.refuser(dispute);
      this.say(
        `${blow}, ${this.ago(outcome.day)}, people remembered that ${name} had ${askedFor(dispute)}${reason}, and that ${who} had refused.`,
      );
      this.tellToday(dispute);
      return;
    }
    const bed = this.bedOf(outcome.event!);
    const begin = this.begin(opponent);
    const person = this.person(opponent);
    const reason = this.reasonFor(dispute);
    const after = lengthOf(outcome.day - dispute.day);
    if (bed) {
      const who = /^s?he$/.test(bed.who) ? '' : ` ${bed.who},`;
      this.say(
        who
          ? `${begin} ${askedFor(dispute)}${reason}. After ${after},${who.replace(/,$/, '')} has moved into ${bed.house}.`
          : `${begin} has moved into ${bed.house}. ${capital(she(person))} had waited for a house for ${after}, and ${this.refuser(dispute)} had put other things first.`,
      );
      return;
    }
    if (isForHouseFirst(dispute)) {
      this.say(`${begin} ${askedFor(dispute)}, and the house is whole again.`);
      return;
    }
    const wish = wishOf(dispute);
    this.say(
      `${begin} has what ${she(person)} asked for${reason}: ${wish}.`,
      `${this.refuser(dispute)} had refused, and it took ${after}.`,
    );
  }

  /** What somebody asked for stands there now, although nobody built it for them. */
  private tellBuilt(dispute: Dispute): void {
    const wish = wishOf(dispute);
    const has = this.one(
      dispute.event,
      `The town has ${wish} now.`,
      `${capital(wish)} stands there now.`,
    );
    this.subject = null;
    const name = this.known(dispute.opponent);
    const reason = this.reasonFor(dispute);
    const then = this.ago(dispute.day);
    this.say(
      has,
      `${name} asked for it ${then}${reason && ','}${reason}, and ${this.refuser(dispute)} refused.`,
    );
    this.subject = dispute.opponent;
  }

  /** The same wish at a later visit, in one breath. */
  private recallWish(dispute: Dispute, outcome: Turn | undefined): void {
    const begin = this.begin(dispute.opponent);
    const isOfLoss = this.has(`over ${dispute.opponent} ${dispute.reason}`);
    const reason = this.reasonFor(dispute);
    const when = isOfLoss ? ' then' : ` ${this.ago(dispute.day)}`;
    const asked = askedFor(dispute);
    this.say(
      `${begin}${isOfLoss ? when : ''} ${asked}${isOfLoss ? '' : when}${reason && ','}${reason}, and ${this.refuser(dispute)} refused.`,
    );
    if (outcome?.kind !== 'gets') this.tellToday(dispute);
  }

  /** How the log begins to speak of what somebody had feared: "When Dalia Lopez died". */
  private blowOf(event: number): string {
    const { text } = this.state.log[event]!;
    const blow = text.slice(0, text.indexOf(', people remembered'));
    if (blow === 'When it got worse') return 'When things got worse';
    return blow.replace(/^When (\d+)/, (_, count: string) => `When ${inWords(Number(count))}`);
  }

  /** Who has found a bed, and where, or null where the log tells of something else. */
  private bedOf(event: number): { who: string; house: string } | null {
    const bed = / Now (.+?) moves into (.+)\.$/.exec(this.state.log[event]!.text);
    if (!bed) return null;
    return { who: bed[1]!.replace(/^((?:her|his) \w+ \S+) .+$/, '$1'), house: bed[2]! };
  }

  /** How things stand today with a wish. */
  private tellToday(dispute: Dispute): void {
    const { state } = this;
    const person = this.person(dispute.opponent);
    if (dispute.why.includes(' still sleeps in the ship')) {
      const house = homeOf(state, person);
      if (house === null && state.ship?.aboard)
        this.say(`${this.begin(person.id)} still sleeps there.`);
      else if (house) this.tellQuiet(person.id);
      return;
    }
    const missing = stillMissing(state, dispute);
    if (missing) this.say(missing);
    else if (standingOf(state, dispute) === 'there' && dispute.kind !== 'house')
      this.say(
        dispute.kind
          ? this.one(dispute.event, 'By now the town has built it.', 'It was built after all.')
          : 'By now the town has that rule.',
      );
  }

  /** Whom somebody has lost, and who of the others was there. */
  private tellLoss(person: number, losses: readonly Loss[]): void {
    const [{ day, whom: dead }] = losses as [Loss];
    for (const loss of losses) this.tell(`loss ${person} ${loss.whom}`);
    const one = this.person(person);
    const gone = this.person(dead);
    const place = placeOfDeath(this.state, gone);
    const how = place ? `in an accident at ${place}` : howTheyDied(gone);
    const mate = this.three.find(
      ({ person: id }) =>
        id === one.partner &&
        losses.length === 1 &&
        gone.parents?.includes(id) &&
        gone.parents.includes(person),
    )?.person;
    if (mate !== undefined) {
      this.tell(`loss ${mate} ${dead}`);
      const both = `${this.begin(person)} and ${her(one)} partner ${this.name(mate)}`;
      this.explained.add(mate);
      const child = gone.female ? 'daughter' : 'son';
      this.say(`${both} lost their ${child} ${first(gone)} ${this.ago(day)}, ${how}.`);
      this.subject = null;
      return;
    }
    const begin = this.begin(person);
    const kin = listOf(losses.map((loss) => this.kin(one, this.person(loss.whom))));
    this.say(`${begin} lost ${kin} ${this.ago(day)}, ${how}.`);
  }

  /** "his father", or "his first partner" for whoever has found another one. */
  private kin(person: Person, other: Person): string {
    const word = kinWord(person, other);
    if (word.endsWith(' friend')) return `a friend, ${first(other)},`;
    const isBefore =
      word.endsWith('partner') && person.partner !== null && person.partner !== other.id;
    return isBefore ? word.replace('partner', 'first partner') : word;
  }

  /** Two who do not speak to each other, and why. */
  private tellSilence(turn: Silence): void {
    const { state } = this;
    const [own, other] = turn.isOwn ? [turn.person, turn.whom] : [turn.whom, turn.person];
    if (!this.tell(`silence ${Math.min(own, other)} ${Math.max(own, other)}`)) return;
    const [griever, blamed] = [this.person(own), this.person(other)];
    const dead = this.person(turn.over);
    const text = state.log[turn.event!]!.text;
    const hasHeard = this.has(`loss ${own} ${dead.id}`);
    this.tell(`loss ${own} ${dead.id}`);
    const isOver = quarrelOf(state, own, other) === null;
    const ending = (): string => {
      const name = this.name(own);
      const object = griever.female === blamed.female ? this.name(other) : whom(blamed);
      return isOver
        ? `${name} stopped speaking to ${object}`
        : `${name} has not spoken to ${object} since`;
    };
    const how = text.includes(' had cared for ')
      ? 'had cared for'
      : text.includes(' was beside ')
        ? 'was beside'
        : null;
    if (hasHeard && (this.isNew(turn.day) || isOver || !how)) {
      const why = how
        ? `${how} ${this.kin(griever, dead)}${how === 'was beside' ? ' that day' : ''}`
        : text.includes(' those walls')
          ? 'had looked after the walls'
          : 'led the council then';
      this.say(`${this.begin(other)} ${why}, and ${ending()}.`);
      return;
    }
    if (!this.isNew(turn.day) && how && !isOver) {
      const whose = this.kin(griever, dead);
      const before = how === 'was beside' ? 'when' : 'before';
      const begin = this.begin(own);
      this.say(
        `${begin} still does not speak to ${this.name(other)}, who ${how} ${whose} ${before} ${she(dead)} died.`,
      );
      return;
    }
    const begin = this.begin(own);
    const kin = this.kin(griever, dead).replace(/^(?:her|his) /, '');
    const lost = `${begin} lost ${her(griever)} ${kin} ${this.ago(turn.day)}, ${howTheyDied(dead)}`;
    const why =
      how === 'was beside'
        ? `was beside ${whom(dead)} that day`
        : how
          ? `had cared for ${whom(dead)}`
          : text.includes(' those walls')
            ? 'had looked after the walls'
            : 'led the council then';
    this.say(`${lost}.`, `${this.begin(other)} ${why}, and ${ending()}.`);
  }

  /** How somebody came to lead, or had to let go of it. */
  private tellLead(turn: Extract<Turn, { kind: 'leads' | 'unseated' }>): void {
    const { state } = this;
    if (!this.tell(`lead ${turn.event}`)) return;
    const winner = turn.kind === 'leads' ? turn.person : turn.by;
    const loser = turn.kind === 'leads' ? turn.before : turn.person;
    const text = state.log[turn.event!]!.text;
    const how = this.turns.find((one) => one.event === turn.event && one.kind === 'leads');
    const rise = how?.kind === 'leads' ? how.how : 'elected';
    const promise = promiseOf(text);
    const then = this.ago(turn.day);
    this.explained.add(winner);
    const refused = this.disputes().findLast(
      ({ leader, opponent, day }) => leader === loser && opponent === winner && day < turn.day,
    );
    if (turn.kind === 'unseated') {
      this.explained.add(turn.person);
      const begin = this.begin(turn.person);
      const how = rise === 'taken' ? 'more than half of the grown-ups wanted' : 'the town elected';
      const who = this.name(winner);
      const irony =
        refused && !this.has(`wish ${refused.event}`)
          ? `, whom ${she(this.person(turn.person))} had once refused ${wishOf(refused)}`
          : '';
      if (refused) this.tell(`wish ${refused.event}`);
      this.say(
        `${begin} no longer leads the council. ${capital(then)}, ${how} ${who}${rise === 'taken' ? ' instead' : ''}${irony}.`,
      );
    } else {
      const begin = this.begin(winner);
      if (rise === 'asked')
        this.say(
          turn.day <= 30
            ? `${begin} leads the council. The others asked ${whom(this.person(winner))} to, soon after the landing.`
            : `${begin} leads the council. The others asked ${whom(this.person(winner))} to, ${then}.`,
        );
      else if (rise === 'deputy')
        this.say(`${begin} took over the council ${then}, without a vote.`);
      else {
        this.say(
          `${begin} has led the council ${this.today - turn.day < 45 ? `for ${lengthOf(this.today - turn.day)}` : `for ${lengthOf(this.today - turn.day)} now`}${promise ? `. Before the vote, ${she(this.person(winner))} ${promise}` : ''}.`,
        );
        if (refused && this.isOne(refused.leader) && this.tell(`wish ${refused.event}`))
          this.say(
            `${this.known(refused.leader)} had once refused ${this.object(winner)} ${wishOf(refused)}.`,
          );
      }
    }
  }

  /** What somebody asked for because of a death that has just been told. */
  private tellWishOver(dead: number, person: number): void {
    const wish = this.wishOver(dead, person);
    if (!wish) return;
    this.tell(`over ${person} ${wish.reason}`);
    this.tellWish(wish);
  }

  private wishOver(dead: number, person: number): Dispute | undefined {
    return this.disputes().findLast(
      ({ opponent, reason, why }) =>
        opponent === person &&
        reason === this.person(dead).end?.event &&
        why.includes(this.person(dead).name),
    );
  }

  private disputes(): Dispute[] {
    return this.turns.flatMap((turn) => (turn.kind === 'asks' ? [turn.dispute] : []));
  }

  /** Tells one turn of somebody's life, with all that belongs to it. */
  private tellTurn(turn: Turn): void {
    const before = this.current;
    this.current = turn;
    this.tellOne(turn);
    this.current = before;
  }

  private tellOne(turn: Turn): void {
    const { state } = this;
    const person = this.person(turn.person);
    switch (turn.kind) {
      case 'was-right':
      case 'gets':
      case 'asks':
        this.tellWish(turn.dispute);
        return;
      case 'refuses': {
        const { dispute } = turn;
        if (!this.tell(`wish ${dispute.event}`)) return;
        const opponent = this.person(dispute.opponent);
        const begin = this.begin(turn.person);
        const also = [...this.told].some(
          (key) => key.startsWith('wish ') && key !== `wish ${dispute.event}`,
        );
        const word = wordFor(person, opponent);
        const isKin = word !== '' && word !== 'friend';
        const who = isKin
          ? `${her(person)} own ${word} ${this.name(dispute.opponent)}`
          : this.known(dispute.opponent);
        this.explained.add(opponent.id);
        this.say(
          `${begin} ${also ? 'also ' : ''}refused ${who} ${wishOf(dispute)} ${this.ago(dispute.day)}.`,
        );
        const gone = /^(?:Her|His) (\w+) (?:\S+ )+?died (.+)\.$/.exec(dispute.why);
        if (gone) this.say(`${capital(her(opponent))} ${gone[1]} had died ${gone[2]}.`);
        return;
      }
      case 'loses': {
        if (this.has(`loss ${turn.person} ${turn.whom}`)) return;
        const all = this.turns.filter(
          (one): one is typeof turn =>
            one.kind === 'loses' &&
            one.person === turn.person &&
            one.day === turn.day &&
            one.relation !== 'friend',
        );
        this.tellLoss(turn.person, all.length > 0 ? all : [turn]);
        const silence = this.turns.find(
          (one): one is Silence =>
            one.kind === 'silent' &&
            one.person === turn.person &&
            one.isOwn &&
            one.over === turn.whom,
        );
        if (silence) this.tellSilence(silence);
        this.tellWishOver(turn.whom, turn.person);
        return;
      }
      case 'silent':
        this.tellSilence(turn);
        this.tellWishOver(turn.over, turn.person);
        return;
      case 'speaks-again': {
        const [a, b] = [turn.person, turn.whom];
        if (!this.tell(`silence ${Math.min(a, b)} ${Math.max(a, b)}`)) return;
        this.say(`${this.begin(a)} and ${this.known(b)} speak to each other again.`);
        return;
      }
      case 'leads':
      case 'unseated':
        this.tellLead(turn);
        return;
      case 'alone': {
        if (!this.tell(`alone ${turn.person} ${turn.day}`)) return;
        const begin = this.begin(turn.person);
        if (turn.until === null)
          this.say(
            `${begin} has nobody here, no family and no friend, and that for ${lengthOf(this.today - turn.day)} now.`,
          );
        else
          this.say(
            `${begin} had nobody here for ${lengthOf(turn.until - turn.day)}, no family and no friend.`,
          );
        const mate = this.turns.find(
          (one) => one.kind === 'couple' && one.person === turn.person && one.day >= turn.day,
        );
        if (mate) this.tellTurn(mate);
        return;
      }
      case 'couple': {
        const other = this.person(turn.whom);
        if (!this.tell(`couple ${Math.min(person.id, other.id)} ${Math.max(person.id, other.id)}`))
          return;
        if (person.partner !== other.id || other.end) return;
        const begin = this.begin(person.id);
        const who = this.name(other.id);
        this.explained.add(other.id);
        this.say(
          this.isNew(turn.day) && this.today - turn.day < 2 * DAYS_PER_YEAR
            ? `${begin} and ${who} are a couple now.`
            : `${begin} and ${who} have been a couple for ${lengthOf(this.today - turn.day)}.`,
        );
        return;
      }
      case 'parent': {
        const child = this.person(turn.whom);
        if (!this.tell(`child ${child.id}`) || child.end) return;
        const age = Math.floor(ageYears(state, child));
        const count = person.children.filter((id) => !this.person(id).end).length;
        for (const id of person.children) this.tell(`child ${id}`);
        const word = child.female ? 'daughter' : 'son';
        this.say(
          age < 1
            ? `${this.begin(person.id)} has a ${word}, ${first(child)}, who is ${lengthOf(this.today - child.bornDay)} old.`
            : `${this.begin(person.id)} has ${count > 1 ? `${inWords(count)} children, and the youngest, ${first(child)}, is` : `a ${word}, ${first(child)}, who is`} ${inWords(age)}.`,
        );
        return;
      }
      case 'ill': {
        if (!this.tell(`ill ${turn.event}`)) return;
        const end = this.turns.find(
          (one) => one.kind === 'well' && one.person === turn.person && one.day >= turn.day,
        );
        const begin = this.begin(turn.person);
        if (end) {
          this.say(`${begin} was seriously ill ${this.ago(turn.day)}, and is well again.`);
          return;
        }
        const care =
          turn.medic === null ? '' : `, and ${this.known(turn.medic)} looks after ${whom(person)}`;
        this.say(`${begin} is seriously ill${care}.`);
        if (turn.medic !== null && quarrelOf(state, turn.person, turn.medic))
          this.say('The two do not speak to each other.');
        return;
      }
      case 'stays': {
        if (!this.tell(`stays ${turn.event}`)) return;
        const other = this.person(turn.whom);
        const begin = this.begin(turn.person);
        const isNamed = this.isOne(other.id);
        const word = wordFor(person, other);
        const who = isNamed
          ? this.name(other.id)
          : `${word ? `${her(person)} ${word} ` : ''}${first(other)}`;
        this.say(
          `${begin} could have gone home on a ship ${this.ago(turn.day)}, and stayed with ${who}.`,
        );
        return;
      }
      case 'sees-off': {
        if (!this.tell(`left ${turn.whom}`)) return;
        const other = this.person(turn.whom);
        this.say(
          `${capital(this.kinNamed(person, other))} went home by ship ${this.ago(turn.day)}, and ${this.middle(turn.person)} stayed.`,
        );
        return;
      }
      case 'rule':
        if (!this.tell(`rule ${turn.event}`)) return;
        this.say(
          `${this.begin(turn.person)} asked for a rule ${this.ago(turn.day)}, after many deaths, and got it: ${turn.asks}.`.replace(
            ', after many deaths',
            '',
          ),
        );
        return;
      case 'gives-bed': {
        if (!this.tell(`bed ${turn.event} ${turn.person}`)) return;
        const [comes, stays] = [this.person(turn.whom), this.person(turn.to)];
        const isSilent = quarrelOf(state, turn.person, turn.whom, turn.day) !== null;
        const begin = this.begin(turn.person);
        const who = this.known(turn.whom);
        const to = stays.id === turn.person ? '' : ` with ${kinWord(comes, stays)}`;
        this.say(
          isSilent
            ? `Yet ${this.ago(turn.day)}, when no bed was free, ${first(person)} gave up ${her(person)} own so that ${first(comes)} could live${to}.`
            : `${begin} gave up ${her(person)} bed ${this.ago(turn.day)}, so that ${who} could live${to}.`,
        );
        return;
      }
      case 'mends': {
        const broken = state.structures[turn.structure]!;
        if (!this.tell(`mends ${turn.event}`)) return;
        this.say(
          `${this.begin(turn.person)} repaired ${STRUCTURE_TYPES[broken.kind].label} ${broken.number} ${this.ago(turn.day)}.`,
        );
        return;
      }
      case 'builds': {
        const all = this.turns.filter((one) => one.kind === 'builds' && one.person === turn.person);
        if (!this.tell(`builds ${turn.person}`)) return;
        const last = state.structures[turn.structure]!;
        const name = `${STRUCTURE_TYPES[last.kind].label} ${last.number}`;
        this.say(
          all.length > 1
            ? `${this.begin(turn.person)} has led the work on ${inWords(all.length)} buildings here, and ${name} was the last.`
            : `${this.begin(turn.person)} led the work on ${name}.`,
        );
        return;
      }
      default:
    }
  }

  /** The name or "she" within a sentence. */
  private middle(id: number): string {
    return this.name(id);
  }

  private kinNamed(person: Person, other: Person): string {
    const word = wordFor(person, other);
    if (!word) return other.name;
    return `${this.name(person.id)}’s ${word} ${first(other)}`;
  }

  // -------------------------------------------------------------------------
  // Small things that say more than large ones

  /** What holds two of the three together or keeps them apart today, beside what was told. */
  private tellBetween(a: number, b: number): void {
    const { state } = this;
    const [one, other] = [this.person(a), this.person(b)];
    const [home, next] = [currentHome(one), currentHome(other)];
    const isFamily = ['partner', 'son', 'daughter', 'mother', 'father'].includes(
      wordFor(one, other),
    );
    const isSilent = quarrelOf(state, a, b) !== null;
    if (home !== null && home === next && !isFamily && this.tell(`home ${a} ${b}`)) {
      const house = homeOf(state, one);
      this.say(
        isSilent
          ? `${this.name(a)} and ${this.name(b)} sleep in the same house today, and still do not speak.`
          : `The two share ${house} today.`.replace(
              'The two share',
              this.named.has(a) && this.named.has(b)
                ? `${this.name(a)} and ${this.name(b)} share`
                : 'The two share',
            ),
      );
      return;
    }
    if (isSilent || isFamily) return;
    const grandchild = one.children
      .flatMap((id) => this.person(id).children)
      .find(
        (id) =>
          other.children.some((child) => this.person(child).children.includes(id)) &&
          !this.person(id).end,
      );
    if (grandchild !== undefined && this.tell(`grandchild ${a} ${b}`)) {
      this.say(
        `${this.name(a)} and ${this.name(b)} have a grandchild in common, ${first(this.person(grandchild))}.`,
      );
      return;
    }
    const friendship = tiesOf(state, a).find(
      ({ person, relation }) => person === b && relation === 'friend',
    );
    const hasRefused = this.disputes().some(
      ({ leader, opponent }) => [leader, opponent].includes(a) && [leader, opponent].includes(b),
    );
    if (friendship?.speaking && hasRefused && this.tell(`friends ${a} ${b}`))
      this.say(
        this.one(
          a + b,
          `${this.name(a)} and ${this.name(b)} are still friends.`,
          `That did not end the friendship of ${this.name(a)} and ${this.name(b)}.`,
        ),
      );
  }

  /** Somebody lives where a person of theirs has died. */
  private tellPlace(id: number): void {
    const person = this.person(id);
    const home = homeOf(this.state, person);
    if (!home) return;
    const dead = this.turns.find(
      (turn) =>
        turn.kind === 'loses' &&
        turn.person === id &&
        turn.relation !== 'friend' &&
        placeOfDeath(this.state, this.person(turn.whom)) === home,
    );
    if (dead?.kind !== 'loses' || !this.tell(`place ${id}`)) return;
    this.say(
      `${this.begin(id)} lives in ${home} now, where ${kinWord(person, this.person(dead.whom))} had the accident.`,
    );
  }

  /** What there is to say of somebody to whom nothing has happened. */
  private tellQuiet(id: number): void {
    const { state } = this;
    if (!this.tell(`quiet ${id}`)) return;
    const person = this.person(id);
    const house = homeOf(state, person);
    const begin = this.begin(id);
    if (house === null && state.ship?.aboard) {
      const mate =
        person.partner === null || this.named.has(person.partner)
          ? null
          : this.person(person.partner);
      const children = person.children.filter(
        (one) =>
          currentHome(this.person(one)) === null && !this.person(one).end && !this.named.has(one),
      );
      const family = [
        mate && `${her(person)} partner ${first(mate)}`,
        children.length > 0 &&
          (children.length === 1
            ? `${her(person)} ${wordFor(person, this.person(children[0]!))} ${first(this.person(children[0]!))}`
            : `${her(person)} ${inWords(children.length)} children`),
      ].filter((one) => one) as string[];
      this.say(
        `${begin} still sleeps in the ship${family.length > 0 ? ` with ${listOf(family)}` : ''}.`,
      );
      return;
    }
    if (!house) {
      this.say(`${begin} is ${inWords(Math.floor(ageYears(state, person)))} now.`);
      return;
    }
    const there = state.people.filter(
      (one) => one.end === null && one !== person && currentHome(one) === currentHome(person),
    );
    const mate = there.find((one) => one.id === person.partner);
    const children = there.filter(
      (one) => person.children.includes(one.id) && !this.named.has(one.id),
    );
    const rest = there.length;
    if (rest + 1 > HOUSE_CAPACITY)
      this.say(
        `${begin} lives in ${house} with ${inWords(rest)} others. It was built for ${inWords(HOUSE_CAPACITY)}.`,
      );
    else {
      const family = [
        mate && !this.named.has(mate.id) && `${her(person)} partner ${first(mate)}`,
        children.length === 1
          ? `${her(person)} ${wordFor(person, children[0]!)} ${first(children[0]!)}`
          : children.length > 1
            ? `${her(person)} ${inWords(children.length)} children`
            : null,
      ].filter((one) => one) as string[];
      const trade = tradeOn(person, this.today);
      this.say(
        family.length > 0
          ? `${begin} lives in ${house} with ${listOf(family)}.`
          : `${begin} is ${inWords(Math.floor(ageYears(state, person)))}, ${trade ? `works as ${/^[aeiou]/.test(trade) ? 'an' : 'a'} ${trade}, and ` : 'and '}lives in ${house}.`,
      );
    }
  }

  // -------------------------------------------------------------------------
  // The whole

  private isNews(turn: Turn): boolean {
    if (this.from === null) return false;
    return turn.day > this.from || (turn.kind === 'asks' && this.builtSince(turn.dispute) !== null);
  }

  /** The day since the last visit on which the town got what somebody had asked for, or null. */
  private builtSince({ kind, day, event }: Dispute): number | null {
    const { from } = this;
    if (from === null || day > from || kind === null || kind === 'house') return null;
    const isAnswered = this.turns.some(
      (turn) => turn.kind === 'gets' && turn.dispute.event === event,
    );
    const first = this.state.structures.find((one) => one.kind === kind && one.builtDay > day);
    return !isAnswered && first && first.builtDay > from ? first.builtDay : null;
  }

  private worthOf(turn: Turn): number {
    const age = (this.today - turn.day) / DAYS_PER_YEAR;
    const near = turn.kind === 'loses' || turn.kind === 'sees-off' ? NEAR[turn.relation]! : 1;
    const isNews = this.isNews(turn);
    const isShort = turn.kind === 'alone' && (turn.until ?? this.today) - turn.day < 300;
    if (isShort) return this.from === null ? 2 : 0;
    return ((WEIGHT[turn.kind] ?? 0) * near * (isNews ? 3 : 1)) / (1 + age / 6);
  }

  private bestOf(id: number): { turn: Turn | null; worth: number } {
    let [turn, worth]: [Turn | null, number] = [null, 0];
    for (const one of this.turns) {
      if (one.person !== id) continue;
      const value = this.worthOf(one);
      if (value > worth && !this.isTold(one)) [turn, worth] = [one, value];
    }
    return { turn, worth };
  }

  /** Whether the best that there is to tell of somebody is still waiting for its end. */
  private isOpen(id: number): boolean {
    const { turn } = this.bestOf(id);
    if (turn?.kind === 'ill' || turn?.kind === 'silent') return true;
    const dispute = turn?.kind === 'asks' || turn?.kind === 'was-right' ? turn.dispute : null;
    return dispute !== null && stillMissing(this.state, dispute) !== null;
  }

  /** The vote is near, and everybody there knows the day. */
  private tellVote(): void {
    const { nextVoteDay, leader } = this.state.society.council;
    const days = nextVoteDay - this.today;
    if (leader === null || !this.isOne(leader) || days > 300 || days < 10) return;
    this.say(`In ${lengthOf(days)}, the town votes on who leads.`);
  }

  /** At a later visit, something old is only told once more while it is still open. */
  private isWorthTelling(turn: Turn): boolean {
    if (this.from === null || this.isNews(turn)) return true;
    if (turn.kind === 'silent') return quarrelOf(this.state, turn.person, turn.whom) !== null;
    if (turn.kind === 'alone') return turn.until === null;
    return turn.kind === 'asks' && stillMissing(this.state, turn.dispute) !== null;
  }

  private isTold(turn: Turn): boolean {
    switch (turn.kind) {
      case 'asks':
      case 'gets':
      case 'was-right':
        return this.has(`wish ${turn.dispute.event}`);
      case 'refuses':
        return !this.isNew(turn.day) || this.has(`wish ${turn.dispute.event}`);
      case 'was-wrong':
      case 'yields':
        return this.has(`wish ${turn.dispute.event}`);
      case 'loses':
        return this.has(`loss ${turn.person} ${turn.whom}`);
      case 'silent':
      case 'speaks-again':
        return this.has(
          `silence ${Math.min(turn.person, turn.whom)} ${Math.max(turn.person, turn.whom)}`,
        );
      case 'leads':
      case 'unseated':
        // Only the last change at the top is news. Who leads now is said with the name.
        return (
          this.has(`lead ${turn.event}`) ||
          (turn.kind === 'leads' && this.from !== null && !this.isNews(turn)) ||
          this.turns.some(
            (one) =>
              one.person === turn.person &&
              (one.kind === 'leads' || one.kind === 'unseated') &&
              one.day > turn.day,
          )
        );
      case 'alone':
        return (
          (!this.isNew(turn.day) && turn.until !== null) ||
          this.has(`alone ${turn.person} ${turn.day}`)
        );
      case 'couple':
        return (
          !this.isNew(turn.day) ||
          this.person(turn.person).partner !== turn.whom ||
          this.has(`couple ${Math.min(turn.person, turn.whom)} ${Math.max(turn.person, turn.whom)}`)
        );
      case 'parent':
        return (
          !this.isNew(turn.day) ||
          this.has(`child ${turn.whom}`) ||
          this.person(turn.whom).end !== null
        );
      case 'ill':
        return !this.isNew(turn.day) || this.has(`ill ${turn.event}`);
      case 'gives-bed':
        return this.has(`bed ${turn.event} ${turn.person}`) || !this.isNew(turn.day);
      case 'builds':
        return !this.isNew(turn.day) || this.has(`builds ${turn.person}`);
      case 'mends':
        return !this.isNew(turn.day) || this.has(`mends ${turn.event}`);
      case 'stays':
        return this.has(`stays ${turn.event}`);
      case 'sees-off':
        return this.has(`left ${turn.whom}`);
      case 'rule':
        return this.has(`rule ${turn.event}`);
      default:
        return true;
    }
  }

  /** Who died or left since somebody was here. */
  private tellGone(): void {
    const { from } = this;
    if (from === null) return;
    for (const place of this.places) {
      const person = this.person(place.person);
      const { end } = person;
      if (place.since > from || (place.until !== null && place.until <= from)) continue;
      if (!end || end.day <= from) continue;
      const who = this.known(person.id);
      this.say(
        end.kind === 'left'
          ? `${who} went home by ship ${this.ago(end.day)}.`
          : `${who} died ${howTheyDied(person)} ${this.ago(end.day)}. ${capital(she(person))} was ${Math.floor((end.day - person.bornDay) / DAYS_PER_YEAR)}.`,
      );
    }
  }

  tellAll(): ThreeNews {
    const order = [...this.three];
    this.tellGone();
    const ranked = order
      .map(({ person }) => ({ person, ...this.bestOf(person) }))
      .sort((a, b) => b.worth - a.worth);
    const [lead] = ranked;
    if (!lead) return { people: [], paragraphs: [] };
    if (lead.turn) this.tellTurn(lead.turn);
    else this.tellQuiet(lead.person);
    this.tellPlace(lead.person);
    const bed = this.turns.findLast(
      (turn) => turn.kind === 'gives-bed' && turn.person === lead.person && !this.isTold(turn),
    );
    if (bed && this.words < ENOUGH_WORDS - 20) this.tellTurn(bed);
    const rest = ranked.slice(1).map(({ person }) => person);
    // Whoever has just been named goes on with the story.
    rest.sort((a, b) => Number(this.named.has(b)) - Number(this.named.has(a)));
    // What is still open comes last, because it goes on.
    rest.sort((a, b) => Number(this.isOpen(a)) - Number(this.isOpen(b)));
    this.paragraphs.push([]);
    for (const person of rest) {
      for (const before of [lead.person, ...rest])
        if (before !== person && this.named.has(person) && this.named.has(before))
          this.tellBetween(before, person);
      const { turn } = this.bestOf(person);
      const isNew = !this.named.has(person);
      const hasRoom = this.words < ENOUGH_WORDS - 20;
      if (turn && this.isWorthTelling(turn) && (isNew || hasRoom)) this.tellTurn(turn);
      else if (isNew || hasRoom) this.tellQuiet(person);
      if (this.from === null && this.words < ENOUGH_WORDS - 35) this.tellQuiet(person);
    }
    if (this.words < ENOUGH_WORDS - 10) this.tellVote();
    return {
      people: order.map(({ person }) => person),
      paragraphs: this.paragraphs.filter((one) => one.length > 0).map((one) => cut(one.join(' '))),
    };
  }
}

/** Cuts a text into words and names that lead to somebody. */
function cut(text: string): Part[] {
  return text
    .split(OPEN)
    .flatMap((piece, i): Part[] => {
      if (i === 0) return [piece];
      const [id = '', rest = ''] = piece.split(MIDDLE);
      const [name = '', after = ''] = rest.split(CLOSE);
      return [{ person: Number(id), name }, after];
    })
    .filter((part) => part !== '');
}

/** The news of three people since a day, or from the beginning for whoever has never been there. */
export function newsOfThree(state: ColonyState, from: number | null): ThreeNews {
  return new Storyteller(state, from).tellAll();
}

/** The same as plain text, one line for each paragraph. */
export const plainWords = ({ paragraphs }: ThreeNews): string[] =>
  paragraphs.map((parts) =>
    parts.map((part) => (typeof part === 'string' ? part : part.name)).join(''),
  );
