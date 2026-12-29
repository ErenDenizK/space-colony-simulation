/**
 * What tried lives say about the end of a colony, and how sure that is.
 *
 * A trail of causes tells what came before what. Whether a thing decided anything is another
 * question, and only a second life answers it. So one event is taken out of the past (`undo.ts`),
 * and the town lives on from that day many times (`second-lives.ts`), always with other luck. As many
 * lives keep the event. Each pair shares its luck, so what differs is a consequence.
 *
 * Two questions stay apart, because they often have two answers:
 * - When was it lost? The chance to live on, day by day. What nobody could know before falls with
 *   the day on which it came.
 * - What could have saved them? The chance without one event. A vote can end a town whose fate was
 *   all but sealed long before, and another vote could still have turned it.
 *
 * `inquiry.ts` decides which lives are worth living. This file reads them.
 */

import type { Life } from './second-lives.ts';
import { DAYS_PER_YEAR, type ColonyEvent, type ColonyParameters } from './types.ts';
import type { Undoing } from './undo.ts';

/** A town that lives this much longer than it did has got over what ended it. */
export const LONGER_DAYS = 10 * DAYS_PER_YEAR;

/** An event decides when it takes away at least this much of the chance to live on. */
export const DECIDES = 0.3;

/** Below this, a difference is too small to call a part in the end. */
const HARDLY = 0.12;

/**
 * Pairs of lives after which somebody looks. The first look only says what is worth more of them.
 * Every number that a reader sees rests on one of the others, so it is always out of 20, 40, or 100.
 */
export const LOOKS = [8, 20, 40, 100] as const;
export const [GLANCE, SURE, , ENOUGH] = LOOKS;

/** Below this share of lives, a town is as good as lost, and above the other one as good as safe. */
export const LOST = 0.15;
export const SAFE = 0.85;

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

/** How a row of pairs came out. */
export interface Pairs {
  of: number;
  /** Lived on only without the event. */
  saved: number;
  /** Lived on only with it. */
  spoiled: number;
}

/** What came of taking one event out of the past. */
export interface TriedCause {
  undoing: Undoing;
  event: ColonyEvent;
  /** The lives with the event and without it. Those in the same place share their luck. */
  was: readonly Life[];
  now: readonly Life[];
  /** The share of lives that it cost, and the limits between which it lies with 95% certainty. */
  cost: number;
  least: number;
  most: number;
  pairs: Pairs;
  verdict: Verdict;
  /** Everything that led to the event, by its number in the log. */
  after: ReadonlySet<number>;
}

/** The chance to live on after a day of the real past. */
export interface Chance {
  day: number;
  lives: readonly Life[];
}

/** What came of landing with something else. */
export interface TriedLanding {
  /** Such as "With twice the cargo". */
  label: string;
  changes: Partial<ColonyParameters>;
  was: readonly Life[];
  now: readonly Life[];
  /** The share of lives that it would have saved. */
  gain: number;
  /** `decided` if it would have saved them. */
  verdict: Verdict;
}

export interface Findings {
  /** The chance to live on over the past, the first day first. */
  chances: readonly Chance[];
  /** What has been tried, the most costly first. */
  causes: readonly TriedCause[];
  /** Other landings, the best first. Only tried where few lives go on after the real one. */
  landings: readonly TriedLanding[];
}

export const oddsOf = (lives: readonly Life[]): Odds => ({
  livedOn: lives.filter(({ livesOn }) => livesOn).length,
  of: lives.length,
});

export function shareOf(lives: readonly Life[]): number {
  const { livedOn, of } = oddsOf(lives);
  return livedOn / Math.max(1, of);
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

/** Whoever looks more than once sooner or later sees what is not there, so the limits are wider. */
export const Z_WHILE_LOOKING = 2.4;

export function judge(pairs: Pairs): Verdict {
  if (pairs.of < GLANCE) return 'open';
  const isLast = pairs.of >= ENOUGH;
  const { cost, least, most } = costOf(pairs, isLast ? 1.96 : Z_WHILE_LOOKING);
  if (cost >= DECIDES && least > 0.1) return 'decided';
  if (most < HARDLY) return 'nothing';
  if (least > 0 && most < DECIDES + HARDLY) return 'part';
  // After enough pairs, a small loss is a small loss.
  if (isLast) return least > 0 ? 'part' : most < DECIDES ? 'nothing' : 'open';
  return 'open';
}

/** Whether the verdict stands, and enough lives are behind its numbers. */
export const isSettled = (pairs: Pairs): boolean => judge(pairs) !== 'open' && pairs.of >= SURE;

export function pairsOf(was: readonly Life[], now: readonly Life[]): Pairs {
  const of = Math.min(was.length, now.length);
  let [saved, spoiled] = [0, 0];
  for (let i = 0; i < of; i += 1) {
    const [before, after] = [was[i]!.livesOn, now[i]!.livesOn];
    if (after && !before) saved += 1;
    if (before && !after) spoiled += 1;
  }
  return { of, saved, spoiled };
}

/** What decided the end, as far as anybody knows by now. */
export type Answer =
  /** Few towns that land here like this one last so long, and nothing later decided it. */
  | { kind: 'landing'; chance: Chance; saves: TriedLanding[] }
  /** One thing took the chance away. Others may have, too, and each stands on its own. */
  | { kind: 'event'; chance: Chance; causes: TriedCause[] }
  /** The chance went away between two days, and nothing that could be taken out took it. */
  | { kind: 'slowly'; from: Chance; to: Chance }
  /** The chance was open from the landing on, and nothing that was tried changes it much. */
  | { kind: 'luck'; chance: Chance }
  | { kind: 'open' };

/** Reads the answer out of what has been found. More lives can change it until all are lived. */
export function whatDecided(findings: Findings, isDone: boolean): Answer {
  const { chances, causes, landings } = findings;
  const [chance] = chances;
  if (!chance || chance.day > 0 || chance.lives.length < SURE) return { kind: 'open' };
  const saves = landings.filter(({ verdict }) => verdict === 'decided');
  const share = shareOf(chance.lives);
  if (share <= LOST) return { kind: 'landing', chance, saves };
  const decided = causes
    .filter(({ undoing, pairs }) => !undoing.isGift && isSettled(pairs))
    .filter(({ verdict }) => verdict === 'decided')
    .sort((a, b) => a.undoing.until - b.undoing.until);
  // Whoever dies in the cold of a storm belongs to the storm. A vote after it was a choice.
  const own = decided.filter(
    ({ event, after }) =>
      event.kind !== 'death' || !decided.some((other) => after.has(other.event.id)),
  );
  if (own.length > 0) return { kind: 'event', chance, causes: own };
  if (!isDone) return { kind: 'open' };
  // Few such towns last, and nothing that came later did it.
  if (share < DECIDES || saves.length > 0) return { kind: 'landing', chance, saves };
  const fall = fallOf(chances);
  if (fall) return { kind: 'slowly', ...fall };
  return share < SAFE ? { kind: 'luck', chance } : { kind: 'open' };
}

/** The last day on which the chance was nearly whole, and the first on which it was nearly gone. */
export function fallOf(chances: readonly Chance[]): { from: Chance; to: Chance } | null {
  const whole = chances[0] ? shareOf(chances[0].lives) : 0;
  const from = chances.findLast(({ lives }) => shareOf(lives) >= whole * 0.75);
  const to = chances.find(
    ({ day, lives }) => from && day > from.day && shareOf(lives) <= whole * 0.25,
  );
  return from && to && whole > 0 ? { from, to } : null;
}

/** The first known day from which on the town was as good as lost, or null. */
export function lostOn(chances: readonly Chance[]): number | null {
  const first = chances.findIndex(
    ({ lives }, i) =>
      shareOf(lives) <= 0.2 &&
      // Of six lives, two may go on by luck alone.
      chances
        .slice(i)
        .every((later) => shareOf(later.lives) <= (later.lives.length < SURE ? 0.5 : DECIDES)),
  );
  return chances[first]?.day ?? null;
}
