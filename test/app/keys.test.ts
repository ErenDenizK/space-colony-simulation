/** What the keyboard, and whoever reads the page aloud, can do with the years. */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { Timeline } from '../../src/app/timeline.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { standIn } from './stand-in.ts';

interface Slider extends HTMLInputElement {
  dispatch(name: string): void;
}

/** A button as far as a key asks about it. */
class Button {
  private readonly names: readonly string[];
  constructor(...names: string[]) {
    this.names = names;
  }
  matches(selector: string): boolean {
    return selector.split(', ').some((one) => this.names.includes(one));
  }
}

/** The whole page, which some parts watch from their first moment. */
class Document {
  readonly classList = { toggle: (): void => {}, contains: () => false };
  readonly style = { setProperty: (): void => {} };
}

beforeAll(() => {
  vi.stubGlobal('document', { ...standIn(), documentElement: new Document() });
  vi.stubGlobal('HTMLElement', Button);
  vi.stubGlobal('HTMLInputElement', class {});
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {} }));
  vi.stubGlobal('addEventListener', () => {});
});
afterAll(() => void vi.unstubAllGlobals());

it('arrows move the line of years past a told moment, and a hand is still drawn to it', async () => {
  const { Timeline: Line } = await import('../../src/app/timeline.ts');
  const { state } = runColony(createExperiment(findPreset('mars'), 3, {}, 20));
  let day = 0;
  const line: Timeline = new Line((to) => {
    day = to;
    line.move(to);
  });
  const mark = { day: 3650, text: 'A storm' };
  line.show({ state, years: 100, marks: [mark] } as never);
  line.move(36_500);
  const slider = (line as unknown as { slider: Slider }).slider;
  const moveTo = (value: number): void => {
    slider.value = String(value);
    slider.dispatch('input');
  };
  moveTo(120);
  for (let i = 0; i < 40; i += 1) moveTo(Number(slider.value) - 1);
  expect(day).toBe(80 * 36.5);
  slider.dispatch('pointerdown');
  moveTo(103);
  expect(day).toBe(mark.day);
});

it('Space presses whatever button the keyboard has chosen, and else moves the years', async () => {
  const { Edges } = await import('../../src/app/edges/face.ts');
  const togglePlay = vi.fn();
  const press = (target: Button): boolean => {
    const preventDefault = vi.fn();
    const { press: act } = Edges.prototype as unknown as { press: (event: object) => void };
    act.call({ visit: { togglePlay } }, { key: ' ', target, preventDefault });
    return preventDefault.mock.calls.length > 0;
  };
  expect(press(new Button('button:focus-visible'))).toBe(false);
  expect(togglePlay).not.toHaveBeenCalled();
  // A button that a mouse has pressed keeps the focus, but nobody means it.
  expect(press(new Button())).toBe(true);
  expect(togglePlay).toHaveBeenCalledOnce();
});

it('the line of the years follows every way to move it', async () => {
  const { Years } = await import('../../src/app/edges/years.ts');
  const pullTo = vi.fn();
  const slider = document.createElement('input') as Slider;
  const { takeKeys } = Years.prototype as unknown as { takeKeys: () => void };
  takeKeys.call({ slider, visit: { pullTo, day: 0 }, mean: () => undefined });
  slider.value = '100';
  slider.dispatch('input');
  expect(pullTo).toHaveBeenCalledWith(36_500);
});
