/**
 * Decides which lives are worth living to find out what ended a colony.
 *
 * It knows the log and every life that has been lived, and lives none itself. `wanted()` names the
 * next few errands, somebody runs them on as many cores as there are (`second-lives.ts`), and `learn()`
 * takes the lives. Nothing is decided in the middle of a group. So the answer does not depend on
 * the number of cores or on which life was ready first, and a link says the same everywhere.
 */

import {
  costOf,
  DECIDES,
  ENOUGH,
  fallOf,
  GLANCE,
  isSettled,
  judge,
  LONGER_DAYS,
  LOOKS,
  LOST,
  pairsOf,
  SAFE,
  shareOf,
  SURE,
  Z_WHILE_LOOKING,
  type Chance,
  type Findings,
  type Pairs,
  type TriedCause,
  type Verdict,
} from './causes.ts';
import { LANDINGS, type Errand, type Life, type Past } from './second-lives.ts';
import { isYours } from './events.ts';
import { writeReport } from './report.ts';
import { VOTES_TO_LEAVE } from './systems/society.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyEvent,
  type EventKind,
} from './types.ts';
import { undoingOf, type Undoing } from './undo.ts';

/** A moment from which the town lives on again and again, in one of its pasts. */
class Moment {
  /** By luck. The first luck is 1 and stands at 0. */
  private readonly lived: (Life | undefined)[] = [];
  readonly from: Omit<Errand, 'luck'>;

  constructor(from: Omit<Errand, 'luck'>) {
    this.from = from;
  }

  learn(luck: number, life: Life): void {
    this.lived[luck - 1] = life;
  }

  /** All lives up to the first one that is still missing. */
  get lives(): readonly Life[] {
    const missing = this.lived.findIndex((life) => !life);
    return (missing < 0 ? this.lived : this.lived.slice(0, missing)) as Life[];
  }

  /** What is missing to know so many lives. */
  upTo(count: number): Errand[] {
    return Array.from({ length: count }, (_, i) => i)
      .filter((i) => !this.lived[i])
      .map((i) => ({ ...this.from, luck: i + 1 }));
  }
}

/** Two pasts that differ in one thing. */
interface Trial {
  was: Moment;
  now: Moment;
}

const read = ({ was, now }: Trial): Pairs => pairsOf(was.lives, now.lives);

/** Lives from each moment while the search looks where the chance falls. */
const FEW = 6;
/** Moments at which the chance is known in the end, at most. */
const MOMENTS = 14;
/** A fall of the chance that is worth a closer look. */
const FALL = 0.25;
/** The search stops looking closer once a fall is known to this many days. */
const CLOSE_DAYS = 120;
/** Events that are tried without anybody asking for them, at most. */
const TRIALS = 14;
/**
 * Events that are tried however long a life takes. The first one is often the vote at the end, and
 * whoever stops there says nothing of the storm that led to it.
 */
const LEAST_TRIALS = 4;
/** What promises more than this is tried at once. */
const LIKELY = 0.4;
/** What promises less than this is never tried unless somebody asks. */
export const SUSPECT = 0.2;

/**
 * How often such a thing decided an end, roughly. From 119 trials on the ends of 57 towns, and from
 * `node tools/causes.ts kinds` (decision 0085). Whatever is not listed hardly ever did.
 */
const OFTEN: Partial<Record<EventKind, number>> = {
  'support-changed': 0.35,
  decision: 0.35,
  departure: 0.15,
  'worn-out': 0.15,
  storm: 0.1,
  quake: 0.1,
};

/** What a visitor does is seldom small, and it is what they want to know about first. */
const OFTEN_YOURS = 0.4;

/** How much an event promises to have decided an end, as long as nobody has lived anything again. */
export function promiseOf({ kind, weight, causes }: ColonyEvent): number {
  return (isYours({ causes }) ? OFTEN_YOURS : (OFTEN[kind] ?? 0)) + 0.05 * weight;
}

/** What the search does just now. */
export type Phase =
  /** The same town lands again. */
  | { kind: 'landing' }
  /** It lands with something else. */
  | { kind: 'other landings' }
  /** It starts from a later day of its past. */
  | { kind: 'years'; from: number }
  /** One event is taken out. */
  | { kind: 'event'; undoing: Undoing };

export interface Aims {
  /** Until when a town has to live on from a day. Without it, `LONGER_DAYS` after its real end. */
  goalOf?: (day: number) => number;
  /** The most pairs that one question may cost. */
  most?: number;
  /** After so many lives, the open search tries nothing new, unless it has tried hardly anything. */
  patience?: number;
}

export class Inquiry {
  phase: Phase = { kind: 'landing' };
  private readonly town: ColonyContext;
  private readonly goalOf: (day: number) => number;
  private readonly most: number;
  private readonly patience: number;
  private lived = 0;
  private readonly moments = new Map<string, Moment>();
  private readonly trials = new Map<number, Trial & { undoing: Undoing }>();
  private readonly landings: (Trial & { label: string; change: object })[] = [];
  /** Everything that could have decided it, and that nobody has tried yet. */
  private readonly untried = new Map<number, Undoing>();
  private readonly trail: ReadonlySet<number>;

  /** `town` is the colony on the day of its end. */
  constructor(town: ColonyContext, { goalOf, most = ENOUGH, patience = Infinity }: Aims = {}) {
    this.town = town;
    this.most = most;
    this.patience = patience;
    const { state } = town;
    const end = state.outcome && state.outcome.kind !== 'alive' ? state.outcome.day : undefined;
    if (end === undefined && !goalOf) throw new Error('This colony has not ended.');
    this.goalOf = goalOf ?? (() => end! + LONGER_DAYS);
    this.trail = new Set(end ? writeReport(town).chain.flatMap(({ event }) => event ?? []) : []);
    for (const event of state.log) {
      if (event.weight === 0 && !this.trail.has(event.id)) continue;
      const undoing = undoingOf(state, event);
      if (undoing) this.untried.set(undoing.event, undoing);
    }
  }

  // -------------------------------------------------------------------------
  // Which lives to live

  private momentAt(day: number, without: number | null = null, landing: number | null = null) {
    const key = `${day} ${without} ${landing}`;
    let moment = this.moments.get(key);
    if (!moment) {
      moment = new Moment({ day, goal: this.goalOf(day), without, landing });
      this.moments.set(key, moment);
    }
    return moment;
  }

  /** Takes a life that somebody has lived for an errand. */
  learn({ luck, day, without, landing }: Errand, life: Life): void {
    this.momentAt(day, without, landing).learn(luck, life);
    this.lived += 1;
  }

  private trialOf(undoing: Undoing): Trial {
    const { event, until } = undoing;
    let trial = this.trials.get(event);
    if (!trial) {
      trial = { undoing, was: this.momentAt(until), now: this.momentAt(until, event) };
      this.trials.set(event, trial);
      this.untried.delete(event);
    }
    return trial;
  }

  /** The lives on both sides of a trial up to the next look at it, or up to a certain one. */
  private further(trial: Trial, look = LOOKS.find((one) => one > read(trial).of)): Errand[] {
    if (look === undefined || look > this.most) return [];
    return [...trial.was.upTo(look), ...trial.now.upTo(look)];
  }

  /** Whether somebody broke off before the next look. Nobody may read or judge such a number. */
  private isBetweenLooks(trial: Trial): boolean {
    const { of } = read(trial);
    return of > 0 && !LOOKS.some((look) => look === of);
  }

  /** What to live to learn more about one event. Empty when enough is known, or nobody can. */
  wantedFor(event: ColonyEvent): Errand[] {
    const undoing = undoingOf(this.town.state, event);
    if (!undoing) return [];
    const trial = this.trialOf(undoing);
    if (read(trial).of < SURE) return this.further(trial, SURE);
    return isSettled(read(trial)) && !this.isBetweenLooks(trial) ? [] : this.further(trial);
  }

  /** What to live next to learn what decided the end. Empty when the search is over. */
  wanted(): Errand[] {
    const landing = this.momentAt(0);
    this.phase = { kind: 'landing' };
    const first = landing.upTo(SURE);
    if (first.length > 0) return first;
    // Where hardly any such town lasts, nothing that came later decided it.
    if (shareOf(landing.lives) <= LOST) return this.tryLandings();

    const { day } = this.town.state.clock;
    for (const share of [1 / 4, 1 / 2, 3 / 4])
      this.momentAt(Math.floor((day * share) / STEP_DAYS) * STEP_DAYS);
    // One day after another, so that whoever watches can see from which one they start.
    const next = (moment: Moment): Errand[] => {
      this.phase = { kind: 'years', from: moment.from.day };
      return moment.upTo(FEW);
    };
    const begun = this.past().find((moment) => moment.upTo(FEW).length > 0);
    if (begun) return next(begun);
    const between = this.steepest();
    if (between !== null && this.past().length < MOMENTS) return next(this.momentAt(between));

    return (
      this.tryEvents() ?? [
        ...this.lookAtFall(),
        ...(shareOf(landing.lives) < DECIDES ? this.tryLandings() : []),
      ]
    );
  }

  private tryEvents(): Errand[] | null {
    const about = (trial: Trial & { undoing: Undoing }, errands: Errand[]): Errand[] | null => {
      if (errands.length === 0) return null;
      this.phase = { kind: 'event', undoing: trial.undoing };
      return errands;
    };
    const tryBest = (least: number): Errand[] | null => {
      const best = this.likeliest(least);
      if (!best || this.trials.size >= TRIALS) return null;
      return about({ ...this.trialOf(best), undoing: best }, this.further(this.trialOf(best)));
    };
    // Whatever shows no difference in a few pairs waits.
    for (const trial of this.trials.values())
      if (read(trial).of < GLANCE || this.isBetweenLooks(trial) || this.isWorthMore(trial)) {
        const errands = about(trial, this.further(trial));
        if (errands) return errands;
      }
    if (this.lived >= this.patience && this.trials.size >= LEAST_TRIALS) return null;
    const likely = tryBest(LIKELY) ?? tryBest(SUSPECT);
    if (likely) return likely;
    for (const trial of this.trials.values())
      if (this.couldDecide(trial)) {
        const errands = about(trial, this.further(trial));
        if (errands) return errands;
      }
    return null;
  }

  /** Lives of towns that land with something else. */
  private tryLandings(): Errand[] {
    this.phase = { kind: 'other landings' };
    const { colony } = this.town.experiment;
    if (this.landings.length === 0)
      LANDINGS.forEach(({ label, change }, i) => {
        const changed = change(colony);
        const [was, now] = [this.momentAt(0), this.momentAt(0, null, i)];
        if (changed) this.landings.push({ label, change: changed, was, now });
      });
    const first = this.landings.flatMap((trial) =>
      read(trial).of < GLANCE ? this.further(trial, GLANCE) : [],
    );
    if (first.length > 0) return first;
    return this.landings.flatMap((trial) =>
      this.isBetweenLooks(trial) || this.isWorthMore(trial) ? this.further(trial) : [],
    );
  }

  /** Every number that somebody may read rests on enough lives. */
  private lookAtFall(): Errand[] {
    const fall = fallOf(this.chances());
    if (!fall) return [];
    const errands = [fall.from, fall.to].flatMap(({ day }) => this.momentAt(day).upTo(SURE));
    if (errands[0]) this.phase = { kind: 'years', from: errands[0].day };
    return errands;
  }

  /** The moments of the past as it was, the first one first. */
  private past(): Moment[] {
    return [...this.moments.values()]
      .filter(({ from }) => from.without === null && from.landing === null)
      .sort((a, b) => a.from.day - b.from.day);
  }

  /** The day in the middle of where the chance falls the most, or null if no fall is left. */
  private steepest(): number | null {
    const known = this.chances();
    let [steepest, middle]: [number, number | null] = [FALL - 1e-9, null];
    known.slice(1).forEach((after, i) => {
      const before = known[i]!;
      const fall = shareOf(before.lives) - shareOf(after.lives);
      if (after.day - before.day <= CLOSE_DAYS || fall <= steepest) return;
      steepest = fall;
      middle = Math.floor((before.day + after.day) / 2 / STEP_DAYS) * STEP_DAYS;
    });
    return middle;
  }

  private isWorthMore(trial: Trial): boolean {
    const pairs = read(trial);
    const isOpen = judge(pairs) === 'open' || pairs.of < SURE;
    return isOpen && pairs.saved - pairs.spoiled >= 0.15 * pairs.of;
  }

  private couldDecide(trial: Trial): boolean {
    const pairs = read(trial);
    return judge(pairs) === 'open' && costOf(pairs, Z_WHILE_LOOKING).most >= DECIDES;
  }

  /** How much an event could have cost, as far as the chances around it say. */
  private promise(undoing: Undoing, known: readonly Chance[]): number {
    const event = this.town.state.log[undoing.event]!;
    const before = known.findLast(({ day }) => day <= undoing.day);
    const after = known.find(({ day }) => day >= undoing.until);
    const isVote = event.text.startsWith(VOTES_TO_LEAVE);
    // Whoever takes out one blow is back on the day before. If the town was lost then, it is lost.
    if (before && shareOf(before.lives) <= LOST / 2 && !undoing.isGift && !isVote) return 0;
    // And if it was safe afterwards, the blow did not decide.
    if (after && after.lives.length >= SURE && shareOf(after.lives) >= SAFE) return 0;
    const isKnown = before !== undefined || after !== undefined;
    const fall = isKnown
      ? (before ? shareOf(before.lives) : 1) - (after ? shareOf(after.lives) : 0)
      : 0;
    const between = Math.max(
      1,
      ((after?.day ?? this.town.state.clock.day) - (before?.day ?? 0)) / DAYS_PER_YEAR,
    );
    return (
      Math.max(0, fall) / Math.sqrt(between) +
      promiseOf(event) +
      // The trail is wrong often enough, but it is a guess that costs nothing.
      (this.trail.has(event.id) ? 0.12 : 0)
    );
  }

  /** What most likely decided it among all that nobody has tried, or null if nothing promises it. */
  likeliest(least = SUSPECT): Undoing | null {
    const known = this.chances().filter(({ lives }) => lives.length >= FEW);
    if (known[0]?.day === 0 && shareOf(known[0].lives) <= LOST) return null;
    let [best, most]: [Undoing | null, number] = [null, least];
    for (const undoing of this.untried.values()) {
      const promise = this.promise(undoing, known);
      if (promise > most) [best, most] = [undoing, promise];
    }
    return best;
  }

  // -------------------------------------------------------------------------
  // What is known

  /** What came of one event, or null if nobody has tried it. */
  causeOf(event: ColonyEvent): TriedCause | null {
    const undoing = undoingOf(this.town.state, event);
    const trial = undoing && this.trials.get(undoing.event);
    return trial ? this.tell(trial) : null;
  }

  private tell({ undoing, was, now }: Trial & { undoing: Undoing }): TriedCause {
    const pairs = pairsOf(was.lives, now.lives);
    return {
      undoing,
      event: this.town.state.log[undoing.event]!,
      was: was.lives.slice(0, pairs.of),
      now: now.lives.slice(0, pairs.of),
      ...costOf(pairs),
      pairs,
      verdict: this.verdictOn(pairs),
      after: this.before(undoing.event),
    };
  }

  /** Every event that led to another one, directly or through others. */
  private before(event: number): ReadonlySet<number> {
    const { log } = this.town.state;
    const found = new Set<number>();
    const open = [event];
    while (open.length > 0)
      for (const cause of log[open.pop()!]?.causes ?? [])
        if ('event' in cause && !found.has(cause.event)) {
          found.add(cause.event);
          open.push(cause.event);
        }
    return found;
  }

  /** After the last look, a small loss is a small loss. */
  private verdictOn(pairs: Pairs): Verdict {
    const verdict = judge(pairs);
    if (verdict !== 'open' || pairs.of < this.most) return verdict;
    const { least, most } = costOf(pairs);
    return least > 0 ? 'part' : most < DECIDES ? 'nothing' : 'open';
  }

  private chances(): Chance[] {
    return this.past()
      .map(({ from, lives }) => ({ day: from.day, lives }))
      .filter(({ lives }) => lives.length > 0);
  }

  findings(): Findings {
    return {
      chances: this.chances(),
      causes: [...this.trials.values()]
        .map((trial) => this.tell(trial))
        .sort((a, b) => b.cost - a.cost),
      landings: this.landings
        .map((trial) => {
          const pairs = read(trial);
          return {
            label: trial.label,
            changes: trial.change,
            was: trial.was.lives.slice(0, pairs.of),
            now: trial.now.lives.slice(0, pairs.of),
            gain: costOf(pairs).cost,
            verdict: isSettled(pairs) ? judge(pairs) : ('open' as const),
          };
        })
        .sort((a, b) => b.gain - a.gain),
    };
  }
}

/** Runs the errands of an inquiry on one core until enough is known. For tools and tests. */
export function lookInto(past: Past, inquiry: Inquiry, event?: ColonyEvent, most = Infinity): void {
  for (let lives = 0; lives < most;) {
    const errands = event ? inquiry.wantedFor(event) : inquiry.wanted();
    if (errands.length === 0) return;
    for (const errand of errands) inquiry.learn(errand, past.live(errand));
    lives += errands.length;
  }
}
