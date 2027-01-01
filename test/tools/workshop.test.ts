import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  append,
  fileIn,
  JOBS,
  readJob,
  tipOf,
  treeWith,
  walkFrom,
  wordsOf,
  wordsSince,
} from '../../tools/workshop/post.ts';
import { ask, isThere, waitFor } from '../../tools/workshop/send.ts';
import { DRAWERS, serve, type Work } from '../../tools/workshop/serve.ts';

const git = (folder: string, ...words: string[]): string =>
  execFileSync('git', words, { cwd: folder, encoding: 'utf8', stdio: 'pipe' }).trim();

/** A server, a session in the cloud, and a computer with a workshop, each with its own copy. */
function places() {
  const all = mkdtempSync(join(tmpdir(), 'workshop-test-'));
  const server = join(all, 'server');
  git(all, 'init', '-q', '--bare', server);
  const copy = (name: string): string => {
    git(all, 'clone', '-q', server, name);
    const folder = join(all, name);
    git(folder, 'config', 'user.name', 'Somebody');
    git(folder, 'config', 'user.email', 'somebody@users.noreply.github.com');
    return folder;
  };
  const cloud = copy('cloud');
  mkdirSync(join(cloud, 'src'));
  writeFileSync(join(cloud, 'src', 'a.ts'), 'as it was');
  writeFileSync(join(cloud, '.gitignore'), 'output/\n');
  git(cloud, 'add', '-A');
  git(cloud, 'commit', '-qm', 'first');
  git(cloud, 'push', '-q', 'origin', 'HEAD:main');
  return { all, cloud, mac: copy('mac'), into: join(all, 'pictures') };
}

const LOOKS = { busy: 0.05, quiet: 0.05, after: 60 };
const FAST = { whole: 20, taken: 10, lost: 20, closed: 0, look: 0.05 };

it('says loudly that a name would be given away, and does not draw here in silence', async () => {
  const { cloud, into } = places();
  git(cloud, 'push', '-q', 'origin', 'HEAD:claude/workshop-results');
  git(cloud, 'config', 'user.email', 'somebody@example.org');
  await expect(ask(cloud, { kind: 'test', files: [] }, into, FAST)).rejects.toThrow('noreply');
});

/** Runs a workshop while something happens, and closes it. */
async function while_(home: string, work: Work, slots: number, does: () => Promise<void>) {
  let isClosed = false;
  const open = serve({ home, slots, work, isClosed: () => isClosed, looks: LOOKS });
  try {
    await vi.waitFor(async () => expect(await isThere(home)).toBe(true), { timeout: 10_000 });
    await does();
  } finally {
    isClosed = true;
    await open;
  }
}

/** Draws nothing, but shows what the worktree of the workshop holds. */
const show: Work = async (job, slot, out, log) => {
  const text = (name: string): string =>
    existsSync(join(slot, name)) ? readFileSync(join(slot, name), 'utf8') : 'not there';
  writeFileSync(join(out, 'view.jpg'), JSON.stringify(job.shots));
  writeFileSync(join(out, 'said.json'), JSON.stringify({ view: { ms: 1 } }));
  writeFileSync(log, ['src/a.ts', 'src/new.ts', 'private.txt'].map(text).join('\n'));
  return 0;
};

describe('a workshop on another computer', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});

  it('gets the worktree as it is, and sends back what it made', async () => {
    const { cloud, mac, into } = places();
    writeFileSync(join(cloud, 'src', 'a.ts'), 'changed and not committed');
    writeFileSync(join(cloud, 'src', 'new.ts'), 'new and not committed');
    writeFileSync(join(cloud, 'private.txt'), 'nobody else may read this');
    mkdirSync(into);
    writeFileSync(join(into, 'said.json'), JSON.stringify({ before: { ms: 2 } }));
    const before = git(cloud, 'status', '--short');
    await while_(mac, show, 1, async () => {
      expect(await ask(cloud, { kind: 'draw', shots: [{ size: 3 }] }, into, FAST)).toBe(0);
    });
    expect(readFileSync(join(into, 'log.txt'), 'utf8')).toBe(
      'changed and not committed\nnew and not committed\nnot there',
    );
    expect(readFileSync(join(into, 'view.jpg'), 'utf8')).toBe('[{"size":3}]');
    expect(JSON.parse(readFileSync(join(into, 'said.json'), 'utf8'))).toEqual({
      before: { ms: 2 },
      view: { ms: 1 },
    });
    expect(git(cloud, 'status', '--short')).toBe(before);
  }, 60_000);

  it('does what several ask for at once, each in a worktree of its own', async () => {
    const { all, cloud, mac } = places();
    let [now, most] = [0, 0];
    const slow: Work = async (job, slot, out, log) => {
      now += 1;
      most = Math.max(most, now);
      // Until a second one is there too, or it becomes clear that none will come.
      await vi.waitFor(() => expect(most).toBeGreaterThan(1), { timeout: 15_000 });
      now -= 1;
      return show(job, slot, out, log);
    };
    await while_(mac, slow, 2, async () => {
      const names = ['a', 'b', 'c', 'd'];
      const codes = await Promise.all(
        names.map((name) => ask(cloud, { kind: 'draw', shots: [name] }, join(all, name), FAST)),
      );
      expect(codes).toEqual([0, 0, 0, 0]);
      for (const name of names)
        expect(readFileSync(join(all, name, 'view.jpg'), 'utf8')).toBe(`["${name}"]`);
    });
    expect(most).toBe(2);
  }, 60_000);

  it('lets nothing run beside a walk that measures times', async () => {
    const { all, cloud, mac } = places();
    const running = new Set<string>();
    const beside: string[] = [];
    const together: Work = async (job, slot, out, log) => {
      running.add(job.kind);
      if (running.has('flow')) beside.push([...running].join(' '));
      await new Promise((done) => setTimeout(done, 1500));
      running.delete(job.kind);
      return show(job, slot, out, log);
    };
    await while_(mac, together, 3, async () => {
      const kinds = ['draw', 'flow', 'test'] as const;
      const codes = await Promise.all(
        kinds.map((kind) => ask(cloud, { kind, shots: [] }, join(all, kind), FAST)),
      );
      expect(codes).toEqual([0, 0, 0]);
    });
    expect(beside).toEqual(['flow']);
  }, 60_000);

  it('hands on a failure, also one of its own', async () => {
    const { cloud, mac, into } = places();
    const broken: Work = (job) => {
      if (job.kind === 'shaders') throw new Error(`no more room in ${homedir()}/x and ${mac}/y`);
      return Promise.resolve(3);
    };
    await while_(mac, broken, 1, async () => {
      expect(await ask(cloud, { kind: 'test', files: ['test/view'] }, into, FAST)).toBe(3);
      expect(await ask(cloud, { kind: 'shaders' }, into, FAST)).toBe(1);
    });
    expect(readFileSync(join(into, 'log.txt'), 'utf8')).toContain('no more room in ~/x and ./y');
  }, 60_000);

  it('answers in time when a job takes long, and lets whoever asked come back', async () => {
    const { cloud, mac, into } = places();
    let finish = (): void => {};
    const waits: Work = (job, slot, out, log) =>
      new Promise((done) => (finish = () => void show(job, slot, out, log).then(done)));
    const said = vi.mocked(console.log);
    await while_(mac, waits, 1, async () => {
      const first = ask(cloud, { kind: 'draw', shots: [] }, into, { ...FAST, whole: 2 });
      expect(await first).toBe(75);
      const id = said.mock.calls
        .map(([line]) => /workshop\.ts wait (\S+)/.exec(String(line))?.[1])
        .findLast((found) => found !== undefined);
      finish();
      expect(await waitFor(cloud, id!, FAST)).toBe(0);
    });
  }, 60_000);

  it('is not asked while it is closed, and not again soon after it gave no answer', async () => {
    const { cloud, mac, into } = places();
    // There has never been one.
    expect(await ask(cloud, { kind: 'draw', shots: [] }, into, FAST)).toBeNull();
    await while_(mac, show, 1, async () => {});
    expect(await isThere(cloud, 0)).toBe(false);
    // One that fell asleep without a word.
    await append(mac, 'refs/heads/claude/workshop-results', git(mac, 'mktree'), 'workshop: open');
    expect(await isThere(cloud)).toBe(true);
    const late = { ...FAST, taken: 1, away: 60 };
    expect(await ask(cloud, { kind: 'draw', shots: [] }, into, late)).toBeNull();
    expect(await isThere(cloud)).toBe(false);
    // Commits count whole seconds, so the next word has to come in a later one.
    await new Promise((done) => setTimeout(done, 1100));
    await append(mac, 'refs/heads/claude/workshop-results', git(mac, 'mktree'), 'workshop: open');
    expect(await isThere(cloud)).toBe(true);
  }, 60_000);

  it('keeps a job in line while it is only closed for a while', async () => {
    const { cloud, mac, into } = places();
    await while_(mac, show, 1, async () => {});
    // Closed for longer than an open workshop may take, which has to be long enough for a busy machine.
    const patience = { ...FAST, whole: 50, taken: 6, closed: 60 };
    const asked = ask(cloud, { kind: 'draw', shots: [] }, into, patience);
    await new Promise((done) => setTimeout(done, 7500));
    await while_(mac, show, 1, async () => {
      expect(await asked).toBe(0);
    });
  }, 60_000);

  it('does again what an earlier life did not finish, and refuses what it does not do', async () => {
    const { cloud, mac, all } = places();
    const send = (id: string, more: object): Promise<string> => {
      const tree = treeWith(cloud, { id, kind: 'draw', shots: [], ...more });
      return append(cloud, JOBS, tree, `workshop: job ${id}`);
    };
    await send('cut-off', {});
    await append(
      mac,
      'refs/heads/claude/workshop-results',
      git(mac, 'mktree'),
      'workshop: taken cut-off',
    );
    await send('strange', { kind: 'rm' });
    const did: string[] = [];
    const listen: Work = (job, slot, out, log) => {
      did.push(job.id);
      return show(job, slot, out, log);
    };
    await while_(mac, listen, 1, async () => {
      expect(await ask(cloud, { kind: 'draw', shots: [] }, join(all, 'x'), FAST)).toBe(0);
    });
    expect(did[0]).toBe('cut-off');
    expect(did).not.toContain('strange');
    // Whoever sent that one hears of it, and does not wait in vain.
    const { posts } = await wordsSince(cloud, null);
    const answer = posts.find(({ id }) => id === 'strange')!;
    expect(answer.word).toBe('done');
    expect(JSON.parse(fileIn(cloud, answer.sha, 'result.json').toString())).toMatchObject({
      code: 1,
    });
    expect(fileIn(cloud, answer.sha, 'log.txt').toString()).toContain('does not know');
    expect(await tipOf(cloud, JOBS)).not.toBeNull();
  }, 60_000);

  it('brings along all that its own tool for drawing needs, for code from before', () => {
    const tools = join(import.meta.dirname, '..', '..', 'tools');
    const brought = DRAWERS.flatMap((name) =>
      name.endsWith('.ts') ? [name] : readdirSync(join(tools, name)).map((one) => `${name}/${one}`),
    );
    const needed = brought.flatMap((name) =>
      [...readFileSync(join(tools, name), 'utf8').matchAll(/ from '(\.[^']+)'/g)].map(([, to]) =>
        relative(tools, join(tools, dirname(name), to!)),
      ),
    );
    expect(needed).toContain('publish/sources.ts');
    // What makes the objects has to be as old as the code that is drawn.
    expect(needed.filter((one) => !brought.includes(one))).toEqual(['objects/make.ts']);
  });

  it('lets nothing out of the project pass as a test', () => {
    const files = (...names: string[]) =>
      readJob(JSON.stringify({ id: 'a', kind: 'test', files: names }));
    expect(files('test/view/a.test.ts', 'test')).not.toBeNull();
    for (const name of ['../elsewhere', 'test/../../x', '--config=x', '/etc/x', 'test/$(x)'])
      expect(files(name)).toBeNull();
    expect(readJob(JSON.stringify({ id: '../a', kind: 'shaders' }))).toBeNull();
    expect(readJob('nothing')).toBeNull();
  });

  it('tells a walk only what a walk may be told', () => {
    const words = ['--query', 'ui=edges&planet=mars', '--until', 'first days', '--profile'];
    const walk = walkFrom(words);
    expect(walk).toEqual({ query: 'ui=edges&planet=mars', until: 'first days', profile: true });
    expect(wordsOf(walk)).toEqual(words);
    // A device that is newer than the workshop is a matter of the walk itself.
    expect(walkFrom(['--device', 'large-tablet'])).toEqual({ device: 'large-tablet' });
    expect(() => walkFrom(['--device', '--card'])).toThrow('cannot be told');
    expect(readJob(JSON.stringify({ id: 'a', kind: 'flow', walk }))).toMatchObject({ walk });
    expect(readJob(JSON.stringify({ id: 'a', kind: 'flow' }))).not.toBeNull();
    for (const wrong of [{ build: '/etc' }, { query: '$(x) y' }, { until: '--card' }, 'rm', [1]])
      expect(readJob(JSON.stringify({ id: 'a', kind: 'flow', walk: wrong }))).toBeNull();
    expect(() => walkFrom(['--build', '/etc'])).toThrow('cannot be told');
  });
});
