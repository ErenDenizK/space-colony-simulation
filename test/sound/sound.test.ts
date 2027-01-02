import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Made, Order } from '../../src/sound/maker.ts';
import type { Moment } from '../../src/sound/moment.ts';
import type { Maker } from '../../src/sound/player.ts';
import { Sound } from '../../src/sound/sound.ts';

const kept = vi.hoisted(() => ({ make: null as Maker | null, looks: 0 }));
vi.mock('../../src/sound/player.ts', () => ({
  Player: class {
    out = { gain: { value: 1, setTargetAtTime: vi.fn() } };
    constructor(_context: unknown, _target: unknown, make: Maker) {
      kept.make = make;
    }
    play(): void {
      kept.looks += 1;
    }
  },
}));
vi.mock('../../src/sound/listening.ts', () => ({
  Listening: class {
    hear(): null {
      return null;
    }
  },
}));

let page = Object.assign(new EventTarget(), { hidden: false });
const context = {
  state: 'suspended',
  currentTime: 0,
  resume: () => (context.state = 'running'),
  suspend: () => (context.state = 'suspended'),
};
const worker = {
  onmessage: null as ((message: { data: Made }) => void) | null,
  postMessage: ({ id }: Order): void =>
    worker.onmessage!({ data: { id, rate: 1, channels: [] } as unknown as Made }),
};
const now = vi.fn(() => ({ world: {} }) as Moment);
const open = (): Sound => new Sound(context as unknown as AudioContext);
const hide = (hidden: boolean): void => {
  page.hidden = hidden;
  page.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(context, { state: 'suspended', currentTime: 0 });
  Object.assign(kept, { looks: 0 });
  // The sounds of earlier tests still watch theirs.
  page = Object.assign(new EventTarget(), { hidden: false });
  now.mockClear();
  vi.stubGlobal('document', page);
  vi.stubGlobal('Worker', function () {
    return worker;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('looks a few times in a second while it is on, and never while it is off', () => {
  const sound = open();
  sound.hear(now);
  expect(now).not.toHaveBeenCalled();
  sound.set(true);
  for (let picture = 0; picture < 60; picture += 1) {
    context.currentTime = picture / 60;
    sound.hear(now);
  }
  expect(now.mock.calls.length).toBeGreaterThan(5);
  expect(now.mock.calls.length).toBeLessThanOrEqual(10);
  expect(kept.looks).toBe(now.mock.calls.length);
});

it('goes to sleep with the page, wakes up with it, and leaves no timer behind', () => {
  const sound = open();
  sound.set(true);
  hide(true);
  sound.hear(now);
  expect(now).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect([context.state, vi.getTimerCount()]).toEqual(['suspended', 0]);
  hide(false);
  expect(context.state).toBe('running');
  sound.set(false);
  vi.runAllTimers();
  hide(true);
  hide(false);
  expect(context.state).toBe('suspended');
});

it('hands over one sample for each picture, however many are ready', async () => {
  const sound = open();
  sound.set(true);
  let arrived = 0;
  for (const name of ['wind', 'pink', 'rain'] as const)
    void Promise.resolve(kept.make!(name, 0)).then(() => (arrived += 1));
  await Promise.resolve();
  expect(arrived).toBe(0);
  for (const expected of [1, 2, 3, 3]) {
    sound.hear(now);
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
    expect(arrived).toBe(expected);
  }
});
