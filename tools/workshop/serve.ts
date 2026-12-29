/**
 * The workshop: takes jobs from the server, does them in worktrees of its own, and sends the results back.
 *
 * It stands on a computer with a real graphics card, and no session has to read or decide anything while
 * it works. It only runs the four things that `Kind` names, with the code of the commit that it was sent. Who
 * may push to the repository may therefore run code here, as with any of its branches.
 */

import { execFileSync, spawn } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  append,
  CLOSED,
  jobsSince,
  local,
  OPEN,
  RESULTS,
  textAt,
  treeOf,
  wordsOf,
  wordsSince,
  type Job,
} from './post.ts';

/** Seconds between two looks at the server while jobs come in, and once there have been none for a while. */
const LOOKS = { busy: 5, quiet: 15, after: 600 };
/** A job that has waited longer than this while the workshop was closed is no longer wanted. In minutes. */
const FRESH = 20;
/** Minutes after which a job is stopped. */
const LONGEST = 20;
/** Lines of its output that a job sends back. */
const SAID = 300;
/** Below this charge, in percent, a computer without a plug takes no jobs. */
const LEAST_CHARGE = 50;

/** How a job is done in its worktree. Returns its exit code. */
export type Work = (job: Job, slot: string, out: string, log: string) => Promise<number>;

export interface Workshop {
  /** The repository from which the workshop runs. */
  home: string;
  /** Jobs at the same time. */
  slots: number;
  work: Work;
  /** Says that no more jobs shall be taken. */
  isClosed: () => boolean;
  /** Seconds between two looks. */
  looks?: { busy: number; quiet: number; after: number };
}

const pause = (seconds: number): Promise<void> =>
  new Promise((done) => setTimeout(done, seconds * 1000));
const say = (...words: unknown[]): void => console.log(new Date().toISOString(), ...words);

/** Whether the computer has enough power to work. Nobody asks where that cannot be known. */
function hasPower(): boolean {
  if (process.platform !== 'darwin') return true;
  try {
    const said = execFileSync('pmset', ['-g', 'batt'], { encoding: 'utf8' });
    return said.includes('AC Power') || Number(/(\d+)%/.exec(said)?.[1] ?? 100) >= LEAST_CHARGE;
  } catch {
    return true;
  }
}

/** Brings the worktree of a slot to the commit of a job. */
function prepare(home: string, slot: string, sha: string): void {
  if (!existsSync(join(slot, '.git'))) {
    rmSync(slot, { recursive: true, force: true });
    local(home, ['worktree', 'prune']);
    local(home, ['worktree', 'add', '-q', '--detach', slot, sha]);
  }
  local(slot, ['checkout', '-q', '-f', '--detach', sha]);
  local(slot, ['clean', '-fdq']);
  const modules = join(slot, 'node_modules');
  if (!existsSync(modules) && existsSync(join(home, 'node_modules'))) {
    // On a Mac, a clone takes no room and no time, and nobody can spoil the cache of another.
    if (process.platform === 'darwin')
      execFileSync('cp', ['-Rc', join(home, 'node_modules'), modules]);
    else cpSync(join(home, 'node_modules'), modules, { recursive: true });
    copyFileSync(join(home, 'package-lock.json'), join(modules, '.workshop-lock'));
  }
  const wanted = textAt(join(slot, 'package-lock.json'));
  const mark = join(modules, '.workshop-lock');
  if (wanted !== null && wanted !== textAt(mark)) {
    execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: slot, stdio: 'ignore' });
    writeFileSync(mark, wanted);
  }
}

/** Runs a program until it ends or has taken too long, and writes what it says into a file. */
function runIn(slot: string, words: string[], log: string): Promise<number> {
  // The computer must not fall asleep over a job. This ends with it, and changes no setting.
  const all = process.platform === 'darwin' ? ['caffeinate', '-i', ...words] : words;
  // Not a session of its own, so its tools do not join a queue or look for a workshop themselves.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('CLAUDE')),
  );
  return new Promise((done) => {
    const child = spawn(all[0]!, all.slice(1), {
      cwd: slot,
      detached: true,
      env: { ...env, TURNS_TICKET: 'workshop' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const heard: string[] = [];
    const hear = (more: Buffer): void => {
      heard.push(more.toString());
    };
    child.stdout.on('data', hear);
    child.stderr.on('data', hear);
    const late = setTimeout(() => {
      heard.push(`\nStopped after ${LONGEST} minutes.\n`);
      // With everything that it has started, such as a browser.
      try {
        process.kill(-child.pid!, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    }, LONGEST * 60_000);
    child.on('error', (error) => heard.push(error.message));
    child.on('close', (code) => {
      clearTimeout(late);
      writeFileSync(log, heard.join('').trimEnd().split('\n').slice(-SAID).join('\n') + '\n');
      done(code ?? 1);
    });
  });
}

/** Every file and folder that `tools/shoot.ts` needs, except what makes the objects, which belongs to the code. */
export const DRAWERS = ['shoot.ts', 'turns.ts', 'look/drawn.ts', 'publish/sources.ts', 'workshop'];

/** Does a job as the project does it. The workshop draws with its own tool, so that older code can use the card too. */
export const workFrom =
  (home: string, testers: number): Work =>
  async (job, slot, out, log) => {
    if (job.kind === 'test')
      return runIn(
        slot,
        ['npx', 'vitest', 'run', `--maxWorkers=${testers}`, ...(job.files ?? [])],
        log,
      );
    if (job.kind === 'shaders') return runIn(slot, ['npm', 'run', 'shaders'], log);
    if (job.kind === 'flow')
      return runIn(slot, ['node', 'tools/flow.ts', out, ...wordsOf(job.walk ?? {})], log);
    const shots = join(slot, '.workshop', 'shots.json');
    writeFileSync(shots, JSON.stringify(job.shots));
    for (const tool of DRAWERS)
      cpSync(join(home, 'tools', tool), join(slot, 'tools', tool), { recursive: true });
    return runIn(slot, ['node', 'tools/shoot.ts', out, shots, job.pictures ?? 'jpg'], log);
  };

/** Does one job and sends its result. Whatever goes wrong becomes a result as well, so that nobody waits in vain. */
async function serveOne({ home, work }: Workshop, sha: string, job: Job, slot: string) {
  const began = Date.now();
  const aside = `${slot}-out`;
  rmSync(aside, { recursive: true, force: true });
  mkdirSync(aside, { recursive: true });
  const log = `${slot}-log.txt`;
  writeFileSync(log, '');
  let code = 1;
  try {
    prepare(home, slot, sha);
    code = await work(job, slot, aside, log);
  } catch (error) {
    writeFileSync(log, `${readFileSync(log, 'utf8')}\nThe workshop failed: ${String(error)}\n`);
  }
  // The result is public, and the folders of a computer often carry the name of a person.
  const said = readFileSync(log, 'utf8');
  writeFileSync(log, said.replaceAll(slot, '.').replaceAll(home, '.').replaceAll(homedir(), '~'));
  const seconds = Math.round((Date.now() - began) / 1000);
  const about = `${slot}-result.json`;
  writeFileSync(about, JSON.stringify({ id: job.id, kind: job.kind, code, seconds }));
  const files = new Map([
    ['log.txt', log],
    ['result.json', about],
  ]);
  for (const name of readdirSync(aside)) files.set(name, join(aside, name));
  await append(home, RESULTS, treeOf(home, files), `workshop: done ${job.id}`);
  say(`done ${job.id}`, { kind: job.kind, code, seconds });
}

/** Says that a job is none of those that the workshop does, or whoever sent it would wait in vain. */
async function refuse(home: string, place: string, id: string): Promise<void> {
  const log = join(place, 'refused-log.txt');
  const about = join(place, 'refused-result.json');
  writeFileSync(
    log,
    'The workshop does not know this job, or one of its options. It may be older than they are.\n',
  );
  writeFileSync(about, JSON.stringify({ id, kind: 'refused', code: 1, seconds: 0 }));
  const files = new Map([
    ['log.txt', log],
    ['result.json', about],
  ]);
  await append(home, RESULTS, treeOf(home, files), `workshop: done ${id}`);
}

/** Takes jobs until it is closed, and then finishes those that it has. */
export async function serve(workshop: Workshop): Promise<void> {
  const { home, slots, isClosed, looks = LOOKS } = workshop;
  const place = join(home, 'output', 'workshop');
  mkdirSync(place, { recursive: true });
  const empty = treeOf(home, new Map());
  /** What it has taken, or done in an earlier life. A job that was cut off then is done again. */
  const known = new Set(
    (await wordsSince(home, null)).posts.flatMap(({ word, id }) => (word === 'done' ? [id] : [])),
  );
  await append(home, RESULTS, empty, OPEN);
  const waiting: { sha: string; job: Job }[] = [];
  const free = Array.from({ length: slots }, (_, i) => join(place, `slot-${i + 1}`));
  const running = new Set<Promise<void>>();
  /** Whether a job runs that measures times. Nothing else may run beside it. */
  let isMeasuring = false;
  let seen: string | null = null;
  let last = Date.now();
  say('open', { slots });
  while (!isClosed()) {
    try {
      if (hasPower()) {
        const { tip, jobs, refused } = await jobsSince(home, seen, FRESH);
        for (const id of refused) {
          if (known.has(id)) continue;
          await refuse(home, place, id);
          known.add(id);
          say(`refused ${id}`);
        }
        for (const one of jobs) {
          if (known.has(one.job.id)) continue;
          await append(home, RESULTS, empty, `workshop: taken ${one.job.id}`);
          known.add(one.job.id);
          waiting.push(one);
          last = Date.now();
          say(`taken ${one.job.id}`, one.job.kind);
        }
        seen = tip;
      }
    } catch (error) {
      // The net was gone for a moment. The jobs are still there at the next look.
      say('no answer from the server:', String(error).split('\n')[0]);
    }
    while (waiting.length > 0 && free.length > 0 && !isMeasuring) {
      const measures = waiting[0]!.job.kind === 'flow';
      // It waits for the others to end, and those behind it wait for it.
      if (measures && running.size > 0) break;
      isMeasuring = measures;
      const { sha, job } = waiting.shift()!;
      const slot = free.shift()!;
      const one = serveOne(workshop, sha, job, slot)
        .catch((error: unknown) => say(`no result for ${job.id}:`, String(error)))
        .finally(() => {
          free.push(slot);
          running.delete(one);
          if (measures) isMeasuring = false;
        });
      running.add(one);
    }
    const isQuiet = running.size === 0 && Date.now() - last > looks.after * 1000;
    await pause(isQuiet ? looks.quiet : looks.busy);
  }
  await Promise.all(running);
  await append(home, RESULTS, empty, CLOSED);
  say('closed');
}
