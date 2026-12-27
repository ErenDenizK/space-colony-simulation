/**
 * Keeps the shared colony: stores it, hands it to new rules, and rehearses it.
 *
 *   node tools/shared.ts begin <folder>             the first release: note the plan
 *   node tools/shared.ts advance <folder>           the old code lives on to the last full step
 *   node tools/shared.ts adopt <folder>             the new code takes over from there
 *   node tools/shared.ts check <folder> --margin 30 may this be published now?
 *   node tools/shared.ts rehearse --lucks 40 --years 300 --crew 80 --cargo 900
 *   node tools/shared.ts fixture                    a colony of these rules, for later tests
 *
 * `docs/decisions/0027-the-shared-colony.md` says in which order a release runs them. Nothing
 * here needs an installed package, so an old commit only has to be checked out.
 *
 * With `--rehearsal <luck>`, `begin` notes a colony that only tries things out. For such a
 * folder, and only for that, `--now <time>` moves the clock and `--commit <name>` the name of
 * the code.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { livingUntil, RULES_VERSION } from '../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../src/core/colony/types.ts';
import {
  foundShared,
  rehearsalOf,
  SharedLife,
  writeCheckpoint,
  type SharedIndex,
  type SharedPlan,
} from '../src/core/shared.ts';
import { fingerprintOf, GRADUAL_REHEARSAL, REHEARSAL } from './fingerprint.ts';
import { advance, begin, checkFresh, handOver, readIndex } from './shared-store.ts';

const ROOT = new URL('..', import.meta.url);
const [command = '', ...rest] = isMainThread ? process.argv.slice(2) : [];

function option(name: string): string | undefined {
  const index = rest.indexOf(`--${name}`);
  if (index < 0) return undefined;
  const value = rest[index + 1];
  if (value === undefined) throw new Error(`--${name} needs a value.`);
  return value;
}

function numberOption(name: string, fallback: number): number {
  const value = Number(option(name) ?? fallback);
  if (!Number.isFinite(value)) throw new Error(`--${name} needs a number.`);
  return value;
}

/** What `shared/colony.json` says. Only Eren sets the date in it. */
type ColonyFile = Omit<SharedPlan, 'begins' | 'rehearsal'> & { begins: string | null };

function colonyFile(): ColonyFile {
  return JSON.parse(readFileSync(new URL('shared/colony.json', ROOT), 'utf8')) as ColonyFile;
}

/** The commit of this checkout. Its code must be exactly that commit's, or the name would lie. */
function commitHere(): string {
  const git = (...words: string[]): string =>
    execFileSync('git', words, { cwd: ROOT, encoding: 'utf8' }).trim();
  const changed = git('status', '--porcelain', '--', 'src/core', 'shared', 'tools');
  if (changed) throw new Error(`This checkout differs from its commit:\n${changed}`);
  return git('rev-parse', 'HEAD');
}

/** Time and name of the code. Only a rehearsal may be told other ones. */
function circumstances(rehearsal: boolean): { now: number; commit: string } {
  const now = option('now');
  const commit = option('commit');
  if (!rehearsal && (now !== undefined || commit !== undefined))
    throw new Error('--now and --commit are for rehearsals. Nobody runs the real colony ahead.');
  const millis = now === undefined ? Date.now() : Date.parse(now);
  if (Number.isNaN(millis)) throw new Error(`"${now}" is not a time.`);
  return { now: millis, commit: commit ?? commitHere() };
}

function keep(folder: string): void {
  const known = readIndex(folder);
  const luck = option('rehearsal');
  const rehearsal = known ? known.plan.rehearsal : luck === undefined ? undefined : Number(luck);
  const { now, commit } = circumstances(rehearsal !== undefined);
  const { begins, ...parts } = colonyFile();
  if (rehearsal === undefined && begins === null) {
    throw new Error('No date is set in shared/colony.json, so there is no colony to keep.');
  }
  const plan: SharedPlan =
    rehearsal === undefined ? { ...parts, begins: begins! } : rehearsalOf(parts, rehearsal);

  if (command === 'check') {
    checkFresh(folder, now, numberOption('margin', 30));
    console.log('Yes, this can be published now.');
    return;
  }
  const index: SharedIndex =
    command === 'begin'
      ? begin(folder, plan, commit)
      : command === 'advance'
        ? advance(folder, now, commit)
        : handOver(folder, plan, now, commit);
  console.log(
    `Day ${index.day}, rules ${index.rules}, commit ${index.commit.slice(0, 12)}, ${index.file ?? 'no checkpoint yet'}`,
  );
}

type Place = Omit<ColonyFile, 'begins'>;

/** What became of one rehearsal, at each of some years. */
interface Rehearsed {
  luck: number;
  endYear: number | null;
  people: number[];
  megabytes: number;
  packedMegabytes: number;
  seconds: number;
}

const MARKS = [1, 10, 30, 100, 200, 300];

function rehearse(luck: number, years: number, place: Place): Rehearsed {
  const start = performance.now();
  const context = foundShared(rehearsalOf(place, luck));
  const people = MARKS.filter((year) => year <= years).map((year) => {
    livingUntil(context, year * DAYS_PER_YEAR);
    return context.state.people.filter((person) => person.end === null).length;
  });
  livingUntil(context, years * DAYS_PER_YEAR);
  const { outcome } = context.state;
  const seconds = (performance.now() - start) / 1000;
  const text = writeCheckpoint(context, [{ from: 0, rules: RULES_VERSION, commit: 'this' }]);
  return {
    luck,
    endYear: outcome ? outcome.day / DAYS_PER_YEAR : null,
    people,
    megabytes: text.length / 1e6,
    packedMegabytes: gzipSync(text).length / 1e6,
    seconds,
  };
}

function middle(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
}

async function rehearseMany(): Promise<void> {
  const count = numberOption('lucks', 40);
  const first = numberOption('first', 1);
  const years = numberOption('years', 300);
  const threads = Math.min(numberOption('threads', 2), count);
  const lucks = Array.from({ length: count }, (_, index) => first + index);
  const { world, ...planned } = colonyFile();
  const place: Place = {
    world,
    crew: numberOption('crew', planned.crew),
    cargoTonnes: numberOption('cargo', planned.cargoTonnes),
  };
  const runs: Rehearsed[] = [];
  await Promise.all(
    Array.from({ length: threads }, async (_, thread) => {
      const mine = lucks.filter((_luck, index) => index % threads === thread);
      const worker = new Worker(new URL(import.meta.url), { workerData: { mine, years, place } });
      await new Promise<void>((resolve, reject) => {
        worker.on('message', (run: Rehearsed) => {
          runs.push(run);
          const end = run.endYear === null ? '' : `  ends in year ${run.endYear.toFixed(0)}`;
          console.log(
            `luck ${run.luck}: ${run.people.join(' ')} people, ${run.megabytes.toFixed(1)} MB (${run.packedMegabytes.toFixed(2)} packed), ${run.seconds.toFixed(1)} s${end}`,
          );
        });
        worker.on('error', reject);
        worker.on('exit', () => resolve());
      });
    }),
  );
  console.log(`\nRules ${RULES_VERSION}, ${JSON.stringify(rehearsalOf(place))}`);
  for (const [index, year] of MARKS.filter((mark) => mark <= years).entries()) {
    const alive = runs.map((run) => run.people[index]!).filter((people) => people > 0);
    console.log(
      `year ${year}: ${alive.length} of ${runs.length} alive, middle ${middle(alive)} people, at most ${Math.max(0, ...alive)}`,
    );
  }
  console.log(
    `after ${years} years: at most ${Math.max(...runs.map((run) => run.megabytes)).toFixed(1)} MB, packed ${Math.max(...runs.map((run) => run.packedMegabytes)).toFixed(2)} MB; middle ${middle(runs.map((run) => run.seconds)).toFixed(1)} s`,
  );
}

/** Old enough for deaths, partings, storms, and rules, and still a small file. */
const FIXTURE_YEARS = 25;
/** A day on which many people still sleep in the ship. */
const GRADUAL_FIXTURE_DAY = 300;

/**
 * Stores two colonies of these rules, so that every later version proves that their past is safe:
 * an old one, and one that still builds its first town, with people aboard and open sites.
 */
function writeFixture(): void {
  const folder = new URL('test/fixtures/', ROOT);
  mkdirSync(folder, { recursive: true });
  const eras = [{ from: 0, rules: RULES_VERSION, commit: commitHere() }];
  const path = new URL('shared-fingerprints.json', folder);
  let known: Record<string, string> = {};
  try {
    known = JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>;
  } catch {
    // The first one.
  }
  const store = (name: string, plan: SharedPlan, day: number): void => {
    const life = new SharedLife(plan);
    const text = writeCheckpoint(life.on(day), eras);
    writeFileSync(new URL(`shared-rules-${name}.json.gz`, folder), gzipSync(text, { level: 9 }));
    known[name] = fingerprintOf(life.on(30 * DAYS_PER_YEAR).state);
    console.log(`Rules ${name}: ${known[name]}`);
  };
  store(String(RULES_VERSION), REHEARSAL, FIXTURE_YEARS * DAYS_PER_YEAR);
  store(`${RULES_VERSION}-gradual`, GRADUAL_REHEARSAL, GRADUAL_FIXTURE_DAY);
  writeFileSync(path, `${JSON.stringify(known, null, 2)}\n`);
}

if (!isMainThread) {
  const { mine, years, place } = workerData as { mine: number[]; years: number; place: Place };
  for (const luck of mine) parentPort!.postMessage(rehearse(luck, years, place));
} else if (command === 'rehearse') await rehearseMany();
else if (command === 'fixture') writeFixture();
else if (['begin', 'advance', 'adopt', 'check'].includes(command) && rest[0]) keep(rest[0]);
else {
  throw new Error(
    'Usage: node tools/shared.ts begin|advance|adopt|check <folder>, rehearse, fixture',
  );
}
