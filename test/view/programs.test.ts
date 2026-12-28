import { Material, type WebGLRenderer } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAST_MS, Programs, SILENT_MS } from '../../src/view/programs.ts';

/** A graphics card that makes programs as slowly, as badly, or as silently as a test wants. */
function card(answers: (index: number, sentFor: number) => boolean) {
  const kept = new WeakMap<Material, { currentProgram?: object }>();
  const state = { sent: [] as Material[], isLost: false, refuses: false, throws: -1 };
  const renderer = {
    info: { programs: [] as { cacheKey: string }[] },
    properties: { get: (material: Material) => kept.get(material) ?? {} },
    compile: ({ material }: { material: Material }) => {
      const index = state.sent.push(material) - 1;
      if (index === state.throws) throw new Error('No shader.');
      const at = performance.now();
      const currentProgram = {
        cacheKey: `${material.name}/${material.version}`,
        program: {},
        isReady: () => answers(index, performance.now() - at),
      };
      kept.set(material, { currentProgram });
      renderer.info.programs.push(currentProgram);
    },
    getContext: () => ({
      isContextLost: () => state.isLost,
      getProgramParameter: () => !state.refuses,
      getAttachedShaders: () => [],
      getProgramInfoLog: () => 'too many lamps',
    }),
  };
  const programs = new Programs(renderer as unknown as WebGLRenderer);
  const refusals: string[] = [];
  programs.onRefusal = (reason) => refusals.push(reason);
  return { programs, state, refusals };
}

const some = (count: number): Material[] =>
  Array.from({ length: count }, (_, i) => Object.assign(new Material(), { name: `${i}` }));

/** Whether a promise has resolved by now. */
function watched(promise: Promise<void>): () => boolean {
  let isDone = false;
  void promise.then(() => (isDone = true));
  return () => isDone;
}

describe('programs that are made ahead', () => {
  beforeEach(
    () => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }),
  );
  afterEach(() => void vi.useRealTimers());

  it('are ready once the card says so, and not before', async () => {
    const { programs, state } = card((_, sentFor) => sentFor >= 500);
    const materials = some(5);
    const isDone = watched(programs.whenReady(materials));
    await vi.advanceTimersByTimeAsync(400);
    expect(state.sent).toEqual(materials);
    expect(materials.some((one) => programs.isReady(one))).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(materials.every((one) => programs.isReady(one))).toBe(true);
    expect([isDone(), programs.isBusy, programs.unforeseen]).toEqual([true, false, []]);
  });

  it('go one at a time between pictures, unless somebody waits for them', async () => {
    const { programs, state } = card((_, sentFor) => sentFor >= 20);
    const [later, wished] = [some(6), some(3)];
    programs.isSeen = true;
    programs.prepareLast(later);
    await vi.advanceTimersByTimeAsync(10);
    expect(state.sent).toEqual(later.slice(0, 1));
    // An eye that somebody has opened passes all that waits, and one of those that waited is its own.
    programs.prepare([...wished, later[5]!]);
    await vi.advanceTimersByTimeAsync(30);
    expect(state.sent).toEqual([later[0], ...wished, later[5]]);
    let most = 0;
    for (let passed = 0; passed < 400; passed += 10) {
      const before = state.sent.length;
      await vi.advanceTimersByTimeAsync(10);
      most = Math.max(most, state.sent.length - before);
    }
    expect(most).toBe(1);
    expect([state.sent.length, programs.isBusy]).toEqual([9, false]);
  });

  it('go all at once while nobody sees a picture', async () => {
    const { programs, state } = card((_, sentFor) => sentFor >= 20);
    programs.prepareLast(some(6));
    await vi.advanceTimersByTimeAsync(10);
    expect(state.sent).toHaveLength(6);
  });

  it('do not keep the picture away when the card never answers', async () => {
    const { programs } = card(() => false);
    const [first, ...rest] = some(5);
    const isDone = watched(programs.whenReady([first!]));
    programs.prepare(rest);
    let calls = 0;
    programs.onReady = () => (calls += 1);
    await vi.advanceTimersByTimeAsync(SILENT_MS - 500);
    expect([isDone(), programs.isReady(first!), calls]).toEqual([false, false, 0]);
    await vi.advanceTimersByTimeAsync(1000);
    expect([isDone(), programs.isReady(first!), calls]).toEqual([true, true, 1]);
    expect(programs.isBusy).toBe(false);
    // From then on, all is as it would be without this: nobody waits another time.
    expect(programs.isReady(some(1)[0]!)).toBe(true);
  });

  it('do not keep it away when the card is always almost done', async () => {
    // One more each 11 seconds, and there are ten.
    const { programs } = card((index, sentFor) => sentFor > (index + 1) * 11_000);
    const materials = some(10);
    const isDone = watched(programs.whenReady(materials));
    await vi.advanceTimersByTimeAsync(LAST_MS - 1000);
    expect(isDone()).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(isDone()).toBe(true);
    expect(materials.every((one) => programs.isReady(one))).toBe(true);
  });

  it('do not wait for one that the card refuses, or that cannot even be sent', async () => {
    const { programs, state, refusals } = card(() => true);
    state.refuses = true;
    state.throws = 1;
    const materials = some(4);
    const isDone = watched(programs.whenReady(materials));
    await vi.advanceTimersByTimeAsync(100);
    expect(isDone()).toBe(true);
    expect(state.sent).toHaveLength(4);
    expect(refusals.filter((one) => one === 'too many lamps')).toHaveLength(3);
    expect(refusals).toContain('Error: No shader.');
  });

  it('are made again when the card has lost them', async () => {
    const { programs, state } = card(() => true);
    const materials = some(3);
    state.isLost = true;
    const isDone = watched(programs.whenReady(materials));
    await vi.advanceTimersByTimeAsync(3000);
    expect([isDone(), state.sent.length]).toEqual([false, 0]);
    state.isLost = false;
    programs.forget();
    programs.prepare(materials);
    await vi.advanceTimersByTimeAsync(100);
    expect([isDone(), state.sent.length]).toEqual([true, 3]);
  });

  it('do not wait for ever for a card that does not come back', async () => {
    const { programs, state } = card(() => true);
    const materials = some(3);
    state.isLost = true;
    const isDone = watched(programs.whenReady(materials));
    await vi.advanceTimersByTimeAsync(LAST_MS + 100);
    expect(isDone()).toBe(true);
    expect(materials.every((one) => programs.isReady(one))).toBe(true);
  });

  it('are made again when a material has changed, and named when nobody foresaw them', async () => {
    const { programs } = card(() => true);
    const [known, changed, met] = some(3);
    programs.prepare([known!, changed!]);
    await vi.advanceTimersByTimeAsync(100);
    changed!.needsUpdate = true;
    expect([programs.isReady(known!), programs.isReady(changed!)]).toEqual([true, false]);
    programs.prepare([changed!]);
    programs.catchUp([met!]);
    await vi.advanceTimersByTimeAsync(100);
    expect([programs.isReady(changed!), programs.isReady(met!)]).toEqual([true, true]);
    expect(programs.unforeseen).toEqual(['2/0']);
  });
});
