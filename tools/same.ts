/**
 * Proves that a change of the code changes no colony: lets the same colonies live under this
 * checkout and under another one, and compares everything that the other one writes down.
 *
 *   git worktree add ../before <commit>
 *   node tools/same.ts ../before --seeds 6 --years 100
 *
 * New fields are allowed, and nothing else is. All presets run, or those named with `--only`.
 * `--gradual` lets them build their towns themselves, and `--threads` limits the load. A work crew
 * lands everywhere, because rules before 20 know nobody else.
 */

import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { runColony } from '../src/core/colony/engine.ts';
import type { ColonyParameters, ColonyState } from '../src/core/colony/types.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { PRESETS, findPreset } from '../src/core/planet/presets.ts';

interface Core {
  runColony: typeof runColony;
  createExperiment: typeof createExperiment;
  findPreset: typeof findPreset;
}

interface Job {
  world: string;
  seed: number;
  years: number;
  isGradual: boolean;
}

interface Result extends Job {
  /** Where the two differ, or null. */
  at: string | null;
  people: number;
  events: number;
}

/** The first place where something that was written down before is another one now. */
function difference(was: unknown, is: unknown, path: string): string | null {
  if (typeof was !== 'object' || was === null)
    return was === is ? null : `${path}: ${JSON.stringify(was)} is now ${JSON.stringify(is)}`;
  if (typeof is !== 'object' || is === null) return `${path}: gone`;
  if (Array.isArray(was) && was.length !== (is as unknown[]).length)
    return `${path}: ${was.length} entries are now ${(is as unknown[]).length}`;
  for (const [key, value] of Object.entries(was)) {
    const found = difference(value, (is as Record<string, unknown>)[key], `${path}.${key}`);
    if (found) return found;
  }
  return null;
}

async function coreOf(folder: string): Promise<Core> {
  const from = (file: string): Promise<unknown> =>
    import(pathToFileURL(resolve(folder, 'src/core', file)).href);
  const modules = await Promise.all(
    ['colony/engine.ts', 'experiment.ts', 'planet/presets.ts'].map(from),
  );
  return Object.assign({}, ...(modules as object[])) as Core;
}

function option(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index < 0 ? fallback : (process.argv[index + 1] ?? fallback);
}

async function main(): Promise<void> {
  const [folder] = process.argv.slice(2);
  if (!folder || folder.startsWith('--')) throw new Error('Usage: node tools/same.ts <checkout>');
  const worlds = option('only', PRESETS.map(({ id }) => id).join(',')).split(',');
  const seeds = Number(option('seeds', '6'));
  const years = Number(option('years', '100'));
  const isGradual = process.argv.includes('--gradual');
  const jobs: Job[] = Array.from({ length: seeds }, (_, i) =>
    worlds.map((world) => ({ world, seed: i + 1, years, isGradual })),
  ).flat();
  const threads = Math.min(Number(option('threads', String(availableParallelism()))), jobs.length);
  let different = 0;
  await Promise.all(
    Array.from({ length: threads }, async (_, thread) => {
      const mine = jobs.filter((_job, index) => index % threads === thread);
      const worker = new Worker(new URL(import.meta.url), { workerData: { folder, mine } });
      await new Promise<void>((done, reject) => {
        worker.on('message', ({ world, seed, at, people, events }: Result) => {
          if (at) different += 1;
          console.log(`${world} ${seed}: ${people} people, ${events} log lines, ${at ?? 'same'}`);
        });
        worker.on('error', reject);
        worker.on('exit', () => done());
      });
    }),
  );
  console.log(`${jobs.length} colonies over ${years} years, ${different} of them differ.`);
  if (different > 0) process.exitCode = 1;
}

if (isMainThread) await main();
else {
  const { folder, mine } = workerData as { folder: string; mine: Job[] };
  const before = await coreOf(folder);
  for (const job of mine) {
    const live = (core: Core, crew: Partial<ColonyParameters>): ReturnType<typeof runColony> =>
      core.runColony({
        ...core.createExperiment(core.findPreset(job.world), job.seed, crew, job.years),
        ...(job.isGradual ? { founding: 'gradual' } : {}),
      });
    // Rules before 20 do not read who lands, and later ones would send families where no ship flies.
    const [was, state] = [before, { runColony, createExperiment, findPreset }].map(
      (core) => live(core, { party: 'crew' }).state,
    ) as [ColonyState, ColonyState];
    parentPort!.postMessage({
      ...job,
      at: difference(was, state, 'state'),
      people: was.people.length,
      events: was.log.length,
    } satisfies Result);
  }
}
