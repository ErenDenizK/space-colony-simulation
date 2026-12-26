/**
 * The gate that a slow founding has to pass: how many colonies live on, on each world, when the
 * town is finished on the day of the landing and when people build it themselves.
 *
 *   node tools/gate.ts                                  200 colonies each, 60 of them for a century
 *   node tools/gate.ts --seeds 24 --century 8 --threads 2 --only trial,maren
 *
 * It needs Node 22.18 or later and nothing else: a fresh clone without `npm install` is enough.
 * It uses all cores, unless `--threads` says otherwise. `--out gate.json` keeps every colony.
 *
 * A world passes when no more than five in a hundred colonies fewer are alive after five years,
 * and when nobody dies of thirst, bad air, cold, or hunger in the first 400 days without an event
 * that caused it.
 */

import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { livingUntil, foundColony } from '../src/core/colony/engine.ts';
import { DAYS_PER_YEAR, type DeathCause, type Experiment } from '../src/core/colony/types.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { PRESETS, findPreset } from '../src/core/planet/presets.ts';
import { TRIAL, sharedExperiment } from '../src/core/shared.ts';

const MARKS = [1, 5, 30, 100] as const;
const FOUNDINGS = ['finished', 'gradual'] as const;
type Founding = (typeof FOUNDINGS)[number];
/** The colony of the small window, which is a preset with a crew and a cargo of its own. */
const TRIAL_WORLD = 'trial';
const PATIENCE_DAYS = 400;
const MOST_POINTS_LOST = 5;
const BASIC: readonly DeathCause[] = ['thirst', 'suffocation', 'cold', 'heat', 'hunger'];

interface Job {
  world: string;
  founding: Founding;
  seed: number;
  years: number;
}

interface Life extends Job {
  /** People at each mark that this colony was run to. */
  people: number[];
  deathsInThreeYears: number;
  /** The first death for want of something basic that no event explains, or null. */
  unexplained: string | null;
  /** The last day on which anybody slept aboard, or null for a finished town. */
  lastNightAboard: number | null;
}

function experimentOf({ world, founding, seed, years }: Job): Experiment {
  const experiment =
    world === TRIAL_WORLD
      ? { ...sharedExperiment({ ...TRIAL, rehearsal: seed }), years: years + 1 }
      : createExperiment(findPreset(world), seed, {}, years + 1);
  return { ...experiment, founding };
}

function live(job: Job): Life {
  const context = foundColony(experimentOf(job));
  const { state } = context;
  const people = MARKS.filter((year) => year <= job.years).map((year) => {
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

/** One line for each world and founding, and whether the world passes. */
function summarize(world: string, lives: readonly Life[]): string[] {
  const share: Partial<Record<Founding, number>> = {};
  const lines = FOUNDINGS.map((founding) => {
    const own = lives.filter((life) => life.world === world && life.founding === founding);
    const cells = MARKS.map((year, index) => {
      const known = own.filter(({ people }) => people.length > index);
      const alive = known.filter(({ people }) => people[index]! > 0);
      if (year === 5) share[founding] = alive.length / Math.max(1, known.length);
      const size = median(alive.map(({ people }) => people[index]!));
      return `${alive.length}/${known.length} (${size})`.padStart(16);
    });
    const deaths = own.reduce((sum, life) => sum + life.deathsInThreeYears, 0);
    const nights = own.flatMap(({ lastNightAboard }) => lastNightAboard ?? []);
    const empty = founding === 'gradual' ? String(median(nights)) : '';
    return [
      world.padEnd(13),
      founding.padEnd(9),
      ...cells,
      String(deaths).padStart(8),
      empty.padStart(8),
    ].join('');
  });
  const lost = 100 * ((share.finished ?? 0) - (share.gradual ?? 0));
  const strange = lives.filter((life) => life.world === world && life.unexplained !== null);
  const passes = lost <= MOST_POINTS_LOST && strange.length === 0;
  lines.push(
    `${world.padEnd(13)}${passes ? 'passes' : 'FAILS'}: ${Math.round(lost)} points fewer alive after five years, ${strange.length} deaths that nothing explains`,
    ...strange.map(({ founding, seed, unexplained }) => `  ${founding} ${seed}: ${unexplained}`),
  );
  return lines;
}

async function main(): Promise<void> {
  const worlds = option('only', [TRIAL_WORLD, ...PRESETS.map(({ id }) => id)].join(',')).split(',');
  const seeds = Number(option('seeds', '200'));
  const century = Math.min(seeds, Number(option('century', '60')));
  const jobs: Job[] = [];
  // The long lives first, so that no core waits for the last one at the end.
  for (let seed = 1; seed <= seeds; seed += 1)
    for (const world of worlds)
      for (const founding of FOUNDINGS)
        jobs.push({ world, founding, seed, years: seed <= century ? 100 : 30 });
  const threads = Math.min(jobs.length, Number(option('threads', String(availableParallelism()))));
  const lives = await runAll(jobs, threads);
  const heads = MARKS.map((year) => `year ${year}`.padStart(16)).join('');
  console.log(`${'world'.padEnd(13)}${'founding'.padEnd(9)}${heads}  deaths  aboard`);
  for (const world of worlds) console.log(summarize(world, lives).join('\n'));
  console.log(
    'Alive of all, with the median of people. Deaths: in the first three years, all colonies together. Aboard: the median of the last day on which somebody slept in the ship.',
  );
  const out = option('out', '');
  if (out) writeFileSync(out, `${JSON.stringify(lives, null, 1)}\n`);
}

if (isMainThread) await main();
else parentPort!.on('message', (job: Job) => parentPort!.postMessage(live(job)));
