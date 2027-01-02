/**
 * Runs many colonies on many planets and prints what happened.
 *
 *   node tools/sweep.ts --presets --random 60 --seeds 20 --years 100
 *
 * The table is for people. `output/sweep.json` holds every run for closer work;
 * `--only mars,titan` takes some of the presets, `--name` gives that file another name, and
 * `--threads` limits the load.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { runColony } from '../src/core/colony/engine.ts';
import { writeReport } from '../src/core/colony/report.ts';
import type { ColonyContext, ColonyParameters } from '../src/core/colony/types.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { generatePlanet } from '../src/core/planet/generate.ts';
import type { Planet } from '../src/core/planet/parameters.ts';
import { derivePlanet } from '../src/core/planet/physics.ts';
import { PRESETS, findPreset } from '../src/core/planet/presets.ts';

interface Job {
  planetId: string;
  seed: number;
  years: number;
  colony: Partial<ColonyParameters>;
}

export interface RunSummary {
  planetId: string;
  seed: number;
  outcome: string;
  years: number;
  peak: number;
  final: number;
  born: number;
  arrived: number;
  left: number;
  trend: string;
  root: string;
  chain: string[];
  deaths: Record<string, number>;
  structures: Record<string, number>;
  /** Longest time without anything notable, in years. */
  quietYears: number;
  /** Days in which the last tenth-to-nine-tenths of the people were lost. Null while someone lives. */
  fallDays: number | null;
  events: number;
  milliseconds: number;
  /** Power, machines, and stores for one person, early and late. Rules that count twice show here. */
  perPerson: { year: number; kilowatts: number; buildings: number; partsKilograms: number }[];
  population: number[];
}

function planetOf(id: string): Planet {
  const preset = PRESETS.find((planet) => planet.id === id);
  return preset ?? generatePlanet(Number(id.replace('random-', '')));
}

/** How long the final fall took: from nine tenths of the people of ten years before to one tenth. */
function fallDays(context: ColonyContext): number {
  const end = context.state.clock.day;
  const aliveOn = (day: number): number =>
    context.state.people.filter(
      (person) => person.arrivedDay <= day && (person.end === null || person.end.day > day),
    ).length;
  const before = aliveOn(Math.max(0, end - 3650));
  let start = end;
  let stop = end;
  for (let day = end; day > 0; day -= 10) {
    const count = aliveOn(day);
    if (count <= before * 0.1) stop = day;
    if (count >= before * 0.9) {
      start = day;
      break;
    }
  }
  return stop - start;
}

function perPerson(context: ColonyContext, share: number): RunSummary['perPerson'] {
  const { history } = context.state;
  const sample = history[Math.floor(history.length * share)];
  if (!sample || sample.population < 10) return [];
  const each = (value: number): number => Number((value / sample.population).toPrecision(3));
  return [
    {
      year: Math.round(sample.day / 365),
      kilowatts: each(sample.powerDemand),
      buildings: each(sample.structures),
      partsKilograms: each(sample.partsKilograms),
    },
  ];
}

function runJob(job: Job): RunSummary {
  const start = performance.now();
  const context = runColony(
    createExperiment(planetOf(job.planetId), job.seed, job.colony, job.years),
  );
  const milliseconds = performance.now() - start;
  const report = writeReport(context);
  let last = 0;
  let quiet = 0;
  for (const event of context.state.log) {
    if (event.weight < 1) continue;
    quiet = Math.max(quiet, event.day - last);
    last = event.day;
  }
  return {
    planetId: job.planetId,
    seed: job.seed,
    outcome: report.outcome,
    years: report.years,
    peak: report.peakPopulation,
    final: report.finalPopulation,
    born: report.bornHere,
    arrived: report.arrived,
    left: report.left,
    trend: report.trend,
    root: report.chain.at(-1)?.text ?? '',
    chain: report.chain.map((step) => step.text),
    deaths: report.deaths as Record<string, number>,
    structures: report.structures as Record<string, number>,
    quietYears: quiet / 365,
    fallDays: report.outcome === 'alive' ? null : fallDays(context),
    events: context.state.log.filter((event) => event.weight >= 1).length,
    milliseconds,
    perPerson: [0.25, 0.6, 0.95].flatMap((share) => perPerson(context, share)),
    population: context.state.history
      .filter((_, index) => index % 18 === 0)
      .map((sample) => sample.population),
  };
}

/** All jobs, and the number of the next one that nobody has taken. */
interface Share {
  jobs: readonly Job[];
  next: Int32Array;
}

function runShare({ jobs, next }: Share): RunSummary[] {
  const runs: RunSummary[] = [];
  for (let job = jobs[Atomics.add(next, 0, 1)]; job; job = jobs[Atomics.add(next, 0, 1)])
    runs.push(runJob(job));
  return runs;
}

/** The two years in which most runs ended, and how many of them. Many mean that a clock ended them. */
function densest(years: readonly number[]): { from: number; count: number } {
  let best = { from: 0, count: 0 };
  for (const from of years) {
    const count = years.filter((year) => year >= from && year < from + 2).length;
    if (count > best.count) best = { from, count };
  }
  return best;
}

function option(name: string, fallback: number): number {
  const index = process.argv.indexOf(`--${name}`);
  return index < 0 ? fallback : Number(process.argv[index + 1]);
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function top(counts: Record<string, number>, limit: number): string {
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key, value]) => `${key} ${Math.round((100 * value) / Math.max(1, total))}%`)
    .join(', ');
}

function sumCounts(items: readonly Record<string, number>[]): Record<string, number> {
  const sum: Record<string, number> = {};
  for (const item of items) {
    for (const [key, value] of Object.entries(item)) sum[key] = (sum[key] ?? 0) + value;
  }
  return sum;
}

function printTable(runs: readonly RunSummary[], planetIds: readonly string[]): void {
  for (const id of planetIds) {
    const group = runs.filter((run) => run.planetId === id);
    const planet = planetOf(id);
    const facts = derivePlanet(planet.parameters);
    const share = (outcome: string): number =>
      Math.round((100 * group.filter((run) => run.outcome === outcome).length) / group.length);
    const ended = group.filter((run) => run.outcome !== 'alive');
    console.log(
      `\n${planet.name} (${id}): ${planet.summary}\n` +
        `  ${Math.round(facts.site.temperatureKelvin)} K, ${facts.site.pressureBar.toPrecision(2)} bar, light ${Math.round(facts.site.panelLight)} W/m², ships ${(facts.supply?.intervalYears ?? 0).toFixed(1)} y\n` +
        `  alive ${share('alive')}%  died out ${share('died-out')}%  abandoned ${share('abandoned')}%` +
        `  | end year ${ended.length ? Math.round(median(ended.map((run) => run.years))) : '-'}` +
        `  | peak ${median(group.map((run) => run.peak))}  final ${median(group.map((run) => run.final))} (max ${Math.max(...group.map((run) => run.final))})` +
        `  | quiet ${median(group.map((run) => run.quietYears)).toFixed(0)} y\n` +
        `  deaths: ${top(sumCounts(group.map((run) => run.deaths)), 6)}\n` +
        `  built: ${top(sumCounts(group.map((run) => run.structures)), 7)}\n` +
        `  roots: ${top(sumCounts(ended.map((run) => ({ [run.root]: 1 }))), 3)}`,
    );
  }
  const all = runs.length;
  const count = (outcome: string): number => runs.filter((run) => run.outcome === outcome).length;
  console.log(
    `\n${all} runs: alive ${Math.round((100 * count('alive')) / all)}%, died out ${Math.round((100 * count('died-out')) / all)}%, ` +
      `abandoned ${Math.round((100 * count('abandoned')) / all)}%. Median run ${Math.round(median(runs.map((run) => run.milliseconds)))} ms.`,
  );
  const ends = runs.filter((run) => run.outcome !== 'alive').map((run) => run.years);
  const { from, count: together } = densest(ends);
  console.log(
    `${together} of ${ends.length} endings fall into the two years from ${from.toFixed(1)}.`,
  );
  console.log(`Deaths: ${top(sumCounts(runs.map((run) => run.deaths)), 13)}`);
  console.log(
    `Roots of endings:\n  ${top(sumCounts(runs.filter((run) => run.outcome !== 'alive').map((run) => ({ [run.root]: 1 }))), 16).replaceAll('%, ', '%\n  ')}`,
  );
}

const COLONY_OPTIONS = ['crew', 'cargoTonnes', 'caution', 'ambition', 'training'] as const;
const OPTIONS = ['presets', 'only', 'random', 'first', 'seeds', 'years', 'threads', 'name'];

async function main(): Promise<void> {
  const known = [...OPTIONS, ...COLONY_OPTIONS].map((name) => `--${name}`);
  const strange = process.argv.filter((part) => part.startsWith('--') && !known.includes(part));
  if (strange.length > 0) {
    throw new Error(`Unknown option ${strange.join(', ')}. Known: ${known.join(', ')}.`);
  }
  const seeds = option('seeds', 20);
  const years = option('years', 100);
  const randomPlanets = option('random', 0);
  const firstPlanet = option('first', 1);
  const chosen = process.argv.indexOf('--only');
  const ids =
    chosen >= 0
      ? process.argv[chosen + 1]!.split(',').map((id) => findPreset(id).id)
      : process.argv.includes('--presets')
        ? PRESETS.map((planet) => planet.id)
        : [];
  for (let i = 0; i < randomPlanets; i += 1) ids.push(`random-${firstPlanet + i}`);
  const colony: Partial<ColonyParameters> = {};
  for (const key of COLONY_OPTIONS) {
    if (process.argv.includes(`--${key}`)) colony[key] = option(key, 0);
  }
  if (ids.length === 0) throw new Error('No planets. Use --presets, --only, or --random.');
  const jobs: Job[] = ids.flatMap((planetId) =>
    Array.from({ length: seeds }, (_, index) => ({ planetId, seed: index + 1, years, colony })),
  );
  const threads = Math.min(option('threads', availableParallelism()), jobs.length);
  // Large towns take a hundred times as long as small ones, so each thread takes the next job when
  // it is done with one.
  const next = new Int32Array(new SharedArrayBuffer(4));
  const parts = await Promise.all(
    Array.from(
      { length: threads },
      () =>
        new Promise<RunSummary[]>((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), {
            workerData: { jobs, next } satisfies Share,
          });
          worker.once('message', resolve);
          worker.once('error', reject);
        }),
    ),
  );
  const runs = parts.flat();
  const place = (run: RunSummary): number => ids.indexOf(run.planetId) * seeds + run.seed;
  runs.sort((a, b) => place(a) - place(b));
  mkdirSync('output', { recursive: true });
  const at = process.argv.indexOf('--name');
  const name = at < 0 ? 'sweep' : process.argv[at + 1];
  writeFileSync(`output/${name}.json`, JSON.stringify(runs));
  printTable(runs, ids);
}

if (isMainThread) await main();
else parentPort?.postMessage(runShare(workerData as Share));
