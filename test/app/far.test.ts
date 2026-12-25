import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { placeNames, type Placed } from '../../src/app/chart.ts';
import { nextShip, remarks } from '../../src/app/far.ts';
import { landingsOf } from '../../src/view/company.ts';

const mars = findPreset('mars');
const facts = derivePlanet(mars.parameters);
const { state } = runColony(createExperiment(mars, 1, {}, 40));

describe('the next ship', () => {
  it('is under way for as long as the flight takes, and lands when the log says so', () => {
    const [, second] = landingsOf(state);
    const { flightDays } = facts.supply!;
    expect(nextShip(state, facts, second! - 100)).toEqual({ kind: 'flying', landsIn: 100 });
    const before = nextShip(state, facts, second! - flightDays - 30);
    expect(before.kind).toBe('waiting');
    if (before.kind === 'waiting') expect(before.leavesIn).toBeGreaterThan(5);
    if (before.kind === 'waiting') expect(before.leavesIn).toBeLessThan(80);
  });

  it('is only a plan until it leaves, whatever comes later', () => {
    const end = { id: 9, day: 1500, kind: 'support-changed', weight: 3, text: '', causes: [] };
    const cut = {
      ...state,
      log: [...state.log.filter(({ day }) => day < 1400), end],
    } as unknown as ColonyState;
    // Before the end of the program, everyone still expects the next one.
    expect(nextShip(cut, facts, 1450).kind).toBe('waiting');
    expect(nextShip(cut, facts, 1600).kind).toBe('none');
  });

  it('does not come where nobody sends one', () => {
    const alone = derivePlanet(findPreset('trappist-1e').parameters);
    expect(nextShip(state, alone, 100)).toEqual({ kind: 'none' });
  });
});

describe('the sentences on the way out', () => {
  it('follow from the planet', () => {
    const text = (id: string, au: number | null): string =>
      remarks(derivePlanet(findPreset(id).parameters), state, 0, au)
        .flatMap(({ lines }) => lines)
        .join(' ');
    expect(text('mars', 1.684)).toContain('once in 2.1 years. The flight takes 259 days.');
    expect(text('mars', 1.684)).toContain('takes 14 minutes to get here');
    expect(text('trappist-1e', null)).toContain('Nobody is coming.');
    expect(text('trappist-1e', null)).not.toContain('ship are drawn');
    expect(text('starless', null)).toContain('No star. No neighbors.');
    expect(text('maren', null)).toContain('beside the giant');
  });
});

describe('names over the picture', () => {
  const room = { left: 0, top: 0, right: 400, bottom: 300 };
  const mark = (id: string, kind: Placed['kind'], x: number, y: number) => ({
    id,
    kind,
    name: 'A name',
    x,
    y,
  });
  it('stay inside, apart from each other, and leave out the least important', () => {
    const marks = [
      mark('n', 'neighbor', 205, 104),
      mark('h', 'home', 390, 200),
      mark('c', 'colony', 200, 100),
      mark('s', 'ship', 200, 150),
    ];
    const placed = placeNames(marks, room, 4);
    expect(placed.map(({ id }) => id)).toEqual(['c', 'h', 's']);
    expect(placed.find(({ id }) => id === 'h')!.side).toBe('left');
    expect(placeNames(marks, room, 2)).toHaveLength(2);
  });

  it('keep their side while there is room', () => {
    const [first] = placeNames([mark('c', 'colony', 355, 100)], room, 4);
    expect(first!.side).toBe('left');
    const again = placeNames([mark('c', 'colony', 200, 100)], room, 4, new Map([['c', first!]]));
    expect(again[0]!.side).toBe('left');
  });
});
