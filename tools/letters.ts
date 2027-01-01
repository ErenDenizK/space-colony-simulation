/**
 * Letters between the lead in the cloud and the session on the Mac. The cloud may not send messages
 * to a session on somebody's computer, and GitHub reaches both.
 *
 *   node tools/letters.ts read <lead|mac>   shows the last letter from there, and marks it as read
 *   node tools/letters.ts wait <lead|mac>   ends as soon as an unread letter lies there, and shows it
 *
 * Run `wait` in the background. Its end wakes the session, so nobody has to remember to look, and
 * waiting costs no thought. Without a letter it ends after 100 minutes and asks to be started again.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileIn, textAt, tipOf } from './workshop/post.ts';

/** Where the letters of each side lie. Each file holds the latest on top. */
export const DESKS = {
  lead: { branch: 'refs/heads/claude/clever-gates-t2r33z', file: 'docs/working/to-the-mac.md' },
  mac: { branch: 'refs/heads/claude/mac-letters', file: 'letter.md' },
} as const;
export type Side = keyof typeof DESKS;

/** Seconds between two looks. */
const PAUSE = 30;
/** Minutes after which waiting ends by itself, before the shell would cut it off. */
const PATIENCE = 100;

/** Where it is noted which letter was read. All worktrees of a computer share it. */
function noteOf(folder: string, side: Side): string {
  const shared = execFileSync('git', ['rev-parse', '--git-common-dir'], {
    cwd: folder,
    encoding: 'utf8',
  }).trim();
  return join(resolve(folder, shared), 'letters', side);
}

/** The latest letter from a side, or null if none lies there. Throws if GitHub cannot be reached. */
export async function letterFrom(folder: string, side: Side): Promise<string | null> {
  const { branch, file } = DESKS[side];
  const tip = await tipOf(folder, branch);
  if (tip === null) return null;
  try {
    return fileIn(folder, tip, file).toString('utf8');
  } catch {
    return null;
  }
}

export const isUnread = (folder: string, side: Side, letter: string): boolean =>
  textAt(noteOf(folder, side)) !== letter;

export function markRead(folder: string, side: Side, letter: string): void {
  const note = noteOf(folder, side);
  mkdirSync(join(note, '..'), { recursive: true });
  writeFileSync(note, letter);
}

/** Looks again and again until an unread letter lies there. Returns null when patience ends. */
async function waitFor(folder: string, side: Side): Promise<string | null> {
  const until = Date.now() + PATIENCE * 60_000;
  while (Date.now() < until) {
    // A lost connection is no reason to stop listening.
    const letter = await letterFrom(folder, side).catch(() => null);
    if (letter !== null && isUnread(folder, side, letter)) return letter;
    await new Promise((done) => setTimeout(done, PAUSE * 1000));
  }
  return null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [order, side] = process.argv.slice(2);
  if ((order !== 'read' && order !== 'wait') || (side !== 'lead' && side !== 'mac'))
    throw new Error('Usage: node tools/letters.ts read | wait <lead|mac>');
  const folder = process.cwd();
  const letter = await (order === 'read' ? letterFrom(folder, side) : waitFor(folder, side));
  if (letter !== null) markRead(folder, side, letter);
  const nothing =
    order === 'read'
      ? 'No letter lies there.'
      : 'No new letter. Start this again in the background.';
  console.log(letter ?? nothing);
}
