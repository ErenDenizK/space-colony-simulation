/**
 * Finds what decided the end of a colony by experiment, and says how sure that is.
 *
 * A trail of causes tells what came before what. Whether a thing decided anything is another
 * question, and only a second life answers it. So one event is taken out of the past (`undo.ts`),
 * and the town lives on from that day many times, always with other luck. As many lives keep the
 * event. Each pair shares its luck, so what differs is a consequence.
 *
 * Two questions stay apart, because they often have two answers:
 * - When was it lost? The chance to live on, day by day. What nobody could know before falls with
 *   the day on which it came.
 * - What could have saved them? The chance without one event. A vote can end a town whose fate was
 *   all but sealed long before, and another vote could still have turned it.
 *
 * An `Inquiry` lives one life at a time, so that a worker can answer in between. It never knows
 * more than its number of lives allows, and says so.
 */

import { COLONY_LIMITS } from '../changes.ts';
import { clamp } from '../math.ts';
import { livingUntil, foundColony } from './engine.ts';
import { undoingOf, type Undoing } from './undo.ts';
import { VOTES_TO_LEAVE } from './systems/society.ts';
import { writeReport } from './report.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyEvent,
  type ColonyParameters,
  type ColonyState,
  type DeathCause,
  type Experiment,
  type Intervention,
} from './types.ts';

/** A town that lives this much longer than it did has got over what ended it. */
export const LONGER_DAYS = 10 * DAYS_PER_YEAR;

/** An event decides when it takes away at least this much of the chance to live on. */
export const DECIDES = 0.3;

/** Below this, a difference is too small to call a part in the end. */
const HARDLY = 0.12;

/** With so many pairs of lives, one more teaches next to nothing. */
export const ENOUGH_PAIRS = 100;

/** Lives behind every number that somebody may read. */
const SURE = 20;

/** How one life went on from a moment. */
export interface Life {
  /** Whether the town outlasted its real end by `LONGER_DAYS`. */
  livesOn: boolean;
  /** The day of its end, or null if it lives on. */
  day: number | null;
  /** What took the last people, or null if it lives on. */
  end: DeathCause | 'left' | null;
}

/** How many of some lives went on. */
export interface Odds {
  livedOn: number;
  of: number;
}

export type Verdict =
  /** Without it, the town would most likely have lived on. */
  | 'decided'
  /** It cost them something, but it did not decide. */
  | 'part'
  /** With or without it, the end would have come. */
  | 'nothing'
  /** Too few lives to tell, or it lies too close to the line. */
  | 'open';

/** What came of taking one event out of the past. */
export interface TriedCause {
  undoing: Undoing;
  event: ColonyEvent;
  /** The chance to live on after the event. */
  was: Odds;
  /** The chance without it. */
  now: Odds;
  /** The share of lives that it cost, and the limits between which it lies with 95% certainty. */
  cost: number;
  least: number;
  most: number;
  pairs: Pairs;
  verdict: Verdict;
  /** What ends the town where it ends even without the event, the most common first. */
  instead: { end: NonNullable<Life['end']>; count: number; year: number }[];
}

/** The chance to live on after a day of the real past. */
export interface Chance extends Odds {
  day: number;
}

/** What came of landing with something else. */
export interface TriedLanding {
  /** Such as "With twice the cargo". */
  label: string;
  changes: Partial<ColonyParameters>;
  was: Odds;
  now: Odds;
  /** The share of lives that it would have saved, with its limits. */
  gain: number;
  least: number;
  most: number;
  /** `decided` if it would have saved them. */
  verdict: Verdict;
}

export interface Findings {
  /** Lives that were lived for this answer. */
  lives: number;
  /** The chance to live on over the past, the first day first. */
  chances: Chance[];
  /** What has been tried, the most costly first. */
  causes: TriedCause[];
  /** Events that may still turn out to have decided it, tried or not. */
  suspects: number;
  /** Other landings. Only tried where hardly any life goes on after the real one. */
  landings: TriedLanding[];
}

/** How a row of pairs came out. */
export interface Pairs {
  of: number;
  /** Lived on only without the event. */
  saved: number;
  /** Lived on only with it. */
  spoiled: number;
}

/**
 * The share of lives that an event costs, with limits for a wanted certainty. This is the interval
 * of Agresti and Min for paired yes or no (2005, https://doi.org/10.1002/sim.1781), which adds half
 * a pair to each of the four outcomes and stays honest for a dozen pairs.
 */
export function costOf({ of, saved, spoiled }: Pairs, z = 1.96) {
  const n = of + 2;
  const [b, c] = [saved + 0.5, spoiled + 0.5];
  const middle = (b - c) / n;
  const error = Math.sqrt(Math.max(0, b + c - (b - c) * middle)) / n;
  return {
    cost: of === 0 ? 0 : (saved - spoiled) / of,
    least: Math.max(-1, middle - z * error),
    most: Math.min(1, middle + z * error),
  };
}

/** Whoever looks again after each pair would sooner or later see what is not there. */
const Z_WHILE_LOOKING = 2.4;
const FEWEST_PAIRS = 8;

export function judge(pairs: Pairs): Verdict {
  if (pairs.of < FEWEST_PAIRS) return 'open';
  const { cost, least, most } = costOf(pairs, pairs.of < ENOUGH_PAIRS ? Z_WHILE_LOOKING : 1.96);
  if (cost >= DECIDES && least > 0.1) return 'decided';
  if (most < HARDLY) return 'nothing';
  if (least > 0 && most < DECIDES + HARDLY) return 'part';
  // After enough pairs, a small loss is a small loss.
  if (pairs.of >= ENOUGH_PAIRS) return least > 0 ? 'part' : most < DECIDES ? 'nothing' : 'open';
  return 'open';
}

/** Whether the verdict stands, and enough lives are behind its numbers. */
export const isSettled = (pairs: Pairs): boolean => judge(pairs) !== 'open' && pairs.of >= SURE;

/** Whether an event that has been tried may still turn out to have decided the end. */
const couldDecide = (pairs: Pairs): boolean =>
  judge(pairs) === 'open' && costOf(pairs, Z_WHILE_LOOKING).most >= DECIDES;

/** What took the last people of a town. */
function endOf({ people, clock }: ColonyState): NonNullable<Life['end']> {
  const counts = new Map<NonNullable<Life['end']>, number>();
  for (const { end } of people) {
    if (!end || end.day < clock.day - 3 * DAYS_PER_YEAR) continue;
    const how = end.cause ?? 'left';
    counts.set(how, (counts.get(how) ?? 0) + 1);
  }
  return [...counts].reduce(
    (best, one) => (one[1] > best[1] ? one : best),
    ['old age', 0],
  )[0] as NonNullable<Life['end']>;
}

const copyOf = (context: ColonyContext, experiment: Experiment): ColonyContext => ({
  experiment,
  facts: context.facts,
  state: structuredClone(context.state),
});

/** One of several workers that share the lucks of one question, the first one is 0. */
export interface Hand {
  index: number;
  of: number;
}

/** A moment from which the town lives on again and again. */
class Moment {
  readonly lives: Life[] = [];
  readonly day: number;
  private readonly make: () => ColonyContext;
  private readonly lastDay: number;
  private readonly hand: Hand;
  private from: ColonyContext | null = null;

  constructor(day: number, lastDay: number, hand: Hand, make: () => ColonyContext) {
    this.day = day;
    this.lastDay = lastDay;
    this.hand = hand;
    this.make = make;
  }

  /** Lives once more, with the next luck. Both sides of a pair count their lucks from one. */
  live(): void {
    const from = (this.from ??= this.make());
    const { experiment } = from;
    const seed = this.lives.length * this.hand.of + this.hand.index + 1;
    const luck: Intervention = { day: this.day, kind: 'other-luck', seed };
    const interventions = [...experiment.interventions, luck];
    const { state } = livingUntil(copyOf(from, { ...experiment, interventions }), this.lastDay);
    const livesOn = state.outcome === null;
    this.lives.push({
      livesOn,
      day: state.outcome?.day ?? null,
      end: livesOn ? null : endOf(state),
    });
  }

  /** Forgets the town of that day, which takes megabytes. It can be lived up to again. */
  rest(): void {
    this.from = null;
  }

  get odds(): Odds {
    return { livedOn: this.lives.filter(({ livesOn }) => livesOn).length, of: this.lives.length };
  }

  get share(): number {
    const { livedOn, of } = this.odds;
    return livedOn / Math.max(1, of);
  }
}

/** Two pasts that differ in one thing. */
interface Trial {
  was: Moment;
  now: Moment;
}

function pairsOf({ was, now }: Trial): Pairs {
  const of = Math.min(was.lives.length, now.lives.length);
  let [saved, spoiled] = [0, 0];
  for (let i = 0; i < of; i += 1) {
    const [before, after] = [was.lives[i]!.livesOn, now.lives[i]!.livesOn];
    if (after && !before) saved += 1;
    if (before && !after) spoiled += 1;
  }
  return { of, saved, spoiled };
}

/** Moments of the past that are kept, so that nobody lives it again from the landing. */
const KEPT = 8;
/** Lives from each moment while the search looks where the chance falls. */
const GLANCE = 6;
/** Moments at which the chance is known in the end, at most. */
const MOMENTS = 14;
/** A fall of the chance that is worth a closer look. */
const FALL = 0.25;
/** The search stops looking closer once a fall is known to this many days. */
const CLOSE_DAYS = 120;
/** An event that promises less than this is not worth a trial. */
const SUSPECT = 0.1;
/** Events that are tried without anybody asking for them, at most. */
const TRIALS = 14;

/** What another landing could have brought, within what anybody can choose. */
const LANDINGS: readonly [
  label: string,
  change: (now: ColonyParameters) => Partial<ColonyParameters>,
][] = [
  ['With twice the cargo', ({ cargoTonnes }) => ({ cargoTonnes: cargoTonnes * 2 })],
  ['With half the people', ({ crew }) => ({ crew: Math.round(crew / 2) })],
  ['With twice the people', ({ crew }) => ({ crew: crew * 2 })],
  ['With a careful council', () => ({ caution: 0.9 })],
];

function limited({ cargoTonnes, crew, ...rest }: Partial<ColonyParameters>) {
  const within = (value: number, key: 'cargoTonnes' | 'crew'): number =>
    clamp(value, COLONY_LIMITS[key].minimum, COLONY_LIMITS[key].maximum);
  return {
    ...rest,
    ...(cargoTonnes === undefined ? {} : { cargoTonnes: within(cargoTonnes, 'cargoTonnes') }),
    ...(crew === undefined ? {} : { crew: within(crew, 'crew') }),
  };
}

/** Adds up what several workers have found about one event, each with lucks of its own. */
export function joinCauses(parts: readonly TriedCause[]): TriedCause | null {
  const [first] = parts;
  if (!first) return null;
  const sum = (read: (part: TriedCause) => number): number =>
    parts.reduce((total, part) => total + read(part), 0);
  const odds = (read: (part: TriedCause) => Odds): Odds => ({
    livedOn: sum((part) => read(part).livedOn),
    of: sum((part) => read(part).of),
  });
  const pairs = {
    of: sum((part) => part.pairs.of),
    saved: sum((part) => part.pairs.saved),
    spoiled: sum((part) => part.pairs.spoiled),
  };
  const instead = new Map<NonNullable<Life['end']>, { count: number; years: number }>();
  for (const { end, count, year } of parts.flatMap((part) => part.instead)) {
    const known = instead.get(end) ?? { count: 0, years: 0 };
    instead.set(end, { count: known.count + count, years: known.years + count * year });
  }
  return {
    undoing: first.undoing,
    event: first.event,
    was: odds((part) => part.was),
    now: odds((part) => part.now),
    ...costOf(pairs),
    pairs,
    verdict: judge(pairs),
    instead: [...instead]
      .map(([end, { count, years }]) => ({ end, count, year: Math.round(years / count) }))
      .sort((a, b) => b.count - a.count),
  };
}

/** What decided the end, as far as anybody knows by now. */
export type Answer =
  /** Hardly any town that lands here like this one lasts so long. */
  | { kind: 'landing'; chance: Chance; saves: TriedLanding[] }
  /** One thing took the chance away. Others may have, too, and each stands on its own. */
  | { kind: 'event'; chance: Chance; causes: TriedCause[] }
  /** The chance went away between two days, and nothing that could be taken out took it. */
  | { kind: 'slowly'; from: Chance; to: Chance }
  | { kind: 'open' };

/** Below this share of lives, a landing was as good as lost. */
const LOST = 0.15;

/** Reads the answer out of what has been found. More lives can change it. */
export function whatDecided({ chances, causes, landings, suspects }: Findings): Answer {
  const [chance] = chances;
  if (!chance || chance.day > 0 || chance.of < FEWEST_PAIRS) return { kind: 'open' };
  const decided = causes.filter(({ verdict, undoing }) => verdict === 'decided' && !undoing.isGift);
  const saves = landings.filter(({ verdict }) => verdict === 'decided');
  if (chance.livedOn <= LOST * chance.of) return { kind: 'landing', chance, saves };
  if (decided.length > 0) {
    const inOrder = decided.sort((a, b) => a.undoing.until - b.undoing.until);
    return { kind: 'event', chance, causes: inOrder };
  }
  // Few such towns last, nothing that came later did it, and another landing would have.
  if (saves.length > 0) return { kind: 'landing', chance, saves };
  const fall = fallOf(chances);
  const isSure = fall !== null && fall.from.of >= SURE && fall.to.of >= SURE;
  return isSure && suspects === 0 ? { kind: 'slowly', ...fall } : { kind: 'open' };
}

/** The last day on which the chance was nearly whole, and the first on which it was nearly gone. */
function fallOf(chances: readonly Chance[]): { from: Chance; to: Chance } | null {
  const known = chances.filter(({ of }) => of >= GLANCE);
  const share = ({ livedOn, of }: Odds): number => livedOn / of;
  const whole = known[0] ? share(known[0]) : 0;
  const from = known.findLast((one) => share(one) >= whole * 0.75);
  const to = known.find((one) => from && one.day > from.day && share(one) <= whole * 0.25);
  return from && to && whole > 0 ? { from, to } : null;
}

export class Inquiry {
  /** The town as it was, up to its end. */
  readonly whole: ColonyContext;
  private readonly goalOf: (day: number) => number;
  private readonly hand: Hand;
  private kept: ColonyContext[] = [];
  private readonly moments = new Map<number, Moment>();
  private readonly trials = new Map<number, Trial & { undoing: Undoing }>();
  private readonly landings: (Trial & { label: string; changes: Partial<ColonyParameters> })[] = [];
  /** Everything that could have decided it, and that nobody has tried yet. */
  private readonly untried = new Map<number, Undoing>();
  private readonly trail: ReadonlySet<number>;
  private lives = 0;

  /**
   * Lives the past once more, and keeps a few moments of it. `goalOf` says for a day until when a
   * town has to live on. Without it, that is `LONGER_DAYS` after its real end.
   */
  constructor(
    experiment: Experiment,
    { hand = { index: 0, of: 1 }, goalOf }: { hand?: Hand; goalOf?: (day: number) => number } = {},
  ) {
    this.hand = hand;
    // The town may live on after the last day of the experiment. Only then can one say so.
    const open = { ...experiment, years: 1e5 };
    const whole = foundColony(open);
    this.whole = whole;
    const { state } = whole;
    const lastDay = experiment.years * DAYS_PER_YEAR;
    // Nobody knows yet how long it lasts, so half of them are thrown away whenever there are many.
    this.kept.push(copyOf(whole, open));
    for (let gap = 40 * STEP_DAYS; !state.outcome && state.clock.day < lastDay;) {
      livingUntil(whole, Math.min(lastDay, state.clock.day + gap));
      this.kept.push(copyOf(whole, open));
      if (this.kept.length < 2 * KEPT) continue;
      this.kept = this.kept.filter((_, i) => i % 2 === 0);
      gap *= 2;
    }
    const end = state.outcome?.day;
    if (end === undefined && !goalOf) throw new Error('This colony has not ended.');
    this.goalOf = goalOf ?? (() => end! + LONGER_DAYS);
    this.trail = new Set(end ? writeReport(whole).chain.flatMap(({ event }) => event ?? []) : []);
    for (const event of state.log) {
      if (event.weight === 0 && !this.trail.has(event.id)) continue;
      const undoing = undoingOf(state, event);
      if (undoing) this.untried.set(undoing.event, undoing);
    }
  }

  /** The step that ends a share of the way from the landing to the end. */
  private partOf(share: number): number {
    return Math.floor((this.whole.state.clock.day * share) / STEP_DAYS) * STEP_DAYS;
  }

  /** The town on a day, in a past with or without an undoing. */
  private at(day: number, undoing?: Undoing): ColonyContext {
    const from = this.kept.findLast(({ state }) => state.clock.day <= (undoing?.day ?? day))!;
    const { experiment } = from;
    const interventions = undoing
      ? [...experiment.interventions, undoing.intervention]
      : experiment.interventions;
    return livingUntil(copyOf(from, { ...experiment, interventions }), day);
  }

  private momentAt(day: number): Moment {
    let moment = this.moments.get(day);
    if (!moment) {
      moment = new Moment(day, this.goalOf(day), this.hand, () => this.at(day));
      this.moments.set(day, moment);
    }
    return moment;
  }

  private trialOf(undoing: Undoing): Trial {
    let trial = this.trials.get(undoing.event);
    if (!trial) {
      const { until } = undoing;
      const now = new Moment(until, this.goalOf(until), this.hand, () => this.at(until, undoing));
      trial = { undoing, was: this.momentAt(until), now };
      this.trials.set(undoing.event, { ...trial, undoing });
      this.untried.delete(undoing.event);
    }
    return trial;
  }

  /** One more life from a moment, if it has had fewer than wanted. */
  private live(moment: Moment, wanted: number): boolean {
    if (moment.lives.length >= wanted) return false;
    moment.live();
    this.lives += 1;
    if (moment.lives.length >= wanted) moment.rest();
    return true;
  }

  /** One more life on the side of a pair that has had fewer. */
  private add({ was, now }: Trial, pairs: number): boolean {
    return was.lives.length <= now.lives.length
      ? this.live(was, pairs) || this.live(now, pairs)
      : this.live(now, pairs) || this.live(was, pairs);
  }

  /**
   * One more life for one event that somebody has pointed at. Returns false when nothing more can
   * be learned about it, or when nobody can take it out of the past.
   */
  ask(event: ColonyEvent): boolean {
    const undoing = undoingOf(this.whole.state, event);
    if (!undoing) return false;
    const trial = this.trialOf(undoing);
    const { of } = this.hand;
    // One of several hands knows too little to judge. Whoever adds them up says when it is enough.
    const isOpen = of > 1 || !isSettled(pairsOf(trial));
    return isOpen && this.add(trial, Math.ceil(ENOUGH_PAIRS / of));
  }

  /** The moments of the real past at which the chance is known, the first one first. */
  private known(): Moment[] {
    return [...this.moments.values()]
      .filter(({ lives }) => lives.length > 0)
      .sort((a, b) => a.day - b.day);
  }

  /** The two neighboring moments between which the chance falls the most. */
  private steepest(): { before: Moment; after: Moment; fall: number } | null {
    const known = this.known();
    let best: { before: Moment; after: Moment; fall: number } | null = null;
    known.slice(1).forEach((after, i) => {
      const before = known[i]!;
      const fall = before.share - after.share;
      if (after.day - before.day > CLOSE_DAYS && fall > (best?.fall ?? FALL - 1e-9))
        best = { before, after, fall };
    });
    return best;
  }

  /** How much an event could have cost, as far as the chances around it say. */
  private promiseOf(undoing: Undoing): number {
    const known = this.known();
    const before = known.findLast(({ day }) => day <= undoing.day) ?? known[0]!;
    const after = known.find(({ day }) => day >= undoing.until);
    const fall = before.share - (after?.share ?? 0);
    const event = this.whole.state.log[undoing.event]!;
    const isVote = event.text.startsWith(VOTES_TO_LEAVE);
    // Whoever takes out one blow is back on the day before. If the town was lost then, it is lost.
    if (before.share === 0 && !undoing.isGift && !isVote) return 0;
    const between = Math.max(1, ((after?.day ?? undoing.until) - before.day) / DAYS_PER_YEAR);
    return (
      Math.max(0, fall) / Math.sqrt(between) +
      0.05 * event.weight +
      // The trail is wrong often enough, but it is the best guess that costs nothing.
      (this.trail.has(event.id) ? 0.12 : 0) +
      // Another vote, or what was missing, can save a town whose chance is gone.
      (isVote ? 0.4 : 0)
    );
  }

  /** Whether what is known so far makes one more pair worth its time. */
  private isWorthMore(trial: Trial): boolean {
    const pairs = pairsOf(trial);
    return judge(pairs) === 'open' && pairs.saved - pairs.spoiled >= 0.15 * pairs.of;
  }

  /** One more life for whatever teaches the most. Returns false when the search is over. */
  next(): boolean {
    // Where does the chance fall?
    if (this.moments.size === 0)
      for (const share of [0, 1 / 4, 1 / 2, 3 / 4]) this.momentAt(this.partOf(share));
    // A few lives from every moment come first, so that something can be said at once.
    for (const lives of [GLANCE / 3, GLANCE])
      for (const moment of this.moments.values()) if (this.live(moment, lives)) return true;
    const steepest = this.steepest();
    if (steepest && this.moments.size < MOMENTS) {
      const { before, after } = steepest;
      const middle = Math.floor((before.day + after.day) / 2 / STEP_DAYS) * STEP_DAYS;
      return this.live(this.momentAt(middle), GLANCE);
    }
    // What came on that day? Whatever shows no difference in a few pairs waits.
    for (const trial of this.trials.values()) if (this.add(trial, FEWEST_PAIRS)) return true;
    for (const trial of this.trials.values())
      if (this.isWorthMore(trial) && this.add(trial, ENOUGH_PAIRS)) return true;
    const [best] = [...this.untried.values()]
      .map((undoing) => ({ undoing, promise: this.promiseOf(undoing) }))
      .sort((a, b) => b.promise - a.promise);
    const tryBest = (least: number): boolean =>
      best !== undefined &&
      best.promise > least &&
      this.trials.size < TRIALS &&
      this.add(this.trialOf(best.undoing), FEWEST_PAIRS);
    if (tryBest(0.4)) return true;
    const landing = this.momentAt(0);
    if (this.live(landing, SURE)) return true;
    if (landing.share < DECIDES && this.tryLanding()) return true;
    if (tryBest(SUSPECT)) return true;
    // Whatever could still have decided it comes before what can only have had a part.
    for (const trial of this.trials.values())
      if (couldDecide(pairsOf(trial)) && this.add(trial, ENOUGH_PAIRS)) return true;
    const fall = fallOf(this.chances());
    for (const chance of fall ? [fall.from, fall.to] : [])
      if (this.live(this.momentAt(chance.day), SURE)) return true;
    // Every number that somebody may read rests on enough lives.
    return [...this.trials.values()].some(
      (trial) => !isSettled(pairsOf(trial)) && this.add(trial, ENOUGH_PAIRS),
    );
  }

  /** One more life of a town that lands with something else. */
  private tryLanding(): boolean {
    const { experiment } = this.kept[0]!;
    if (this.landings.length === 0)
      for (const [label, change] of LANDINGS) {
        const changes = limited(change(experiment.colony));
        const other = { ...experiment, colony: { ...experiment.colony, ...changes } };
        const now = new Moment(0, this.goalOf(0), this.hand, () => foundColony(other));
        this.landings.push({ label, changes, was: this.momentAt(0), now });
      }
    return (
      this.landings.some((trial) => this.add(trial, FEWEST_PAIRS)) ||
      this.landings.some((trial) => this.isWorthMore(trial) && this.add(trial, ENOUGH_PAIRS))
    );
  }

  /** What came of one event, or null if nobody has tried it. */
  causeOf(event: ColonyEvent): TriedCause | null {
    const undoing = undoingOf(this.whole.state, event);
    const trial = undoing && this.trials.get(undoing.event);
    return trial ? this.tell(trial) : null;
  }

  private tell(trial: Trial & { undoing: Undoing }): TriedCause {
    const { undoing, was, now } = trial;
    const pairs = pairsOf(trial);
    const ends = new Map<NonNullable<Life['end']>, number[]>();
    for (const { end, day } of now.lives)
      if (end !== null) ends.set(end, [...(ends.get(end) ?? []), day!]);
    return {
      undoing,
      event: this.whole.state.log[undoing.event]!,
      was: was.odds,
      now: now.odds,
      ...costOf(pairs),
      pairs,
      verdict: judge(pairs),
      instead: [...ends]
        .map(([end, days]) => ({
          end,
          count: days.length,
          year: Math.floor(days.sort((a, b) => a - b)[days.length >> 1]! / DAYS_PER_YEAR),
        }))
        .sort((a, b) => b.count - a.count),
    };
  }

  private chances(): Chance[] {
    return this.known().map(({ day, odds }) => ({ day, ...odds }));
  }

  findings(): Findings {
    return {
      lives: this.lives,
      chances: this.chances(),
      suspects:
        [...this.trials.values()].filter((trial) => couldDecide(pairsOf(trial))).length +
        [...this.untried.values()].filter((undoing) => this.promiseOf(undoing) > SUSPECT).length,
      causes: [...this.trials.values()]
        .map((trial) => this.tell(trial))
        .sort((a, b) => b.cost - a.cost),
      landings: this.landings
        .map((trial) => {
          const { cost, least, most } = costOf(pairsOf(trial));
          return {
            label: trial.label,
            changes: trial.changes,
            was: trial.was.odds,
            now: trial.now.odds,
            gain: cost,
            least,
            most,
            verdict: judge(pairsOf(trial)),
          };
        })
        .sort((a, b) => b.gain - a.gain),
    };
  }
}
