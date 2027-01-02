import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Dial } from '../../src/app/edges/dial.ts';
import { PARAMETER_DEFINITIONS } from '../../src/core/planet/parameters.ts';
import { standIn } from './stand-in.ts';

beforeAll(() => void vi.stubGlobal('document', standIn()));
afterAll(() => void vi.unstubAllGlobals());

interface Hand {
  setPointerCapture: () => void;
  listeners: Map<string, (event: object) => void>;
}

function dial() {
  const look = PARAMETER_DEFINITIONS.find(({ key }) => key === 'systemAgeGigayears')!;
  let value = 7.8;
  const change = vi.fn((next: number) => void (value = next));
  const made = new Dial({
    ...{ ...look, label: 'Age', unit: 'billion years', effect: '' },
    ...{ now: () => value, first: () => 4.6, idle: () => null, source: () => undefined, change },
  } as never);
  const hand = made.node.firstElementChild as unknown as Hand;
  hand.setPointerCapture = () => undefined;
  const line =
    made.node.querySelector?.('.dial-line') ?? (made as unknown as { line: object }).line;
  Object.assign(line, { getBoundingClientRect: () => ({ top: 0, width: 270 }) });
  const on = (name: string, pointerType = 'mouse', x = 100, y = 0): void =>
    hand.listeners.get(name)!({ button: 0, pointerId: 1, pointerType, clientX: x, clientY: y });
  return { made, change, on };
}

// A land is only built for a value at rest, and only such a value is written into the address.
it.each([2, 3])('says where the needle came to rest after %d clicks', (count) => {
  const { made, change, on } = dial();
  const click = (): void => ['pointerdown', 'pointerup'].forEach((name) => on(name));
  click();
  click();
  on('dblclick');
  for (let i = 0; i < 8; i += 1) made.advance(1 / 60);
  if (count === 3) click();
  for (let i = 0; i < 300; i += 1) made.advance(1 / 60);
  expect(change.mock.lastCall).toEqual([4.6, true]);
});

describe('a finger on a line', () => {
  const SCROLL = [[100, -3], [101, -7], [103, -12], [104, -18], [105, -26], [108, -90]] as const; // prettier-ignore

  it.each(['pointercancel', 'pointerup'])('that scrolls the list changes nothing (%s)', (end) => {
    const { change, on } = dial();
    on('pointerdown', 'touch');
    for (const [x, y] of SCROLL) on('pointermove', 'touch', x, y);
    on(end, 'touch');
    expect(change).not.toHaveBeenCalled();
  });

  it('pulls where it moves sideways, and gives the value back if the system takes it away', () => {
    const { change, on } = dial();
    on('pointerdown', 'touch');
    for (const x of [106, 114, 130, 150]) on('pointermove', 'touch', x, 2);
    expect(change.mock.lastCall![0]).toBeGreaterThan(8);
    on('pointercancel', 'touch');
    expect(change.mock.lastCall).toEqual([7.8, true]);
  });
});
