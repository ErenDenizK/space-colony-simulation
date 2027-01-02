/**
 * Sentences about everything else that happens in a life: a loss, a silence, a seat won and lost, a
 * child, a bed given away, and the small things that hold two people together or keep them apart.
 */

import { currentHome, listOf } from '../core/colony/colony.ts';
import { STRUCTURE_TYPES } from '../core/colony/content.ts';
import { inWords } from '../core/colony/polar-night.ts';
import { quarrelOf, tiesOf, wordFor } from '../core/colony/ties.ts';
import type { Dispute, Turn, TurnKind } from '../core/colony/turns.ts';
import { DAYS_PER_YEAR, type Person } from '../core/colony/types.ts';
import {
  ago,
  askedFor,
  capital,
  fearsOf,
  first,
  her,
  homeOf,
  howTheyDied,
  kinWord,
  lengthOf,
  lostHow,
  placeOfDeath,
  promiseOf,
  refusalOf,
  repairedBy,
  she,
  standingOf,
  stillMissing,
  whom,
  wishOf,
} from './three-phrases.ts';
import type { Loss, Seat, Silence } from './three-memory.ts';
import { ENOUGH_WORDS, pair, WEIGHT, Wishes } from './three-wishes.ts';

/** Whoever had nobody for a shorter time than this had only just arrived. */
const LONELY_DAYS = 300;
const NEAR = { partner: 1, child: 1.1, parent: 0.7, sibling: 0.5, friend: 0.25 } as const;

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

/** Tells one turn of a life with all that belongs to it. */
export class Lives extends Wishes {
  /** Whom somebody has lost, and if they had once refused what might have helped, that as well. */
  protected tellLoss(turn: Loss): void {
    const { voice, turns } = this;
    const { person, day } = turn;
    const losses = turns.filter(
      (one): one is Loss =>
        one.kind === 'loses' &&
        one.person === person &&
        Math.abs(one.day - day) < 60 &&
        !voice.has(`loss ${person} ${one.whom}`) &&
        (one.relation !== 'friend' || one === turn),
    );
    if (losses.length === 0) return;
    const one = this.person(person);
    const gone = this.person(turn.whom);
    const refused = this.refusedBefore(turn);
    if (refused) {
      voice.tell(`wish ${refused.event}`);
      voice.tell(`refused by ${person}`);
      const isLeader = person === this.leader;
      const name = isLeader ? voice.known(person) : voice.explain(person).name(person);
      const who = voice.explain(refused.opponent).name(refused.opponent);
      this.say(`${ago(this.today - refused.day)}, ${name} refused ${who} ${wishOf(refused)}.`);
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
      if (isMet && losses.length === 1)
        words[0] +=
          words[0] === 'a friend' ? `, ${voice.name(turn.whom)},` : ` ${voice.name(turn.whom)}`;
      const count = new Map(words.map((word) => [word, words.filter((w) => w === word).length]));
      const kin = [...count].map(([word, many]) =>
        many === 1 ? word : `${word.replace(/^(?:her|his) /, `${inWords(many)} `)}s`,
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
    // Somebody who has lost more than these is not told of as if it were all.
    const lostInAll = turns.filter(
      (each) => each.kind === 'loses' && each.person === person && each.relation === 'child',
    ).length;
    const lostHere = losses.filter(({ relation }) => relation === 'child').length;
    if (lostHere > 0 && lostInAll > lostHere)
      this.say(`${voice.begin(person)} has lost ${inWords(lostInAll)} children in all.`);
    if (silence && this.areBothHere(silence)) this.tellSilence(silence);
    this.tellWishOver(turn.whom, person);
  }

  /** What somebody asked for because of a death that has just been told. */
  protected tellWishOver(dead: number, person: number): void {
    const wish = this.wishOver(dead, person);
    if (!wish || this.voice.words > ENOUGH_WORDS - 20) return;
    this.voice.tell(`over ${person} ${wish.reason}`);
    this.tellWish(wish);
  }

  protected areBothHere({ person, whom: other }: Silence): boolean {
    return this.person(person).end === null && this.person(other).end === null;
  }

  /** Two who do not speak to each other, and why. */
  protected tellSilence(turn: Silence): void {
    const { state, voice } = this;
    const [own, other] = turn.isOwn ? [turn.person, turn.whom] : [turn.whom, turn.person];
    if (!voice.tell(`silence ${pair(own, other)}`)) return;
    const [griever, blamed, dead] = [this.person(own), this.person(other), this.person(turn.over)];
    const { text } = state.log[turn.event!]!;
    const hasHeard = !voice.tell(`loss ${own} ${dead.id}`);
    const isOver = !this.areSilent(own, other);
    // Named only after the one who lost them, or the sentence would begin with the dead.
    const kin = (): string =>
      `${kinWord(griever, dead)}${this.isFamiliar(dead.id) ? ` ${voice.name(dead.id)}` : ''}`;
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
        ? `had looked after the walls when a house lost its air and ${kin()} died`
        : `${how} ${kin()} ${how === 'was beside' ? 'when' : 'before'} ${she(dead)} died`;
      this.say(
        `${begin} still does not speak to ${name}, who ${why}. That was ${this.ago(turn.day)}.`,
      );
      return;
    }
    if (!hasHeard)
      this.say(`${voice.begin(own)} lost ${kin()} ${this.ago(turn.day)}, ${lostHow(dead)}.`);
    // "Her partner" would be that of whoever the sentence begins with.
    const word = kinWord(griever, dead);
    const theirs = (): string =>
      word === 'a friend'
        ? `a friend of ${voice.name(own)}`
        : `${voice.name(own)}’s ${word.replace(/^(?:her|his) /, '')}`;
    const why =
      how === 'was beside'
        ? `was beside ${hasHeard ? theirs() : whom(dead)} that day`
        : how
          ? `had cared for ${hasHeard ? theirs() : whom(dead)}`
          : areWalls
            ? 'had looked after the walls'
            : 'led the council then';
    const begin = voice.explain(other).begin(other);
    const name = voice.name(own);
    const quarrel = state.ties.quarrels.find((one) => one.event === turn.event);
    const lasted = quarrel?.until != null ? lengthOf(quarrel.until - quarrel.since) : null;
    const isClear = griever.female !== blamed.female && dead.female !== blamed.female;
    const object = isClear ? whom(blamed) : voice.name(other);
    this.say(
      isOver
        ? `${begin} ${why}, and ${name} ${lasted ? `did not speak to ${object} for ${lasted}` : `stopped speaking to ${object}`}.`
        : `${begin} ${why}, and ${name} has not spoken to ${object} since.`,
    );
  }

  protected tellSeat(turn: Seat): void {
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
  protected tellChange(turn: Seat, winner: number, loser: number, isTaken: boolean): void {
    const { voice } = this;
    const before = this.disputes().findLast(
      ({ leader, opponent, day }) => leader === loser && opponent === winner && day < turn.day,
    );
    const then = capital(this.ago(turn.day));
    voice.explain(loser, winner);
    const word = this.kinOn(loser, winner, turn.day);
    const own = word ? `${her(this.person(loser))} own ${word} ` : '';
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
      const lack = this.isOpenWish(before) ? stillMissing(this.state, before) : null;
      if (winner === this.leader && lack) {
        this.say(`Now ${voice.middle(winner)} leads, and ${lack}.`);
        this.hasLack = true;
      } else if (winner === this.leader && standingOf(this.state, before) === 'there')
        this.say(
          before.kind && before.kind !== 'house'
            ? `The town has ${this.whatCame(before)} now.`
            : null,
        );
      this.tellEndOf(winner);
      return;
    }
    const begin = voice.begin(loser);
    this.say(
      `${begin} no longer leads the council.`,
      isTaken
        ? `${then}, most of the grown-ups wanted ${own}${voice.name(winner)} instead.`
        : `${then}, the town elected ${own}${voice.name(winner)}.`,
    );
    this.tellEndOf(winner);
  }

  /** Whoever was elected and does not live there any more. */
  protected tellEndOf(id: number): void {
    const { end } = this.person(id);
    if (!end) return;
    const { leader, voice } = this;
    const now =
      leader === null ? '' : `, and ${voice.explain(leader).name(leader)} leads the council now`;
    this.say(`${voice.name(id)} has ${end.kind === 'died' ? 'died' : 'gone home'} since${now}.`);
  }

  protected tellTurn(turn: Turn): void {
    const before = this.current;
    this.current = turn;
    this.tellOne(turn);
    this.current = before;
  }

  protected tellOne(turn: Turn): void {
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
          `${voice.begin(turn.person)} repaired ${label} ${broken.number} ${all}${all && ','} ${this.ago(turn.day)}.`,
        );
        return;
      }
      case 'builds': {
        voice.tell(`builds ${turn.person}`);
        const built = state.structures[turn.structure]!;
        const name = `${STRUCTURE_TYPES[built.kind].label} ${built.number}`;
        this.say(`${voice.begin(turn.person)} led the work on ${name}.`);
        return;
      }
      default:
    }
  }

  protected tellChild(person: Person, child: Person): void {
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
    const name = voice.isAmbiguous(first(child), child.id) ? child.name : first(child);
    const lost = person.children.some((id) => this.person(id).end?.kind === 'died');
    this.say(
      here.length === 1 && !lost
        ? `${both} ${has} a ${word} now, ${name}, who is ${old} old.`
        : `${both} ${has} another child, ${name}, who is ${old} old.`,
    );
    if (mate !== null) voice.pause();
  }

  /** What holds two of the three together or keeps them apart today, beside what was told. */
  protected tellBetween(a: number, b: number): void {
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
          ? `${whom(this.person(opponent))} wait for a house`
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
        `${both()} have a grand${child.female ? 'daughter' : 'son'} in common, ${voice.isAmbiguous(first(child), child.id) ? child.name : first(child)}.`,
      );
      return;
    }
    // A friendship that began after the refusal has not outlived it.
    const isFriend = tiesOf(state, a).some(
      (tie) => tie.person === b && tie.speaking && tie.since <= (between?.day ?? 0),
    );
    const isFresh = between !== undefined && this.isNew(between.day);
    const isTold = between !== undefined && voice.has(`wish ${between.event}`);
    if (isFriend && isFresh && isTold && voice.tell(`friends ${pair(a, b)}`))
      this.say(`${both()} are friends all the same.`);
  }

  /** Somebody lives where a person of theirs has died. */
  protected tellPlace(id: number): void {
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
  protected tellArrival(id: number): void {
    const { voice } = this;
    const person = this.person(id);
    if (!this.isFounder(id) || !voice.tell(`arrival ${id}`)) return;
    const bond = person.partners.find(({ from, id: mate }) => from <= 0 && this.isFounder(mate));
    const children = person.children.filter((one) => this.isFounder(one));
    const parents = (person.parents ?? []).filter((one) => this.isFounder(one));
    const isAlone = !bond && children.length === 0 && parents.length === 0;
    // One who came alone is a story, and three are a list.
    if (isAlone && !voice.tell('landed alone')) return;
    // The sentence itself says who came with them, and who was asked to lead.
    if (!isAlone || id === this.leader) voice.explain(id);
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
        ? ` ${capital(she(person))} has found somebody since: ${voice.explain(mate).name(mate)}.`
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
    if (asked && isAlone && id % 2 === 1) {
      voice.pause();
      this.say(
        `Nobody came with ${begin}. Yet soon after the landing, the others asked ${whom(person)} to lead the council.${end}`,
      );
      return;
    }
    this.say(
      `${begin} landed ${isAlone ? 'alone' : `with ${listOf(family)}`}${asked ? `, and soon the others asked ${whom(person)} to lead the council` : ''}.${end}`,
    );
  }

  /**
   * What has happened to somebody close to one of the three, where nothing has happened to them.
   * Returns whether there was anything.
   */
  protected tellThrough(of: number): boolean {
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
  protected tellQuiet(id: number): void {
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
    if (this.tellWhereItStands(id)) return;
    if (!voice.named.has(id) && this.tellThrough(id)) return;
    if (this.tellCrowd(id, false)) return;
    const move = person.homes.at(-1);
    if (this.from !== null && move && move.house !== null && move.day > this.from) {
      const family = this.familyAt(person);
      this.say(
        `${voice.begin(id)} has moved to ${homeOf(state, person)!}${family && ` with ${family}`}.`,
      );
      return;
    }
    // Nothing has happened to them that the record knows of.
    if (!voice.named.has(id)) this.quiet.push(id);
  }

  /** What somebody had refused others before it was missing for one of their own, or undefined. */
  protected refusedBefore({ person, whom: dead, relation, day }: Loss): Dispute | undefined {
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
  /** Those of whom there is nothing new, for one short sentence. */
  protected readonly quiet: number[] = [];

  protected worthOf(turn: Turn): number {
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
}
