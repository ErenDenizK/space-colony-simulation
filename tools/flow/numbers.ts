/** The arithmetic of `tools/flow.ts`: what a gap came from, what a step was like, and what is too much. */

import type { Answered } from './answers.ts';
import type { FirstUse, Gap, LongTask } from './probe.ts';

export interface Cause {
  name: string;
  ms: number;
}

/** A gap between two pictures with its causes, the largest first. */
export interface Freeze {
  step: string;
  /** Milliseconds since the step began. */
  after: number;
  ms: number;
  causes: Cause[];
  /** Places in the code with the most time, if a profile was taken. */
  hot?: Cause[];
  /** Whether a still picture covered for the live one meanwhile. */
  isBehind?: boolean;
  /** What the card did in it for the first time, where the picture could wait for that. */
  uses?: FirstUse[];
}

/** What a step was like. Times in milliseconds unless the name says something else. */
export interface Step {
  name: string;
  /** Until something of a new world was in the picture, and until nothing was left out. */
  firstSeconds: number | null;
  completeSeconds: number | null;
  /** Until something of the new world was seen, be it a still picture. */
  still: number | null;
  /** The longest time before the first live picture in which the page gave no sign. */
  silent: number | null;
  /** From the wish to settle until a town was in the picture. */
  arrives: number | null;
  /** The slowest answer to a click, a key, a wheel, or a drag. It has to belong to it. See `answers.ts`. */
  answer: number | null;
  /** The longest gap while something covers for the live picture. Then a click has to wait as well. */
  behind?: number;
  /** The longest gap between two live pictures, how many were too long, and how long those were together. */
  longest: number;
  gaps: number;
  frozen: number;
  /** Gaps that stand out of the pace of the step. An even pace, however slow, has none. */
  stalls: number;
  /** Pictures in a second, and the gap that only one picture in twenty exceeds. */
  rate: number;
  slow: number;
  seconds: number;
  /** Pixels of the live picture for each point of the page, in its usual picture and in its coarsest one. */
  sharpness?: number;
  coarsest?: number;
  /** What went over the net. */
  megabytes: number;
  requests: number;
  /** At the end of the step: the page without its workers, and an estimate for the card. */
  heapMegabytes: number | null;
  cardMegabytes: number;
}

/** The numbers that can have a limit. A larger one is worse. */
export const MEASURES = [
  ...([
    'firstSeconds',
    'completeSeconds',
    'still',
    'silent',
    'arrives',
    'answer',
    'behind',
    'longest',
    'gaps',
    'frozen',
    'stalls',
  ] as const),
  ...(['slow', 'megabytes', 'requests', 'heapMegabytes', 'cardMegabytes'] as const),
] as const;
export type Measure = (typeof MEASURES)[number];
/** Limits by the name of a step. `*` holds for each that names none of its own. Null sets none. */
export type Limits = Readonly<Record<string, Partial<Record<Measure, number | null>>>>;

/** What a screen shows while the page and its scripts do nothing: the card, or the way to the screen. */
export const WAITING = 'the page waits, for the card or the screen';
/** In a task, but in no script. A picture that the card is not ready for keeps the page waiting here too. */
export const BROWSER = 'the browser: layout, memory, or a card that is behind';
/** A stall is longer than this in milliseconds, and than so many usual pictures of its step. */
const STALL = { ms: 100, times: 2.5 };
/** Below this share of a gap, a cause is not worth a word. */
const WORTH = 0.04;

/** Milliseconds that spans have in common with one span, where they overlap each other only once. */
export function covered(
  from: number,
  to: number,
  spans: readonly { at: number; ms: number }[],
): number {
  let sum = 0;
  let end = from;
  for (const { at, ms } of [...spans].sort((a, b) => a.at - b.at)) {
    const start = Math.max(at, end);
    const stop = Math.min(at + ms, to);
    if (stop > start) sum += stop - start;
    end = Math.max(end, stop);
  }
  return sum;
}

/**
 * Splits a gap into what filled it. Our own steps come first, then scripts that carry no mark, then the
 * browser itself, and what is left is waiting.
 */
export function causesOf(gap: Gap, tasks: readonly LongTask[]): Cause[] {
  const to = gap.at + gap.ms;
  const near = tasks.filter(({ at, ms }) => at < to && at + ms > gap.at);
  const scripts = near.flatMap((task) => task.scripts);
  const marked = Object.values(gap.parts).reduce((sum, ms) => sum + ms, 0);
  const inScripts = covered(gap.at, to, scripts);
  const unmarked = Math.max(0, inScripts - marked);
  const working = Math.min(gap.ms, Math.max(marked, inScripts));
  const inBrowser = Math.max(0, covered(gap.at, to, near) - working);
  const largest = [...scripts].sort(
    (a, b) => covered(gap.at, to, [b]) - covered(gap.at, to, [a]),
  )[0];
  return [
    ...Object.entries(gap.parts).map(([name, ms]) => ({ name, ms })),
    { name: `script without a mark: ${largest?.name || 'unknown'}`, ms: unmarked },
    { name: BROWSER, ms: inBrowser },
    { name: WAITING, ms: gap.ms - working - inBrowser },
  ]
    .filter(({ ms }) => ms >= Math.max(1, gap.ms * WORTH))
    .sort((a, b) => b.ms - a.ms);
}

/** The card works behind the page, so what was asked for in the picture before can fill a gap as well. */
const BEHIND = 120;

/** What the card did for the first time in a gap, or shortly before it. */
export const usesIn = ({ at, ms }: Gap, uses: readonly FirstUse[]): FirstUse[] =>
  uses.filter((one) => one.at >= at - BEHIND && one.at < at + ms);

/** The value below which a share of all values lies. */
export function quantile(values: readonly number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0;
}

/** The longest time without a sign between the begin and the first live picture. */
export function silentIn(began: number, signs: readonly number[], first: number): number {
  const times = [began, ...signs.filter((at) => at > began && at < first), first];
  return Math.max(...times.slice(1).map((at, i) => at - times[i]!));
}

/** The name under which the limits speak of all steps together. */
export const ALL = 'whole walk';

/** What the pictures of a step were like. */
export function paceOf(
  frames: readonly number[],
  gapMs: number,
): Pick<Step, 'longest' | 'gaps' | 'frozen' | 'stalls' | 'rate' | 'slow' | 'seconds'> {
  const whole = frames.reduce((sum, ms) => sum + ms, 0);
  const long = frames.filter((ms) => ms > gapMs);
  const stall = Math.max(STALL.ms, STALL.times * quantile(frames, 0.5));
  return {
    longest: Math.max(0, ...frames),
    gaps: long.length,
    frozen: long.reduce((sum, ms) => sum + ms, 0),
    stalls: frames.filter((ms) => ms > stall).length,
    rate: whole > 0 ? (frames.length * 1000) / whole : 0,
    slow: quantile(frames, 0.95),
    seconds: whole / 1000,
  };
}

/**
 * Whether the card meets every program for the first time, or knows them from a visit before. One number for both
 * would hide the one behind the other.
 */
export const VISITORS = ['new card', 'comes back'] as const;
export type VisitorKind = (typeof VISITORS)[number];

/** The limits that hold for everybody, and what each kind of visitor has beside them. */
export type AllLimits = Record<'both' | VisitorKind, Limits>;

export function limitsFor({ both, ...own }: AllLimits, visitor: VisitorKind): Limits {
  const names = new Set([both, own[visitor]].flatMap((one) => Object.keys(one)));
  return Object.fromEntries(
    [...names].map((name) => [name, { ...both[name], ...own[visitor][name] }]),
  );
}

/** Says for each number over its limit where that was. */
export function broken(steps: readonly Step[], limits: Limits): string[] {
  const megabytes = steps.reduce((sum, step) => sum + step.megabytes, 0);
  const most = limits[ALL]?.megabytes ?? Infinity;
  const whole =
    megabytes > most ? [`${ALL}: megabytes is ${round(megabytes)} and may be ${most}`] : [];
  const single = steps.flatMap((step) => {
    const own = { ...limits['*'], ...limits[step.name] };
    return MEASURES.flatMap((measure) => {
      const [limit, value] = [own[measure], step[measure]];
      // A walk of an older tool has not measured everything.
      if (typeof limit !== 'number' || typeof value !== 'number' || value <= limit) return [];
      return [`${step.name}: ${measure} is ${round(value)} and may be ${limit}`];
    });
  });
  return [...single, ...whole];
}

/** Names in the limits that mean nothing, so that a slip of the pen does not switch a limit off. */
export function unknownIn(limits: Limits, names: readonly string[]): string[] {
  return Object.entries(limits).flatMap(([name, own]) => [
    ...(name === '*' || name === ALL || names.includes(name) ? [] : [name]),
    ...Object.keys(own).filter((measure) => !MEASURES.includes(measure as Measure)),
  ]);
}

const round = (value: number): string => (value < 10 ? value.toFixed(1) : value.toFixed(0));

const COLUMNS: readonly [string, (step: Step) => number | null][] = [
  ['first s', (step) => step.firstSeconds],
  ['whole s', (step) => step.completeSeconds],
  ['still', (step) => step.still],
  ['silent', (step) => step.silent],
  ['arrives', (step) => step.arrives],
  ['answer', (step) => step.answer],
  ['behind', (step) => step.behind ?? null],
  ['longest', (step) => step.longest],
  ['gaps', (step) => step.gaps],
  ['frozen', (step) => step.frozen],
  ['stalls', (step) => step.stalls],
  ['slow', (step) => step.slow],
  ['per s', (step) => step.rate],
  ['pixels', (step) => step.sharpness ?? null],
  ['MB', (step) => step.megabytes],
  ['files', (step) => step.requests],
  ['heap MB', (step) => step.heapMegabytes],
  ['card MB', (step) => step.cardMegabytes],
];
const WIDE = 8;
const FIRST = 18;

/** One line for each step. */
export function tableOf(steps: readonly Step[]): string {
  const counts = new Set(['gaps', 'files', 'stalls']);
  return [
    ''.padEnd(FIRST) + COLUMNS.map(([name]) => name.padStart(WIDE)).join(''),
    ...steps.map(
      (step) =>
        step.name.padEnd(FIRST) +
        COLUMNS.map(([name, read]) => {
          const value = read(step);
          const text = value === null ? '-' : counts.has(name) ? String(value) : round(value);
          return text.padStart(WIDE);
        }).join(''),
    ),
  ].join('\n');
}

/** Two builds next to each other. A step that only one of them has is left out. */
export function comparisonOf(before: readonly Step[], after: readonly Step[]): string {
  const shown = (
    ['firstSeconds', 'arrives', 'answer', 'longest', 'slow', 'stalls'] as const
  ).concat(...(['megabytes', 'heapMegabytes', 'cardMegabytes'] as never[]));
  const cell = (old: number | null | undefined, now: number | null | undefined): string =>
    old == null || now == null ? '-' : `${round(old)} > ${round(now)}`;
  return [
    ''.padEnd(FIRST) + shown.map((name) => name.padStart(17)).join(''),
    ...after.flatMap((step) => {
      const old = before.find(({ name }) => name === step.name);
      if (!old) return [];
      return [
        step.name.padEnd(FIRST) +
          shown.map((name) => cell(old[name], step[name]).padStart(17)).join(''),
      ];
    }),
  ].join('\n');
}

/** Leaves out the functions that only lead to the one that filled a gap, and keeps the last of them. */
export function pointed(hot: readonly Cause[], ms: number): Cause[] {
  const leading = hot.filter((one) => one.ms > ms * 0.9 && !one.name.startsWith('self '));
  return hot.filter((one) => !leading.includes(one) || one === leading.at(-1));
}

/** The longest gaps, each with what filled it. */
export function freezesIn(freezes: readonly Freeze[], count: number): string {
  return [...freezes]
    .sort((a, b) => b.ms - a.ms)
    .slice(0, count)
    .map(({ step, after, ms, causes, hot, isBehind, uses = [] }) => {
      const list = (all: readonly Cause[], most: number): string =>
        all
          .slice(0, most)
          .map((one) => `${one.name} ${round(one.ms)}`)
          .join('; ');
      const code =
        hot && hot.length > 0 ? `\n         in the code: ${list(pointed(hot, ms), 9)}` : '';
      const names = uses.map(({ name, isAhead }) => (isAhead ? `${name}, ahead` : name));
      const first =
        names.length > 0
          ? `\n         ${names.length} for the first time: ${names.slice(0, 5).join('; ')}`
          : '';
      return `${ms.toFixed(0).padStart(6)} ms  ${step}, after ${(after / 1000).toFixed(1)} s${isBehind ? ', behind the still picture' : ''}: ${list(causes, 4)}${code}${first}`;
    })
    .join('\n');
}

/** The slowest answers, and what waited for them. */
export function answersIn(answers: readonly Answered[], count: number): string {
  return [...answers]
    .sort((a, b) => b.ms - a.ms)
    .slice(0, count)
    .map(({ step, kind, on, ms, isAnswered }) => {
      const words = isAnswered ? '' : ', and nothing that belongs to it had changed by then';
      return `${ms.toFixed(0).padStart(6)} ms  ${step}, ${kind} on "${on}"${words}`;
    })
    .join('\n');
}
