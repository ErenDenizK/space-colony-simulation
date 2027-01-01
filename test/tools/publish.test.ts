import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { STEPS } from '../../tools/flow/steps.ts';
import type { Written } from '../../tools/flow/written.ts';
import { Branch } from '../../tools/publish/branch.ts';
import { faultOf, faultsOf, missingIn, type Gate } from '../../tools/publish/gate.ts';
import { goneTo, leadingTo } from '../../tools/publish/pages.ts';
import {
  buildsIn,
  builtIn,
  earlier,
  kept,
  layOut,
  lead,
  namesOf,
  nextName,
  settle,
  type Builds,
} from '../../tools/publish/site.ts';

// A machine that builds for everybody has no name of its own, and Git commits nothing without one.
for (const who of ['AUTHOR', 'COMMITTER']) {
  process.env[`GIT_${who}_NAME`] = 'publish test';
  process.env[`GIT_${who}_EMAIL`] = 'publish-test@users.noreply.github.com';
}

const folder = (): string => mkdtempSync(join(tmpdir(), 'publish-test-'));
const START = './assets/atkinson-latin-wght-normal.woff2 Sürüm BUILD';

/** A build as Vite leaves it, with one mesh that every build has and one of its own. */
function made(own: string): string {
  const place = folder();
  for (const name of ['assets', 'models']) mkdirSync(join(place, name));
  writeFileSync(
    join(place, 'index.html'),
    `<html><head></head><script type="module" crossorigin src="./assets/index-${own}.js"></script></html>`,
  );
  writeFileSync(join(place, 'assets', `index-${own}.js`), own);
  writeFileSync(join(place, 'assets', `index-${own}.js.map`), '{}');
  writeFileSync(join(place, 'assets', 'atkinson-latin-wght-normal-BcXVPD7q.woff2'), '');
  for (const mesh of ['shared', own]) writeFileSync(join(place, 'models', `${mesh}.bin`), mesh);
  return place;
}

function add(site: string, name: string, gate: Gate = {}): void {
  const start = folder();
  writeFileSync(join(start, 'index.html'), START);
  writeFileSync(join(start, 'maren.jpg'), 'picture');
  layOut(site, made(name), start, join(folder(), 'maps'), {
    ...{ name, commit: 'abc', at: name, sources: 's', checked: 'c', tablet: 'not tried', gate },
  });
}

/** Where a page sends whoever comes with this address. */
function sentFrom(html: string, address: string): string | null {
  const script = /<script>([^]*?)<\/script>/.exec(html)![1]!;
  const { pathname, search, hash } = new URL(address, 'https://here');
  let to: string | null = null;
  const location = { pathname, search, hash, replace: (way: string) => (to = way) };
  runInNewContext(script, { location, URLSearchParams });
  return to;
}

describe('the names of builds', () => {
  it('counts through the letters of a day', () => {
    expect(nextName('2026-12-28', [])).toBe('2026-12-28-a');
    expect(nextName('2026-12-28', ['2026-12-27-c'])).toBe('2026-12-28-a');
    // A build in between may be gone, and its name is not given again.
    expect(nextName('2026-12-28', ['2026-12-28-a', '2026-12-28-c'])).toBe('2026-12-28-d');
  });

  it('keeps the last three, the good one, and the ones that the address leads to', () => {
    const builds = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => ({ name, commit: '', at: '' }));
    const names = (more: object): string =>
      kept({ current: 'f', before: 'e', good: null, builds, ...more })
        .map(({ name }) => name)
        .join('');
    expect(names({})).toBe('def');
    expect(names({ good: 'b' })).toBe('bdef');
    expect(names({ current: 'a' })).toBe('adef');
  });
});

describe('the site', () => {
  it('lays builds side by side over one folder of meshes', () => {
    const site = folder();
    add(site, '1-a');
    add(site, '1-b');
    // The address leads to the first one until somebody says otherwise.
    expect(buildsIn(site)).toMatchObject({ current: '1-a', before: null });
    expect(readdirSync(join(site, 'models')).sort()).toEqual(['1-a.bin', '1-b.bin', 'shared.bin']);
    expect(existsSync(join(site, 'builds', '1-b', 'models'))).toBe(false);
    expect(builtIn(site, '1-b').models).toEqual(['1-b.bin', 'shared.bin']);
    const files = readdirSync(join(site, 'builds', '1-b', 'assets'));
    expect(files.filter((file) => file.endsWith('.map'))).toEqual([]);
    expect(readFileSync(join(site, 'builds', '1-b', 'index.html'), 'utf8')).toContain('noindex');
    expect(existsSync(join(site, '.nojekyll'))).toBe(true);
    const start = readFileSync(join(site, 'builds', '1-b', 'start.html'), 'utf8');
    expect(start).toBe('./assets/atkinson-latin-wght-normal-BcXVPD7q.woff2 Sürüm 1-b');
  });

  it('leads forward and back, and forgets the meshes of builds that are gone', () => {
    const site = folder();
    for (const name of ['1-a', '1-b']) add(site, name);
    lead(site, '1-b');
    expect(buildsIn(site)).toMatchObject({ current: '1-b', before: '1-a' });
    lead(site, earlier(buildsIn(site)!));
    expect(buildsIn(site)).toMatchObject({ current: '1-a', before: '1-b' });
    expect(readFileSync(join(site, 'index.html'), 'utf8')).toContain('builds/1-a/');
    // A second step back would not lead forward again.
    expect(() => earlier(buildsIn(site)!)).toThrow('no build before');
    expect(() => lead(site, '1-z')).toThrow('1-a, 1-b');
    lead(site, '1-b');
    settle(site, { ...buildsIn(site)!, before: null });
    for (const name of ['1-c', '1-d']) add(site, name);
    expect(namesOf(buildsIn(site))).toEqual(['1-b', '1-c', '1-d']);
    expect(existsSync(join(site, 'builds', '1-a'))).toBe(false);
    expect(readdirSync(join(site, 'models'))).not.toContain('1-a.bin');
    expect(readdirSync(join(site, 'models'))).toContain('shared.bin');
  });

  it('takes an address along with all that it asks for', () => {
    const root = leadingTo('1-b');
    expect(sentFrom(root, '/site/')).toBe('./builds/1-b/start.html');
    expect(sentFrom(root, '/site/?numbers')).toBe('./builds/1-b/start.html?numbers');
    expect(sentFrom(root, '/site/?yer=maren&ui=edges')).toBe('./builds/1-b/?yer=maren&ui=edges');
    expect(sentFrom(root, '/site/?planet=titan&seed=4#x')).toBe(
      './builds/1-b/?planet=titan&seed=4#x',
    );
    const gone = goneTo('1-b', ['1-b', '1-c']);
    expect(sentFrom(gone, '/site/builds/0-z/?seed=4')).toBe('/site/builds/1-b/?seed=4');
    // A build that is there has only lost a file. Leading there would go round in a circle.
    expect(sentFrom(gone, '/site/builds/1-c/nothing')).toBeNull();
    expect(sentFrom(gone, '/site/nothing')).toBeNull();
  });
});

const git = (place: string, ...words: string[]): string =>
  execFileSync('git', words, { cwd: place, encoding: 'utf8' }).trim();

function server(): string {
  const place = folder();
  git(place, 'init', '--quiet', '--bare');
  return place;
}

describe('orders', () => {
  const once = { at: '', how: 'x' };
  const passed: Gate = {
    ...{ words: once, tests: once, shaders: once, seen: once },
    walk: { ...once, card: '', machine: '', steps: [] },
    'first-walk': { ...once, card: '', machine: '', steps: [] },
  };
  /** Two builds that are out, and the address leads to the second. */
  function published() {
    const [site, remote] = [folder(), server()];
    const order = (...words: string[]): string => {
      const all = ['tools/publish.ts', ...words, '--site', site, '--remote', remote];
      const { stdout, stderr } = spawnSync('node', all, { encoding: 'utf8' });
      return stdout + stderr;
    };
    const branch = new Branch(site, remote);
    for (const name of ['1-a', '1-b']) add(site, name, passed);
    lead(site, '1-b');
    branch.commit('two builds');
    expect(order('push')).toContain('leads to 1-b');
    const there = (): Builds => JSON.parse(git(remote, 'show', 'pages:builds.json')) as Builds;
    return { site, remote, branch, order, there };
  }

  it('goes back while a newer build still waits for its gate', () => {
    const { site, remote, branch, order, there } = published();
    add(site, '1-c');
    branch.commit('one that is not ready');
    expect(order('push')).toContain('Nothing new can go out. 1-c misses');
    order('back');
    expect(order('push')).toContain('Still only here: 1-c misses words');
    expect(there()).toMatchObject({ current: '1-a', before: '1-b' });
    expect(namesOf(there())).toEqual(['1-a', '1-b']);
    expect(git(remote, 'ls-tree', '-r', '--name-only', 'pages')).not.toContain('1-c');
    // It is still here, with its mesh, and may go on through its gate.
    expect(order('list')).toContain('1-c: misses');
    expect(existsSync(join(site, 'models', '1-c.bin'))).toBe(true);
    // Nobody may be led to it before.
    order('lead', '1-c');
    expect(order('push')).toContain('Nothing was sent');
    expect(there().current).toBe('1-a');
  }, 60_000);

  it('keeps the only copy when the server has lost the branch', () => {
    const { site, remote, order, there } = published();
    git(remote, 'update-ref', '-d', 'refs/heads/pages');
    expect(order('list')).toContain('only copy');
    expect(namesOf(buildsIn(site))).toEqual(['1-a', '1-b']);
    expect(order('push')).toContain('Sent');
    expect(there().current).toBe('1-b');
    expect(order('list')).toContain('All of this is out');
  }, 60_000);

  it('does not mix the folder of one server with another one', () => {
    const { site } = published();
    expect(() => new Branch(site, server())).toThrow('--site');
    expect(namesOf(buildsIn(site))).toEqual(['1-a', '1-b']);
  });

  it('keeps out of a folder in which something else lies, and leaves it as it is', () => {
    const remote = server();
    const site = folder();
    writeFileSync(join(site, 'letter.md'), 'mine');
    expect(() => new Branch(site, remote)).toThrow('--site');
    expect(readdirSync(site)).toEqual(['letter.md']);
    // Another repository is no site either.
    git(site, 'init', '--quiet');
    expect(() => new Branch(site, remote)).toThrow('--site');
    expect(readdirSync(site).sort()).toEqual(['.git', 'letter.md']);
  }, 60_000);
});

describe('the branch', () => {
  it('is one commit, is never taken from somebody else, and can be fetched anew', () => {
    const remote = server();
    const write = (branch: Branch, text: string): void => {
      writeFileSync(join(branch.site, 'a.txt'), text);
      branch.commit(text);
    };
    const [one, two] = [new Branch(folder(), remote), new Branch(folder(), remote)];
    one.catchUp();
    write(one, 'first');
    expect(one.isAhead).toBe(true);
    // What is not out yet stays from one call to the next.
    one.catchUp();
    expect(readFileSync(join(one.site, 'a.txt'), 'utf8')).toBe('first');
    one.push();
    expect(one.isAhead).toBe(false);
    two.catchUp();
    expect(two.sent('a.txt')).toBe('first');
    write(two, 'second');
    write(one, 'third');
    two.push();
    expect(git(remote, 'rev-list', '--count', 'pages')).toBe('1');
    // A mesh that is there already does not go out again.
    const objects = (): number =>
      Number(/^in-pack: (\d+)|^count: (\d+)/m.exec(git(remote, 'count-objects', '-v'))?.[2] ?? 0);
    const before = objects();
    two.commit('the same files once more');
    two.push();
    expect(objects() - before).toBe(1);
    expect(() => one.push()).toThrow();
    expect(() => one.catchUp()).toThrow('Somebody else');
    one.drop();
    expect(readFileSync(join(one.site, 'a.txt'), 'utf8')).toBe('second');
    expect(git(remote, 'show', 'pages:a.txt')).toBe('second');
  });
});

describe('the gate', () => {
  const step = (name: string): Written['steps'][0] => ({
    ...{ name, firstSeconds: null, completeSeconds: null, still: null, silent: null },
    ...{ arrives: null, answer: 50, longest: 100, gaps: 0, frozen: 0, stalls: 0, rate: 60 },
    ...{ slow: 17, seconds: 1, megabytes: 1, requests: 0, heapMegabytes: 1, cardMegabytes: 1 },
  });
  const walk = (more: Partial<Written> = {}): Written => ({
    ...{ commit: 'x', sources: 's', at: '', machine: 'Mac', card: 'Apple M1 Pro', browser: '1' },
    ...{ wish: { query: 'ui=edges', device: 'laptop', isBlind: false, visitor: 'comes back' } },
    steps: STEPS.map(step),
    ...{ freezes: [], answers: [], largest: [], troubles: [], ...more },
  });

  const limits = {
    both: { '*': { longest: 250 }, open: { still: 1 } },
    'new card': { open: { firstSeconds: 35 } },
    'comes back': { open: { firstSeconds: 9 } },
  };

  it('lets a whole walk through the same page pass', () => {
    expect(faultsOf(walk(), limits, 's', 'comes back')).toEqual([]);
    expect(missingIn({})).toEqual(['words', 'tests', 'shaders', 'walk', 'first-walk', 'seen']);
  });

  it('holds a visit on a new card and a later one to limits of their own', () => {
    const steps = STEPS.map(step).map((one) => ({
      ...one,
      firstSeconds: one.name === 'open' ? 30 : null,
    }));
    const wish = { ...walk().wish, visitor: 'new card' };
    expect(faultsOf(walk({ steps, wish }), limits, 's', 'new card')).toEqual([]);
    expect(faultsOf(walk({ steps }), limits, 's', 'comes back')).toEqual([
      'open: firstSeconds is 30 and may be 9',
    ]);
    expect(faultsOf(walk(), limits, 's', 'new card').join()).toContain('kind "new card"');
  });

  it('takes a result of the workshop only for the same sources', () => {
    const result = { id: 'x', kind: 'shaders', code: 0, checked: 'c' };
    expect(faultOf(result, 'shaders', 'c')).toBeNull();
    expect(faultOf(result, 'shaders', 'd')).toContain('other sources');
    expect(faultOf({ id: 'x', kind: 'shaders', code: 0 }, 'shaders', 'c')).toContain('sources');
    expect(faultOf(result, 'test', 'c')).toContain('not for test');
    expect(faultOf({ ...result, code: 1 }, 'shaders', 'c')).toContain('ended with 1');
  });

  it('holds back every other one, and says why', () => {
    const faults = (more: Partial<Written>): string =>
      faultsOf(walk(more), limits, 's', 'comes back').join(' ');
    expect(faults({ sources: 'other' })).toContain('other sources');
    expect(faults({ card: 'ANGLE (Google, SwiftShader)' })).toContain('real card');
    expect(faults({ wish: { ...walk().wish, isBlind: true } })).toContain('real card');
    expect(faults({ wish: { ...walk().wish, query: '' } })).toContain('new face');
    expect(faults({ steps: STEPS.slice(1).map(step) })).toContain('missing: open');
    expect(faults({ steps: STEPS.map((name) => ({ ...step(name), longest: 300 })) })).toContain(
      'longest is 300 and may be 250',
    );
    expect(faults({ troubles: ['page error: x'] })).toContain('page error');
  });
});
