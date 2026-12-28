/**
 * Keeps unfinished work safe: `node tools/backup.ts` pushes everything that lies only on this machine
 * to the branch `claude/backup`, with its history.
 *
 * One commit there holds the tip of every local branch and what stands uncommitted in every worktree
 * as its parents, and names them in its message. Older copies stay in its history. Nobody works on
 * that branch and nobody merges it. The branch is public, so this is for the machine of the lead and
 * not for the owner's, where throwaway trials lie.
 *
 * To get something back: `git log -1 origin/claude/backup` names the commit, and `git switch -c <name>
 * <commit>` brings it. It changes no file, no branch, and no worktree here.
 *
 * It holds no files that Git does not know yet, and it says which ones those are.
 */

import { execFileSync } from 'node:child_process';

const BRANCH = 'claude/backup';

function git(...words: string[]): string {
  return execFileSync('git', words, { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
}

const lines = (text: string): string[] => (text === '' ? [] : text.split('\n'));

/** Commits that no branch on GitHub holds, counted from one commit. */
const onlyHere = (commit: string): number =>
  Number(git('rev-list', '--count', commit, '--not', '--exclude', `origin/${BRANCH}`, '--remotes'));

const kept = new Map<string, string>();
for (const line of lines(
  git('for-each-ref', '--format=%(objectname) %(refname:short)', 'refs/heads'),
)) {
  const [commit, name] = line.split(' ') as [string, string];
  if (onlyHere(commit) > 0) kept.set(name, commit);
}

for (const line of lines(git('worktree', 'list', '--porcelain'))) {
  if (!line.startsWith('worktree ')) continue;
  const folder = line.slice('worktree '.length);
  try {
    // It writes a commit of what is open, and leaves the folder as it is.
    const open = git('-C', folder, 'stash', 'create');
    if (open !== '') kept.set(`open in ${folder.split('/').at(-1)!}`, open);
    const unknown = lines(git('-C', folder, 'ls-files', '--others', '--exclude-standard'));
    if (unknown.length > 0)
      console.log(`${folder}: ${unknown.length} new files are not kept, such as ${unknown[0]!}`);
  } catch {
    console.log(`${folder}: not read, somebody works in it at this moment, or it is gone`);
  }
}

// The copy before this one stays among the parents, so that nothing is ever lost by a new copy.
const before = lines(git('ls-remote', 'origin', `refs/heads/${BRANCH}`))[0]?.split('\t')[0];
if (before !== undefined) git('fetch', '--quiet', 'origin', BRANCH);
// A commit that another one already holds needs no line of its own among the parents.
const all = new Set([...(before === undefined ? [] : [before]), ...kept.values()]);
if (all.size === 0) {
  console.log('everything is on GitHub already');
  process.exit();
}
const tips = lines(git('merge-base', '--independent', ...all));
const message = [
  'chore: keep unfinished work safe',
  '',
  ...[...kept].map(([name, commit]) => `${commit} ${name}`),
].join('\n');
const commit = git(
  'commit-tree',
  'HEAD^{tree}',
  ...tips.flatMap((tip) => ['-p', tip]),
  '-m',
  message,
);

git('push', '--quiet', 'origin', `${commit}:refs/heads/${BRANCH}`);
console.log(`${kept.size} kept in ${commit.slice(0, 8)} on ${BRANCH}:`);
for (const [name, tip] of kept) console.log(`  ${tip.slice(0, 8)} ${name}`);
