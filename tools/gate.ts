/**
 * The gate that a slow founding has to pass: how many colonies live on, on each world, when the
 * town is finished on the day of the landing and when people build it themselves.
 *
 *   node tools/gate.ts                                  200 colonies each, 60 of them for a century
 *   node tools/gate.ts --seeds 24 --century 8 --threads 2 --only trial,maren
 *   node tools/gate.ts --only trial --crew 200          the same world with other people
 *
 * It needs Node 22.18 or later and nothing else: a fresh clone without `npm install` is enough.
 * It uses all cores, unless `--threads` says otherwise. `--out gate.json` keeps every colony.
 *
 * A world passes when all of this holds, compared with the finished town:
 *
 * - no more than five in a hundred colonies fewer are alive after five years,
 * - no more than five in a hundred of those who landed die in addition within three years, in all
 *   colonies together and in no more than one colony in twenty by itself,
 * - the median town has at least half as many people after five years, when it is still behind,
 *   and seven tenths as many after thirty, when only the children of the first years are missing,
 * - no colony stands still for 200 days without a foundry, a site, or a way to get one,
 * - nobody dies of thirst, bad air, cold, or hunger in the first 400 days without an event that
 *   caused it.
 *
 * It names the worst colony of each world with its seed, so that somebody can go and look. It also
 * counts the colonies that did much better than their finished twin. One storm or one door kills
 * half of a small town, so with few seeds a world can fail by luck: then run it with more of them.
 */

import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { livingUntil, foundColony, stepColony } from '../src/core/colony/engine.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type DeathCause,
  type Experiment,
} from '../src/core/colony/types.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { PRESETS, findPreset } from '../src/core/planet/presets.ts';
import { FOUNDING_TRIAL, sharedExperiment } from '../src/core/shared.ts';

const MARKS = [1, 5, 30, 100] as const;
const FOUNDINGS = ['finished', 'gradual'] as const;
type Founding = (typeof FOUNDINGS)[number];
/** The colony of the small window, which is a preset with a crew and a cargo of its own. */
const TRIAL_WORLD = 'trial';
const PATIENCE_DAYS = 400;
const MOST_POINTS_LOST = 5;
/** Deaths in three years for every hundred who landed, on top of those in the finished town. */
const MOST_MORE_DEATHS = 5;
/** The same for one colony, and how many of a hundred colonies may have it. Luck differs. */
const MOST_MORE_DEATHS_IN_ONE = 20;
const MOST_BAD_COLONIES = 5;
/** People after so many years, at least as a share of those in the finished town. */
const LEAST_PEOPLE: Partial<Record<(typeof MARKS)[number], number>> = { 5: 0.5, 30: 0.7 };
/** Days without a foundry and without a site, from which on a town will never build again. */
const HALT_DAYS = 200;
const BASIC: readonly DeathCause[] = ['thirst', 'suffocation', 'cold', 'heat', 'hunger'];

interface Job {
  world: string;
  founding: Founding;
  seed: number;
  years: number;
  /** People who land instead of those that the world asks for. */
  crew: number | null;
}

interface Life extends Job {
  /** People at each mark that this colony was run to. */
  people: number[];
  landed: number;
  deathsInThreeYears: number;
  /** The longest time in five years without a foundry and without a site, in days. */
  longestHalt: number;
  /** The first death for want of something basic that no event explains, or null. */
  unexplained: string | null;
  /** The last day on which anybody slept aboard, or null for a finished town. */
  lastNightAboard: number | null;
}

function experimentOf({ world, founding, seed, years, crew }: Job): Experiment {
  const experiment =
    world === TRIAL_WORLD
      ? { ...sharedExperiment({ ...FOUNDING_TRIAL, rehearsal: seed }), years: years + 1 }
      : createExperiment(findPreset(world), seed, {}, years + 1);
  const colony = crew === null ? experiment.colony : { ...experiment.colony, crew };
  return { ...experiment, colony, founding };
}

/** Whether a town still builds, or has what makes new wall panels. */
function canGrow({ state }: ColonyContext): boolean {
  return (
    state.projects.length > 0 ||
    state.society.leaving !== null ||
    state.structures.some(({ kind, status }) => kind === 'foundry' && status !== 'ruined')
  );
}

function live(job: Job): Life {
  const context = foundColony(experimentOf(job));
  const { state } = context;
  const landed = state.people.length;
  let halt = 0;
  let longestHalt = 0;
  const people = MARKS.filter((year) => year <= job.years).map((year) => {
    while (year <= 5 && !state.outcome && state.clock.day + STEP_DAYS <= year * DAYS_PER_YEAR) {
      stepColony(context);
      halt = canGrow(context) ? 0 : halt + STEP_DAYS;
      longestHalt = Math.max(longestHalt, halt);
    }
    livingUntil(context, year * DAYS_PER_YEAR);
    return state.outcome ? 0 : state.people.filter(({ end }) => end === null).length;
  });
  const died = state.people.flatMap(({ end }) => (end?.kind === 'died' ? [end] : []));
  const strange = died.find(
    ({ day, cause, event }) =>
      day < PATIENCE_DAYS &&
      cause !== null &&
      BASIC.includes(cause) &&
      !state.log[event]?.causes.some((reason) => 'event' in reason),
  );
  const nights = state.ship?.days.filter(({ aboard }) => aboard > 0) ?? [];
  return {
    ...job,
    people,
    landed,
    longestHalt,
    deathsInThreeYears: died.filter(({ day }) => day < 3 * DAYS_PER_YEAR).length,
    unexplained: strange ? `${strange.cause} on day ${strange.day}` : null,
    lastNightAboard: nights.at(-1)?.day ?? null,
  };
}

function option(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index < 0 ? fallback : (process.argv[index + 1] ?? fallback);
}

/** Gives each worker a new colony as soon as it is done with the last one. */
async function runAll(jobs: Job[], threads: number): Promise<Life[]> {
  const lives: Life[] = [];
  const waiting = [...jobs];
  const began = Date.now();
  await Promise.all(
    Array.from({ length: threads }, async () => {
      const worker = new Worker(new URL(import.meta.url));
      await new Promise<void>((done, reject) => {
        const next = (): void => {
          const job = waiting.shift();
          if (job) worker.postMessage(job);
          else void worker.terminate().then(() => done());
        };
        worker.on('message', (life: Life) => {
          lives.push(life);
          if (lives.length % 10 === 0 || lives.length === jobs.length) {
            const seconds = Math.round((Date.now() - began) / 1000);
            process.stderr.write(`\r${lives.length} of ${jobs.length} colonies, ${seconds} s`);
          }
          next();
        });
        worker.on('error', reject);
        next();
      });
    }),
  );
  process.stderr.write('\n');
  return lives;
}

const median = (values: number[]): number =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** What a world gives in numbers, for one kind of founding. */
interface Summary {
  own: Life[];
  /** For each mark, how many of how many are alive, and the median of their people. */
  marks: { alive: number; known: number; size: number }[];
  deaths: number;
  /** Deaths in three years for every hundred who landed. */
  deathsPerHundred: number;
}

function summaryOf(lives: readonly Life[], world: string, founding: Founding): Summary {
  const own = lives.filter((life) => life.world === world && life.founding === founding);
  const marks = MARKS.map((_, index) => {
    const known = own.filter(({ people }) => people.length > index);
    const alive = known.filter(({ people }) => people[index]! > 0);
    const size = median(alive.map(({ people }) => people[index]!));
    return { alive: alive.length, known: known.length, size };
  });
  const deaths = own.reduce((sum, life) => sum + life.deathsInThreeYears, 0);
  const landed = own.reduce((sum, life) => sum + life.landed, 0);
  return { own, marks, deaths, deathsPerHundred: (100 * deaths) / Math.max(1, landed) };
}

/** Deaths in three years that the finished town of the same seed did not have, for each hundred. */
function moreDeaths(life: Life, finished: Summary): number {
  const twin = finished.own.find(({ seed }) => seed === life.seed);
  return (100 * (life.deathsInThreeYears - (twin?.deathsInThreeYears ?? 0))) / life.landed;
}

/** Everything that a world fails at, in words. Empty when it passes. */
function faultsOf(finished: Summary, gradual: Summary): string[] {
  const faults: string[] = [];
  const share = ({ marks }: Summary, index: number): number =>
    marks[index]!.alive / Math.max(1, marks[index]!.known);
  const lost = 100 * (share(finished, 1) - share(gradual, 1));
  if (lost > MOST_POINTS_LOST)
    faults.push(`${Math.round(lost)} points fewer alive after five years`);
  const more = gradual.deathsPerHundred - finished.deathsPerHundred;
  if (more > MOST_MORE_DEATHS)
    faults.push(`${more.toFixed(1)} more deaths for every hundred who landed`);
  const bad = gradual.own.filter((life) => moreDeaths(life, finished) > MOST_MORE_DEATHS_IN_ONE);
  if ((100 * bad.length) / Math.max(1, gradual.own.length) > MOST_BAD_COLONIES)
    faults.push(`${bad.length} colonies with many more deaths than their finished twin`);
  MARKS.forEach((year, index) => {
    const least = LEAST_PEOPLE[year];
    const [was, is] = [finished.marks[index]!, gradual.marks[index]!];
    if (least !== undefined && is.known > 0 && is.size < least * was.size)
      faults.push(`${is.size} people after ${year} years instead of ${was.size}`);
  });
  const halts = ({ own }: Summary): number =>
    own.filter(({ longestHalt }) => longestHalt >= HALT_DAYS).length;
  if (halts(gradual) > halts(finished))
    faults.push(`${halts(gradual)} colonies that could not build for ${HALT_DAYS} days`);
  for (const { founding, seed, unexplained } of [...finished.own, ...gradual.own])
    if (unexplained !== null)
      faults.push(`${founding} ${seed}: ${unexplained}, and nothing explains it`);
  return faults;
}

/** One line for each world and founding, whether the world passes, and its worst colony. */
function summarize(world: string, lives: readonly Life[]): string[] {
  const finished = summaryOf(lives, world, 'finished');
  const gradual = summaryOf(lives, world, 'gradual');
  const lines = [finished, gradual].map(({ own, marks, deaths, deathsPerHundred }, index) => {
    const nights = own.flatMap(({ lastNightAboard }) => lastNightAboard ?? []);
    return [
      world.padEnd(13),
      FOUNDINGS[index]!.padEnd(9),
      ...marks.map(({ alive, known, size }) => `${alive}/${known} (${size})`.padStart(16)),
      `${deaths} (${deathsPerHundred.toFixed(1)})`.padStart(12),
      (nights.length > 0 ? String(median(nights)) : '').padStart(8),
    ].join('');
  });
  const faults = faultsOf(finished, gradual);
  const worst = [...gradual.own].sort(
    (a, b) => moreDeaths(b, finished) - moreDeaths(a, finished) || b.longestHalt - a.longestHalt,
  )[0];
  const apart = gradual.own.map((life) => moreDeaths(life, finished));
  const worse = apart.filter((more) => more > MOST_MORE_DEATHS_IN_ONE).length;
  const better = apart.filter((more) => more < -MOST_MORE_DEATHS_IN_ONE).length;
  lines.push(
    `${world.padEnd(13)}${faults.length === 0 ? 'passes' : `FAILS: ${faults.join('; ')}`}`,
    ...(worst
      ? [
          `${''.padEnd(13)}worst: seed ${worst.seed}, ${worst.deathsInThreeYears} of ${worst.landed} dead in three years, ${Math.round(moreDeaths(worst, finished))} in a hundred more than its finished twin, no way to build for ${worst.longestHalt} days`,
          `${''.padEnd(13)}many more deaths than the finished twin: ${worse}, many fewer: ${better}`,
        ]
      : []),
  );
  return lines;
}

async function main(): Promise<void> {
  const worlds = option('only', [TRIAL_WORLD, ...PRESETS.map(({ id }) => id)].join(',')).split(',');
  const seeds = Number(option('seeds', '200'));
  const century = Math.min(seeds, Number(option('century', '60')));
  const crew = Number(option('crew', '0')) || null;
  const jobs: Job[] = [];
  // The long lives first, so that no core waits for the last one at the end.
  for (let seed = 1; seed <= seeds; seed += 1)
    for (const world of worlds)
      for (const founding of FOUNDINGS)
        jobs.push({ world, founding, seed, years: seed <= century ? 100 : 30, crew });
  const threads = Math.min(jobs.length, Number(option('threads', String(availableParallelism()))));
  const lives = await runAll(jobs, threads);
  const heads = MARKS.map((year) => `year ${year}`.padStart(16)).join('');
  console.log(
    `${'world'.padEnd(13)}${'founding'.padEnd(9)}${heads}${'deaths'.padStart(12)}${'aboard'.padStart(8)}`,
  );
  for (const world of worlds) console.log(summarize(world, lives).join('\n'));
  console.log(
    'Alive of all, with the median of people. Deaths: in the first three years, all colonies together, and for every hundred who landed. Aboard: the median of the last day on which somebody slept in the ship.',
  );
  const out = option('out', '');
  if (out) writeFileSync(out, `${JSON.stringify(lives, null, 1)}\n`);
}

if (isMainThread) await main();
else parentPort!.on('message', (job: Job) => parentPort!.postMessage(live(job)));
