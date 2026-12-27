/** The words of the report, on short histories that are written by hand. */

import { describe, expect, it } from 'vitest';
import {
  addStructure,
  endLife,
  living,
  record,
  recordDeaths,
  setStatus,
} from '../../src/core/colony/colony.ts';
import { foundColony, runColony } from '../../src/core/colony/engine.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import { roomForAll } from '../../src/core/colony/systems/supply.ts';
import type { ColonyContext, EventCause, ShortageKind } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const WHY: EventCause[] = [{ fact: 'It is a test.' }];

/** A crew of a hundred on Mars, whose history the test tells year by year. */
function story(): {
  context: ColonyContext;
  tell: (
    year: number,
    kind: Parameters<typeof record>[1]['kind'],
    text: string,
    causes?: EventCause[],
    more?: { shortage?: ShortageKind; structures?: number[] },
  ) => EventCause;
  dies: (year: number, count: number, causes: EventCause[]) => EventCause;
  end: (year: number, causes: EventCause[]) => string[];
} {
  const context = foundColony(createExperiment(findPreset('mars'), 1, { crew: 100 }));
  const { state } = context;
  const sampled = { ...state.history[0]! };
  state.history.length = 0;
  let last = -1;
  /** Goes on to a year, and counts the people at the start of each one before. */
  const goTo = (year: number): void => {
    for (; last < Math.floor(year); last += 1)
      state.history.push({
        ...sampled,
        day: (last + 1) * 365,
        population: living(state).length,
        powerDemand: 1_000,
      });
    state.clock.day = Math.round(year * 365);
  };
  return {
    context,
    tell(year, kind, text, causes = WHY, more = {}) {
      goTo(year);
      return { event: record(state, { kind, weight: 2, text, causes, ...more }) };
    },
    dies(year, count, causes) {
      goTo(year);
      recordDeaths(context, living(state).slice(0, count), 'hunger', causes, 'of hunger');
      return { event: state.log.length - 1 };
    },
    end(year, causes) {
      goTo(year);
      const event = record(state, { kind: 'end', weight: 3, text: 'The end.', causes });
      state.outcome = { kind: 'died-out', day: state.clock.day, event };
      return writeReport(context).chain.map((step) => step.text);
    },
  };
}

describe('the trail in the report', () => {
  it('counts a wave of broken machines and not only the last one', () => {
    const { context, tell, dies, end } = story();
    const ids = Array.from({ length: 6 }, () => addStructure(context, 'solar-field').id);
    const causes = ids.map((id, i) =>
      tell(20 + i / 10, 'failure', `Solar field ${i} breaks down.`, WHY, { structures: [id] }),
    );
    const chain = end(21, [dies(20.8, 90, [causes[5]!])]);
    expect(chain).toContain('Within a year, 6 solar fields break down.');
    expect(chain).not.toContain('Solar field 5 breaks down.');
  });

  it('names a single broken machine by its name', () => {
    const { context, tell, dies, end } = story();
    const { id } = addStructure(context, 'reactor');
    const broken = tell(20, 'failure', 'Reactor 9 breaks down.', WHY, { structures: [id] });
    expect(end(21, [dies(20.5, 90, [broken])])).toContain('Reactor 9 breaks down.');
  });

  it('says how long a shortage had lasted before it killed', () => {
    const { tell, dies, end } = story();
    const dark = tell(12, 'shortage', 'There is not enough power.', WHY, { shortage: 'power' });
    const chain = end(21, [dies(20, 90, [dark])]);
    const at = chain.indexOf('By then, the colony had been short of power for 8 years.');
    expect(at).toBeGreaterThan(0);
    expect(chain[at + 1]).toBe('There is not enough power.');
  });

  it('ends with what the world does and not with how often it has done it', () => {
    const { tell, dies, end } = story();
    const nature = 'The ground here moves because the giant kneads the moon.';
    tell(3, 'quake', 'The ground shakes.', [{ fact: nature }]);
    tell(9, 'quake', 'The ground shakes.', [{ fact: 'It is the second quake in ten years.' }]);
    const last = tell(20, 'quake', 'The ground shakes, and 9 buildings crack.', [
      { fact: 'It is the third quake in twenty years.' },
    ]);
    const chain = end(20.1, [dies(20.1, 40, [last])]);
    expect(chain.join(' ')).toContain(nature);
    expect(chain.join(' ')).not.toContain('third quake');
  });

  it('does not say of a baby that it was zero years old', () => {
    const { context } = story();
    const { state } = context;
    const [one, other] = living(state);
    one!.bornDay = state.clock.day - 200;
    other!.bornDay = state.clock.day - 400;
    for (const person of [one!, other!])
      recordDeaths(context, [person], 'illness', WHY, 'after an illness');
    const texts = state.log.slice(-2).map(({ text }) => text);
    expect(texts[0]).toBe(`${one!.name}, not yet a year old, dies after an illness.`);
    expect(texts[1]).toBe(`${other!.name}, 1, dies after an illness.`);
  });

  it('gives a blow that a visitor has dealt its own reason', () => {
    const { tell, dies, end } = story();
    const nature = 'The ground here moves because the giant kneads the moon.';
    tell(3, 'quake', 'The ground shakes.', [{ fact: nature }]);
    const yours = tell(20, 'quake', 'The ground shakes.', [{ fact: 'You changed this.' }]);
    const chain = end(20.1, [dies(20.1, 40, [yours])]);
    expect(chain.join(' ')).not.toContain(nature);
  });

  it('speaks of a sinking platform and not of a lack of lift', () => {
    const { tell, dies, end } = story();
    const low = tell(12, 'shortage', 'The platform is sinking.', WHY, { shortage: 'lift' });
    const chain = end(21, [dies(15, 90, [low])]);
    expect(chain).toContain('By then, the platform had been sinking for 3 years.');
  });

  it('counts the years of the last one in good English', () => {
    const { context, dies, end } = story();
    const { state } = context;
    const ends = dies(20, 99, WHY);
    living(state)[0]!.bornDay = state.clock.day - 500;
    const [last] = living(state);
    recordDeaths(context, [last!], 'cold', WHY, 'of cold');
    end(20, [ends]);
    expect(writeReport(context).witness).toContain('1 year old');
  });

  it('does not call a shortage long that was over most of the time', () => {
    const { tell, dies, end } = story();
    const dark = tell(12, 'shortage', 'There is not enough power.', WHY, { shortage: 'power' });
    tell(12.5, 'shortage-ended', 'There is enough power again.', [dark], { shortage: 'power' });
    const chain = end(21, [dies(20, 90, [dark])]);
    expect(chain.some((text) => text.includes('had been short of'))).toBe(false);
  });

  it('names the great famine and not its last few dead, with the number of the losses', () => {
    const { context, tell, dies, end } = story();
    const empty = tell(20, 'shortage', 'The food stores are empty.', WHY, { shortage: 'food' });
    dies(20.2, 40, [empty]);
    dies(20.4, 30, [empty]);
    const few = dies(23, 10, [empty]);
    const chain = end(25, [few]);
    expect(chain).toContain('70 people die of hunger.');
    expect(chain.some((text) => text.startsWith('10 people'))).toBe(false);
    expect(writeReport(context).losses[0]).toMatchObject({ cause: 'hunger', count: 70 });
  });

  it('leads on to the years without spares when people only grew old and few', () => {
    const { context, tell, end } = story();
    const { state } = context;
    tell(30, 'shortage', 'Spare parts are running out.', WHY, { shortage: 'parts' });
    for (const [i, person] of living(state).slice(0, 80).entries()) {
      const event = tell(31 + i / 10, 'death', 'Someone dies of old age.');
      endLife(context, person, 'died', 'old age', 'event' in event ? event.event : 0);
    }
    const chain = end(45, [tell(44, 'quake', 'A small thing happens.')]);
    expect(chain).toContain('By then, only 20 of 100 people were left.');
    expect(chain).toContain('Spare parts are running out.');
  });

  it('tells who died between a vote to go home and the ship', () => {
    const { context, tell, dies, end } = story();
    const { state } = context;
    const vote = tell(20, 'decision', 'The colony votes to go home.');
    dies(20.5, 70, WHY);
    const gone = tell(21, 'departure', 'The last people board the ship and leave.', [vote]);
    for (const person of [...living(state)])
      endLife(context, person, 'left', null, 'event' in gone ? gone.event : 0);
    expect(end(21, [gone])).toContain('Before the ship came, 70 of the 100 people died.');
  });

  it('says that it was the last ship when others had come', () => {
    const { context, tell, dies, end } = story();
    const { state } = context;
    const vote = tell(20, 'decision', 'The colony votes to go home.');
    const first = tell(21, 'departure', '20 people go home.', [vote]);
    const leave = (count: number, gone: EventCause): void => {
      for (const person of living(state).slice(0, count))
        endLife(context, person, 'left', null, 'event' in gone ? gone.event : 0);
    };
    leave(20, first);
    dies(22, 50, WHY);
    const gone = tell(23, 'departure', 'The last people board the ship and leave.', [vote]);
    leave(30, gone);
    expect(end(23, [gone])).toContain('Before the last ship came, 50 of the 100 people died.');
  });

  it('says how long it took to bring everyone home', () => {
    const { context, tell, end } = story();
    const { state } = context;
    const vote = tell(8, 'decision', 'The colony votes to go home.');
    let gone = vote;
    for (const year of [10, 14, 18]) {
      gone = tell(year, 'departure', 'People board the ship and leave.', [vote]);
      for (const person of living(state).slice(0, 34))
        endLife(context, person, 'left', null, 'event' in gone ? gone.event : 0);
    }
    expect(end(18, [gone])).toContain('It took 3 ships and 10 years to bring everyone home.');
  });

  it('says how little of the power was left behind dust', () => {
    const { context, tell, dies, end } = story();
    for (const structure of context.state.structures)
      if (structure.kind !== 'solar-field') setStatus(context.state, structure, 'ruined');
    const { state } = context;
    addStructure(context, 'solar-field');
    addStructure(context, 'reactor');
    for (const structure of state.structures) structure.builtDay = 0;
    for (let i = 0; i < 4; i += 1) tell(5 + i, 'storm', 'A dust storm hides the sky.');
    const storm = tell(20, 'storm', 'A great dust storm rises and hides the sky.');
    const dark = tell(20, 'shortage', 'There is not enough power.', [storm], { shortage: 'power' });
    const chain = end(21, [dies(20.1, 90, [dark])]);
    expect(chain.at(-1)).toMatch(/^Without the sun, its 1 reactor could make only \d+% of the/);
    expect(writeReport(context).why).toContain('4 storms');
  });
});

describe('a vote to go home', () => {
  it('promises one ship only where one is enough', () => {
    // A crowded colony on Mars that gives up in its third year.
    const run = runColony(
      createExperiment(findPreset('mars'), 1, { crew: 200, cargoTonnes: 2_200 }, 8),
    );
    const { log } = run.state;
    const vote = log.find((event) => event.text.startsWith('The colony votes to go home'))!;
    const [, said] = /carry (\d+) people/.exec(vote.text)!;
    expect(Number(said)).toBeGreaterThan(roomForAll(run));
    const ships = log.filter((event) => event.kind === 'departure' && event.id > vote.id);
    expect(ships.length).toBeGreaterThan(1);
  });
});
