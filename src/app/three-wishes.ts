/**
 * Sentences about what one person asked another for, why, and what has come of it since. They tell
 * it in full the first time, by its answer once there is one, and in one breath while it waits.
 */

import { ageYears, currentHome, standing } from '../core/colony/colony.ts';
import { HOUSE_CAPACITY, STRUCTURE_TYPES } from '../core/colony/content.ts';
import { inWords } from '../core/colony/polar-night.ts';
import { tiesOf, wordFor } from '../core/colony/ties.ts';
import type { Dispute, Turn, TurnKind } from '../core/colony/turns.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import {
  ago,
  askedFor,
  becauseOf,
  capital,
  countInWords,
  fearsOf,
  groundsOf,
  hadThen,
  her,
  homeOf,
  howTheyDied,
  isForHouseFirst,
  kinWord,
  later,
  lengthOf,
  refusalOf,
  repairedBy,
  she,
  sleeperIn,
  standingOf,
  stillMissing,
  wantsAnother,
  wishOf,
} from './three-phrases.ts';
import { Voice } from './three-voice.ts';
import { Memory, type Loss } from './three-memory.ts';

/** How much something in somebody's life is worth telling first. */
export const WEIGHT: Record<TurnKind, number> = {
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

export const pair = (a: number, b: number): string => `${Math.min(a, b)} ${Math.max(a, b)}`;

/** So many words can be read in the time that somebody has who has only just come back. */
export const ENOUGH_WORDS = 70;

/** Tells of wishes, and knows who has been named and what has been told. */
export class Wishes extends Memory {
  protected readonly voice: Voice;
  /** What is being told now, so that no reminder says the same. */
  protected current: Turn | null = null;
  /** Whether it has been said already that something is still missing. Once is enough. */
  protected hasLack = false;
  /** Somebody close to one of the three, while their news stands for that of the other. */
  protected through: { person: number; of: number; word: string } | null = null;

  constructor(state: ColonyState, from: number | null) {
    super(state, from);
    this.voice = new Voice(state, new Set([...this.three, ...this.faded]));
    this.voice.familiar = new Set(this.places.map(({ person }) => person));
    this.voice.whoIs = (id) => this.whoIs(id);
  }

  protected ago(day: number): string {
    return ago(this.today - day);
  }

  /** One of several ways to say the same. It stays the same for one thing on one day. */
  protected one(seed: number, ...ways: readonly string[]): string {
    const turn = Math.imul(seed * 7 + Math.floor(this.today / 90) + 1, 2654435761) >>> 16;
    return ways[turn % ways.length]!;
  }

  protected say(...sentences: readonly (string | null | false)[]): void {
    this.voice.say(...sentences);
  }

  protected whoIs(id: number): string | null {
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
    // Whoever is new is somebody's friend, and whoever was met before has a past.
    return this.isMet(id) ? this.reminder(id) : this.friendOf(id);
  }

  private isMet(id: number): boolean {
    const { from } = this;
    return from !== null && this.places.some(({ person, since }) => person === id && since <= from);
  }

  /** What somebody of whom one hears for the first time was to the one before them, or null. */
  protected newBondOf(id: number): string | null {
    const place = this.places.find(({ person, until }) => person === id && until === null);
    if (!place?.bond || this.from === null || place.since <= this.from) return null;
    const other = this.person(place.bond.to);
    if (!this.voice.named.has(other.id)) return null;
    const word = wordFor(other, this.person(id));
    if (place.bond.kind === 'friend') {
      // Whoever was a friend at that time may be none today.
      const on = other.end ? other.end.day - 1 : this.today;
      const isStill = tiesOf(this.state, id, on).some(
        (tie) => tie.person === other.id && tie.speaking,
      );
      return isStill ? `a friend of ${this.voice.short(other.id)}` : null;
    }
    return place.bond.kind === 'family' && word ? `${this.voice.short(other.id)}’s ${word}` : null;
  }

  protected friendOf(id: number): string | null {
    const friend = [...this.voice.named].find(
      (other) =>
        other !== id &&
        this.isOne(other) &&
        tiesOf(this.state, other).some(
          (tie) => tie.person === id && tie.relation === 'friend' && tie.speaking,
        ),
    );
    return friend === undefined ? null : `a friend of ${this.voice.short(friend)}`;
  }

  /** What somebody who was here before may remember of a person, where it is not told anyway. */
  protected reminder(id: number): string | null {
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
          if (isSame || isSmall || isOver || !this.isOpenWish(turn.dispute)) break;
          voice.tell(`wish ${turn.dispute.event}`);
          return `who once ${askedFor(turn.dispute)}`;
        }
        case 'loses': {
          const gone = this.person(turn.whom);
          if (turn.relation === 'friend' || dead === gone.id || wish?.why.includes(gone.name))
            break;
          voice.tell(`loss ${id} ${gone.id}`);
          const lost = this.turns.filter(
            (one) => one.kind === 'loses' && one.person === id && one.relation === 'child',
          ).length;
          if (turn.relation === 'child' && lost > 1)
            return `who has lost ${inWords(lost)} children`;
          return `who lost ${kinWord(this.person(id), gone)} ${this.ago(turn.day)}`;
        }
        default:
      }
    return null;
  }

  protected isTold(turn: Turn): boolean {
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

  protected tellWish(dispute: Dispute): void {
    if (!this.voice.tell(`wish ${dispute.event}`)) return;
    if (repairedBy(dispute)) this.voice.tell(`mends ${dispute.reason}`);
    const answer = this.answerTo(dispute);
    const isNews = this.isNew(dispute.day);
    if (this.hasMovedSince(dispute)) this.tellMove(dispute);
    else if (this.builtSince(dispute) !== null) this.tellBuilt(dispute);
    else if (!isNews && answer && this.isNew(answer.day)) this.tellAnswer(dispute, answer);
    else if (isNews) this.tellDispute(dispute, answer);
    else this.recallWish(dispute, answer);
  }

  /** Who decided against a wish. */
  protected refuser({ leader }: Dispute): string {
    const { voice } = this;
    if (leader === this.leader) return voice.known(leader);
    // Whoever had a place among the three is no stranger to somebody who was here before.
    const isMet = voice.named.has(leader) || this.places.some(({ person }) => person === leader);
    if (!isMet) return 'the leader of that time';
    const name = voice.explain(leader).name(leader);
    return voice.tell(`led then ${leader}`) ? `${name}, who led the council then,` : name;
  }

  /** The reason behind "asked for a clinic", or nothing where it has just been told. */
  protected reasonFor(dispute: Dispute): string {
    const { opponent } = dispute;
    const reason = this.state.log[dispute.reason ?? -1];
    const dead =
      reason?.kind === 'death'
        ? reason.people.find((id) => dispute.why.includes(this.person(id).name))
        : undefined;
    if (dead !== undefined && !this.voice.tell(`loss ${opponent} ${dead}`)) return '';
    if (reason?.kind === 'illness') this.voice.tell(`ill ${reason.id}`);
    const because = becauseOf(this.state, dispute, this.person(opponent));
    if (!because) return '';
    // One of the three stays recognizable also where they are only a reason.
    const meant = this.places.find(
      ({ person: id }) => id !== opponent && dispute.why.includes(this.person(id).name),
    )?.person;
    if (meant === undefined) return ` ${because}`;
    const word = `${her(this.person(opponent))} ${wordFor(this.person(opponent), this.person(meant))}`;
    if (!because.includes(word)) return ` ${because}`;
    const name = this.voice.explain(meant).name(meant);
    this.voice.tell(`couple ${pair(opponent, meant)}`);
    return ` ${because.replace(word, `${word} ${name}`)}`;
  }

  /** The whole story of a wish, the first time that somebody reads it. */
  protected tellDispute(dispute: Dispute, answer: Turn | null): void {
    const { voice } = this;
    // What was long ago says so, because the sentences around it are about now.
    const isOld = this.today - dispute.day > 2 * DAYS_PER_YEAR;
    const then = isOld ? `${this.ago(dispute.day)}, ` : '';
    const sayThen = (begin: string, rest: string): void =>
      this.say(`${then}${then && /^(?:She|He)$/.test(begin) ? begin.toLowerCase() : begin}${rest}`);
    const broken = repairedBy(dispute);
    const isHouse = isForHouseFirst(dispute);
    const isOverDead = voice.has(`over ${dispute.opponent} ${dispute.reason}`);
    if (isHouse) {
      const sleeper = sleeperIn(dispute);
      const opponent = this.person(dispute.opponent);
      const its = sleeper ? `the house in which ${sleeper} slept` : `${her(opponent)} house`;
      voice.pause();
      sayThen(
        then ? 'when' : 'When',
        ` ${its} broke down, ${voice.known(opponent.id)} asked for it to be repaired first.`,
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
        sayThen(
          then ? 'the town' : 'The town',
          ` had only one ${only}, and ${voice.known(dispute.opponent)} had to repair it.`,
        );
        this.say(`Then ${she(this.person(dispute.opponent))} asked for ${wish}.`);
      } else
        sayThen(
          voice.begin(dispute.opponent),
          ` had to repair ${broken}, and then asked for ${wish}.`,
        );
    } else {
      const begin = voice.begin(dispute.opponent);
      const reason = this.reasonFor(dispute);
      if (isOverDead) this.say(`${begin} then ${askedFor(dispute)}${reason}.`);
      else sayThen(begin, ` ${askedFor(dispute)}${reason}.`);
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
  protected withoutLabel(dispute: Dispute): string {
    const label = dispute.kind ? STRUCTURE_TYPES[dispute.kind].label.toLowerCase() : '';
    return wishOf(dispute).replace(` ${label}`, ' one').replace('one more one', 'one more');
  }

  protected tellRefusal(dispute: Dispute): void {
    const [leader, opponent] = [this.person(dispute.leader), this.person(dispute.opponent)];
    const word = this.kinOn(leader.id, opponent.id, dispute.day);
    const isKin = word !== '';
    const own = isKin ? `, although it was ${her(leader)} own ${word} who asked` : '';
    this.voice.tell(`refused by ${leader.id}`);
    const who = this.refuser(dispute);
    const hasRoom = this.voice.words < ENOUGH_WORDS - 15;
    const why = own || !hasRoom ? '' : groundsOf(this.state, dispute);
    this.say(`But ${who} ${refusalOf(dispute)}${own || why}.`);
    this.tellSameLoss(dispute);
  }

  /** Whoever refused had lost somebody on the same day, by the same blow. */
  protected tellSameLoss({ leader, reason }: Dispute): void {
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
    const askers = dispute ? kinWord(this.person(dispute.opponent), this.person(same.whom)) : word;
    if (!isSame)
      this.say(
        `${who} had lost ${word} ${cause === 'accident' ? 'in the same accident' : 'on the same day'}.`,
      );
    else if (word !== 'a friend')
      this.say(`It was ${who}’s own ${word.replace(/^(?:her|his) /, '')} who had died.`);
    else
      this.say(
        askers === word
          ? `${who} had lost the same friend.`
          : `${who} had been a friend of the dead.`,
      );
  }

  /** What somebody had feared has come, and people remembered what had been said. */
  protected tellBlow(dispute: Dispute, answer: Turn): void {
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
    const isTold = event?.people.some((id) => voice.has(`gone ${id}`)) ?? false;
    const start = isTold
      ? 'After that death'
      : `${when}${/ died$/.test(when) ? how : ''}, ${this.ago(answer.day)}`;
    if (this.isNew(dispute.day)) {
      this.say(`${start}, people remembered that ${voice.name(opponent)} had asked.`);
    } else {
      voice.pause();
      const name = voice.known(opponent);
      const reason = this.reasonFor(dispute);
      voice.tell(`refused by ${leader}`);
      this.say(
        `${start}, people remembered that ${name} had ${askedFor(dispute)}${reason}, and that ${this.refuser(dispute)} had refused.`,
      );
    }
    this.tellToday(dispute);
  }

  /** A wish that somebody has read of before, and what has come of it since. */
  protected tellAnswer(dispute: Dispute, answer: Turn): void {
    if (answer.kind === 'was-right') {
      this.tellBlow(dispute, answer);
      return;
    }
    const { voice } = this;
    const person = this.person(dispute.opponent);
    const after = lengthOf(answer.day - dispute.day);
    const bed = this.bedOf(answer.event!);
    if (bed) {
      const begin = voice.begin(person.id);
      const who = bed.who.replace(/^(?:her|his) (\w+) \S+$/, `${her(person)} $1`);
      this.say(
        `${begin} ${askedFor(dispute)}${this.reasonFor(dispute)}, and ${this.refuser(dispute)} refused. ${capital(after)} later, ${who} moved into ${bed.house}.`,
      );
      return;
    }
    if (isForHouseFirst(dispute)) {
      const begin = voice.begin(person.id);
      this.say(
        `${begin} once asked for a house to be repaired before all else, and ${this.refuser(dispute)} refused. It is whole again.`,
      );
      return;
    }
    const isLong = this.today - answer.day > 120;
    const when = isLong ? this.ago(answer.day) : null;
    if (dispute.asked === 'one more') {
      // A second plant is that of the town, and not of whoever asked for it.
      const wish = this.whatCame(dispute);
      voice.pause();
      this.say(when ? `${when}, the town got ${wish}.` : `The town has ${wish} now.`);
      const name = voice.known(person.id);
      const reason = this.reasonFor(dispute);
      this.say(`${name} had asked for one${reason}, and ${this.refuser(dispute)} had refused.`);
      return;
    }
    const begin = voice.begin(person.id);
    const wish = wishOf(dispute).replace(/^an? /, `${her(person)} `);
    const reason = this.reasonFor(dispute);
    this.say(
      when ? `${begin} got ${wish} ${when}.` : `${begin} has ${wish} now.`,
      `${capital(she(person))} had asked for it${reason}, and ${this.refuser(dispute)} had refused.`,
    );
  }

  /** "a second clinic", or "another clinic" where the town has another number of them today. */
  protected whatCame(dispute: Dispute): string {
    const { kind } = dispute;
    const had = hadThen(dispute);
    if (!kind || had === null || standing(this.state, kind).length === had + 1)
      return wishOf(dispute);
    return `another ${STRUCTURE_TYPES[kind].label.toLowerCase()}`;
  }

  /** What somebody asked for stands there now, although nobody says that it was for them. */
  protected tellBuilt(dispute: Dispute): void {
    const { voice } = this;
    voice.pause();
    const wish = this.whatCame(dispute);
    const name = voice.known(dispute.opponent);
    const reason = this.reasonFor(dispute);
    this.say(
      this.one(dispute.event, `The town has ${wish} now.`, `The town has built ${wish}.`),
      `${name} asked for one ${this.ago(dispute.day)}${reason && ','}${reason}, and ${this.refuser(dispute)} refused.`,
    );
  }

  /** The same wish at a later visit, in one breath. */
  protected recallWish(dispute: Dispute, answer: Turn | null): void {
    const { voice } = this;
    const { opponent } = dispute;
    const isOverDead = voice.has(`over ${opponent} ${dispute.reason}`);
    const lack = answer?.kind === 'gets' || this.hasLack ? null : stillMissing(this.state, dispute);
    voice.tell(`refused by ${dispute.leader}`);
    if (isOverDead && answer?.kind === 'gets') {
      const after = lengthOf(answer.day - dispute.day);
      this.say(`${voice.begin(opponent)} then ${askedFor(dispute)}, and it came ${after} later.`);
    } else if (isOverDead) {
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
        `${this.ago(dispute.day)}, ${name} ${askedFor(dispute)}${reason}, and ${this.refuser(dispute)} refused.`,
        lack && `${lack}.`,
      );
    }
    this.hasLack ||= lack !== null;
    this.tellReversal(dispute);
  }

  /** The refuser died of what somebody had feared, or whoever had asked came to lead, in vain. */
  protected tellReversal(dispute: Dispute): void {
    const { voice } = this;
    if (!this.isOpenWish(dispute) || this.sleepsAtHomeStill(dispute)) return;
    const { leader, opponent, day } = dispute;
    const { end } = this.person(leader);
    const isNamed = voice.named.has(leader) || voice.named.has(opponent);
    if (end?.cause && fearsOf(dispute).includes(end.cause) && end.day > day && isNamed) {
      const who = voice.named.has(leader) ? voice.name(leader) : 'Whoever had refused';
      this.say(`${who} later died ${howTheyDied(this.person(leader))}.`);
      return;
    }
    const rise = this.turns.find(
      (turn) => turn.kind === 'leads' && turn.person === opponent && turn.day > day,
    );
    const fall = this.turns.find(
      (turn) => turn.kind === 'unseated' && turn.person === opponent && turn.day > (rise?.day ?? 0),
    );
    const then = dispute.kind
      ? 'nobody built one then either'
      : 'there was no such rule then either';
    // Whoever leads today, or refused the same to others, is another story.
    const isPast =
      opponent !== this.leader &&
      this.disputes().every((one) => one.leader !== opponent || one.asked !== dispute.asked);
    if (rise && fall && isPast)
      this.say(
        `Later ${voice.middle(opponent)} led the council for ${lengthOf(fall.day - rise.day)}, and ${then}.`,
      );
  }

  /** Where somebody's wish stands today, for whom nothing else has happened. Returns whether it is said. */
  protected tellWhereItStands(id: number): boolean {
    const { state, voice } = this;
    const person = this.person(id);
    const own = this.disputes().filter(
      (one) => one.opponent === id && !isForHouseFirst(one) && !voice.has(`wish ${one.event}`),
    );
    for (const dispute of own.reverse()) {
      const { kind, day, why, event } = dispute;
      if (kind === 'house') {
        const home = state.structures[currentHome(person) ?? -1];
        const since = person.homes.at(-1)!.day;
        const isOwn = /^(?:She|He) (?:still sleeps in the ship|is \d+, and has slept)/.test(why);
        const moves = person.homes.filter((one) => one.day > day).length;
        const isPlain = isOwn && home?.kind === 'house' && since > day && moves === 1;
        if (!isPlain || this.livesWithParents(person)) continue;
        const others =
          state.people.filter((one) => !one.end && currentHome(one) === home.id).length - 1;
        voice.tell(`wish ${event}`);
        voice.pause();
        const name = voice.known(id);
        this.say(
          others >= HOUSE_CAPACITY
            ? `${name} wanted a house, and sleeps in ${homeOf(state, person)!} today with ${countInWords(others)} others.`
            : `${name} wanted a house, and has lived in ${homeOf(state, person)!} for ${lengthOf(this.today - since)}.`,
        );
        return true;
      }
      // Only the building of which the log says that it is the one.
      const answer = this.answerTo(dispute);
      const cause = answer?.kind === 'gets' ? state.log[answer.event!]!.causes[0] : undefined;
      const done = cause && 'event' in cause ? state.log[cause.event] : undefined;
      const built = state.structures[done?.kind === 'built' ? (done.structures[0] ?? -1) : -1];
      if (!kind || built?.kind !== kind || built.status === 'ruined') continue;
      voice.tell(`wish ${event}`);
      voice.pause();
      const wish = wishOf(dispute).replace(/^(?:an?|one more) /, '');
      const thing = `The ${wish} that ${voice.explain(id).name(id)} asked for`;
      this.say(
        built.status === 'broken'
          ? `${thing} stands still today, because it broke down.`
          : `${thing} has stood for ${lengthOf(this.today - built.builtDay)}.`,
      );
      return true;
    }
    return false;
  }

  /** Whom the leader has refused something since, as their story and not as one of a list. */
  protected tellOtherWish(dispute: Dispute): void {
    const { voice } = this;
    if (!voice.tell(`wish ${dispute.event}`)) return;
    if (repairedBy(dispute)) voice.tell(`mends ${dispute.reason}`);
    const [leader, opponent] = [this.person(dispute.leader), this.person(dispute.opponent)];
    const word = this.kinOn(leader.id, opponent.id, dispute.day);
    const isKin = word !== '';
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
    this.say(`${then}, ${name} ${askedFor(dispute)}${reason}, and ${who} ${refusalOf(dispute)}.`);
    this.tellSameLoss(dispute);
  }

  /** Who has found a bed, and where, or null where the log tells of something else. */
  protected bedOf(event: number): { who: string; house: string } | null {
    const bed = / Now (.+?) moves into (.+)\.$/.exec(this.state.log[event]!.text);
    if (!bed) return null;
    return { who: bed[1]!.replace(/^((?:her|his) \w+ \S+) .+$/, '$1'), house: bed[2]! };
  }

  /** How things stand today with a wish. */
  protected tellToday(dispute: Dispute): void {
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
      this.say(
        dispute.kind
          ? `Since then, the town has built ${wishOf(dispute)}.`
          : 'The town has that rule now.',
      );
  }

  protected tellMove(dispute: Dispute): void {
    const { voice } = this;
    const person = this.person(dispute.opponent);
    const begin = voice.begin(person.id);
    const isShip = dispute.why.includes(' in the ship');
    const place = isShip ? 'the ship' : 'the house in which the family has lived since the landing';
    this.say(
      `${begin} asked for a house ${this.ago(dispute.day)}, and ${this.refuser(dispute)} ${refusalOf(dispute)}${groundsOf(this.state, dispute)}.`,
      `Now ${voice.name(person.id)} has left ${place}${this.withWhom(person)}.`,
    );
    this.tellCrowd(person.id, false);
  }

  /** ", and lives in House 6 with her partner and her son". */
  protected withWhom(person: Person): string {
    const house = homeOf(this.state, person);
    if (!house) return '';
    const family = this.familyAt(person);
    return `, and lives in ${house}${family && ` with ${family}`}`;
  }

  /** Partner and children under the same roof, those left out who have been named. */
  protected familyAt(person: Person): string {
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
  protected tellCrowd(id: number, isAlways: boolean): boolean {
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
    const others = countInWords(count - 1);
    const beds = inWords(HOUSE_CAPACITY);
    if ((home.id + id) % 2 === 1) {
      this.say(
        `${voice.explain(id).name(id)} shares ${name} with ${others} others. It was built for ${beds}.`,
      );
      return true;
    }
    this.say(
      `${name} was built for ${inWords(HOUSE_CAPACITY)}, and ${countInWords(count)} people sleep there now, ${voice.explain(id).name(id)} among them.`,
    );
    return true;
  }
}
