/**
 * Makes a build that somebody can enter, keeps it next to earlier ones, and brings an earlier one back.
 * Everything happens in `output/pages`, in one local commit, until `push` sends that to the branch `pages`.
 *
 *   npm run publish:pages -- make             builds the commit that lies here, and gives the build a name
 *   npm run publish:pages -- gate [part]      runs what the newest build has not passed yet, or one part
 *   npm run publish:pages -- passed <part> <folder>
 *                                             takes a result of the workshop for `tests`, `shaders`, or a walk
 *   npm run publish:pages -- seen "<words>"   notes who has looked at which pictures
 *   npm run publish:pages -- serve [port]     shows the site here, below the same path as on GitHub
 *   npm run publish:pages -- push             sends everything but builds that have not passed all of it
 *   npm run publish:pages -- lead <name>      lets the address of the site lead to this build
 *   npm run publish:pages -- back [name]      the same, to the build before or to an earlier one
 *   npm run publish:pages -- good <name>      Eren has called it good, so it stays
 *   npm run publish:pages -- tried "<words>"  notes how the current build did on the iPad
 *   npm run publish:pages -- list             says what there is, and what is not out yet
 *   npm run publish:pages -- drop             forgets everything that is not out yet
 *
 * After `lead`, `back`, `good`, and `tried`, `push` sends the change.
 *
 * - `--site <folder>`, `--remote <address>`: another folder, another repository. For trials.
 *
 * The parts of the gate are `words` (types, rules, format), `tests`, `shaders`, `walk` (somebody who comes
 * back), `first-walk` (on a card that is new to all programs), and `seen`. A new build can be entered at its own address once it is pushed. The address of the site goes on leading to the one before
 * until `lead`, so that somebody can walk through the new one there first. Section 4 of
 * `docs/working/builds.md` says why.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { AllLimits } from './flow/numbers.ts';
import { serveBuild } from './flow/serve.ts';
import type { Written } from './flow/written.ts';
import { Branch } from './publish/branch.ts';
import {
  faultOf,
  faultsOf,
  isWalk,
  missingIn,
  PARTS,
  WALKS,
  type Part,
  type Passed,
  type Result,
  type WalkPart,
} from './publish/gate.ts';
import {
  builtIn,
  buildsIn,
  earlier,
  layOut,
  lead,
  namesOf,
  nextName,
  readJson,
  settle,
  without,
  writeBuilt,
  type Builds,
  type Built,
} from './publish/site.ts';
import { checkedOf, cleanCommit, sourcesOf } from './publish/sources.ts';

/** The path of the site on GitHub, which is the name of the repository. */
const PATH = '/space-colony-simulation/';
const FACE = 'ui=edges';
/** Exit code of a tool that still waits or runs. See `tools/turns.ts`. */
const NOT_YET = 75;

const here = resolve(import.meta.dirname, '..');
const work = join(here, 'output', 'publish');
const words = process.argv.slice(2);
const textAfter = (name: string): string | undefined => {
  const at = words.indexOf(`--${name}`);
  return at < 0 ? undefined : words.splice(at, 2)[1];
};
const site = resolve(textAfter('site') ?? join(here, 'output', 'pages'));
const remote =
  textAfter('remote') ??
  execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: here, encoding: 'utf8' }).trim();
const [order = 'list', first, second] = words;
const now = (): string => new Date().toISOString();

const branch = new Branch(site, remote);
/** Runs a program of the project where everybody can read along. */
const run = (...all: string[]): void =>
  void execFileSync(all[0]!, all.slice(1), { cwd: here, stdio: 'inherit' });

function builds(): Builds {
  const found = buildsIn(site);
  if (!found) throw new Error('There is no build yet. `make` makes one.');
  return found;
}
const newest = (): Built => builtIn(site, builds().builds.at(-1)!.name);
function asked(name: string | undefined): string {
  if (!name) throw new Error(`Which one? There are ${namesOf(builds()).join(', ')}.`);
  return name;
}

async function makeOne(): Promise<void> {
  const commit = cleanCommit(here);
  if (!commit) throw new Error('A build comes from a commit, and something here is in none.');
  const at = now();
  const name = nextName(at.slice(0, 10), namesOf(buildsIn(site)));
  const made = join(work, 'made');
  rmSync(made, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  // The page reads these. See `src/app/numbers.ts` and `src/view/objects/library.ts`.
  Object.assign(process.env, {
    VITE_BUILD: name,
    VITE_COMMIT: commit,
    VITE_MODELS: '../../models/',
  });
  const { build } = await import('vite');
  await build({
    root: here,
    logLevel: 'error',
    build: { outDir: made, emptyOutDir: true, sourcemap: 'hidden' },
  });
  const [sources, checked] = [sourcesOf(here), checkedOf(here)];
  layOut(site, made, join(here, 'start'), join(work, 'maps', name), {
    ...{ name, commit, at, sources, checked, tablet: 'not tried on an iPad', gate: {} },
  });
  rmSync(made, { recursive: true });
  branch.commit(`build ${name} from ${commit}`);
  console.log(`${name} from ${commit}. The address of the site leads to ${builds().current}.`);
  tellGate();
}

function pass(part: Part, passed: Passed): void {
  const built = newest();
  writeBuilt(site, { ...built, gate: { ...built.gate, [part]: passed } });
  branch.commit(`build ${built.name}: ${part} passed`);
  console.log(`${built.name}: ${part} passed.`);
}

/** Reads the walk that lies in a folder, and lets it pass or says why not. */
function passWalk(part: WalkPart, folder: string): void {
  const walk = readJson<Written>(join(folder, 'flow.json'));
  const limits = readJson<AllLimits>(join(here, 'tools', 'flow', 'limits.json'));
  const faults = faultsOf(walk, limits, newest().sources, WALKS[part]);
  if (faults.length > 0) throw new Error(`The walk does not pass.\n${faults.join('\n')}`);
  const { at, card, machine, steps } = walk;
  pass(part, { ...{ at, how: `${walk.browser} on ${machine}` }, ...{ card, machine, steps } });
}

/** The workshop also runs single files, and its result does not say so. */
function isWholeSuite(log: string): void {
  const files = execFileSync('git', ['ls-files', 'test/*.test.ts', 'tools/*.test.ts'], {
    ...{ cwd: here, encoding: 'utf8' },
  });
  const all = files.trim().split('\n').length;
  const passed = Number(/Test Files .*?(\d+) passed/.exec(log)?.[1] ?? 0);
  if (passed < all) throw new Error(`Only ${passed} of ${all} files of tests ran.`);
}

/** Runs a part of the gate for the newest build, on this machine. */
function runPart(part: Part): void {
  const { name, commit } = newest();
  if (cleanCommit(here) !== commit)
    throw new Error(`${name} comes from ${commit}. Its gate needs that commit without a change.`);
  if (part === 'seen')
    throw new Error('Somebody has to look at the pictures, and then say `seen "<words>"`.');
  if (isWalk(part)) {
    const folder = join(work, part);
    const at = `builds/${name}/`;
    rmSync(folder, { recursive: true, force: true });
    try {
      const visitor = ['--visitor', WALKS[part], '--query', FACE];
      run('node', 'tools/flow.ts', folder, '--build', site, '--at', at, ...visitor);
    } catch (error) {
      if ((error as { status?: number }).status === NOT_YET)
        throw new Error(`The walk goes on by itself. After it: passed ${part} ${folder}`, {
          cause: error,
        });
      // In any other case it has said why, and `passWalk` says it once more.
    }
    passWalk(part, folder);
    return;
  }
  const all: Record<typeof part, string[]> = {
    words: ['typecheck', 'lint', 'format:check'],
    tests: ['test'],
    shaders: ['shaders'],
  };
  for (const script of all[part]) run('npm', 'run', '--silent', script);
  pass(part, { at: now(), how: 'here' });
}

function tellGate(): void {
  const { name, gate } = newest();
  const missing = missingIn(gate);
  console.log(`${name}: ${missing.length > 0 ? `misses ${missing.join(', ')}` : 'passed all'}.`);
}

function partFrom(word: string | undefined): Part {
  if (!PARTS.includes(word as Part)) throw new Error(`A part is one of ${PARTS.join(', ')}.`);
  return word as Part;
}

/** Sends what is ready. A build that still waits for its gate stays here and holds up nothing else. */
function push(): void {
  const all = builds();
  const out = JSON.parse(branch.sent('builds.json') ?? '{"builds":[]}') as Pick<Builds, 'builds'>;
  const isOut = new Set(out.builds.map(({ name }) => name));
  const held = namesOf(all).flatMap((name) => {
    const missing = isOut.has(name) ? [] : missingIn(builtIn(site, name).gate);
    return missing.length > 0 ? [{ name, why: `${name} misses ${missing.join(', ')}.` }] : [];
  });
  const stays = held.map(({ name }) => name);
  const why = held.map((one) => ` ${one.why}`).join('');
  if (stays.includes(all.current))
    throw new Error(`Nothing was sent, because the address would lead to ${all.current}.${why}`);
  const commit = branch.commitAfter(`the site leads to ${all.current}`, () => without(site, stays));
  if (branch.isOut(commit)) {
    console.log(`Nothing new can go out.${why}`);
    return;
  }
  branch.push(commit);
  console.log(`Sent. The address of the site leads to ${all.current} within ten minutes.`);
  if (stays.length > 0) console.log(`Still only here:${why}`);
}

const orders: Record<string, () => void | Promise<void>> = {
  make: makeOne,
  gate: () => {
    if (first) return runPart(partFrom(first));
    for (const part of missingIn(newest().gate)) if (part !== 'seen') runPart(part);
    tellGate();
  },
  passed: () => {
    const part = partFrom(first);
    if (!second) throw new Error('Usage: passed <tests | shaders | walk | first-walk> <folder>');
    if (isWalk(part)) return passWalk(part, second);
    const kind = { tests: 'test', shaders: 'shaders', words: null, seen: null }[part];
    if (kind === null) throw new Error(`The workshop does not check ${part}.`);
    const result = readJson<Result>(join(second, 'result.json'));
    const fault = faultOf(result, kind, newest().checked);
    if (fault) throw new Error(fault);
    if (part === 'tests') isWholeSuite(readFileSync(join(second, 'log.txt'), 'utf8'));
    pass(part, { at: now(), how: `workshop, job ${result.id}` });
  },
  seen: () => {
    if (!first) throw new Error('Who has looked at which pictures?');
    pass('seen', { at: now(), how: first });
  },
  tried: () => {
    if (!first) throw new Error('How did it do on the iPad?');
    const built = builtIn(site, builds().current);
    writeBuilt(site, { ...built, tablet: first });
    branch.commit(`build ${built.name}: tried on an iPad`);
  },
  lead: () => {
    lead(site, asked(first));
    branch.commit(`lead to ${first}`);
    console.log(`The address of the site leads to ${first} once this is pushed.`);
  },
  back: () => {
    const name = first ?? earlier(builds());
    lead(site, name);
    branch.commit(`go back to ${name}`);
    console.log(`The address of the site leads to ${name} once this is pushed.`);
  },
  good: () => {
    const name = asked(first);
    if (!namesOf(builds()).includes(name)) throw new Error(`There is no build ${name}.`);
    settle(site, { ...builds(), good: name });
    branch.commit(`build ${name} is good`);
  },
  push,
  drop: () => branch.drop(),
  serve: async () => {
    const { url } = await serveBuild(site, { path: PATH, port: Number(first ?? 4180) });
    console.log(url);
  },
  list: () => {
    const { current, good, builds: all } = builds();
    for (const { name, commit } of all) {
      const marks = [
        ...(name === current ? ['current'] : []),
        ...(name === good ? ['good'] : []),
        builtIn(site, name).tablet,
      ];
      console.log(`${name}  ${commit}  ${marks.join(', ')}`);
    }
    tellGate();
    if (branch.isLost)
      console.log(
        'The server has lost the branch. This is the only copy, and `push` sends it again.',
      );
    else console.log(branch.isAhead ? 'Something here is not out yet.' : 'All of this is out.');
  },
};

const does = orders[order];
try {
  if (!does) throw new Error(`Unknown: ${order}. One of ${Object.keys(orders).join(', ')}.`);
  if (!['drop', 'serve'].includes(order)) branch.catchUp();
  await does();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
