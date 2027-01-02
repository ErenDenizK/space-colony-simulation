/** How towns end: how fast hunger works, and whether the log says what really happened. */

import { describe, expect, it } from 'vitest';
import { addStructure, eventsOf, living, structuresOf } from '../../src/core/colony/colony.ts';
import { foundColony, stepColony } from '../../src/core/colony/engine.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import { addPerson } from '../../src/core/colony/systems/population.ts';
import { assignHomes } from '../../src/core/colony/systems/homes.ts';
import { DAYS_PER_YEAR, type ColonyContext } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { findLived, lived } from './lived.ts';

/** A town on Mars with houses, beds for a share of what it eats, and an empty store. */
function hungry(share: number): ColonyContext {
  const context = foundColony(createExperiment(findPreset('mars'), 1));
  const { state } = context;
  while (living(state).length < 120) {
    addPerson(context, { ageYears: 30, bornHere: false, occupation: 'grower', skill: 0.7 });
  }
  while (structuresOf(state, 'house').length < 26) addStructure(context, 'house');
  assignHomes(context);
  const beds = Math.round((120 / 12) * share);
  while (structuresOf(state, 'greenhouse').length < beds) addStructure(context, 'greenhouse');
  // Whoever builds beds builds the power for their lamps as well.
  for (let i = 3; i < beds; i += 1) addStructure(context, 'solar-field');
  for (let i = 3; i < beds; i += 1) addStructure(context, 'battery-bank');
  state.stocks.food = 0;
  state.supply.nextShipDay = null;
  return context;
}

/** The day on which the first person dies of hunger, or null. */
function firstHunger(context: ColonyContext, days: number): number | null {
  const { state } = context;
  while (state.clock.day < days && !state.outcome) {
    stepColony(context);
    const dead = state.people.find((person) => person.end?.cause === 'hunger');
    if (dead) return dead.end!.day;
  }
  return null;
}

describe('hunger', () => {
  it('spares a town that gets two thirds of its food', () => {
    const context = hungry(0.7);
    expect(firstHunger(context, 2 * DAYS_PER_YEAR)).toBeNull();
    // They live on short rations, but they live.
    expect(living(context.state).length).toBeGreaterThan(100);
    expect(context.state.society.rationing).toBeGreaterThan(0);
  });

  it('takes months to kill a town that gets almost nothing', () => {
    const context = hungry(0.1);
    const first = firstHunger(context, 3 * DAYS_PER_YEAR);
    expect(first).not.toBeNull();
    expect(first).toBeGreaterThan(60);
    const { state } = context;
    // What follows the first death takes some months more.
    while (state.clock.day < first! + 200 && !state.outcome) stepColony(context);
    const dead = (day: number): number =>
      state.people.filter((person) => person.end?.cause === 'hunger' && person.end.day <= day)
        .length;
    // Not everyone at once: the weakest go first, and the rest follow over months.
    expect(dead(first! + 20)).toBeLessThan(living(state).length + dead(1e9));
    expect(dead(1e9)).toBeGreaterThan(5);
  });
});

describe('the log of a hundred years', () => {
  const runs = Array.from({ length: 40 }, (_, index) => lived(index));

  it('says of a flare only what it did', () => {
    let great = 0;
    for (const { state } of runs) {
      for (const event of eventsOf(state, 'flare')) {
        const died = state.people.some(
          (person) =>
            person.end?.cause === 'radiation' &&
            state.log[person.end.event]?.causes.some(
              (cause) => 'event' in cause && cause.event === event.id,
            ),
        );
        const says = event.text.includes('not everyone is fast enough');
        expect(says, `${event.text} but nobody was hurt`).toBe(died);
        if (event.text.startsWith('A great flare')) great += 1;
      }
    }
    expect(great).toBeGreaterThan(0);
  });

  it('lets a plague come with a ship, or names the medicines that fail', () => {
    let fromShips = 0;
    let fromHere = 0;
    for (const { state } of runs) {
      for (const event of eventsOf(state, 'outbreak')) {
        if (event.weight < 3) continue;
        const ship = eventsOf(state, 'ship-arrived').findLast((one) => one.day <= event.day);
        const fresh = ship !== undefined && event.day - ship.day < 3 * DAYS_PER_YEAR;
        if (event.text.includes('nobody here has ever seen')) {
          expect(fresh, `${event.text} without a ship`).toBe(true);
          fromShips += 1;
        } else {
          expect(event.text).toContain('no medicine here still touches it');
          fromHere += 1;
        }
      }
    }
    expect(fromShips + fromHere).toBeGreaterThanOrEqual(3);
  });

  it('writes whole sentences', () => {
    for (const context of runs) {
      const report = writeReport(context);
      const texts = [
        report.headline,
        report.root,
        report.why,
        report.witness,
        ...report.chain.map((step) => step.text),
        ...report.dangers,
      ];
      for (const text of texts) {
        expect(text, text).not.toMatch(/\s\s|\s[.,]|^\s/);
      }
    }
  });

  it('blames the empty workshops when nobody is left to run them', () => {
    const context = findLived('ran out of hands for its workshops', ({ state }) =>
      state.log.some((event) => event.text.startsWith('Half of the workshops stand empty')),
    );
    const { state } = context;
    const empty = state.log.find((event) =>
      event.text.startsWith('Half of the workshops stand empty'),
    )!;
    expect(empty.causes[0]).toHaveProperty('fact');
    const after = eventsOf(state, 'shortage').find(
      (event) => event.shortage === 'parts' && event.day >= empty.day,
    );
    expect(after?.causes.some((cause) => 'event' in cause && cause.event === empty.id)).toBe(true);
  });
});
