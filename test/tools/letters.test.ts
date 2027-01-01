import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DESKS, isUnread, letterFrom, markRead } from '../../tools/letters.ts';

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** A computer, and a server that both sides reach. */
function office(): { home: string; post: (text: string) => void } {
  const all = mkdtempSync(join(tmpdir(), 'letters-'));
  folders.push(all);
  const [server, home] = [join(all, 'server'), join(all, 'home')];
  execFileSync('git', ['init', '-q', '--bare', server]);
  execFileSync('git', ['init', '-q', home]);
  const git = (...words: string[]): unknown =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...words], {
      cwd: home,
    });
  git('remote', 'add', 'origin', server);
  const { branch, file } = DESKS.lead;
  return {
    home,
    post: (text) => {
      mkdirSync(join(home, dirname(file)), { recursive: true });
      writeFileSync(join(home, file), text);
      git('add', '.');
      git('commit', '-qm', 'letter');
      git('push', '-q', 'origin', `HEAD:${branch}`);
    },
  };
}

describe('letters', () => {
  it('are unread until they are marked, and a new one is unread again', async () => {
    const { home, post } = office();
    expect(await letterFrom(home, 'lead')).toBe(null);
    post('one');
    const first = (await letterFrom(home, 'lead'))!;
    expect(first).toBe('one');
    expect(isUnread(home, 'lead', first)).toBe(true);
    markRead(home, 'lead', first);
    expect(isUnread(home, 'lead', first)).toBe(false);
    post('two');
    expect(isUnread(home, 'lead', (await letterFrom(home, 'lead'))!)).toBe(true);
  });
});
