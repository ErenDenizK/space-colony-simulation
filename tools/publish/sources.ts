/** From which files a build comes. */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

/** Everything that changes what a visitor gets. */
const SOURCES = [
  ...['src', 'start', 'objects', 'buildings', 'shared', 'index.html'],
  // The parts of the build that make files of their own.
  ...['tools/objects', 'tools/arrival', 'tools/stills'],
  ...['vite.config.ts', 'package.json', 'package-lock.json'],
];

/** Everything that decides how tests and shaders end. */
const CHECKED = [...SOURCES, 'test', 'tools', 'tsconfig.json'];

const git = (here: string, ...words: string[]): string =>
  execFileSync('git', words, { cwd: here, encoding: 'utf8' }).trim();

/**
 * One word for all sources of a build. The workshop on the Mac makes commits of its own, so the name of a
 * commit cannot say whether a walk there was one through the same page. This can.
 */
export const sourcesOf = (here: string): string => wordFor(here, SOURCES);

/** The same for whatever tests and shaders are checked with. */
export const checkedOf = (here: string): string => wordFor(here, CHECKED);

function wordFor(here: string, paths: readonly string[]): string {
  if (git(here, 'status', '--porcelain', '--', ...paths)) return 'changed by hand';
  const known = git(here, 'ls-tree', 'HEAD', '--', ...paths);
  return createHash('sha256').update(known).digest('hex').slice(0, 12);
}

/** The commit that lies here, if nothing in the worktree differs from it. */
export function cleanCommit(here: string): string | null {
  return git(here, 'status', '--porcelain') ? null : git(here, 'rev-parse', '--short=10', 'HEAD');
}
