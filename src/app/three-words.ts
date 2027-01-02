/**
 * What became of three people whom one meets again, as a small story in two paragraphs.
 *
 * It begins with what has changed the most since the last visit, and joins it with what led there:
 * who had asked whom for what, and what was said to them. Then it goes on to the others, and ends on
 * what is still open. Every sentence is read from the record. Where nothing has happened to somebody,
 * little is said of them.
 */

import { listOf } from '../core/colony/colony.ts';
import { FIRST_VOTE_DAY } from '../core/colony/seat.ts';
import type { Turn, TurnKind } from '../core/colony/turns.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../core/colony/types.ts';
import { lastStepDay } from '../core/shared.ts';
import { her, howTheyDied, lengthOf, repairedBy, wishOf } from './three-phrases.ts';
import type { Part } from './three-voice.ts';
import { Lives } from './three-lives.ts';
import { ENOUGH_WORDS } from './three-wishes.ts';

export type { Part } from './three-voice.ts';

export interface ThreeNews {
  /** The three people of today, in the order in which one came to know them. */
  readonly people: readonly number[];
  /** The day that it tells of: today. */
  readonly day: number;
  readonly paragraphs: readonly (readonly Part[])[];
}

/** What makes somebody one whom a reader remembers. */
const A_STORY: ReadonlySet<TurnKind> = new Set<TurnKind>(['asks', 'loses', 'silent', 'unseated']);

class Storyteller extends Lives {
  /** Who of them died or left since somebody was here. */
  protected tellGone(): void {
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
  protected isOpen(id: number): boolean {
    const { turn } = this.bestOf(id);
    if (turn?.kind === 'ill') return true;
    return turn !== null && 'dispute' in turn && this.isOpenWish(turn.dispute);
  }

  /** Where little has happened, what there was before is worth a sentence more than that all is well. */
  protected remindOfOld(): void {
    const { from, voice } = this;
    if (from === null || voice.words > ENOUGH_WORDS / 2) return;
    const [best] = this.turns
      .filter((turn) => this.isOne(turn.person) && !this.isNews(turn) && !this.isTold(turn))
      .filter((turn) => turn.kind === 'asks' || turn.kind === 'silent' || turn.kind === 'loses')
      .filter((turn) => turn.kind !== 'loses' || turn.relation !== 'friend')
      .filter((turn) => turn.kind !== 'asks' || this.isStillOpen(turn.dispute))
      .filter((turn) => turn.kind !== 'silent' || this.areSilent(turn.person, turn.whom))
      .sort((a, b) => this.worthOf(b) - this.worthOf(a) || a.person - b.person);
    if (!best) return;
    voice.pause();
    this.tellTurn(best);
  }

  protected bestOf(id: number): { turn: Turn | null; worth: number } {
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
  protected isWorthTelling(turn: Turn): boolean {
    const isRecent = this.from === null || this.isNews(turn);
    switch (turn.kind) {
      case 'silent':
        return (isRecent && this.areBothHere(turn)) || this.areSilent(turn.person, turn.whom);
      case 'alone':
        return turn.until === null || isRecent;
      case 'asks':
        if (isRecent) return true;
        // Nobody talks for years of a machine that runs again.
        if (repairedBy(turn.dispute) && this.today - turn.day > DAYS_PER_YEAR) return false;
        return this.isOpenWish(turn.dispute);
      case 'refuses':
        // A list of all that somebody refused would tell of nobody.
        return (
          isRecent && this.isCloseWish(turn.dispute) && this.answerTo(turn.dispute)?.kind !== 'gets'
        );
      case 'sees-off':
        return isRecent && turn.relation !== 'friend';
      case 'couple':
        return (
          isRecent &&
          this.person(turn.person).partner === turn.whom &&
          !this.areSilent(turn.person, turn.whom)
        );
      case 'parent':
        return isRecent && !this.person(turn.whom).end && this.today - turn.day < 1000;
      default:
        return isRecent;
    }
  }

  protected tellVote(): void {
    const { voice, leader, daysToVote } = this;
    if (daysToVote === null || leader === null) return;
    const name = voice.explain(leader).name(leader);
    const before = this.wishBeforeVote;
    // Whoever has just read of it needs no reminder.
    const wish = before && !voice.has(`wish ${before.event}`) ? before : undefined;
    const what =
      wish && this.sleepsAtHomeStill(wish)
        ? `a house of ${her(this.person(wish.opponent))} own`
        : wish && wishOf(wish);
    const who = wish
      ? `, who refused ${voice.explain(wish.opponent).name(wish.opponent)} ${what},`
      : '';
    // Whoever was only asked to lead can be voted for, and whoever was elected cannot a second time.
    this.say(
      this.state.society.council.nextVoteDay <= FIRST_VOTE_DAY
        ? `In ${lengthOf(daysToVote)}, the town is due to vote on whether ${name}${who} goes on leading.`
        : `In ${lengthOf(daysToVote)}, somebody else is due to be elected in the place of ${name}.`,
    );
  }

  tellAll(): ThreeNews {
    const { voice } = this;
    this.tellGone();
    const ranked = this.three
      .map((person) => ({ person, ...this.bestOf(person) }))
      .sort((a, b) => b.worth - a.worth);
    const [lead] = ranked;
    if (!lead) return { people: [], day: this.today, paragraphs: voice.parts() };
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
      const isFull = voice.words > ENOUGH_WORDS - 10;
      if (turn?.kind === 'asks' && isNew && isFull) this.tellOtherWish(turn.dispute);
      else if (turn && (isNew || hasRoom)) this.tellTurn(turn);
      else if (!voice.named.has(person) || (hasRoom && this.from !== null)) this.tellQuiet(person);
      for (const before of this.three)
        if (before !== person && voice.named.has(before) && voice.named.has(person))
          this.tellBetween(before, person);
    }
    this.remindOfOld();
    const toCome = this.wishBeforeVote?.opponent;
    const quiet = this.quiet.filter((id) => !voice.named.has(id) && id !== toCome);
    voice.pause();
    if (quiet.length > 0) {
      const names = quiet.map((id) => voice.known(id));
      const are = names.length === 1 ? 'is' : 'are';
      this.say(`${listOf(names)} ${are} still there.`);
    }
    // Whoever had no story when somebody was here is not missed by them.
    const faded = this.faded.filter(
      (id) =>
        !voice.named.has(id) &&
        this.turns.some(
          (turn) => turn.person === id && A_STORY.has(turn.kind) && !this.isNew(turn.day),
        ),
    );
    const [met] = faded;
    if (met !== undefined && voice.words < ENOUGH_WORDS) this.tellWhereItStands(met);
    const isVote = toCome !== undefined || (this.isVoteNear && voice.words < ENOUGH_WORDS + 15);
    if (isVote) this.tellVote();
    else if (!this.hasLack)
      this.say(this.dangerToday?.replace(/^There (is|are) /, 'Today there $1 ') ?? null);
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
