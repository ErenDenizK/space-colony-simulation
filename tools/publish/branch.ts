/**
 * The branch with the finished files. It is always one single commit without a past, because the meshes of
 * a hundred builds would soon be more than anybody can fetch. So whatever has to stay is carried over.
 *
 * The folder of the site is a repository of its own, so nothing here can touch the branches of the project.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SIGN_IN } from '../workshop/post.ts';

const BRANCH = 'refs/heads/pages';
/** What lay on the server when this folder was last brought to the same state. */
const SENT = 'refs/sent/pages';

export class Branch {
  readonly site: string;
  readonly remote: string;

  constructor(site: string, remote: string) {
    this.site = site;
    this.remote = remote;
    if (existsSync(join(site, '.git'))) return;
    mkdirSync(site, { recursive: true });
    this.git('init', '--quiet', '--initial-branch=pages');
    this.git('config', 'core.logAllRefUpdates', 'false');
    // The files have to go out byte by byte.
    this.git('config', 'core.autocrlf', 'false');
  }

  private git(...words: string[]): string {
    return execFileSync('git', [...SIGN_IN, ...words], {
      cwd: this.site,
      encoding: 'utf8',
      maxBuffer: 64e6,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  }

  private at(ref: string): string | null {
    try {
      return this.git('rev-parse', '--verify', '--quiet', ref);
    } catch {
      return null;
    }
  }

  private there(): string | null {
    // An empty answer means that there is no such branch. No answer is an error.
    return this.git('ls-remote', this.remote, BRANCH).split(/\s/)[0] || null;
  }

  /** Whether something lies only here. */
  get isAhead(): boolean {
    return this.at(BRANCH) !== this.at(SENT);
  }

  /** Brings the folder to what is on the server. What lies only here stays, unless that was replaced. */
  catchUp(): void {
    const there = this.there();
    if (there === this.at(SENT)) {
      // Whatever a run that broke off has left behind goes.
      if (this.at(BRANCH)) this.toCommit();
      return;
    }
    if (this.isAhead)
      throw new Error(
        'Somebody else has published since, and here lies something that is not out. `node tools/publish.ts drop` forgets it.',
      );
    this.takeOver(there);
  }

  /** Forgets everything that is not out. */
  drop(): void {
    this.takeOver(this.there());
  }

  private takeOver(there: string | null): void {
    if (there === null) {
      for (const ref of [BRANCH, SENT]) if (this.at(ref)) this.git('update-ref', '-d', ref);
      this.git('rm', '-r', '--cached', '--quiet', '--ignore-unmatch', '.');
      this.git('clean', '-ffdxq');
      return;
    }
    this.git('fetch', '--quiet', '--no-tags', '--depth=1', this.remote, `+${BRANCH}:${SENT}`);
    this.git('update-ref', BRANCH, SENT);
    this.toCommit();
  }

  private toCommit(): void {
    this.git('reset', '--quiet', '--hard', BRANCH);
    this.git('clean', '-ffdxq');
  }

  /** Makes everything in the folder the one commit of the branch. */
  commit(title: string): void {
    this.git('add', '--all', '--force', '.');
    const tree = this.git('write-tree');
    this.git('update-ref', BRANCH, this.git('commit-tree', tree, '-m', title));
  }

  /** What a file held in the state that is on the server, or null. */
  sent(path: string): string | null {
    try {
      return this.git('show', `${SENT}:${path}`);
    } catch {
      return null;
    }
  }

  /** Puts the commit in the place of the one on the server, if nobody else has put another one there. */
  push(): void {
    const sent = this.at(SENT);
    const lease = `--force-with-lease=${BRANCH}:${sent ?? ''}`;
    // The new commit does not follow from the one on the server, so git would send every mesh again. Only in a
    // repository without its past does it look at the files that such a commit already has there.
    const isWithoutPast = join(this.site, '.git', 'shallow');
    if (sent) writeFileSync(isWithoutPast, `${sent}\n`);
    try {
      const plain = ['-c', 'push.negotiate=false'];
      this.git(...plain, 'push', '--quiet', lease, this.remote, `${BRANCH}:${BRANCH}`);
    } finally {
      rmSync(isWithoutPast, { force: true });
    }
    this.git('update-ref', SENT, BRANCH);
    // The commits before are of no use to anybody.
    this.git('gc', '--quiet', '--prune=now');
  }
}
