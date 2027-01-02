import { Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { askedOf, readQuestion } from '../../src/core/colony/questions.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { QUALITIES } from '../../src/view/stage.ts';
import { ColonyView } from '../../src/view/view.ts';
import { buildWorld } from '../../src/view/world.ts';
import { Told } from './living.ts';

/** A town that only takes notes, and knows where its windows are well enough for an eye on a hill. */
class Noted extends Told {
  override windowPosition(): Vector3 {
    return new Vector3(0, 2, 0);
  }
  modelsAt(): never[] {
    return [];
  }
  clear(): void {
    this.placements = [];
  }
}
/** Whatever else a stage or a town is asked for, it says no. */
const deaf = (known: object): object =>
  new Proxy(known, {
    get: (own, name) => (Reflect.get(own, name) as unknown) ?? (() => false),
  });
vi.mock('../../src/view/stage.ts', async (original) => ({
  ...(await original<object>()),
  Stage: class {
    constructor() {
      const eyes = { set: () => {}, advance: () => false };
      const town = (): object => deaf(new Noted());
      return deaf({
        ...{ town: town(), addTown: town, eyes, heaves: false, mayRain: false, gloom: 0 },
      });
    }
  },
}));

it('goes on with the picture when another life of the colony takes its place', () => {
  const planet = findPreset('trappist-1e');
  const base = createExperiment(planet, 1);
  const was = runColony(base).state;
  const half = readQuestion(was, '18250_half')!;
  const now = runColony(askedOf(base, half, true, null)).state;
  expect(now.people.length).toBeLessThan(was.people.length);

  const world = buildWorld(planet, 60);
  // Who walks, sits on the bench, or is behind a window is another question in each year.
  for (const year of [70, 80, 90, 99]) {
    // What `Visit` asks of the view: the landing, a question, and then "Live on with this".
    const view = new ColonyView({} as HTMLCanvasElement, QUALITIES.high);
    const day = year * 365;
    view.setWorld(planet, world);
    view.grow(was);
    view.setMoment(day, 0.83);
    view.setRun(was, now);
    view.setMoment(day, 0.83);
    view.position = year % 20 === 0 ? 1 : view.restOn(1.6);
    view.resting = true;
    for (let i = 0; i < 200; i += 1) view.advance(0.05);
    view.setRun(was);
    view.grow(now);
    view.setMoment(day, 0.83);
    for (let i = 0; i < 100; i += 1) view.advance(0.05);
  }
});
