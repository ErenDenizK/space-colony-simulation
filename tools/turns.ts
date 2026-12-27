/**
 * Lets slow work on this machine take turns, and never keeps whoever asked for it waiting for long.
 *
 *   node tools/turns.ts <command> [arguments]   joins the queue, and waits for a few minutes at most
 *   node tools/turns.ts wait <ticket>           waits on for a ticket that was not done by then
 *   node tools/turns.ts list                    shows whose turn it is
 *
 * A session that waits for longer than five minutes in one go loses its fresh memory of the
 * conversation and has to read all of it again, which costs more than the work it waited for. So
 * this ends with `NOT_YET` before that, while the command goes on by itself, and the session can do
 * something else meanwhile.
 *
 * Tools that draw call `takeTurn`, and so go through the queue even if nobody thinks of it. The ones that
 * ask the workshop on a stronger computer first are run at once, and take their turn only without it.
 *
 * All worktrees share one queue. It lies in the common folder of git, where nobody commits it.
 */

import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Commands that run at the same time. One drawing keeps one to three of four cores busy. */
const AT_ONCE = Number(process.env.TURNS_AT_ONCE ?? 2);
/** Seconds after which whoever waits gets an answer in any case. */
const PATIENCE = Number(process.env.TURNS_PATIENCE ?? 240);
/** Exit code for a command that is still waiting or running. */
const NOT_YET = 75;
/** Lines of its output that are shown at the end. */
const SHOWN = 40;

interface Ticket {
  id: string;
  command: string[];
  folder: string;
  /** The process that waits for its turn and then runs the command. */
  keeper: number;
  asked: number;
  begun?: number;
  ended?: number;
  code?: number;
}

/** The folder with the tickets. */
const queue = (): string =>
  process.env.TURNS_FOLDER ??
  join(
    resolve(execFileSync('git', ['rev-parse', '--git-common-dir'], { encoding: 'utf8' }).trim()),
    'turns',
  );
const place = (id: string): string => join(queue(), `${id}.json`);
const spoken = (id: string): string => join(queue(), `${id}.txt`);
const read = (id: string): Ticket => JSON.parse(readFileSync(place(id), 'utf8')) as Ticket;
/** Writes beside it first, so that nobody ever reads half of a ticket. */
const write = (ticket: Ticket): void => {
  writeFileSync(`${place(ticket.id)}.new`, JSON.stringify(ticket));
  renameSync(`${place(ticket.id)}.new`, place(ticket.id));
};
const pause = (seconds: number): Promise<void> =>
  new Promise((done) => setTimeout(done, seconds * 1000));

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** What nobody has finished yet, the oldest first. Names begin with the time, so they sort by it. */
function unfinished(): Ticket[] {
  if (!existsSync(queue())) return [];
  return readdirSync(queue())
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => read(name.slice(0, -'.json'.length)))
    .filter(({ ended, keeper }) => ended === undefined && isAlive(keeper));
}

/** Waits for the turn of a ticket, and runs its command. Each keeper sees the same order, so none needs a lock. */
async function keep(id: string): Promise<void> {
  while (!existsSync(place(id))) await pause(0.05);
  while (unfinished().findIndex((one) => one.id === id) >= AT_ONCE) await pause(0.5);
  const ticket = { ...read(id), begun: Date.now() };
  write(ticket);
  const [program, ...rest] = ticket.command;
  const log = openSync(spoken(id), 'a');
  const child = spawn(program!, rest, {
    cwd: ticket.folder,
    env: { ...process.env, TURNS_TICKET: id },
    stdio: ['ignore', log, log],
  });
  const code = await new Promise<number>((done) => {
    child.on('error', (error) => {
      writeFileSync(log, `${error.message}\n`);
      done(127);
    });
    child.on('exit', (exit) => done(exit ?? 1));
  });
  write({ ...ticket, ended: Date.now(), code });
}

/** Throws away what is finished and older than a day. */
function tidy(): void {
  for (const name of readdirSync(queue())) {
    const path = join(queue(), name);
    if (Date.now() - statSync(path).mtimeMs > 86_400_000) rmSync(path);
  }
}

const minutes = (from: number): string => `${((Date.now() - from) / 60_000).toFixed(1)} min`;

/** Waits until a command is done, or until patience ends. Returns the exit code for the caller. */
async function waitFor(id: string): Promise<number> {
  const until = Date.now() + PATIENCE * 1000;
  while (Date.now() < until) {
    const { ended, code, keeper } = read(id);
    if (ended !== undefined || !isAlive(keeper)) {
      const said = existsSync(spoken(id)) ? readFileSync(spoken(id), 'utf8').trimEnd() : '';
      console.log(said.split('\n').slice(-SHOWN).join('\n'));
      if (ended === undefined) console.log('It was stopped before its end.');
      return code ?? 1;
    }
    await pause(0.5);
  }
  const { begun, asked } = read(id);
  const before = unfinished().findIndex((one) => one.id === id);
  console.log(
    begun === undefined
      ? `Not begun after ${minutes(asked)}: ${before} before it.`
      : `It has run for ${minutes(begun)}.`,
  );
  console.log('Go on with something that does not need it. Then ask again:');
  console.log(`  node tools/turns.ts wait ${id}`);
  return NOT_YET;
}

/** Puts a command into the queue, and waits for it as long as patience lasts. */
function ask(command: string[]): Promise<number> {
  mkdirSync(queue(), { recursive: true });
  tidy();
  const id = `${Date.now()}-${process.pid}`;
  const keeper = spawn(process.execPath, [fileURLToPath(import.meta.url), 'keep', id], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, TURNS_FOLDER: queue() },
  });
  write({ id, command, folder: process.cwd(), keeper: keeper.pid!, asked: Date.now() });
  keeper.unref();
  return waitFor(id);
}

/**
 * For slow tools: sends the running command through the queue, unless it comes from there. Only
 * Claude Code needs this. Somebody at a keyboard, or a check on GitHub, simply waits.
 */
export async function takeTurn(): Promise<void> {
  if (process.env.CLAUDECODE && !process.env.TURNS_TICKET)
    process.exit(await ask([process.execPath, ...process.argv.slice(1)]));
}

/**
 * These ask the workshop first, and take their turn here by themselves if nobody is there. In the queue, they
 * would draw on this machine in any case, and slowly.
 */
const ASKS_FIRST = /(^|\/)tools\/(shoot|lots|look\/loved|workshop)\.ts$/;

const runNow = (command: string, words: string[]): Promise<number> =>
  new Promise((done, fail) => {
    const child = spawn(command, words, { stdio: 'inherit' });
    child.on('error', fail);
    child.on('exit', (code) => done(code ?? 1));
  });

async function main([first, ...others]: string[]): Promise<number> {
  if (first === undefined)
    throw new Error('Usage: node tools/turns.ts <command> | wait <ticket> | list');
  if (first === 'wait') return waitFor(others[0]!);
  if (first === 'keep') await keep(others[0]!);
  else if (first === 'list')
    for (const { id, begun, asked, command, folder } of unfinished())
      console.log(
        begun === undefined ? `waits ${minutes(asked)}` : `runs ${minutes(begun)}`,
        id,
        folder,
        command.join(' ').slice(0, 120),
      );
  else if ([first, ...others].some((word) => ASKS_FIRST.test(word))) return runNow(first, others);
  else return ask([first, ...others]);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2));
