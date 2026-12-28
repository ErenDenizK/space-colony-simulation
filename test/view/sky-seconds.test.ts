import { describe, expect, it, vi } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { QUALITIES } from '../../src/view/stage.ts';
import { ColonyView } from '../../src/view/view.ts';
import { buildWorld } from '../../src/view/world.ts';
import { Told } from './living.ts';

/** A town that nobody draws. */
class Plain extends Told {
  modelsAt(): [] {
    return [];
  }
}

/** Seconds at which the page has asked whether something flashes. */
const asked: number[] = [];

vi.mock('../../src/view/stage.ts', async (original) => {
  /** Something that takes every call and does nothing. */
  const deaf = (known: object): object =>
    new Proxy(known, {
      get: (own, name) => (Reflect.get(own, name) as unknown) ?? (() => false),
    });
  return {
    ...(await original<object>()),
    Stage: class {
      constructor() {
        const eyes = { set: () => {}, advance: () => false };
        const isFlashing = (_day: number | null, seconds: number): boolean => {
          asked.push(seconds);
          return false;
        };
        return deaf({ town: deaf(new Plain()), eyes, heaves: false, isFlashing });
      }
    },
  };
});

const planet = findPreset('maren');
const { state } = runColony(createExperiment(planet, 3, {}, 2));
const world = buildWorld(planet, 60);

/** How far the clock of the flashes goes while somebody looks for ten seconds at a day that stands. */
function watched(position: number, calm: boolean): number {
  const view = new ColonyView({} as HTMLCanvasElement, QUALITIES.high);
  view.setWorld(planet, world);
  view.setRun(state);
  view.furnished = true;
  view.position = position;
  view.calm = calm;
  view.setMoment(700, 0.95);
  asked.length = 0;
  for (let i = 0; i < 100; i += 1) view.advance(0.1);
  return asked.length > 0 ? asked.at(-1)! - asked[0]! : 0;
}

describe('the clock of the flashes', () => {
  it('goes on from orbit, on the way down, and on a hill, though the day and the sea stand still', () => {
    for (const position of [0, 0.3, 0.8]) expect(watched(position, false)).toBeCloseTo(9.9, 5);
  });

  it('rests for whoever wants a picture that rests', () => {
    expect(watched(0, true)).toBe(0);
  });
});
