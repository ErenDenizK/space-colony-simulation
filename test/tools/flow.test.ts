import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  broken,
  BROWSER,
  causesOf,
  covered,
  freezesIn,
  limitsFor,
  paceOf,
  pointed,
  quantile,
  unknownIn,
  usesIn,
  VISITORS,
  WAITING,
  type AllLimits,
  type Step,
} from '../../tools/flow/numbers.ts';
import { hotIn, type Profile } from '../../tools/flow/profile.ts';
import { serveBuild } from '../../tools/flow/serve.ts';
import { STEPS } from '../../tools/flow/steps.ts';

const step = (more: Partial<Step>): Step => ({
  ...{ name: 'land', firstSeconds: null, completeSeconds: null, answer: null, longest: 0, gaps: 0 },
  ...{ frozen: 0, stalls: 0, rate: 60, slow: 17, seconds: 1, megabytes: 0, requests: 0 },
  ...{ heapMegabytes: null, cardMegabytes: 0, still: null, silent: null, arrives: null },
  ...more,
});

describe('gaps between two pictures', () => {
  it('counts time that two spans share only once, and nothing outside', () => {
    const spans = [
      { at: 50, ms: 100 },
      { at: 0, ms: 60 },
      { at: 190, ms: 100 },
    ];
    expect(covered(20, 200, spans)).toBe(130 + 10);
    expect(covered(20, 200, [])).toBe(0);
  });

  it('splits a gap into our steps, other scripts, the browser, and waiting', () => {
    const gap = {
      step: 'land',
      at: 1000,
      ms: 500,
      parts: { 'visit.show': 200, 'view.render': 50 },
    };
    const script = { name: 'Worker.onmessage', at: 1000, ms: 300 };
    const causes = causesOf(gap, [{ at: 990, ms: 410, scripts: [script] }]);
    expect(causes).toEqual([
      { name: 'visit.show', ms: 200 },
      { name: BROWSER, ms: 100 },
      { name: WAITING, ms: 100 },
      { name: 'view.render', ms: 50 },
      { name: 'script without a mark: Worker.onmessage', ms: 50 },
    ]);
    expect(causes.reduce((sum, { ms }) => sum + ms, 0)).toBe(gap.ms);
  });

  it('calls a gap in which nothing ran waiting, and leaves out tasks of other gaps', () => {
    const gap = { step: 'land', at: 1000, ms: 200, parts: {} };
    const other = { at: 1300, ms: 400, scripts: [] };
    expect(causesOf(gap, [other])).toEqual([{ name: WAITING, ms: 200 }]);
  });

  it('sums up the pictures of a step', () => {
    const frames = [...Array.from({ length: 98 }, () => 10), 60, 300];
    const pace = paceOf(frames, 50);
    expect(pace).toMatchObject({ longest: 300, gaps: 2, frozen: 360, slow: 10 });
    expect(pace.seconds).toBeCloseTo(1.34);
    expect(pace.rate).toBeCloseTo(100 / 1.34);
    // An even pace is no stall, however slow it is.
    expect(pace.stalls).toBe(1);
    expect(paceOf([200, 200, 210, 220, 600], 50)).toMatchObject({ gaps: 5, stalls: 1 });
    expect(paceOf([], 50)).toMatchObject({ longest: 0, gaps: 0, rate: 0, slow: 0 });
    expect(quantile([3, 1, 2], 0.5)).toBe(2);
  });

  it('leaves out what only leads to the work', () => {
    const hot = [
      { name: 'settle', ms: 100 },
      { name: 'build', ms: 99 },
      { name: 'plan', ms: 60 },
      { name: 'self plan', ms: 95 },
    ];
    expect(pointed(hot, 100).map(({ name }) => name)).toEqual(['build', 'plan', 'self plan']);
  });

  it('tells the longest ones first', () => {
    const one = (ms: number) => ({ step: 'land', after: 0, ms, causes: [{ name: 'x', ms }] });
    const lines = freezesIn([one(60), one(900), one(100)], 2).split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('900 ms  land, after 0.0 s: x 900');
  });

  it('names what the card did for the first time, also shortly before the gap', () => {
    const use = (at: number, isAhead = false) => ({ at, name: `at ${at}`, how: '', isAhead });
    const uses = usesIn({ step: 'land', at: 1000, ms: 300, parts: {} }, [
      ...[use(800), use(950), use(1200, true), use(1300)],
    ]);
    expect(uses.map(({ at }) => at)).toEqual([950, 1200]);
    const told = freezesIn([{ step: 'land', after: 0, ms: 300, causes: [], uses }], 1);
    expect(told).toContain('2 for the first time: at 950; at 1200, ahead');
  });

  it('says when nobody saw a gap, because a still picture covered it', () => {
    const gap = { step: 'open', after: 0, ms: 900, causes: [] };
    expect(freezesIn([{ ...gap, isBehind: true }], 1)).toContain('behind the still picture');
    expect(freezesIn([gap], 1)).not.toContain('still picture');
  });
});

describe('limits', () => {
  it('holds each step to its own limit before that for all', () => {
    const limits = { '*': { longest: 200, answer: null }, open: { longest: 1000 } };
    const steps = [
      step({ name: 'open', longest: 900, answer: 5000 }),
      step({ name: 'land', longest: 900 }),
      step({ name: 'walk', longest: 200 }),
    ];
    expect(broken(steps, limits)).toEqual(['land: longest is 900 and may be 200']);
    expect(broken(steps, {})).toEqual([]);
  });

  it('does not take a name that it does not know', () => {
    const limits = { '*': { longest: 1 }, lnad: { longset: 2 } };
    expect(unknownIn(limits as never, ['land'])).toEqual(['lnad', 'longset']);
  });

  it('has some for everybody, and some for a card that is new or not', () => {
    const all = JSON.parse(readFileSync('tools/flow/limits.json', 'utf8')) as AllLimits;
    for (const visitor of VISITORS) expect(unknownIn(limitsFor(all, visitor), STEPS)).toEqual([]);
    const [fresh, back] = VISITORS.map((visitor) => limitsFor(all, visitor));
    // Whatever happens in the live picture counts the same for both.
    expect(fresh!['*']).toEqual(back!['*']);
    expect([fresh!.open!.firstSeconds, back!.open!.firstSeconds]).toEqual([35, 9]);
    expect(fresh!.open!.megabytes).toBe(back!.open!.megabytes);
  });
});

describe('a profile', () => {
  it('is laid over the clock of the page, and finds what ran in a gap', () => {
    const frame = (functionName: string) => ({
      ...{ functionName, url: '', lineNumber: 0, columnNumber: 0 },
    });
    // The clock of the profile is 7 ms ahead of that of the page.
    const profile: Profile = {
      startTime: 7000,
      nodes: [
        { id: 1, callFrame: frame('(root)'), children: [2, 4] },
        { id: 2, callFrame: frame('settle'), children: [3] },
        { id: 3, callFrame: frame('build') },
        { id: 4, callFrame: frame('flowSync') },
      ],
      samples: [2, 3, 3, 4, 4],
      timeDeltas: [0, 10_000, 10_000, 10_000, 4000],
    };
    const { self, whole } = hotIn(profile, 30, 5, 30, ({ functionName }) => functionName);
    expect(self).toEqual([
      { name: 'build', ms: 20 },
      { name: 'settle', ms: 5 },
    ]);
    expect(whole).toEqual([
      { name: 'settle', ms: 25 },
      { name: 'build', ms: 20 },
    ]);
  });
});

describe('the server', () => {
  it('sends a build as a static host does, and counts it', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'flow-test-'));
    mkdirSync(join(folder, 'models'));
    writeFileSync(join(folder, 'index.html'), 'x'.repeat(10_000));
    writeFileSync(join(folder, 'models', 'a.bin'), Buffer.alloc(10_000));
    const served = await serveBuild(folder);
    try {
      const get = (name: string, headers = {}) => fetch(served.url + name, { headers });
      const page = await get('?seed=7');
      expect(await page.text()).toHaveLength(10_000);
      const packed = served.sent.bytes;
      expect(packed).toBeLessThan(1000);
      const model = await get('models/a.bin');
      expect((await model.arrayBuffer()).byteLength).toBe(10_000);
      expect(served.sent.bytes - packed).toBeGreaterThanOrEqual(10_000);
      const again = await get('models/a.bin', { 'If-None-Match': model.headers.get('etag')! });
      expect(again.status).toBe(304);
      expect((await get('../package.json')).status).toBe(404);
      expect((await get('gone.js')).status).toBe(404);
      expect(served.sent).toMatchObject({ requests: 5, missing: ['/package.json', '/gone.js'] });
    } finally {
      served.close();
    }
  });
});
