import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Dial } from '../../src/app/edges/dial.ts';
import { PARAMETER_DEFINITIONS } from '../../src/core/planet/parameters.ts';
import { standIn } from './stand-in.ts';

beforeAll(() => void vi.stubGlobal('document', standIn()));
afterAll(() => void vi.unstubAllGlobals());

interface Hand {
  setPointerCapture: () => void;
  listeners: Map<string, (event: object) => void>;
}

// A land is only built for a value at rest, and only such a value is written into the address.
it.each([2, 3])('says where the needle came to rest after %d clicks', (count) => {
  const look = PARAMETER_DEFINITIONS.find(({ key }) => key === 'systemAgeGigayears')!;
  let value = 7.8;
  const change = vi.fn((next: number) => void (value = next));
  const dial = new Dial({
    ...{ ...look, label: 'Age', unit: 'billion years', effect: '' },
    ...{ now: () => value, first: () => 4.6, idle: () => null, source: () => undefined, change },
  } as never);
  const hand = dial.node.firstElementChild as unknown as Hand;
  hand.setPointerCapture = () => undefined;
  const on = (name: string): void =>
    hand.listeners.get(name)!({ button: 0, pointerId: 1, clientX: 100, clientY: 0 });
  const click = (): void => ['pointerdown', 'pointerup'].forEach(on);
  click();
  click();
  on('dblclick');
  for (let i = 0; i < 8; i += 1) dial.advance(1 / 60);
  if (count === 3) click();
  for (let i = 0; i < 300; i += 1) dial.advance(1 / 60);
  expect(change.mock.lastCall).toEqual([4.6, true]);
});
