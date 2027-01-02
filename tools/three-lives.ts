/**
 * Lets one crew land at each place that the page shows on a planet, and says what differs between the
 * lives there. The limits stand in `docs/decisions/0097-choose-where-the-ship-comes-down.md`.
 *
 *   node tools/three-lives.ts mars maren trappist-1e r1 r2 r3 --seeds 24 [--all]
 *
 * `--all` takes every proposed place instead of the three. `output/three-lives.json` holds every run.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { runColony } from '../src/core/colony/engine.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { landedAt, writePoint } from '../src/core/land/point.ts';
import { placesFor, prospectAt, verdictOn } from '../src/core/land/prospects.ts';
import { proposePlaces } from '../src/core/land/proposals.ts';
import { generatePlanet } from '../src/core/planet/generate.ts';
import type { Planet, Point } from '../src/core/planet/parameters.ts';
import { PRESETS } from '../src/core/planet/presets.ts';

const YEARS = 60;
const EARLY = 30 * 365;

interface Job {
  planet: string;
  place: number;
  point: Point;
  seed: number;
}

export interface Life extends Job {
  years: number;
  isAlive: boolean;
  /** People in year 30. */
  people: number;
  /** Deaths in the first 30 years, and of what. */
  deaths: number;
  causes: Record<string, number>;
  structures: Record<string, number>;
  /** Wanted power for each person, and the share of it that was there, in the mean of the first 30 years. */
  kilowatts: number;
  served: number;
}

const planetOf = (id: string): Planet =>
  PRESETS.find((one) => one.id === id) ?? generatePlanet(Number(id.slice(1)));

function live(job: Job): Life {
  const planet = landedAt(planetOf(job.planet), job.point);
  const { state } = runColony(createExperiment(planet, job.seed, {}, YEARS));
  const dead = state.people.filter(({ end }) => end?.kind === 'died' && end.day <= EARLY);
  const causes: Record<string, number> = {};
  for (const { end } of dead) {
    const why = String(end!.cause);
    causes[why] = (causes[why] ?? 0) + 1;
  }
  const early = state.history.filter(({ day, population }) => day <= EARLY && population > 0);
  const mean = (of: (sample: (typeof early)[number]) => number): number =>
    early.reduce((sum, sample) => sum + of(sample), 0) / Math.max(early.length, 1);
  const structures: Record<string, number> = {};
  for (const { kind } of state.structures) structures[kind] = (structures[kind] ?? 0) + 1;
  return {
    ...job,
    years: state.clock.day / 365,
    isAlive: state.outcome?.kind === 'alive',
    people: state.history.find(({ day }) => day >= EARLY)?.population ?? 0,
    deaths: dead.length,
    causes,
    structures,
    kilowatts: mean(({ powerDemand, population }) => powerDemand / population),
    served: mean(({ powerDemand, powerGeneration }) => Math.min(powerGeneration / powerDemand, 1)),
  };
}

/** Chance that so few of the pairs that differ point the rarer way, on both sides of a fair coin. */
export function signTest(differences: readonly number[]): number {
  const up = differences.filter((value) => value > 0).length;
  const down = differences.filter((value) => value < 0).length;
  const count = up + down;
  let chance = 0;
  let ways = 1;
  for (let i = 0; i <= Math.min(up, down); i += 1) {
    chance += ways / 2 ** count;
    ways = (ways * (count - i)) / (i + 1);
  }
  return Math.min(1, 2 * chance);
}

/** Which of the three signs of decision 0097 tell two places apart. */
export function apart(a: readonly Life[], b: readonly Life[]): string[] {
  const mean = (lives: readonly Life[], of: (life: Life) => number): number =>
    lives.reduce((sum, life) => sum + of(life), 0) / lives.length;
  const differs = (of: (life: Life) => number, isEnough: (x: number, y: number) => boolean) =>
    isEnough(mean(a, of), mean(b, of)) && signTest(a.map((life, i) => of(life) - of(b[i]!))) < 0.01;
  const share =
    (least: number) =>
    (x: number, y: number): boolean =>
      Math.abs(x - y) >= least * Math.max(x, y);
  return [
    ...(differs(
      ({ isAlive }) => Number(isAlive),
      (x, y) => Math.abs(x - y) >= 0.25,
    )
      ? ['alive']
      : []),
    ...(differs(({ people }) => people, share(0.2)) ? ['people'] : []),
    ...(differs(({ deaths }) => deaths, share(0.25)) ? ['deaths'] : []),
  ];
}

const totals = (all: readonly Record<string, number>[]): string =>
  Object.entries(
    all.reduce<Record<string, number>>((sum, one) => {
      for (const [key, count] of Object.entries(one)) sum[key] = (sum[key] ?? 0) + count;
      return sum;
    }, {}),
  )
    .sort((x, y) => y[1] - x[1])
    .slice(0, 5)
    .map(([key, count]) => `${key} ${(count / all.length).toFixed(1)}`)
    .join(', ');

async function main(): Promise<void> {
  const words = process.argv.slice(2);
  const at = words.indexOf('--seeds');
  const seeds = at < 0 ? 24 : Number(words.splice(at, 2)[1]);
  const planets = words.filter((word) => !word.startsWith('--'));
  const jobs: Job[] = [];
  const names = new Map<string, string[]>();
  const verdicts = new Map<string, string>();
  for (const planet of planets) {
    const world = planetOf(planet);
    const prospects = words.includes('--all')
      ? proposePlaces(world).map((one) => prospectAt(world, one))
      : placesFor(world);
    verdicts.set(planet, prospects.length > 0 ? verdictOn(prospects) : 'no ground');
    const places = prospects.map(({ proposal }) => proposal);
    names.set(
      planet,
      places.map(({ kind, point, because }) => `${kind} ${because.what} ${writePoint(point)}`),
    );
    places.forEach(({ point }, place) => {
      for (let seed = 1; seed <= seeds; seed += 1) jobs.push({ planet, place, point, seed });
    });
  }
  const lives = await new Promise<Life[]>((resolve) => {
    const done: Life[] = [];
    let next = 0;
    for (let i = 0; i < Math.min(availableParallelism(), jobs.length); i += 1) {
      const worker = new Worker(new URL(import.meta.url), { workerData: 'three-lives' });
      const give = (): void => {
        if (next < jobs.length) worker.postMessage(jobs[next++]);
        else void worker.terminate();
      };
      worker.on('message', (life: Life) => {
        done.push(life);
        if (done.length === jobs.length) resolve(done);
        give();
      });
      give();
    }
  });
  lives.sort((a, b) => a.seed - b.seed);
  mkdirSync('output', { recursive: true });
  writeFileSync('output/three-lives.json', JSON.stringify(lives));
  for (const planet of planets) {
    const places = names
      .get(planet)!
      .map((_, place) => lives.filter((life) => life.planet === planet && life.place === place));
    console.log(`\n${planet}, the page says: ${verdicts.get(planet)}`);
    places.forEach((group, i) => {
      const mean = (of: (life: Life) => number): number =>
        group.reduce((sum, life) => sum + of(life), 0) / group.length;
      console.log(
        `  ${i + 1} ${names.get(planet)![i]}: alive ${Math.round(100 * mean(({ isAlive }) => Number(isAlive)))} %, ` +
          `${mean(({ years }) => years).toFixed(0)} years, ${mean(({ people }) => people).toFixed(0)} people, ` +
          `${mean(({ deaths }) => deaths).toFixed(1)} deaths (${totals(group.map(({ causes }) => causes))}), ` +
          `${mean(({ kilowatts }) => kilowatts).toFixed(1)} kW each, ${Math.round(100 * mean(({ served }) => served))} % of it there`,
      );
    });
    for (let i = 0; i < places.length; i += 1)
      for (let k = i + 1; k < places.length; k += 1)
        console.log(
          `  ${i + 1} and ${k + 1}: ${apart(places[i]!, places[k]!).join(', ') || 'alike'}`,
        );
  }
}

if (!isMainThread && workerData === 'three-lives')
  parentPort!.on('message', (job: Job) => parentPort!.postMessage(live(job)));
else if (process.argv[1]?.endsWith('three-lives.ts')) await main();
