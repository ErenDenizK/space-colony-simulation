import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SoundKey } from '../../src/app/edges/sound.ts';
import type { Moment } from '../../src/sound/moment.ts';
import { standIn } from './stand-in.ts';

const made = vi.hoisted(() => ({ sounds: [] as { wishes: boolean[]; looks: number }[] }));
vi.mock('../../src/sound/sound.ts', () => ({
  Sound: class {
    wishes: boolean[] = [];
    looks = 0;
    constructor() {
      made.sounds.push(this);
    }
    set(on: boolean): void {
      this.wishes.push(on);
    }
    hear(now: () => Moment | null): void {
      this.looks += 1;
      now();
    }
  },
}));

let contexts = 0;
beforeEach(() => {
  made.sounds = [];
  contexts = 0;
  vi.stubGlobal('document', standIn());
  vi.stubGlobal(
    'AudioContext',
    class {
      constructor() {
        contexts += 1;
      }
    },
  );
});
afterEach(() => void vi.unstubAllGlobals());

const isPressed = (one: SoundKey): boolean => one.node.getAttribute('aria-pressed') === 'true';
const loaded = (): Promise<void> => vi.waitFor(() => expect(made.sounds).toHaveLength(1));

it('is off and looks at nothing until somebody turns it on', async () => {
  const heard = vi.fn(() => null);
  const one = new SoundKey(heard);
  one.advance();
  expect([isPressed(one), contexts, heard.mock.calls.length]).toEqual([false, 0, 0]);

  one.toggle();
  // Later than in the click itself, some browsers would refuse it.
  expect([isPressed(one), contexts]).toEqual([true, 1]);
  await loaded();
  one.advance();
  expect(made.sounds[0]).toMatchObject({ wishes: [true], looks: 1 });

  one.toggle();
  one.advance();
  expect(isPressed(one)).toBe(false);
  expect(made.sounds[0]).toMatchObject({ wishes: [true, false], looks: 1 });
});

it('stays quiet for somebody who turns it off while it loads', async () => {
  const one = new SoundKey(() => null);
  one.toggle();
  one.toggle();
  await loaded();
  one.advance();
  expect([isPressed(one), contexts]).toEqual([false, 1]);
  expect(made.sounds[0]).toMatchObject({ wishes: [false], looks: 0 });
});
