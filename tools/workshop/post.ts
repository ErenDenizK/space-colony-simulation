/**
 * How a job gets to a stronger computer and its result back, with nothing but git.
 *
 * Two branches carry everything. A session adds a commit to the first one, which holds its worktree as it is
 * at that moment, with all changes that nobody has committed yet, and the job as a file. The workshop answers
 * on the second one, whose commits hold only a result. Both branches only ever grow at their ends, so nobody
 * has to delete anything or to push by force, and what two sessions send at once comes in one after the other.
 *
 * The repository is public, and so is each job while it is there.
 */

import { execFile, execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

export const JOBS = 'refs/heads/claude/workshop-jobs';
export const RESULTS = 'refs/heads/claude/workshop-results';
/** Titles of the commits with which the workshop says that it is there, and that it has gone. */
export const OPEN = 'workshop: open';
export const CLOSED = 'workshop: closed';
/** Where a job lies in its commit. */
export const JOB_FILE = '.workshop/job.json';
/** New files travel along only from these folders, so that no private paper is ever sent. */
const SENT = ['src', 'test', 'tools', 'objects', 'buildings', 'shared'];
/** How often a commit is made anew because somebody else was faster. */
const TRIES = 8;

/** What the workshop does. It runs these four things and no other. */
export type Kind = 'draw' | 'test' | 'shaders' | 'flow';

/** For a walk through the built page: what `tools/flow.ts` may be told, by the names of its options. */
export const WALK_WORDS = {
  query: /^[\w=&.*-]{1,200}$/,
  // Which ones there are, the walk itself knows. It comes along with the job, and may be newer than this.
  device: /^[a-z][a-z-]{0,30}$/,
  engine: /^(chromium|webkit)$/,
  visitor: /^(new card|comes back)$/,
  net: /^[\d.]{1,8}(\/\d{1,5})?$/,
  until: /^[a-zA-Z ]{1,40}$/,
  // Only our own page, so that nobody can send the browser of the Mac anywhere else.
  address: /^https:\/\/erendenizk\.github\.io\/space-colony-simulation\/[\w/-]{0,60}$/,
} as const;
export type Walk = Partial<Record<keyof typeof WALK_WORDS, string>> & { profile?: boolean };

export interface Job {
  id: string;
  kind: Kind;
  /** For a drawing: what `tools/shoot.ts` reads. */
  shots?: unknown;
  /** For a drawing: small pictures with a slight loss, or all that the card has drawn. */
  pictures?: 'jpg' | 'png';
  /** For tests: files or folders in `test`. All of them, if there are none. */
  files?: string[];
  walk?: Walk;
}

/** What a commit on the second branch says about a job. */
export type Word = 'taken' | 'done';

export interface Post {
  sha: string;
  word: Word;
  id: string;
}

const run = promisify(execFile);
const LARGE = 512 * 1024 * 1024;

/**
 * On Eren's Mac, plain git stops at a question for a password, and the command line of GitHub knows it. So
 * git asks there, for each command alone and without a change to any setting.
 */
export const SIGN_IN =
  process.platform === 'darwin'
    ? ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential']
    : [];

/** Talks to the server. It never asks anybody anything. */
async function remote(folder: string, words: string[]): Promise<string> {
  const { stdout } = await run('git', [...SIGN_IN, ...words], {
    cwd: folder,
    maxBuffer: LARGE,
    timeout: 120_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  return stdout.trim();
}

/** Runs git in a repository, without the server. */
export function local(
  folder: string,
  words: string[],
  more: { input?: string | Buffer; env?: Record<string, string> } = {},
): string {
  return execFileSync('git', words, {
    cwd: folder,
    encoding: 'utf8',
    maxBuffer: LARGE,
    input: more.input ?? '',
    env: { ...process.env, ...more.env },
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
}

const has = (folder: string, sha: string): boolean => {
  try {
    local(folder, ['cat-file', '-e', `${sha}^{commit}`]);
    return true;
  } catch {
    return false;
  }
};

/** The last commit of a branch on the server, which is here afterwards. Null if there is no such branch. */
export async function tipOf(folder: string, branch: string): Promise<string | null> {
  const sha = (await remote(folder, ['ls-remote', 'origin', branch])).split(/\s/)[0];
  if (!sha) return null;
  if (!has(folder, sha))
    await remote(folder, ['fetch', '-q', '--no-tags', '--no-write-fetch-head', 'origin', branch]);
  return sha;
}

/**
 * Throws unless commits are made under an address that belongs to nobody, since everybody can read it. Whoever
 * sends a job asks this first: taken for a lost connection, it once kept every job from the workshop for hours.
 */
export function signsSafely(folder: string): void {
  const who = local(folder, ['var', 'GIT_AUTHOR_IDENT']);
  if (!/@users\.noreply\.github\.com>|<noreply@anthropic\.com>/.test(who))
    throw new Error('Commits here need a noreply address: git config user.email');
}

/** Adds a commit to the end of a branch on the server. */
export async function append(
  folder: string,
  branch: string,
  tree: string,
  message: string,
): Promise<string> {
  signsSafely(folder);
  for (let i = 1; ; i += 1) {
    const tip = await tipOf(folder, branch);
    const parent = tip === null ? [] : ['-p', tip];
    const sha = local(folder, ['commit-tree', tree, ...parent, '-m', message]);
    try {
      await remote(folder, ['push', '-q', 'origin', `${sha}:${branch}`]);
      return sha;
    } catch (error) {
      if (i === TRIES) throw error;
      await new Promise((done) => setTimeout(done, 500 * i * (1 + Math.random())));
    }
  }
}

/** The worktree as it is now, and a job in it, as a tree of git. Neither its index nor its branch changes. */
export function treeWith(folder: string, job: Job): string {
  const aside = mkdtempSync(join(tmpdir(), 'workshop-'));
  const env = { GIT_INDEX_FILE: join(aside, 'index') };
  try {
    const index = resolve(folder, local(folder, ['rev-parse', '--git-path', 'index']));
    if (existsSync(index)) {
      copyFileSync(index, env.GIT_INDEX_FILE);
      // With the time of the copy, git would take a file for unchanged that was edited after the index was
      // written, in the same second, and to the same length.
      const { atime, mtime } = statSync(index);
      utimesSync(env.GIT_INDEX_FILE, atime, mtime);
    }
    local(folder, ['add', '-u'], { env });
    const there = SENT.filter((name) => existsSync(join(folder, name)));
    if (there.length > 0) local(folder, ['add', '--', ...there], { env });
    const blob = local(folder, ['hash-object', '-w', '--stdin'], { input: JSON.stringify(job) });
    local(folder, ['update-index', '--add', '--cacheinfo', `100644,${blob},${JOB_FILE}`], { env });
    return local(folder, ['write-tree'], { env });
  } finally {
    rmSync(aside, { recursive: true });
  }
}

/** Sends a job. Returns what `wordsSince` has to be asked for, to hear of it. */
export async function sendJob(folder: string, job: Job): Promise<string | null> {
  const from = await tipOf(folder, RESULTS);
  await append(folder, JOBS, treeWith(folder, job), `workshop: job ${job.id}`);
  return from;
}

/** Commits of a branch after one of them, the oldest first, with what their titles say. */
function commitsAfter(
  folder: string,
  tip: string,
  from: string | null,
): { sha: string; at: number; title: string }[] {
  const range = from === null ? [tip] : [`${from}..${tip}`];
  return local(folder, ['log', '--reverse', '--first-parent', '--format=%H %ct %s', ...range])
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [sha, at, ...title] = line.split(' ');
      return { sha: sha!, at: Number(at), title: title.join(' ') };
    });
}

/** Whether a workshop is open, and for how many seconds it has said nothing since. Null if there never was one. */
export async function doorOf(folder: string): Promise<{ open: boolean; since: number } | null> {
  const tip = await tipOf(folder, RESULTS);
  if (tip === null) return null;
  const [at, ...title] = local(folder, ['log', '-1', '--format=%ct %s', tip]).split(' ');
  return { open: title.join(' ') !== CLOSED, since: Date.now() / 1000 - Number(at) };
}

/** What the workshop has said since a commit of its branch. */
export async function wordsSince(
  folder: string,
  from: string | null,
): Promise<{ tip: string | null; posts: Post[] }> {
  const tip = await tipOf(folder, RESULTS);
  if (tip === null || tip === from) return { tip, posts: [] };
  const posts = commitsAfter(folder, tip, from).flatMap(({ sha, title }) => {
    const said = /^workshop: (taken|done) (\S+)$/.exec(title);
    return said ? [{ sha, word: said[1] as Word, id: said[2]! }] : [];
  });
  return { tip, posts };
}

/**
 * Jobs that came after a commit of their branch, or in the last minutes if there is none. Those that the
 * workshop does not do are only named, so that somebody hears of it.
 */
export async function jobsSince(
  folder: string,
  from: string | null,
  minutes: number,
): Promise<{ tip: string | null; jobs: { sha: string; job: Job }[]; refused: string[] }> {
  const tip = await tipOf(folder, JOBS);
  const jobs: { sha: string; job: Job }[] = [];
  const refused: string[] = [];
  if (tip === null || tip === from) return { tip, jobs, refused };
  const oldest = Date.now() / 1000 - minutes * 60;
  for (const { sha, at, title } of commitsAfter(folder, tip, from)) {
    const id = /^workshop: job ([\w-]{1,60})$/.exec(title)?.[1];
    if (id === undefined || at < oldest) continue;
    const job = readJob(local(folder, ['show', `${sha}:${JOB_FILE}`]));
    if (job) jobs.push({ sha, job });
    else refused.push(id);
  }
  return { tip, jobs, refused };
}

/** Reads a job, and refuses whatever the workshop does not do. */
export function readJob(text: string): Job | null {
  let job: Partial<Job>;
  try {
    job = JSON.parse(text) as Partial<Job>;
  } catch {
    return null;
  }
  const { id, kind, files = [] } = job;
  if (typeof id !== 'string' || !/^[\w-]{1,60}$/.test(id)) return null;
  if (kind !== 'draw' && kind !== 'test' && kind !== 'shaders' && kind !== 'flow') return null;
  if (kind === 'draw' && (typeof job.shots !== 'object' || job.shots === null)) return null;
  // A path in the project, and never an option or a way out of it.
  const isPath = (name: unknown): boolean =>
    typeof name === 'string' && /^(test|tools)(\/[\w.-]+)*$/.test(name) && !name.includes('..');
  if (!Array.isArray(files) || !files.every(isPath)) return null;
  if (kind === 'flow' && !isWalk(job.walk ?? {})) return null;
  return job as Job;
}

/** Whether a walk holds only what `tools/flow.ts` may be told, and nothing that it could take for more. */
function isWalk(walk: unknown): walk is Walk {
  if (typeof walk !== 'object' || walk === null) return false;
  return Object.entries(walk).every(([name, value]) => {
    if (name === 'profile') return typeof value === 'boolean';
    const known = Object.hasOwn(WALK_WORDS, name) && WALK_WORDS[name as keyof typeof WALK_WORDS];
    return known && typeof value === 'string' && known.test(value);
  });
}

/** The options of `tools/flow.ts` for a walk. */
export const wordsOf = ({ profile, ...others }: Walk): string[] => [
  ...Object.entries(others).flatMap(([name, value]) => [`--${name}`, value]),
  ...(profile ? ['--profile'] : []),
];

/** The walk that somebody asks for with the options of `tools/flow.ts`. */
export function walkFrom(words: readonly string[]): Walk {
  const walk: Record<string, string | boolean> = {};
  for (let i = 0; i < words.length; i += 1) {
    const name = words[i]!.replace(/^--/, '');
    walk[name] = name === 'profile' ? true : (words[(i += 1)] ?? '');
  }
  if (!isWalk(walk)) throw new Error(`The workshop cannot be told this: ${words.join(' ')}`);
  return walk;
}

/** Puts files into git, and returns the tree that holds them side by side. */
export function treeOf(folder: string, files: ReadonlyMap<string, string>): string {
  const lines = [...files].map(([name, from]) => {
    const blob = local(folder, ['hash-object', '-w', '--no-filters', from]);
    return `100644 blob ${blob}\t${name}`;
  });
  return local(folder, ['mktree'], { input: lines.join('\n') + (lines.length > 0 ? '\n' : '') });
}

/** Names of the files in a commit that holds a result. */
export const filesIn = (folder: string, sha: string): string[] =>
  local(folder, ['ls-tree', '--name-only', sha])
    .split('\n')
    .filter((name) => name !== '');

/** One file of a commit. */
export const fileIn = (folder: string, sha: string, name: string): Buffer =>
  execFileSync('git', ['show', `${sha}:${name}`], { cwd: folder, maxBuffer: LARGE });

/** Reads a file, or nothing if it is not there. */
export const textAt = (path: string): string | null =>
  existsSync(path) ? readFileSync(path, 'utf8') : null;
