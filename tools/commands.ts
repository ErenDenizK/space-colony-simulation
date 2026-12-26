/**
 * Measures what each command of a visitor changes: the same colonies with and without it.
 *
 *   node tools/commands.ts --only mars,titan --seeds 24 --year 20 --years 100 --threads 4
 *
 * Every row compares pairs that share everything up to the command. `p` is a sign test over the
 * pairs, by how many years people have lived there from the command to the end.
 */

import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { commandsAt, type Command, type Thing } from '../src/core/colony/commands.ts';
import { continueColony, runColonyUntil } from '../src/core/colony/engine.ts';
import { askedOf } from '../src/core/colony/questions.ts';
import { DAYS_PER_YEAR, type ColonyState, type StructureKind } from '../src/core/colony/types.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { findPreset, PRESETS } from '../src/core/planet/presets.ts';

interface Job {
  world: string;
  seed: number;
  day: number;
  years: number;
}

interface Life {
  alive: boolean;
  people: number;
  /** Years that people have lived there since the command, all of them together. */
  lived: number;
}

interface Pair {
  world: string;
  seed: number;
  command: string;
  was: Life;
  now: Life;
}

/** Kinds of buildings that are pointed at, the first one of each. */
const POINTED: readonly StructureKind[] = ['water-plant', 'greenhouse', 'house', 'workshop'];
const PLACES: readonly Thing[] = ['sky', 'star', 'ground', 'people', 'pad'];

function lifeOf({ people, outcome, clock }: ColonyState, day: number): Life {
  let days = 0;
  for (const { arrivedDay, end } of people)
    days += Math.max(0, (end?.day ?? clock.day) - Math.max(day, arrivedDay));
  return {
    alive: outcome?.kind === 'alive',
    people: people.filter(({ end }) => end === null).length,
    lived: days / DAYS_PER_YEAR,
  };
}

function measure({ world, seed, day, years }: Job): Pair[] {
  const experiment = createExperiment(findPreset(world), seed, {}, years);
  const shared = runColonyUntil(experiment, day);
  if (shared.state.outcome) return [];
  const { state } = shared;
  const first = (kind: StructureKind): number[] =>
    state.structures
      .filter((one) => one.kind === kind && one.status === 'working')
      .slice(0, 1)
      .map(({ id }) => id);
  const named = (command: Command, kind?: string): [string, Command] => {
    const { intervention } = command;
    const load =
      intervention.kind === 'send-ship'
        ? ` ${intervention.people ? 'people' : intervention.tonnes ? 'spares' : 'reactors'}`
        : '';
    return [`${intervention.kind}${load}${kind ? ` ${kind}` : ''}`, command];
  };
  const commands = [
    ...PLACES.flatMap((thing) =>
      commandsAt(state, experiment, day, thing).map((one) => named(one)),
    ),
    ...POINTED.flatMap((kind) =>
      first(kind).flatMap((id) =>
        commandsAt(state, experiment, day, id).map((one) => named(one, kind)),
      ),
    ),
  ];
  const was = lifeOf(continueColony(shared, experiment).state, day);
  return commands.map(([command, question]) => ({
    world,
    seed,
    command,
    was,
    now: lifeOf(continueColony(shared, askedOf(experiment, question, true, null)).state, day),
  }));
}

/** Chance that fair coins split at least so unevenly. */
function signTest(better: number, worse: number): number {
  const all = better + worse;
  let sum = 0;
  let ways = 1;
  for (let k = 0; k <= Math.min(better, worse); k += 1) {
    sum += ways;
    ways = (ways * (all - k)) / (k + 1);
  }
  return Math.min(1, (2 * sum) / 2 ** all);
}

function print(pairs: readonly Pair[]): void {
  const rows = new Map<string, Pair[]>();
  for (const pair of pairs) {
    const key = `${pair.world.padEnd(13)}${pair.command.padEnd(30)}`;
    rows.set(key, [...(rows.get(key) ?? []), pair]);
  }
  const median = (values: number[]): number => values.sort((a, b) => a - b)[values.length >> 1]!;
  for (const [key, group] of [...rows].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const more = group.filter(({ was, now }) => now.lived > 1.02 * was.lived).length;
    const less = group.filter(({ was, now }) => now.lived < 0.98 * was.lived).length;
    const alive = (which: 'was' | 'now'): number => group.filter((one) => one[which].alive).length;
    const change = median(group.map(({ was, now }) => (100 * (now.lived - was.lived)) / was.lived));
    console.log(
      `${key} pairs ${String(group.length).padStart(3)}  alive ${alive('was')} -> ${alive('now')}` +
        `  lived ${change >= 0 ? '+' : ''}${change.toFixed(1)}%  more ${more} less ${less}` +
        `  p ${signTest(more, less).toFixed(3)}`,
    );
  }
}

function option(name: string, fallback: number): number {
  const index = process.argv.indexOf(`--${name}`);
  return index < 0 ? fallback : Number(process.argv[index + 1]);
}

async function main(): Promise<void> {
  const chosen = process.argv.indexOf('--only');
  const worlds = chosen < 0 ? PRESETS.map(({ id }) => id) : process.argv[chosen + 1]!.split(',');
  const day = Math.floor((option('year', 20) * DAYS_PER_YEAR) / 10) * 10;
  const [from, years] = [option('first', 1), option('years', 100)];
  const jobs: Job[] = Array.from({ length: option('seeds', 24) }, (_, i) => i + from).flatMap(
    (seed) => worlds.map((world) => ({ world, seed, day, years })),
  );
  const pairs: Pair[] = [];
  const threads = Math.min(option('threads', availableParallelism()), jobs.length);
  await Promise.all(
    Array.from({ length: threads }, (_, thread) => {
      const worker = new Worker(new URL(import.meta.url), {
        workerData: jobs.filter((_, index) => index % threads === thread),
      });
      worker.on('message', (part: Pair[]) => {
        pairs.push(...part);
        // Whoever reads along sees each pair at once, and a run that is stopped leaves something.
        for (const pair of part) console.error(JSON.stringify(pair));
      });
      return new Promise<void>((resolve, reject) => {
        worker.once('exit', () => resolve());
        worker.once('error', reject);
      });
    }),
  );
  print(pairs);
  for (const world of worlds) {
    const lived = new Set(pairs.filter((pair) => pair.world === world).map(({ seed }) => seed))
      .size;
    const gone = jobs.length / worlds.length - lived;
    if (gone > 0) console.log(`${world}: ${gone} colonies were gone before that day`);
  }
}

if (isMainThread) await main();
else for (const job of workerData as Job[]) parentPort?.postMessage(measure(job));
