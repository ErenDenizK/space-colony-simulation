/** Nitrogen: a stock that leaks away, that only some worlds can refill, and that keeps fires small. */

import { describe, expect, it } from 'vitest';
import {
  dailyLeak,
  dailyNitrogenLoss,
  leastFilling,
  nitrogenFor,
  nitrogenFromAir,
  nitrogenInIce,
  nitrogenKilowattHours,
  nitrogenNeeded,
  nitrogenSource,
  oxygenShare,
  OXYGEN_PER_CUBIC_METER,
  roomsToFill,
} from '../../src/core/colony/air.ts';
import { addStructure, living, record, setStatus, standing } from '../../src/core/colony/colony.ts';
import {
  continueColony,
  foundColony,
  runColony,
  runColonyUntil,
  stepColony,
} from '../../src/core/colony/engine.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import { fireRate, fireSystem } from '../../src/core/colony/systems/fire.ts';
import { nitrogenSystem } from '../../src/core/colony/systems/nitrogen.ts';
import type { ColonyContext } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet, PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

function changed(id: string, edits: Partial<PlanetParameters>): Planet {
  const planet = findPreset(id);
  return { ...planet, parameters: { ...planet.parameters, ...edits } };
}
const CO2 = { co2: 1, n2: 0, o2: 0, h2: 0, ch4: 0 };
/** Mars without its air: rock and ground ice that is too warm to have kept its ammonia. */
const BARE = changed('mars', { pressureBar: 1e-8, air: CO2 });
const facts = (planet: Planet) => derivePlanet(planet.parameters);

/** Takes nitrogen away until the rooms are filled to a certain share. */
function thin({ state }: ColonyContext, filling: number): void {
  state.stocks.nitrogen = nitrogenNeeded(state) * filling;
  state.air.filling = filling;
}

describe('nitrogen', () => {
  it('comes from what the planet is made of', () => {
    expect(nitrogenSource(facts(findPreset('mars')))).toBe('air');
    expect(nitrogenSource(facts(findPreset('venus')))).toBe('air');
    expect(nitrogenSource(facts(BARE))).toBe('none');
    const cold = changed('mars', { pressureBar: 1e-8, air: CO2, orbitAu: 9 });
    expect(facts(cold).site.temperatureKelvin).toBeLessThan(150);
    expect(nitrogenSource(facts(cold))).toBe('ammonia');
    const frozen = facts(generatePlanet(63));
    expect(frozen.frozenBar.n2).toBeGreaterThan(0.1);
    expect(nitrogenSource(frozen)).toBe('frost');
    expect(nitrogenInIce(frozen)).toBeGreaterThan(nitrogenInIce(facts(cold)));
    const mars = facts(findPreset('mars'));
    expect(nitrogenFromAir(mars)).toBeLessThan(nitrogenFromAir(facts(findPreset('venus'))));
  });

  it('lies on the ground only where the ground is cold enough for it', () => {
    // A locked world whose frost lies in the endless night, far from a site at 240 K.
    const warm = facts(generatePlanet(118));
    expect(warm.frozenBar.n2).toBeGreaterThan(0.001);
    expect(warm.site.temperatureKelvin).toBeGreaterThan(200);
    expect(nitrogenSource(warm)).not.toBe('frost');
    expect(nitrogenInIce(warm)).toBe(0);
  });

  it('is dug where digging costs less than pressing it out of thick, poor air', () => {
    const thick = facts(generatePlanet(23));
    expect(thick.site.pressureBar).toBeGreaterThan(1);
    expect(thick.frozenBar.n2).toBeGreaterThan(0.1);
    // More than a thousand kilowatt-hours for one kilogram: nobody builds that.
    expect(nitrogenKilowattHours(thick)).toBeGreaterThan(1000);
    expect(nitrogenSource(thick)).toBe('frost');
    expect(nitrogenFromAir(thick)).toBe(0);
  });

  it('leaks about as fast as the space station loses its air', () => {
    const context = foundColony(createExperiment(BARE, 1));
    const { state } = context;
    let air = 0;
    for (const { kind } of state.structures) {
      air += kind === 'greenhouse' ? nitrogenFor(kind) - 90 : nitrogenFor(kind);
    }
    state.society.technology = 0.25;
    // Nitrogen is 62% of the mass of the usual mix, and it leaves as fast as the rest.
    const share = (dailyLeak(context) * OXYGEN_PER_CUBIC_METER) / ((air / 0.62) * 0.38);
    // The station: 0.06 to 0.23 kg a day in quiet times, out of about 1,100 kg.
    expect(share).toBeGreaterThan(0.06 / 1100);
    expect(share).toBeLessThan(0.23 / 1100);
  });

  it('raises the share of oxygen as it goes, and with it the danger of fire', () => {
    expect(oxygenShare(1)).toBeCloseTo(0.35, 2);
    expect(oxygenShare(0)).toBe(1);
    expect(fireRate(oxygenShare(1))).toBe(0);
    expect(fireRate(oxygenShare(0.4))).toBeGreaterThan(fireRate(oxygenShare(0.6)) * 3);
  });

  it('is out of sight on a world whose air has plenty', () => {
    const { state } = runColony(createExperiment(findPreset('trappist-1e'), 1, {}, 40));
    expect(state.log.some((event) => event.text.includes('nitrogen'))).toBe(false);
    expect(state.history.every((sample) => sample.oxygenShare < 0.36)).toBe(true);
  });

  it('is announced in the first weeks where there is none, and troubles nobody for ten years while ships come', () => {
    const interventions = [{ day: 10, kind: 'keep-ships' as const }];
    for (const seed of [1, 2, 3]) {
      const { state } = runColony({ ...createExperiment(BARE, seed, {}, 10), interventions });
      const first = state.log.find((event) => event.text.includes('nitrogen'))!;
      expect(first.day).toBeLessThan(60);
      expect(state.log.some((event) => event.shortage === 'nitrogen')).toBe(false);
    }
  });

  it('is never made from nothing', () => {
    const { state } = runColony(createExperiment(BARE, 1, {}, 60));
    for (const [reason, flow] of Object.entries(state.flows)) {
      if (flow.nitrogen > 0) expect(['first cargo', 'ship cargo']).toContain(reason);
    }
  });
});

describe('a council without nitrogen', () => {
  const settled = (caution: number): ColonyContext => {
    const context = foundColony(createExperiment(BARE, 1, { crew: 60, cargoTonnes: 900 }));
    context.state.society.caution = caution;
    return context;
  };

  it('opens no new rooms, and a careful one stops sooner', () => {
    const careful = settled(1);
    const bold = settled(0);
    for (const context of [careful, bold]) thin(context, 0.8);
    expect(roomsToFill(careful, 'house')).toBe(0);
    expect(roomsToFill(bold, 'house')).toBeGreaterThan(0);
    expect(roomsToFill(careful, 'solar-field')).toBe(Infinity);
  });

  it('closes rooms and fills the others with their air', () => {
    const context = settled(1);
    const { state } = context;
    for (let i = 0; i < 12; i += 1) addStructure(context, 'house');
    thin(context, 0.7);
    const houses = standing(state, 'house').length;
    state.clock.step = 35;
    state.clock.step += 1;
    state.clock.day = 360;
    nitrogenSystem.step(context);
    expect(standing(state, 'house').length).toBeLessThan(houses);
    expect(state.air.filling).toBeGreaterThan(0.7);
    expect(standing(state, 'house').length * 8).toBeGreaterThanOrEqual(living(state).length);
    const closing = state.log.find((event) => event.text.startsWith('The council closes'))!;
    // The log has said why before it happens.
    expect('event' in closing.causes[0]!).toBe(true);
  });

  it('dares less after a deadly fire', () => {
    const { state } = settled(0);
    const before = leastFilling(state);
    state.air.fire = 0;
    expect(leastFilling(state)).toBeGreaterThan(before + 0.2);
  });
});

describe('a fire', () => {
  it('needs air that is rich in oxygen, kills, and lets the air of its rooms escape', () => {
    const context = foundColony(createExperiment(BARE, 1, { crew: 80, cargoTonnes: 900 }));
    const { state } = context;
    const burn = (filling: number): void => {
      for (let step = 0; step < 1_500 && living(state).length > 40; step += 1) {
        state.clock.step += 1;
        state.clock.day += 10;
        thin(context, filling);
        const before = state.stocks.nitrogen;
        fireSystem.step(context);
        if (state.log.at(-1)?.day === state.clock.day)
          expect(state.stocks.nitrogen).toBeLessThan(before);
      }
    };
    burn(1);
    expect(state.log.filter((event) => event.kind === 'fire')).toHaveLength(0);
    const event = record(state, {
      kind: 'shortage',
      weight: 1,
      text: 'Too little nitrogen.',
      causes: [{ fact: 'A test.' }],
      shortage: 'nitrogen',
    });
    state.shortages.nitrogen = {
      startedDay: state.clock.day,
      event,
      opened: event,
      depth: 0.7,
      told: 0.7,
      first: 0.7,
      calmSteps: 0,
    };
    burn(0.3);
    const fires = state.log.filter((entry) => entry.kind === 'fire');
    expect(fires.length).toBeGreaterThan(2);
    for (const fire of fires) expect(fire.causes[0]).toEqual({ event });
    expect(state.people.some((person) => person.end?.cause === 'fire')).toBe(true);
    expect(state.air.fire).not.toBeNull();
  });
});

describe('a town on bare rock that no ship visits', () => {
  // The first trial of this rule ended every colony. A long decline is right, a sudden end is not.
  const alone = { ...BARE, parameters: { ...BARE.parameters, homeOrbitAu: 0 } };
  const experiment = createExperiment(alone, 5, { crew: 80, cargoTonnes: 900 });
  const run = runColony(experiment);

  it('is told years ahead that its air will thin', () => {
    const { log } = run.state;
    const warned = log.find((event) => event.text.includes('every seal checked'))!;
    const short = log.find((event) => event.shortage === 'nitrogen')!;
    expect(short.day - warned.day).toBeGreaterThan(5 * 365);
    expect(short.causes.length).toBeGreaterThan(0);
    expect(run.state.clock.day).toBeGreaterThan(40 * 365);
  });

  it('goes on from a copy exactly as from the landing', () => {
    const half = runColonyUntil(experiment, 45 * 365);
    expect(JSON.stringify(continueColony(half, experiment).state)).toBe(JSON.stringify(run.state));
  });

  it('shows the danger in the report while it lives', () => {
    const context = foundColony(experiment);
    for (let i = 0; i < 30; i += 1) stepColony(context);
    thin(context, 0.4);
    expect(writeReport(context).dangers.some((text) => text.includes('% oxygen'))).toBe(true);
  });

  it('loses less once every door is watched', () => {
    const context = foundColony(experiment);
    const loose = dailyNitrogenLoss(context).leaks;
    context.state.air.strict = 0;
    expect(dailyNitrogenLoss(context).leaks).toBeLessThan(loose * 0.65);
  });

  it('gets back the air of a building that it gives up', () => {
    const context = foundColony(experiment);
    const { state } = context;
    const before = nitrogenNeeded(state);
    setStatus(state, standing(state, 'greenhouse')[0]!, 'ruined');
    expect(nitrogenNeeded(state)).toBeCloseTo(before - nitrogenFor('greenhouse'), 6);
  });
});
