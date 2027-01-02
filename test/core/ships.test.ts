import { describe, expect, it } from 'vitest';
import { living } from '../../src/core/colony/colony.ts';
import { foundColony } from '../../src/core/colony/engine.ts';
import { shipTrouble } from '../../src/core/colony/burden.ts';
import { supplySystem } from '../../src/core/colony/systems/supply.ts';
import { STEP_DAYS, type ColonyContext, type ColonyEvent } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const mars = findPreset('mars');
/** As far from home as Saturn, so that three ships are always on their way. */
const far: Planet = { ...mars, parameters: { ...mars.parameters, orbitAu: 9.537 } };

const COUNTS: Record<string, number> = { One: 1, The: 1 };

/** Lets only the ships move for a hundred years, and reads what the log says about them. */
function shipsOf(planet: Planet, seed: number): ColonyContext {
  const context = foundColony(createExperiment(planet, seed, { crew: 30 }));
  const { state } = context;
  for (let step = 0; step < 3650; step += 1) {
    state.clock.step += 1;
    state.clock.day += STEP_DAYS;
    for (const person of living(state)) person.morale = 0.6;
    supplySystem.step(context);
  }
  return context;
}

function underWayIn({ text }: ColonyEvent): number {
  const said = /(\w+) ships? (?:is|are|that)/.exec(text.replace('The money for ships is cut.', ''));
  if (!said) return 0;
  if (text.includes('The ship that is on its way')) return 1;
  const many = /(\d+) ships that are|(\d+) ships are/.exec(text);
  return many ? Number(many[1] ?? many[2]) : COUNTS[said[1]!]!;
}

describe('ships on their way', () => {
  for (const [name, planet] of [
    ['Mars', mars],
    ['a planet as far as Saturn', far],
  ] as const) {
    it(`still land on ${name} when the money is cut`, () => {
      let [cuts, ends, most] = [0, 0, 0];
      for (let seed = 1; seed <= 90; seed += 1) {
        const context = shipsOf(planet, seed);
        const { state, facts } = context;
        const { intervalDays, flightDays } = facts.supply!;
        const isShip = ({ kind }: ColonyEvent): boolean =>
          kind === 'ship-arrived' || kind === 'ship-lost';
        const landed = state.log.filter(isShip);
        // The last ones are still on their way when the test ends.
        const settled = state.clock.day - flightDays - intervalDays * 1.2;
        for (const event of state.log) {
          if (event.kind !== 'support-changed' || event.day > settled) continue;
          const later = landed.filter(({ id }) => id > event.id);
          const before = landed.findLast(({ id }) => id < event.id);
          const underWay = underWayIn(event);
          most = Math.max(most, underWay);
          // Whatever could already have left when the news came does land.
          const inTime = later.filter(
            ({ day }) => day - flightDays < event.day - intervalDays * 0.06,
          );
          expect(inTime.length, `${event.text} ${event.day}`).toBeLessThanOrEqual(underWay);
          if (event.text.startsWith('The program ends')) {
            ends += 1;
            // Where none is on its way, one more is sent, so that people can choose to go home.
            if (underWay === 0) expect(event.text).toContain('One last ship will be sent.');
            expect(later).toHaveLength(Math.max(1, underWay));
            expect(state.supply.nextShipDay).toBeNull();
            // The last ship lands, and the end of the program is still the trouble that it was.
            expect(state.supply.trouble).toBe(event.id);
            continue;
          }
          cuts += 1;
          const last = later[underWay - 1] ?? before ?? { day: 0 };
          const next = later[underWay];
          if (next) expect(next.day - last.day).toBeGreaterThan(intervalDays * 1.8);
        }
      }
      expect(cuts).toBeGreaterThan(10);
      expect(ends).toBeGreaterThan(5);
      expect(most).toBe(planet === far ? 3 : 1);
    }, 60_000);
  }

  it('do not end the trouble that began after they had left', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const context = foundColony(createExperiment(mars, seed, { crew: 30 }));
      const { state } = context;
      let cut: ColonyEvent | undefined;
      while (state.clock.day < 14_600) {
        state.clock.step += 1;
        state.clock.day += STEP_DAYS;
        const known = state.log.length;
        supplySystem.step(context);
        const fresh = state.log.slice(known);
        if (cut && fresh.some(({ kind }) => kind === 'ship-arrived')) {
          expect(shipTrouble(state)).toEqual([{ event: cut.id }]);
          return;
        }
        cut ??= fresh.find(({ text }) => text.includes('on its way will still land'));
      }
    }
    expect.unreachable();
  });
});
