import { Material, type WebGLRenderer } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Programs } from '../../src/view/programs.ts';

const MS_EACH = 200;

/** A healthy card: one program after the other, each done after MS_EACH. */
function healthy() {
  const kept = new WeakMap<Material, object>();
  const state = { sent: 0 };
  let free = 0;
  const programs = new Programs({
    info: { programs: [] },
    properties: { get: (one: Material) => kept.get(one) ?? {} },
    compile: ({ material }: { material: Material }) => {
      state.sent += 1;
      free = Math.max(free, performance.now()) + MS_EACH;
      const done = free;
      const isReady = () => performance.now() >= done;
      kept.set(material, { currentProgram: { cacheKey: `${state.sent}`, program: {}, isReady } });
    },
    getContext: () => ({ isContextLost: () => false, getProgramParameter: () => true }),
  } as unknown as WebGLRenderer);
  programs.isSeen = true;
  return { programs, state };
}
const some = (count: number) => Array.from({ length: count }, () => new Material());
/** Only a page that has given up calls a program ready that was never asked for. */
const hasGivenUp = (programs: Programs) => programs.isReady(new Material());

let tick = 0;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  tick = 0;
  const fake = globalThis.setTimeout;
  vi.stubGlobal('setTimeout', (f: () => void, ms = 0) => fake(f, Math.max(ms, tick)));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('control: in front, all 59 come and the card is trusted', () => {
  const { programs, state } = healthy();
  programs.prepareLast(some(59));
  vi.advanceTimersByTime(60_000);
  expect([state.sent, programs.isBusy, hasGivenUp(programs)]).toEqual([59, false, false]);
});

it.each([
  ['one timer a second for 60 s', 1000, 60_000],
  ['one timer a minute for 3 min', 60_000, 180_000],
])('a hidden tab with %s does not make the page give up on the card', (_, held, away) => {
  const { programs } = healthy();
  programs.prepareLast(some(59));
  vi.advanceTimersByTime(1000);
  tick = held;
  vi.advanceTimersByTime(away);
  tick = 0;
  vi.advanceTimersByTime(60_000);
  expect(hasGivenUp(programs)).toBe(false);
});

// The page sleeps whole (an iPad that shows another app): the clock goes on, no timer runs.
it.each([15_000, 60_000])('a page that slept for %i ms does not give up on the card', (away) => {
  const given: number[] = [];
  for (let left = 1000; left < 1300; left += 10) {
    const { programs } = healthy();
    programs.prepareLast(some(59));
    vi.advanceTimersByTime(left);
    const now = performance.now.bind(performance);
    vi.stubGlobal('performance', { now: () => now() + away });
    vi.advanceTimersByTime(60_000);
    if (hasGivenUp(programs)) given.push(left);
    vi.stubGlobal('performance', { now });
  }
  expect(given).toEqual([]);
});
