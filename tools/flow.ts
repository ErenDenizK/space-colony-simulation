/**
 * Visits the built page as a person would, and measures what that person feels: how long the first picture
 * takes, how long a click waits for its answer, and each time the picture stands still, with the cause of it.
 *
 *   npm run flow                                 builds the page and walks through it
 *   npm run flow -- <folder>                     the same, and writes `flow.json` into that folder
 *   npm run flow -- compare <a.json> <b.json>    two walks next to each other
 *
 * - `--build <folder>`: walks through a build that is there already. With `--at builds/<name>/`, it is a site with
 *   several, and this one is visited.
 * - `--address https://...`: walks through a page that is out.
 * - `--query ui=edges`: more of the address of the page.
 * - `--device tablet`, `large-tablet`: a page as large as on an iPad Pro of 11 or 13 inches. It is still the same browser.
 * - `--engine webkit`: the engine of Safari, if Playwright has installed it. It names fewer causes.
 * - `--visitor "new card"`, `"comes back"`: whether the card meets every program for the first time, or knows them
 *   from a visit before, which nobody measures. Each kind has limits of its own.
 * - `--profile`: names the places in the code that filled each gap, and what the card did for the first
 *   time. Everything is a little slower. Unless told otherwise, such a visitor has a new card, and others come
 *   back.
 * - `--net 50/20`: a road of 50 megabits in a second, on which each file waits 20 ms.
 * - `--until walk`: only the first steps, up to this one.
 * - `--limits <file>`: other limits than those in `tools/flow/limits.json`.
 * - `--card`, `--blind`: draws, or draws nothing. Without a real card it draws nothing unless told so,
 *   because the processor would do the work of the card and hide what the page does.
 *
 * It ends with an error if a number is over its limit, or if the page complains. Times from a machine without
 * a graphics card are true only for the work of its processor. In the cloud,
 * `node tools/workshop.ts flow <folder>` sends the walk to the Mac.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { build } from 'vite';
import {
  answersIn,
  broken,
  comparisonOf,
  freezesIn,
  limitsFor,
  tableOf,
  unknownIn,
  VISITORS,
  type AllLimits,
  type VisitorKind,
} from './flow/numbers.ts';
import type { Road } from './flow/serve.ts';
import { STEPS } from './flow/steps.ts';
import { DEVICES, walk, type Device, type Engine } from './flow/walk.ts';
import type { Written } from './flow/written.ts';
import { sourcesOf } from './publish/sources.ts';
import { takeTurn } from './turns.ts';

/** Gaps that are told at the end. */
const TOLD = 12;
const here = resolve(import.meta.dirname, '..');
const words = process.argv.slice(2);

const read = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
const flag = (name: string): boolean => {
  const at = words.indexOf(`--${name}`);
  if (at >= 0) words.splice(at, 1);
  return at >= 0;
};
const textAfter = (name: string): string | undefined => {
  const at = words.indexOf(`--${name}`);
  return at < 0 ? undefined : words.splice(at, 2)[1];
};
function oneOf<T extends string>(name: string, known: readonly T[], usual: T): T {
  const said = textAfter(name) ?? usual;
  if (!known.includes(said as T)) throw new Error(`--${name} can be ${known.join(', ')}.`);
  return said as T;
}

if (words[0] === 'compare') {
  const [before, after] = words.slice(1, 3).map((path) => read<Written>(path));
  if (!before || !after) throw new Error('Usage: node tools/flow.ts compare <a.json> <b.json>');
  for (const [name, one] of Object.entries({ before, after }))
    console.log(`${name}: ${one.commit} on ${one.card}, ${JSON.stringify(one.wish)}`);
  console.log(comparisonOf(before.steps, after.steps));
} else {
  await takeTurn();
  process.exitCode = await go();
}

function roadFrom(text: string): Road {
  const [megabits, delay = 0] = text.split('/').map(Number);
  if (!(megabits! > 0) || !(delay >= 0)) throw new Error('--net needs numbers such as 50/20.');
  return { megabits: megabits!, delay };
}

function known(ask: () => string): string {
  try {
    return ask().trim();
  } catch {
    return 'unknown';
  }
}

async function go(): Promise<number> {
  const isMac = process.platform === 'darwin';
  const [net, until, given] = [textAfter('net'), textAfter('until'), textAfter('build')];
  if (until !== undefined && !STEPS.includes(until))
    throw new Error(`--until can be ${STEPS.join(', ')}.`);
  const [at, address] = [textAfter('at'), textAfter('address')];
  const [draws, isBlind, profiles] = [flag('card'), flag('blind'), flag('profile')];
  const visitor = oneOf<VisitorKind>('visitor', VISITORS, profiles ? 'new card' : 'comes back');
  const all = read<AllLimits>(textAfter('limits') ?? `${here}/tools/flow/limits.json`);
  const limits = limitsFor(all, visitor);
  const slips = unknownIn(limits, STEPS);
  if (slips.length > 0) throw new Error(`Unknown names in the limits: ${slips.join(', ')}.`);
  const wish = {
    engine: oneOf<Engine>('engine', ['chromium', 'webkit'], 'chromium'),
    device: oneOf<Device>('device', Object.keys(DEVICES) as Device[], 'laptop'),
    query: textAfter('query') ?? '',
    isBlind: isBlind || (!isMac && !draws),
    visitor,
    profiles,
    ...(net && { road: roadFrom(net) }),
    ...(until && { until }),
    ...(at && { at }),
    ...(address && { address }),
  };
  const [folder = 'output/flow'] = words;
  if (words.length > 1 || folder.startsWith('--')) throw new Error(`Unknown: ${words.join(' ')}`);
  mkdirSync(folder, { recursive: true });

  // A build that is there already says itself what it was made from, or else nobody knows.
  const sources = known(() =>
    given !== undefined || address
      ? read<{ sources: string }>(join(given ?? '', at ?? '', 'build.json')).sources
      : sourcesOf(here),
  );
  const made = given ?? `${here}/output/flow/build`;
  if (given === undefined && !address)
    // The maps are fetched by nobody, and the walk needs them for the names of its causes.
    await build({
      root: here,
      logLevel: 'error',
      build: { outDir: made, emptyOutDir: true, sourcemap: 'hidden' },
    });
  const visited = await walk({ ...wish, build: resolve(made) }, ({ name, longest }) =>
    console.log(`${name}: longest gap ${longest.toFixed(0)} ms`),
  );
  const written: Written = {
    commit: known(() =>
      execFileSync('git', ['describe', '--always', '--dirty'], { cwd: here }).toString(),
    ),
    sources,
    at: new Date().toISOString(),
    machine: `${cpus()[0]?.model ?? 'unknown'}, ${cpus().length} cores`,
    wish,
    ...visited,
  };
  const path = `${folder}/flow.json`;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(written, null, 1));

  console.log(`\n${written.commit} on ${written.card}, ${written.machine}`);
  if (wish.isBlind) console.log('Nothing was drawn, so this is only the work of the processor.');
  console.log(`\n${tableOf(visited.steps)}`);
  console.log('Times without an s are in milliseconds. A stall stands out of the pace.\n');
  console.log(freezesIn(visited.freezes, TOLD));
  console.log(`\nThe slowest answers:\n${answersIn(visited.answers, TOLD)}`);
  const large = visited.largest.slice(0, 6).map(({ name, count, bytes }) => {
    return `${(bytes / 1e6).toFixed(0)} MB in ${count} of ${name}`;
  });
  console.log(`\nThe most on the card: ${large.join('; ')}`);
  const faults = [...visited.troubles, ...broken(visited.steps, limits)];
  if (faults.length > 0) console.log(`\n${faults.join('\n')}`);
  console.log(`\n${path}`);
  return faults.length > 0 ? 1 : 0;
}
