/**
 * Asks the workshop for something, and waits for the answer without staying away for long.
 *
 * Whoever asks gets one of three answers within a few minutes: the result, "not yet" with a way to ask again,
 * or that nobody is there. In the last case the work is done on this machine instead.
 */

import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { dropTwin } from '../look/drawn.ts';
import { checkedOf } from '../publish/sources.ts';
import {
  doorOf,
  fileIn,
  filesIn,
  local,
  sendJob,
  signsSafely,
  textAt,
  wordsSince,
  type Job,
  type Kind,
} from './post.ts';

/** Exit code for a job that is not done yet, as in `tools/turns.ts`. */
export const NOT_YET = 75;
/** Exit code for a workshop that does not answer. */
export const NOBODY = 69;
/** Lines of what a job has said that are shown at its end. */
const SHOWN = 40;

/** Times in seconds. A test makes them shorter. */
export interface Patience {
  /** Until whoever asks gets an answer in any case. */
  whole: number;
  /** Until an open workshop has to have taken a job. */
  taken: number;
  /** Until a job that was taken counts as lost. */
  lost: number;
  /**
   * For which a workshop that has closed may only be measuring something. Jobs wait in line until then. A
   * drawing on this machine takes as long, and it slows down everybody else here.
   */
  closed: number;
  /** For which nobody asks again after no answer has come. */
  away: number;
  /** Between two looks. */
  look: number;
}
const PATIENCE: Patience = { whole: 235, taken: 90, lost: 1800, closed: 900, away: 300, look: 4 };

/** A job that somebody waits for. */
interface Ticket {
  id: string;
  kind: Kind;
  /** Where its files go. */
  into: string;
  /** The last word of the workshop that was read. */
  from: string | null;
  sent: number;
  /** Stands for the files that went along, so that a result can be told from one of an older state. */
  checked: string;
  taken?: number;
}

const placeOf = (folder: string): string =>
  join(resolve(folder, local(folder, ['rev-parse', '--git-common-dir'])), 'workshop');
const pause = (seconds: number): Promise<void> =>
  new Promise((done) => setTimeout(done, seconds * 1000));

/** Says that nobody answers for a while, so that the next one does not wait in vain. */
function sleepAt(folder: string, seconds: number): void {
  writeFileSync(join(placeOf(folder), 'away'), String(Date.now() + seconds * 1000));
}

/** Whether it is worth asking the workshop: it is open, or it closed only a while ago, in seconds. */
export async function isThere(folder: string, closed = PATIENCE.closed): Promise<boolean> {
  const away = join(placeOf(folder), 'away');
  const isAway = Number(textAt(away) ?? 0) > Date.now();
  try {
    const door = await doorOf(folder);
    if (door === null) return false;
    // One that has spoken since it was given up is back, however long nobody was to ask it.
    if (isAway) return door.open && Date.now() / 1000 - door.since > statSync(away).mtimeMs / 1000;
    return door.open || door.since < closed;
  } catch {
    return false;
  }
}

/** Whether nobody will take a job any more that has waited for some seconds. */
async function isLeft(folder: string, waited: number, most: Patience): Promise<boolean> {
  try {
    const door = await doorOf(folder);
    if (door === null) return true;
    // One that has just opened again needs a moment to look.
    return door.open ? Math.min(waited, door.since) > most.taken : door.since > most.closed;
  } catch {
    return waited > most.closed;
  }
}

/** Puts what came back into its folder, and says what the job has said. Returns the exit code of the job. */
function receive(
  folder: string,
  sha: string,
  { id, into, kind, checked }: Omit<Ticket, 'from'>,
): number {
  mkdirSync(into, { recursive: true });
  const names = filesIn(folder, sha);
  const { code, seconds } = JSON.parse(fileIn(folder, sha, 'result.json').toString()) as {
    code: number;
    seconds: number;
  };
  const pictures: string[] = [];
  for (const name of names) {
    if (name === 'result.json') continue;
    const file = fileIn(folder, sha, name);
    const path = join(into, name);
    // What earlier drawings have said about their pictures stays in the list.
    if (name === 'said.json') {
      const before = JSON.parse(textAt(path) ?? '{}') as object;
      const now = JSON.parse(file.toString()) as object;
      writeFileSync(path, JSON.stringify({ ...before, ...now }, null, 2));
    } else writeFileSync(path, file);
    if (/\.(png|jpg)$/.test(name)) {
      dropTwin(path);
      pictures.push(name);
    }
  }
  const said = readFileSync(join(into, 'log.txt'), 'utf8').trimEnd().split('\n');
  writeFileSync(join(into, 'result.json'), JSON.stringify({ id, kind, code, seconds, checked }));
  console.log(said.slice(-SHOWN).join('\n'));
  console.log(`The workshop took ${seconds} s and ended with ${code}. Its log: ${into}/log.txt`);
  if (kind === 'draw') console.log(`In ${into}: ${pictures.join(' ')}`);
  return code;
}

/** Waits until a job is done, or until patience ends. Returns null if nobody is there. */
export async function waitFor(
  folder: string,
  id: string,
  patience: Partial<Patience> = {},
): Promise<number | null> {
  const most = { ...PATIENCE, ...patience };
  const { whole, taken, lost, away, look } = most;
  const path = join(placeOf(folder), `${id}.json`);
  const ticket = JSON.parse(readFileSync(path, 'utf8')) as Ticket;
  const until = Date.now() + whole * 1000;
  for (;;) {
    try {
      const { tip, posts } = await wordsSince(folder, ticket.from);
      for (const { sha, word, id: whose } of posts) {
        if (whose !== id) continue;
        if (word === 'done') return receive(folder, sha, ticket);
        ticket.taken = Date.now();
      }
      ticket.from = tip;
      writeFileSync(path, JSON.stringify(ticket));
    } catch {
      // The server did not answer. It is asked again at the next look.
    }
    const waited = (Date.now() - (ticket.taken ?? ticket.sent)) / 1000;
    const isLost =
      ticket.taken === undefined
        ? waited > taken && (await isLeft(folder, waited, most))
        : waited > lost;
    if (isLost) {
      sleepAt(folder, away);
      console.log('The workshop does not answer. The next drawings stay on this machine.');
      return null;
    }
    if (Date.now() > until) break;
    await pause(look);
  }
  console.log(
    `The workshop ${ticket.taken ? 'works on it' : 'has not taken it yet. It may be closed for a measurement'}.`,
  );
  console.log('Go on with something that does not need it. Then ask again:');
  console.log(`  node tools/workshop.ts wait ${id}`);
  return NOT_YET;
}

/** Sends a job and waits for it. Returns null if nobody is there. */
export async function ask(
  folder: string,
  job: Omit<Job, 'id'>,
  into: string,
  patience: Partial<Patience> = {},
): Promise<number | null> {
  mkdirSync(placeOf(folder), { recursive: true });
  if (!(await isThere(folder, patience.closed))) return null;
  const id = `${job.kind}-${Date.now().toString(36)}-${process.pid.toString(36)}`;
  signsSafely(folder);
  const checked = checkedOf(folder);
  let from: string | null;
  try {
    from = await sendJob(folder, { ...job, id });
  } catch (error) {
    console.log('The job could not be sent:', String(error).split('\n')[0]);
    return null;
  }
  const ticket: Ticket = {
    id,
    kind: job.kind,
    into: resolve(into),
    from,
    sent: Date.now(),
    checked,
  };
  writeFileSync(join(placeOf(folder), `${id}.json`), JSON.stringify(ticket));
  return waitFor(folder, id, patience);
}

/**
 * For `tools/shoot.ts`: lets the workshop draw, if a session of Claude Code in the cloud asks and the workshop
 * is there. Returns null if the pictures have to be made here.
 */
export async function drawAway(into: string, shots: unknown): Promise<number | null> {
  const { CLAUDECODE, TURNS_TICKET, DRAW, PICTURES } = process.env;
  if (!CLAUDECODE || TURNS_TICKET || process.platform === 'darwin') return null;
  if (DRAW === 'here') {
    // Whoever asks for the slow way may do so out of habit, long after its reason has gone.
    if (await isThere(process.cwd()))
      console.log('The Mac could draw this in about half a minute. Without DRAW=here, it does.');
    return null;
  }
  const pictures = PICTURES === 'png' ? 'png' : 'jpg';
  return ask(process.cwd(), { kind: 'draw', shots, pictures }, into);
}
