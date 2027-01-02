/** Rules that once went wrong, each held in place by the case that showed it. */

import { describe, expect, it } from 'vitest';
import { heaviestBurden } from '../../src/core/colony/burden.ts';
import {
  addStructure,
  currentHome,
  endLife,
  living,
  record,
  recordDeaths,
  standing,
  structuresOf,
} from '../../src/core/colony/colony.ts';
import { foundColony, runColony, stepColony } from '../../src/core/colony/engine.ts';
import { traceCauses, writeReport } from '../../src/core/colony/report.ts';
import { farmSystem } from '../../src/core/colony/systems/farm.ts';
import { healthSystem } from '../../src/core/colony/systems/health.ts';
import { laborSystem } from '../../src/core/colony/systems/labor.ts';
import { dailyNeeds } from '../../src/core/colony/systems/life-support.ts';
import { buoyancy, liftSystem } from '../../src/core/colony/systems/lift.ts';
import { maintenanceSystem } from '../../src/core/colony/systems/maintenance.ts';
import { assessNeeds } from '../../src/core/colony/systems/planner.ts';
import { assignHomes } from '../../src/core/colony/systems/homes.ts';
import { addPerson } from '../../src/core/colony/systems/population.ts';
import { retreatSystem } from '../../src/core/colony/systems/retreat.ts';
import { societySystem } from '../../src/core/colony/systems/society.ts';
import { DAYS_PER_YEAR, STEP_DAYS } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import type { PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { findLived, lived } from './lived.ts';

function landed(id: string, seed = 1, changes = {}) {
  return foundColony(createExperiment(findPreset(id), seed, changes));
}

describe('work', () => {
  it('does not wait beside machines that nobody can repair', () => {
    const context = landed('starless');
    laborSystem.step(context);
    const before = context.state.labor.demand.engineer;
    for (const structure of context.state.structures.slice(0, 20)) {
      structure.status = 'broken';
      structure.repair = 0;
    }
    laborSystem.step(context);
    expect(context.state.labor.demand.engineer).toBeLessThan(before);
  });

  it('moves to the workshops when spare parts run out', () => {
    const context = landed('mars');
    const { state } = context;
    state.stocks.parts = 0;
    for (const person of living(state).slice(0, 12)) person.occupation = 'grower';
    laborSystem.step(context);
    const calm = state.labor.workshops;
    const event = record(state, {
      kind: 'shortage',
      weight: 1,
      text: 'Spare parts are running out.',
      causes: [{ fact: 'A test.' }],
    });
    state.shortages.parts = {
      startedDay: 0,
      event,
      opened: event,
      depth: 1,
      told: 1,
      first: 1,
      calmSteps: 0,
    };
    laborSystem.step(context);
    expect(state.labor.workshops).toBeGreaterThanOrEqual(calm);
    expect(state.labor.workshops).toBe(state.labor.coverage.engineer);
  });
});

describe('repairs without spares', () => {
  it('take something less important apart for the last oxygen plant', () => {
    const context = landed('mars');
    const { state } = context;
    state.stocks.parts = 0;
    state.stocks.electronics = 0;
    for (const plant of structuresOf(state, 'oxygen-plant')) {
      plant.status = 'broken';
      plant.brokenBy = 0;
      plant.timeline.push({ day: 0, status: 'broken' });
    }
    maintenanceSystem.step(context);
    const salvaged = state.log.filter((event) => event.text.includes('taken apart'));
    expect(salvaged.length).toBeGreaterThan(0);
    expect(state.structures.some((structure) => structure.repair > 0)).toBe(true);
  });
});

describe('a repaired reactor', () => {
  it('has no more fuel than before', () => {
    const context = landed('starless');
    const { state } = context;
    const reactor = addStructure(context, 'reactor');
    reactor.condition = 0.2;
    reactor.status = 'broken';
    reactor.repair = 0.99;
    maintenanceSystem.step(context);
    expect(reactor.status).toBe('working');
    expect(reactor.condition).toBeLessThanOrEqual(0.2);
    expect(state.log.at(-1)?.text).toMatch(/^Reactor \d+ works again\.$/);
  });
});

describe('a council without ships', () => {
  it('builds an electronics works long before its last chip is gone', () => {
    // Crews below 45 once watched their electronics run out for decades.
    for (const seed of [1, 2, 3]) {
      const { state } = runColony(
        createExperiment(findPreset('trappist-1e'), seed, { crew: 32 }, 30),
      );
      expect(state.structures.some((item) => item.kind === 'electronics-works')).toBe(true);
    }
  });

  it('wants a generator most when its works stand still for want of power', () => {
    // 94 people once saved for a turbine that only idle workshops could have paid for.
    const context = landed('trappist-1e', 2, { crew: 94 });
    const urgency = (): number =>
      assessNeeds(context).find((need) => need.kind === 'wind-turbine')?.urgency ?? 0;
    context.state.power.industry = 1;
    const calm = urgency();
    context.state.power.industry = 0.2;
    expect(calm).toBeGreaterThan(0);
    expect(urgency()).toBeGreaterThan(calm * 1.5);
  });
});

describe('a family', () => {
  it('lives under one roof as soon as there is room', () => {
    const { state } = runColony(createExperiment(findPreset('mars'), 3, {}, 40));
    const people = living(state);
    const couples = people.filter((person) => (person.partner ?? -1) > person.id);
    const apart = couples.filter(
      (person) => currentHome(person) !== currentHome(state.people[person.partner!]!),
    );
    expect(couples.length).toBeGreaterThan(20);
    expect(apart.length).toBeLessThan(couples.length * 0.1);
  });

  it('moves as one when its house is crowded', () => {
    const context = landed('mars', 1, { crew: 20 });
    const { state } = context;
    const [first, second] = living(state);
    first!.partner = second!.id;
    second!.partner = first!.id;
    const [house] = structuresOf(state, 'house');
    for (const person of living(state).slice(0, 7)) {
      person.homes.push({ day: 0, house: house!.id });
    }
    for (let i = 0; i < 6; i += 1) addStructure(context, 'house');
    assignHomes(context);
    expect(currentHome(first!)).toBe(currentHome(second!));
    const load = living(state).filter((person) => currentHome(person) === house!.id).length;
    expect(load).toBeLessThanOrEqual(5);
  });
});

describe('a floating colony', () => {
  it('lands with enough balloons to lose one', () => {
    for (let seed = 1; seed <= 6; seed += 1) {
      const context = landed('venus', seed);
      const balloons = structuresOf(context.state, 'lifting-envelope').length;
      expect((buoyancy(context) * (balloons - 1)) / balloons).toBeGreaterThan(1);
      for (let step = 0; step < 12; step += 1) stepColony(context);
      expect(context.state.log.some((event) => event.text.includes('cut loose'))).toBe(false);
    }
  });

  it('sinks into denser air first, then gives up what is least missed', () => {
    const context = landed('venus', 14);
    const { state } = context;
    for (let i = 0; i < 4; i += 1) {
      for (const kind of ['workshop', 'foundry', 'school'] as const) addStructure(context, kind);
    }
    state.stocks.material = 0;
    const balloons = (): number => structuresOf(state, 'lifting-envelope').length;
    const loseTo = (balance: number): void => {
      while (buoyancy(context) > balance && balloons() > 1) {
        structuresOf(state, 'lifting-envelope')[0]!.status = 'broken';
      }
      while (buoyancy(context) < balance) state.stocks.water -= 500;
      liftSystem.step(context);
    };
    const count = (): number => state.structures.filter((one) => one.status === 'working').length;
    loseTo(0.95);
    const before = count();
    loseTo(0.94);
    expect(count()).toBeGreaterThanOrEqual(before - 1);
    expect(state.log.filter((event) => event.kind === 'abandoned')).toHaveLength(0);
    const workshops = structuresOf(state, 'workshop').length;
    state.stocks.water += 60_000;
    liftSystem.step(context);
    expect(state.log.filter((event) => event.kind === 'abandoned')).toHaveLength(1);
    expect(buoyancy(context)).toBeGreaterThan(0.919);
    expect(structuresOf(state, 'workshop').length).toBeGreaterThan(workshops / 2);
    expect(structuresOf(state, 'house').length * 5).toBeGreaterThanOrEqual(living(state).length);
  });

  /** Fills the water tanks until the platform is too heavy by this much. */
  function overload(context: ReturnType<typeof landed>, kilograms: number): void {
    const { stocks } = context.state;
    const before = 1 / buoyancy(context);
    stocks.water += 1000;
    const lift = 1000 / (1 / buoyancy(context) - before);
    stocks.water += lift / 0.92 + kilograms - lift / buoyancy(context);
  }

  it('throws a tonne of material away for a few kilograms, and no building', () => {
    const context = landed('venus', 1);
    const { state } = context;
    state.stocks.material = 20_000;
    overload(context, 50);
    liftSystem.step(context);
    expect(state.structures.filter(({ status }) => status === 'ruined')).toEqual([]);
    expect(state.stocks.material).toBe(19_000);
    expect(state.log.at(-1)!.text).toBe('The crew throws 1 tonne of building material overboard.');
  });

  it('throws scrap away that nobody can use, and keeps the rest until last', () => {
    const ending = (scrap: number, tooHeavy: number, withWorkshops: boolean) => {
      const context = landed('venus', 1);
      const { state } = context;
      state.stocks.material = 0;
      state.stocks.scrap = scrap;
      addStructure(context, 'battery-bank').status = 'broken';
      if (!withWorkshops)
        for (const { id } of structuresOf(state, 'workshop'))
          state.structures[id]!.status = 'ruined';
      const before = state.structures.filter(({ status }) => status === 'ruined').length;
      overload(context, tooHeavy);
      liftSystem.step(context);
      const gone = state.structures.filter(({ timeline }) => timeline.at(-1)!.ending !== undefined);
      expect(state.structures.filter(({ status }) => status === 'ruined')).toHaveLength(
        before + gone.length,
      );
      return { scrap: Math.round(state.stocks.scrap), gone: gone.map(({ kind }) => kind) };
    };
    // Nobody will ever make parts of it, so it goes before a battery that somebody could repair.
    expect(ending(30_000, 5_000, false)).toEqual({ scrap: 24_900, gone: [] });
    // A few years of work for the workshops are worth more than a broken battery.
    expect(ending(8_000, 2_000, true)).toEqual({ scrap: 8_000, gone: ['battery-bank'] });
    // And what works is worth more than both.
    const last = ending(8_000, 8_000, true);
    expect(last.gone).toEqual(['battery-bank']);
    expect(last.scrap).toBeLessThan(8_000);
  });
});

describe('the landing', () => {
  it('packs less of everything when too many people share a small ship', () => {
    const { state } = landed('mars', 1, { crew: 200, cargoTonnes: 60 });
    const flows = state.flows['first cargo'];
    expect((flows?.food ?? 0) + (flows?.parts ?? 0)).toBeLessThan(60_000);
  });

  it('is not followed by a birth within nine months', () => {
    for (let seed = 1; seed <= 4; seed += 1) {
      const run = runColony(createExperiment(findPreset('mars'), seed, { crew: 60 }, 3));
      for (const person of run.state.people) {
        if (person.bornHere) expect(person.bornDay).toBeGreaterThanOrEqual(280);
      }
    }
  });
});

describe('the root of a story', () => {
  it('stops where a system names a fact first', () => {
    const { state } = landed('mars');
    const death = record(state, {
      kind: 'death',
      weight: 1,
      text: 'Someone dies.',
      causes: [{ fact: 'An old story.' }],
    });
    const cut = record(state, {
      kind: 'support-changed',
      weight: 2,
      text: 'The money for ships is cut.',
      causes: [{ fact: 'A recession at home.' }, { event: death }],
    });
    expect(traceCauses(state, cut).at(-1)?.text).toBe('A recession at home.');
  });
});

describe('the report of an ending', () => {
  // A dozen towns live their hundred years here, so that no single test has to wait for them.
  lived(11);

  it('never starts with a small thing that befell the last few', () => {
    // It once blamed a cracked wall for the end of a colony that had starved years before.
    let ended = 0;
    for (let i = 0; i < 12; i += 1) {
      const { state } = lived(i);
      const report = writeReport(lived(i));
      if (report.outcome === 'alive') continue;
      ended += 1;
      const root = report.chain.findLast((step) => step.event !== null)!;
      const before = state.history.filter((sample) => sample.day <= root.day);
      // A cause from the day of the landing comes before everybody's end.
      if (before.length === 0) continue;
      const peak = Math.max(...before.map((sample) => sample.population));
      expect(before.at(-1)!.population, report.headline).toBeGreaterThan(peak * 0.5);
    }
    expect(ended).toBeGreaterThan(2);
  });

  it('tells of a storm as the last trouble, not as the reason, where many came before it', () => {
    const context = landed('mars');
    const { state } = context;
    const storm = (): number =>
      record(state, {
        kind: 'storm',
        weight: 1,
        text: 'A storm rises.',
        causes: [{ fact: 'Storms are common here.' }],
      });
    for (let year = 1; year <= 5; year += 1) {
      state.clock.day = year * DAYS_PER_YEAR;
      storm();
    }
    state.clock.day = 6 * DAYS_PER_YEAR;
    const parts = { kind: 'shortage', weight: 1, text: 'No parts.', shortage: 'parts' } as const;
    record(state, { ...parts, causes: [{ fact: 'A test.' }] });
    state.clock.day = 10 * DAYS_PER_YEAR;
    const death = recordDeaths(context, living(state), 'cold', [{ event: storm() }], 'of cold');
    const event = record(state, {
      kind: 'end',
      weight: 3,
      text: 'Nobody is left.',
      causes: [{ event: death }],
    });
    state.outcome = { kind: 'died-out', day: state.clock.day, event };
    expect(writeReport(context).why).toBe(
      'The colony had been short of spare parts since year 6. ' +
        'The last trouble on the trail came in year 10. A storm rises. ' +
        'The colony had come through 5 storms before it.',
    );
  });
});

describe('the trail of an ending', () => {
  it('does not blame one death among many for an empty store, or repeat itself', () => {
    // In a colony that crop diseases visited eighteen times, the trail once ended at one patient.
    for (let i = 0; i < 12; i += 1) {
      const { chain, outcome } = writeReport(lived(i));
      if (outcome === 'alive') continue;
      const texts = chain.map((step) => step.text);
      expect(texts).not.toContain('Some illnesses cannot be healed here.');
      for (const text of texts)
        expect(texts.filter((other) => other === text).length, text).toBeLessThanOrEqual(2);
    }
  });
});

describe('the reason for an ending', () => {
  const worn = findLived('fell to an old trouble', (one) =>
    writeReport(one).why.includes('The colony had lived with that for'),
  );
  const dark = findLived('froze when its reactors went out', (one) =>
    writeReport(one).chain.some((step) => step.text.includes('burned the last of its fuel')),
  );

  it('says what was new when the root has always been so', () => {
    // The dust or the gravity did not stop this town from growing for years.
    const { why } = writeReport(worn);
    const said = /The colony had lived with that for (\d+) years\./.exec(why)!;
    expect(Number(said[1])).toBeGreaterThan(4);
  });

  it('is the day when the reactors went out, not an old shortage of power', () => {
    expect(writeReport(dark).why).toContain('The fuel of a reactor lasts about fourteen years');
  });
});

describe('a colony that people leave', () => {
  it('does not blame the ship that took them, and names someone who lived there', () => {
    for (let i = 0; i < 12; i += 1) {
      const report = writeReport(lived(i));
      if (report.outcome !== 'abandoned') continue;
      expect(report.why).not.toContain('A ship lands');
      expect(report.chain.some((step) => step.text.startsWith('A ship lands'))).toBe(false);
      expect(lived(i).state.people.some((person) => report.witness?.includes(person.name))).toBe(
        true,
      );
    }
  });
});

describe('caution', () => {
  it('keeps more air plants in spare', () => {
    const wanted = (caution: number): number => {
      const context = landed('mars');
      context.state.society.caution = caution;
      for (const plant of structuresOf(context.state, 'oxygen-plant')) plant.status = 'ruined';
      return assessNeeds(context).find((need) => need.kind === 'oxygen-plant')?.want ?? 0;
    };
    expect(wanted(1)).toBeGreaterThan(wanted(0));
  });
});

describe('greenhouses', () => {
  it('give back oxygen only while their lamps burn', () => {
    const context = landed('starless');
    context.state.power.farming = 1;
    const lit = dailyNeeds(context).breath;
    context.state.power.farming = 0;
    expect(dailyNeeds(context).breath).toBeGreaterThan(lit * 1.5);
  });
});

describe('ships', () => {
  it('keep to the windows that the orbits give', () => {
    const mars = findPreset('mars');
    const interval = derivePlanet(mars.parameters).supply!.intervalDays;
    const { state } = runColony(createExperiment(mars, 3, {}, 40));
    const arrivals = state.log.filter((event) =>
      ['ship-arrived', 'ship-lost'].includes(event.kind),
    );
    expect(arrivals.length).toBeGreaterThan(4);
    for (const { day } of arrivals) {
      const turns = day / interval;
      expect(Math.abs(turns - Math.round(turns))).toBeLessThan(0.08);
    }
  });
});

describe('a council', () => {
  it('changes hands, and its members die like everyone else', () => {
    const { state } = runColony(createExperiment(findPreset('trappist-1e'), 2, {}, 45));
    const elections = state.log.filter((event) => event.kind === 'election');
    expect(elections.length).toBeGreaterThanOrEqual(5);
    expect(new Set(elections.map((event) => event.people[0])).size).toBeGreaterThan(2);
    for (const election of elections) {
      const leader = state.people[election.people[0] ?? -1];
      expect(leader && (leader.end === null || leader.end.day >= election.day)).toBe(true);
    }
  });
});

describe('a colony that has shrunk', () => {
  it('gives up the buildings that nobody can look after and keeps their parts', () => {
    const context = landed('starless', 2);
    const { state } = context;
    for (const person of living(state).slice(14)) {
      endLife(context, person, 'left', null, 0);
    }
    laborSystem.step(context);
    state.labor.coverage.engineer = 0.4;
    const parts = state.stocks.parts;
    const before = standing(state, 'house').length;
    for (let step = 6; step < 1200 && standing(state, 'house').length === before; step += 6) {
      state.clock.step = step;
      retreatSystem.step(context);
    }
    expect(standing(state, 'house').length).toBeLessThan(before);
    expect(standing(state, 'house').length * 5).toBeGreaterThanOrEqual(14);
    expect(state.stocks.parts).toBeGreaterThan(parts);
    expect(standing(state, 'oxygen-plant').length).toBeGreaterThan(0);
  });
});

describe('reasons for a slow decline', () => {
  it('lie in the planet when the planet makes them', () => {
    const context = landed('mars');
    const weak = () => 30;
    for (let i = 0; i < 40; i += 1) addStructure(context, 'solar-field');
    const causes = heaviestBurden(context, { factor: 1, reason: 'Nothing.' }, weak);
    expect(JSON.stringify(causes)).toContain('gives only 30 kW here');
  });
});

describe('knowledge', () => {
  it('is forgotten when only a few experts are left, and the log says so', () => {
    const context = landed('starless');
    const { state } = context;
    state.society.technology = 0.8;
    state.society.crafts = 2;
    const experts = living(state).filter(
      ({ occupation }) => occupation === 'engineer' || occupation === 'teacher',
    );
    for (const person of experts.slice(3)) person.occupation = 'grower';
    for (let step = 0; step < 1_100; step += 1) {
      state.clock.day += 10;
      societySystem.step(context);
    }
    expect(state.society.technology).toBeLessThan(0.6);
    expect(state.society.crafts).toBeLessThan(2);
    expect(state.log.some((entry) => entry.text.startsWith('Nobody designs new machines'))).toBe(
      true,
    );
  });
});

describe('a crop disease', () => {
  it('can come back while its spores last, and names the first outbreak', () => {
    const context = landed('starless');
    const { state } = context;
    const event = record(state, {
      kind: 'blight',
      weight: 1,
      text: 'A mildew takes half of the crops.',
      causes: [{ fact: 'A test.' }],
    });
    for (let step = 0; step < 2_000; step += 1) {
      state.clock.step += 1;
      state.clock.day += 10;
      state.farm.spores = { disease: 'mildew', event, endDay: Infinity };
      state.farm.blight = null;
      farmSystem.step(context);
    }
    const back = state.log.filter((entry) => entry.text.startsWith('The mildew is back'));
    expect(back.length).toBeGreaterThan(5);
    expect(back[0]!.causes[0]).toEqual({ event });
  });
});

describe('a plague', () => {
  /** Share of a crowd of adults that a plague takes within ten years, for each seed that has one. */
  function plagues(people: number, seeds: number): number[] {
    const shares: number[] = [];
    for (let seed = 1; seed <= seeds; seed += 1) {
      const context = landed('mars', seed);
      const { state } = context;
      while (living(state).length < people) {
        addPerson(context, { ageYears: 25, bornHere: false, occupation: null, skill: 0.6 });
      }
      let before = 0;
      const plague = () => state.log.find((e) => e.kind === 'outbreak' && e.weight === 3);
      for (let step = 0; step < 360 && !(plague() && !state.society.outbreak); step += 1) {
        if (!plague()) before = living(state).length;
        state.clock.day += STEP_DAYS;
        state.clock.step += 1;
        healthSystem.step(context);
      }
      if (plague()) shares.push(1 - living(state).length / before);
    }
    return shares;
  }

  it('needs a large town, and takes a share of it that people remember', () => {
    const shares = plagues(1200, 8);
    expect(shares.length).toBeGreaterThan(0);
    for (const share of shares) {
      expect(share).toBeGreaterThan(0.03);
      expect(share).toBeLessThan(0.7);
    }
  });

  it('never starts in a village', () => {
    expect(plagues(120, 8)).toEqual([]);
  });
});

describe('one seed', () => {
  it('gives every planet its own people and its own bad news', () => {
    const names = (id: string) => landed(id).state.people.map((person) => person.name);
    const mars = names('mars');
    const same = names('trappist-1e').filter((name) => mars.includes(name));
    expect(same.length).toBeLessThan(6);
  });

  it('keeps the same people when only a parameter changes', () => {
    const mars = findPreset('mars');
    const heavier = {
      ...mars,
      parameters: { ...mars.parameters, massEarth: mars.parameters.massEarth * 1.5 },
    };
    const names = (planet: typeof mars) =>
      foundColony(createExperiment(planet, 4)).state.people.map((person) => person.name);
    expect(names(heavier)).toEqual(names(mars));
  });
});

describe('power on a hard world', () => {
  const settle = (edits: Partial<PlanetParameters>) => {
    const mars = findPreset('mars');
    const planet = { ...mars, parameters: { ...mars.parameters, ...edits } };
    return foundColony(createExperiment(planet, 1));
  };

  it('never comes from machines that need more hands than they feed', () => {
    // Far from the sun, a heat well on Mars gives 9 kW. Fourteen of them once took every engineer.
    const { state } = settle({ orbitAu: 12 });
    expect(structuresOf(state, 'heat-well')).toHaveLength(0);
    expect(structuresOf(state, 'reactor').length).toBeGreaterThan(1);
  });

  it('comes from reactors where the night outlasts every battery', () => {
    const { state } = settle({ rotationHours: 1000 });
    expect(structuresOf(state, 'reactor').length).toBeGreaterThan(0);
  });
});

describe('air that people can breathe', () => {
  it('leaves the oxygen plants at home', () => {
    const mars = findPreset('mars');
    const air = { co2: 0.0004, n2: 0.79, o2: 0.2096, h2: 0, ch4: 0 };
    const parameters = { ...mars.parameters, massEarth: 1, orbitAu: 1, pressureBar: 1, air };
    const context = foundColony(createExperiment({ ...mars, parameters }, 1));
    expect(context.facts.breathable).toBe(true);
    expect(structuresOf(context.state, 'oxygen-plant')).toHaveLength(0);
    for (let i = 0; i < 40; i += 1) stepColony(context);
    expect(context.state.shortages.oxygen).toBeUndefined();
    expect(living(context.state).length).toBeGreaterThan(20);
  });
});
