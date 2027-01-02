import { describe, expect, it } from 'vitest';
import {
  atAGlance,
  FIELDS,
  measuresOn,
  type Measure,
  type MeasureName,
} from '../../src/app/play/measures.ts';
import { lastingSince } from '../../src/app/play/measuring/draft.ts';
import { waveMeters, windNow } from '../../src/core/colony/afloat.ts';
import { ageYears, living, outsideKelvin } from '../../src/core/colony/colony.ts';
import { foundColony, runColony, stepColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR, type ColonyContext, type Structure } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const planetOf = (id: string) =>
  id.startsWith('r') ? generatePlanet(Number(id.slice(1))) : findPreset(id);

const read = (context: ColonyContext, day: number, clock?: number): Map<MeasureName, Measure> =>
  new Map(measuresOn(context.state, context.facts, day, clock).map((one) => [one.name, one]));

const OUTSIDE: readonly MeasureName[] = FIELDS.outside.flat();
const isOutside = ({ name }: Measure): boolean => OUTSIDE.includes(name);

const glance = ({ state, facts }: ColonyContext, day: number): Measure[] =>
  atAGlance(measuresOn(state, facts, day));

/** What the simulation itself holds on a day, in the words of the readings. */
function heldNow(context: ColonyContext): Partial<Record<MeasureName, string>> {
  const { state, facts } = context;
  const { day } = state.clock;
  const people = living(state);
  const count = (test: (structure: Structure) => boolean): string =>
    state.structures.filter(test).length.toLocaleString('en-US');
  const { storm } = state.environment;
  const { outbreak, strike, council } = state.society;
  const leader = council.leader === null ? undefined : state.people[council.leader];
  const { blight } = state.farm;
  return {
    people: String(people.length),
    children: String(people.filter((person) => ageYears(state, person) < 16).length),
    buildings: count(({ status }) => status === 'working'),
    waiting: count(
      ({ kind, status, repair, timeline }) =>
        status === 'broken' && kind !== 'house' && repair === 0 && timeline.at(-1)!.day < day,
    ),
    // A town that packs up elects nobody after the death of its last leader.
    council: !leader || leader.end ? 'Everyone' : leader.name,
    ships: String(state.supply.shipsArrived),
    ...(storm && { storm: String(Math.max(1, day - storm.startDay)) }),
    ...(outbreak && { illness: String(Math.max(1, day - state.log[outbreak.event]!.day)) }),
    ...(strike && { strike: String(Math.max(1, day - state.log[strike.event]!.day)) }),
    // What it takes from the harvest is nobody's to know yet, so the reading says since when.
    ...(blight && { crops: lastingSince(blight.startedDay, day).value }),
    ...(facts.site.kind === 'sea' && {
      wind: windNow(context).toFixed(1).replace('.0', ''),
      waves: waveMeters(facts, windNow(context)).toFixed(1).replace('.0', ''),
    }),
  };
}

/** Lives through some years, and writes down now and then what was measured on that day. */
function liveThrough(id: string, seed: number, years: number, everyDays: number) {
  const context = foundColony(createExperiment(planetOf(id), seed, {}, years));
  const { state, facts } = context;
  const days: { day: number; held: ReturnType<typeof heldNow>; then: Measure[] }[] = [];
  while (!state.outcome) {
    const { day } = state.clock;
    if (day % everyDays === 0)
      days.push({
        day,
        held: heldNow(context),
        then: measuresOn(structuredClone(state), facts, day),
      });
    stepColony(context);
  }
  return { context, days };
}

describe('measures of a finished run', () => {
  // A town that ends, a platform in the clouds, a town at sea, a frozen
  // village, and a moon under the rays of a giant.
  const lives = [
    liveThrough('maren', 4, 100, 60),
    liveThrough('venus', 3, 40, 60),
    liveThrough('undine', 4, 18, 130),
    liveThrough('mars', 3, 12, 60),
    liveThrough('r3', 1, 9, 130),
  ];

  it('say what the simulation held on any day', () => {
    const seen = new Set<string>();
    for (const { context, days } of lives)
      for (const { day, held } of days) {
        const measures = read(context, day);
        const { people } = context.state;
        const here = people.filter(
          (one) => one.arrivedDay <= day && !(one.end && one.end.day <= day),
        );
        const age = here.reduce((sum, { bornDay }) => sum + day - bornDay, 0) / here.length;
        expect(Math.abs(Number(measures.get('age')!.value) - age / DAYS_PER_YEAR)).toBeLessThan(
          0.51,
        );
        for (const [name, value] of Object.entries(held)) {
          const measure = measures.get(name as MeasureName);
          // Where no ship ever comes, nobody counts them.
          if (name === 'ships' && !measure) continue;
          expect([day, name, measure?.value]).toEqual([day, name, value]);
          seen.add(name);
        }
        for (const name of ['storm', 'illness', 'strike', 'crops'] as const)
          expect(measures.has(name)).toBe(held[name] !== undefined);
      }
    for (const name of ['storm', 'illness', 'crops', 'waves'] as const)
      expect(seen).toContain(name);
  });

  it('tell nothing that nobody knew on that day', () => {
    for (const { context, days } of lives)
      for (const { day, then } of days) {
        const now = read(context, day);
        expect(now.size).toBe(then.length);
        for (const measure of then) {
          // Ships come a few days early or late, and `far.test.ts` looks at what is known of them.
          if (measure.name !== 'ship') expect(now.get(measure.name)).toEqual(measure);
        }
      }
  });

  it('say what a disease takes from the crops when the log does, and not before', () => {
    const { state, facts } = runColony(createExperiment(findPreset('titan'), 3, {}, 100));
    let kept = 0;
    let told = 0;
    state.farm.past.forEach((stretch, i) => {
      const isFirst = stretch.event === stretch.source;
      const shareNow = String(Math.round(stretch.share * 100));
      const before = isFirst ? null : String(Math.round(state.farm.past[i - 1]!.share * 100));
      // Another share must not change a word before the log has told this one.
      const other = structuredClone(state);
      other.farm.past[i]!.share = stretch.share / 2;
      for (let day = stretch.startDay; day < stretch.endDay; day += 10) {
        const page = measuresOn(state, facts, day);
        const reading = page.find(({ name }) => name === 'crops')!;
        expect(reading.when).toBe(
          before === null ? 'so far' : `so far, and ${before}% of the last harvest lost`,
        );
        expect(`${reading.value} ${reading.unit}`).not.toBe(`${shareNow} %`);
        expect(JSON.stringify(measuresOn(other, facts, day))).toBe(JSON.stringify(page));
        if (before === null) kept += 1;
        else told += 1;
      }
    });
    expect(kept).toBeGreaterThan(20);
    expect(told).toBeGreaterThan(20);
  });

  it('say until the first count only what came with the first ship', () => {
    for (const { context } of lives) {
      const { state } = context;
      const first = read(context, 95);
      expect(first.get('food')!.when).toBe('landed with the first ship');
      expect(first.get('parts')!.past).toHaveLength(1);
      for (const name of ['mood', 'power', 'oxygen', 'knowledge'] as const)
        expect(first.has(name)).toBe(false);
      const counted = read(context, 100);
      expect(counted.get('mood')!.value).toBe(String(Math.round(state.history[0]!.morale * 100)));
      expect(counted.get('food')!.when).toContain('at the last count');
    }
  });

  it('give a reason of at most two sentences', () => {
    const told = new Set<MeasureName>();
    for (const { context, days } of lives)
      for (const { day } of days)
        for (const { name, why, alarm } of read(context, day).values()) {
          expect(why.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u).length).toBeLessThanOrEqual(2);
          if (why) told.add(name);
          // Whatever people die of has a reason.
          if (alarm > 0.8 && name !== 'people') expect([name, day, why]).not.toContain('');
        }
    for (const name of ['people', 'food', 'power', 'storm', 'metal', 'council', 'fuel'] as const)
      expect(told).toContain(name);
  });

  it('are one of each, with a past that ends on the shown day', () => {
    for (const { context, days } of lives)
      for (const { day } of days.slice(-3)) {
        const all = measuresOn(context.state, context.facts, day);
        expect(new Set(all.map(({ name }) => name)).size).toBe(all.length);
        for (const { past, alarm, level } of all) {
          expect((past.at(-1)?.day ?? 0) <= day).toBe(true);
          expect(alarm >= 0 && alarm <= 1).toBe(true);
          expect(level === null || (level >= 0 && level <= 1)).toBe(true);
        }
      }
  });

  it('each answer one question, and say their past in the same words', () => {
    const asked: MeasureName[] = Object.values(FIELDS).flat(2);
    expect(new Set(asked).size).toBe(asked.length);
    for (const { context, days } of lives)
      for (const { day } of days.slice(-3))
        for (const { name, value, unit, when, past, says } of read(context, day).values()) {
          expect(asked).toContain(name);
          const last = past.at(-1);
          if (!last || !when.startsWith('at the last count')) continue;
          expect([name, says(last.value).value]).toEqual([name, value]);
          expect(unit.startsWith(says(last.value).unit)).toBe(true);
        }
  });

  it('leave the machines alone once the last person is gone', () => {
    const { context } = lives[0]!;
    const after = [...read(context, context.state.outcome!.day + DAYS_PER_YEAR).values()];
    expect(after[0]).toMatchObject({ name: 'people', value: '0' });
    expect(after[0]!.why).toMatch(/^Nobody is left\. /);
    expect(after.slice(1).every(isOutside)).toBe(true);
  });
});

describe('the weather', () => {
  const mars = runColony(createExperiment(findPreset('mars'), 3, {}, 4));

  it('follows the season, and the hour of the picture', () => {
    const kelvin = (day: number, clock?: number): number =>
      Number(read(mars, day, clock).get('temperature')!.value.replace('−', '-')) + 273.15;
    const { state } = mars;
    // The slow drift of the climate is only known for the last day.
    const usual = outsideKelvin(mars) - state.environment.temperatureDrift;
    expect(Math.abs(kelvin(state.clock.day) - usual)).toBeLessThan(0.6);
    expect(kelvin(700, 0.55) - kelvin(700, 0.05)).toBeGreaterThan(60);
    expect(read(mars, 700, 0.5).get('temperature')!.when).toBe('usual for this hour and season');
  });

  it('puts wind before cold only where it is strong', () => {
    const weather = (id: string): string | undefined => {
      const context = foundColony(createExperiment(findPreset(id), 1));
      return glance(context, 0).find(isOutside)?.name;
    };
    expect(weather('undine')).toBe('wind');
    expect(weather('starless')).toBe('temperature');
  });

  it('knows no oxygen in store where people breathe the air outside', () => {
    const open = { ...mars, facts: { ...mars.facts, breathable: true } };
    expect(read(mars, 500).has('oxygen')).toBe(true);
    expect(read(open, 500).has('oxygen')).toBe(false);
    expect(read(open, 500).has('nitrogen')).toBe(false);
  });
});

describe('a glance', () => {
  const names = (context: ColonyContext, day: number): MeasureName[] =>
    glance(context, day).map(({ name }) => name);

  it('shows what kills a colony before it does', () => {
    const venus = runColony(createExperiment(findPreset('venus'), 3));
    const hunger = venus.state.people.filter(({ end }) => end?.cause === 'hunger');
    const first = Math.min(...hunger.map(({ end }) => end!.day));
    expect(hunger.length).toBeGreaterThan(30);
    for (let day = first - 200; day < first; day += 10) expect(names(venus, day)).toContain('food');
    // Nobody could mend the greenhouses any more, and that shows years before.
    expect(names(venus, first - 5 * DAYS_PER_YEAR)).toContain('electronics');
  });

  it('warns of the last reactor before the houses get cold', () => {
    const frozen = runColony(createExperiment(planetOf('r1'), 1));
    const cold = frozen.state.people.filter(({ end }) => end?.cause === 'cold');
    const first = Math.min(...cold.map(({ end }) => end!.day));
    expect(names(frozen, first - DAYS_PER_YEAR)).toContain('fuel');
    expect(names(frozen, first)).toContain('frost');
  });

  it('stays as it is while a hundred good years pass', () => {
    const maren = runColony(createExperiment(findPreset('maren'), 1));
    let before = names(maren, 100);
    let changes = 0;
    for (let day = 100; day < maren.state.clock.day; day += 20) {
      const now = names(maren, day);
      if (now.join() !== before.join()) changes += 1;
      before = now;
    }
    expect(before[0]).toBe('people');
    expect(changes).toBeLessThanOrEqual(2);
  });
});
