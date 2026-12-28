/**
 * The branch with the finished files. It is always one single commit without a past, because the meshes of
 * a hundred builds would soon be more than anybody can fetch. So whatever has to stay is carried over.
 *
 * The folder of the site is a repository of its own, so nothing here can touch the branches of the project.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SIGN_IN } from '../workshop/post.ts';

const BRANCH = 'refs/heads/pages';
/** What lay on the server when this folder was last brought to the same state. */
const SENT = 'refs/sent/pages';
/** Under this name the folder remembers its server. A trial with another one would empty it. */
const HOME = 'pages.home';
const FOREIGN =
  'holds something else. Name an empty folder with --site, or one that does not exist.';

export class Branch {
  readonly site: string;
  readonly remote: string;
  /** Whether the server has lost the branch, so that this folder holds the only copy. */
  isLost = false;

  constructor(site: string, remote: string) {
    this.site = site;
    this.remote = remote;
    if (existsSync(join(site, '.git'))) {
      const known = this.home();
      if (known !== null && known !== remote)
        throw new Error(`${site} belongs to ${known}. Give ${remote} another folder with --site.`);
      if (known === null) {
        if (!this.at(BRANCH) && !this.at(SENT)) throw new Error(`${site} ${FOREIGN}`);
        this.git('config', HOME, remote);
      }
      return;
    }
    // Everything in the folder goes out, and what does not belong to the site is deleted here.
    if (existsSync(site) && readdirSync(site).length > 0) throw new Error(`${site} ${FOREIGN}`);
    mkdirSync(site, { recursive: true });
    this.git('init', '--quiet', '--initial-branch=pages');
    this.git('config', 'core.logAllRefUpdates', 'false');
    // The files have to go out byte by byte.
    this.git('config', 'core.autocrlf', 'false');
    this.git('config', HOME, remote);
  }

  /** The server that this folder was made for. */
  private home(): string | null {
    try {
      return this.git('config', '--get', HOME);
    } catch {
      return null;
    }
  }

  private git(...words: string[]): string {
    return execFileSync('git', [...SIGN_IN, ...words], {
      cwd: this.site,
      encoding: 'utf8',
      maxBuffer: 64e6,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  }

  at(ref: string): string | null {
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
    return this.isLost || this.at(BRANCH) !== this.at(SENT);
  }

  /**
   * Brings the folder to what is on the server. What lies only here stays, unless that was replaced. If the
   * server has lost the branch, everything here stays too, and the next push sends all of it again.
   */
  catchUp(): void {
    const there = this.there();
    if (there === null && this.at(SENT)) {
      if (this.at(BRANCH)) this.toCommit();
      this.isLost = true;
      return;
    }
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
    this.isLost = false;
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
    this.git('update-ref', BRANCH, this.write(title));
  }

  private write(title: string): string {
    this.git('add', '--all', '--force', '.');
    return this.git('commit-tree', this.git('write-tree'), '-m', title);
  }

  /** The commit that the folder would be after a change. The folder itself stays as it is. */
  commitAfter(title: string, change: () => void): string {
    try {
      change();
      return this.write(title);
    } finally {
      this.toCommit();
    }
  }

  /** Whether the server holds the same files as this commit. */
  isOut(commit: string): boolean {
    return !this.isLost && this.at(`${commit}^{tree}`) === this.at(`${SENT}^{tree}`);
  }

  /** What a file held in the state that is on the server, or null. */
  sent(path: string): string | null {
    if (this.isLost) return null;
    try {
      return this.git('show', `${SENT}:${path}`);
    } catch {
      return null;
    }
  }

  /**
   * Puts a commit in the place of the one on the server, if nobody else has put another one there. Without a
   * word, it is the one of this folder.
   */
  push(commit = this.at(BRANCH)!): void {
    const sent = this.isLost ? null : this.at(SENT);
    const lease = `--force-with-lease=${BRANCH}:${sent ?? ''}`;
    // The new commit does not follow from the one on the server, so git would send every mesh again. Only in a
    // repository without its past does it look at the files that such a commit already has there.
    const isWithoutPast = join(this.site, '.git', 'shallow');
    if (sent) writeFileSync(isWithoutPast, `${sent}\n`);
    try {
      const plain = ['-c', 'push.negotiate=false'];
      this.git(...plain, 'push', '--quiet', lease, this.remote, `${commit}:${BRANCH}`);
    } finally {
      rmSync(isWithoutPast, { force: true });
    }
    this.git('update-ref', SENT, commit);
    this.isLost = false;
    // Nothing is held back, so this folder and the server are the same from now on.
    if (this.isOut(BRANCH)) this.git('update-ref', BRANCH, commit);
    // The commits before are of no use to anybody.
    this.git('gc', '--quiet', '--prune=now');
  }
}
