/** The promise of the shared colony: the same for everybody, and a past that stays as it was. */

import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { whileStepping } from '../../src/core/colony/colony.ts';
import { livingUntil, RULES_VERSION, runColonyUntil } from '../../src/core/colony/engine.ts';
import { changedPast, pastUntil } from '../../src/core/colony/past.ts';
import type { ColonyContext, ColonyState, Rule } from '../../src/core/colony/types.ts';
import { UPGRADES, upgradeColony, type Saved } from '../../src/core/colony/upgrade.ts';
import { exampleFor, missingPart } from '../../src/core/colony/whole.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import {
  adopt,
  currentEra,
  foundShared,
  landingMillis,
  lastStepDay,
  millisOfDay,
  readCheckpoint,
  resume,
  sharedDay,
  sharedExperiment,
  SharedLife,
  writeCheckpoint,
  type Checkpoint,
  type SharedPlan,
} from '../../src/core/shared.ts';
import { fingerprintOf, GRADUAL_REHEARSAL, REHEARSAL } from '../../tools/fingerprint.ts';

const YEAR = 365;
const HOUR = 3_600_000;
const ERAS = [{ from: 0, rules: RULES_VERSION, commit: 'this' }];
const FIXTURES = new URL('../fixtures/', import.meta.url);

/** A small colony on a hard world, which ends after some years. */
const SHORT: SharedPlan = { ...REHEARSAL, world: 'venus', crew: 12, cargoTonnes: 120 };

function store(context: ColonyContext): Checkpoint {
  return readCheckpoint(writeCheckpoint(context, ERAS));
}

/** A checkpoint that rules of one version earlier have made. */
function fromOlderRules(context: ColonyContext): Checkpoint {
  const checkpoint = store(context);
  return { ...checkpoint, eras: [{ from: 0, rules: RULES_VERSION - 1, commit: 'before' }] };
}

function throughRules(checkpoint: Checkpoint, way: (saved: Saved) => void): Checkpoint {
  return adopt(checkpoint, 'after', { [RULES_VERSION - 1]: way });
}

describe('the calendar of the shared colony', () => {
  const begins = '2027-03-20';
  const landing = Date.UTC(2027, 2, 20, 18);

  it('begins at 18:00 UTC and gives a month for a day', () => {
    expect(landingMillis(begins)).toBe(landing);
    expect(sharedDay(begins, landing)).toBe(0);
    expect(sharedDay(begins, landing + 7 * 24 * HOUR)).toBe(210);
    expect(sharedDay(begins, landing + 3_650 * 24 * HOUR)).toBe(109_500);
    expect(sharedDay(begins, landing - 1)).toBe(0);
    expect(sharedDay(begins, landing + HOUR, 24 * 7)).toBe(7);
    expect(millisOfDay(begins, 7, 24 * 7)).toBe(landing + HOUR);
    expect(sharedDay(begins, 0)).toBe(0);
  });

  it('takes a step every eight hours, to the millisecond', () => {
    for (const step of [1, 2, 3, 1_000, 10_949]) {
      const moment = landing + step * 8 * HOUR;
      expect(millisOfDay(begins, step * 10)).toBe(moment);
      expect(lastStepDay(sharedDay(begins, moment))).toBe(step * 10);
      expect(lastStepDay(sharedDay(begins, moment - 1))).toBe(step * 10 - 10);
    }
  });

  it('knows every date between 1970 and 2400, and nothing that is not one', () => {
    for (let day = 0; day < 157_000; day += 17) {
      const text = new Date(day * 24 * HOUR).toISOString().slice(0, 10);
      expect(landingMillis(text), text).toBe(day * 24 * HOUR + 18 * HOUR);
    }
    for (const wrong of ['2027-02-29', '2027-13-01', '2027-00-10', '2027-4-1', 'soon', ''])
      expect(() => landingMillis(wrong), wrong).toThrow('not a date');
    expect(landingMillis('2028-02-29')).toBe(Date.UTC(2028, 1, 29, 18));
  });

  it('makes the date the only luck', () => {
    const plan: SharedPlan = { begins, world: 'maren', crew: 80, cargoTonnes: 900 };
    const seed = sharedExperiment(plan).seed;
    expect(sharedExperiment({ ...plan, crew: 70 }).seed).toBe(seed);
    expect(sharedExperiment({ ...plan, begins: '2027-03-21' }).seed).not.toBe(seed);
    expect(sharedExperiment({ ...plan, rehearsal: 0 }).seed).not.toBe(seed);
  });
});

describe('a colony that was stored', () => {
  it.each(PRESETS)('goes on as if nobody had stopped it on $id', (planet) => {
    const context = runColonyUntil(createExperiment(planet, 2, {}, 1_000_000), YEAR);
    const early = store(context);
    livingUntil(context, 30 * YEAR);
    const late = store(context);
    livingUntil(context, 40 * YEAR);
    const straight = JSON.stringify(context.state);
    for (const stored of [early, late])
      expect(JSON.stringify(resume(stored, 40 * YEAR).state), `from day ${stored.day}`).toBe(
        straight,
      );
  });

  it('does not care how often and when somebody looks', () => {
    const straight = runColonyUntil(sharedExperiment(REHEARSAL), 6 * YEAR);
    // Moments between two steps, twice the same, and a stop at every step for a while.
    const looks = [0, 3.7, 9.999_999, 10, 10, 14, 20, 333.3, 333.4, 700, 1_234.5, 1_239.9];
    for (let day = 1_240; day < 1_500; day += 10) looks.push(day);
    const life = new SharedLife(REHEARSAL);
    for (const day of [...looks, 6 * YEAR]) {
      const { clock } = life.on(day).state;
      expect(clock.day).toBe(lastStepDay(day));
    }
    expect(JSON.stringify(life.on(6 * YEAR).state)).toBe(JSON.stringify(straight.state));

    // Stored and read at each look, as if every step had its own checkpoint.
    let text = writeCheckpoint(foundShared(REHEARSAL), ERAS);
    for (const day of [...looks, 6 * YEAR])
      text = writeCheckpoint(resume(readCheckpoint(text), day), ERAS);
    expect(JSON.stringify(readCheckpoint(text).state)).toBe(JSON.stringify(straight.state));
  });

  it('cannot be stored within a step, or on a day that no step ends on', () => {
    const context = resume(store(foundShared(REHEARSAL)), 50);
    expect(() => whileStepping(context.state, () => writeCheckpoint(context, ERAS))).toThrow(
      'middle of a step',
    );
    const between = structuredClone(context);
    between.state.clock.day = 53;
    expect(() => writeCheckpoint(between, ERAS)).toThrow('Day 53');
    const text = writeCheckpoint(context, ERAS);
    expect(() => readCheckpoint(text.replace('"day":50,', '"day":60,'))).toThrow('day 60');
    expect(() => readCheckpoint(text.replace('"format":1', '"format":2'))).toThrow('format');
  });

  it('refuses a number that text cannot hold', () => {
    const context = foundShared(REHEARSAL);
    context.state.stocks.water = NaN;
    expect(() => writeCheckpoint(context, ERAS)).toThrow('"water" is NaN');
  });
});

describe('a clock that runs backward', () => {
  it('gives the same colony again, and never one of a later day', () => {
    const life = new SharedLife(REHEARSAL);
    const early = JSON.stringify(life.on(400).state);
    life.on(900);
    expect(JSON.stringify(life.on(407).state)).toBe(early);
    expect(life.on(0).state.clock.day).toBe(0);
  });

  it('does not go behind what has been stored', () => {
    const text = writeCheckpoint(resume(store(foundShared(REHEARSAL)), 500), ERAS);
    const life = new SharedLife(text);
    expect(life.on(100).state.clock.day).toBe(500);
    expect(life.on(530).state.clock.day).toBe(530);
    expect(JSON.stringify(life.on(100).state)).toBe(JSON.stringify(readCheckpoint(text).state));
  });

  it('is not taken for a day when it is broken', () => {
    expect(() => new SharedLife(REHEARSAL).on(NaN)).toThrow('not a day');
    expect(() => new SharedLife(REHEARSAL).on(Infinity)).toThrow('not a day');
  });

  it('does not let half a step live on', () => {
    const life = new SharedLife(REHEARSAL);
    const { state } = life.on(100);
    // A colony that breaks in the middle of its next step.
    Object.defineProperty(state, 'history', {
      get: () => {
        throw new Error('broken');
      },
    });
    expect(() => life.on(200)).toThrow('broken');
    expect(JSON.stringify(life.on(200).state)).toBe(
      JSON.stringify(new SharedLife(REHEARSAL).on(200).state),
    );
  });
});

describe('the past of the shared colony', () => {
  const moments: ColonyState[] = [];
  const context = foundShared(REHEARSAL);
  for (let day = 0; day < 40 * YEAR; day += 370) {
    livingUntil(context, day);
    moments.push(structuredClone(context.state));
  }
  const last = moments.at(-1)!;

  it('holds nothing that is still to come', () => {
    for (const state of moments) {
      const { day } = state.clock;
      expect(pastUntil(state, day)).toEqual(pastUntil(state, Infinity));
    }
  });

  it('looks the same from every later day', () => {
    for (const state of moments) expect(changedPast(state, last)).toBeNull();
    expect(changedPast(last, moments[3]!)).toBe('clock');
  });

  it('is whole after rules that change today, not yesterday', () => {
    const before = fromOlderRules({ ...context, state: moments[20]! });
    const after = throughRules(before, ({ state, experiment }) => {
      state.stocks.food *= 0.3;
      state.society.technology = 0.9;
      experiment.planet.parameters.windMetersPerSecond *= 2;
      for (const event of state.log) Object.assign(event, { place: 'here' });
    });
    expect(currentEra(after)).toEqual({
      from: before.day,
      rules: RULES_VERSION,
      commit: 'after',
    });
    expect(after.eras).toHaveLength(2);
    const lived = resume(after, before.day + 10 * YEAR);
    expect(changedPast(before.state, lived.state)).toBeNull();
    // The other rules did make another future, or this test would prove nothing.
    const other = resume(store({ ...context, state: moments[20]! }), before.day + 10 * YEAR);
    expect(changedPast(other.state, lived.state)).not.toBeNull();
  });

  it('cannot be rewritten by new rules', () => {
    const before = fromOlderRules({ ...context, state: moments[20]! });
    const { day } = before;
    const text = JSON.stringify(before);
    const someone = (state: ColonyState, fits: (person: ColonyState['people'][0]) => unknown) =>
      state.people.find((person) => fits(person))!;
    const attacks: Record<string, (saved: Saved) => void> = {
      'another word in the log': ({ state }) => {
        state.log[5]!.text += '!';
      },
      'an entry less': ({ state }) => {
        state.log.pop();
      },
      'an entry for an old day': ({ state }) => {
        state.log.push({ ...state.log.at(-1)!, id: state.log.length, day: day - 200 });
      },
      'another cause': ({ state }) => {
        state.log[9]!.causes = [{ fact: 'It was fate.' }];
      },
      'another name': ({ state }) => {
        state.people[3]!.name = 'Somebody Else';
      },
      'a dead one who lives': ({ state }) => {
        someone(state, (person) => person.end).end = null;
      },
      'a living one who died long ago': ({ state }) => {
        someone(state, (person) => !person.end).end = {
          day: day - 100,
          kind: 'died',
          cause: 'illness',
          event: 1,
        };
      },
      'a child who was never born': ({ state }) => {
        const parent = someone(state, (person) => person.children.length > 0);
        parent.children = parent.children.slice(1);
      },
      'a partner who never was': ({ state }) => {
        someone(state, (person) => person.partners.length > 0).partners.length = 0;
      },
      'a parting on an old day': ({ state }) => {
        const bond = someone(state, (person) => person.partners.at(-1)?.until === null);
        bond.partners.at(-1)!.until = day - 50;
      },
      'another home': ({ state }) => {
        someone(state, (person) => person.homes.length > 1).homes.shift();
      },
      'a house that never broke': ({ state }) => {
        const house = state.structures.find((one) => one.timeline.length > 1)!;
        house.timeline.length = 1;
      },
      'a house that was built earlier': ({ state }) => {
        state.structures.at(-1)!.builtDay -= 400;
      },
      'a house that others built': ({ state }) => {
        state.structures.findLast(({ spells }) => spells.length > 0)!.spells[0]!.person += 1;
      },
      'a house that somebody else led': ({ state }) => {
        state.structures.findLast(({ lead }) => lead !== null)!.lead! += 1;
      },
      'an extra house from long ago': ({ state }) => {
        state.structures.push({
          ...structuredClone(state.structures[0]!),
          id: state.structures.length,
        });
      },
      'a storm that never came': ({ state }) => {
        state.environment.storms.pop();
      },
      'other statistics': ({ state }) => {
        state.history[4]!.population += 1;
      },
      'a friend from long ago': ({ state }) => {
        state.ties.friendships.push({ ...state.ties.friendships[0]!, from: day - 300 });
      },
      'friends who never met': ({ state }) => {
        state.ties.friendships.pop();
      },
      'a lonely time that nobody knew of': ({ state }) => {
        state.people[2]!.alone.push({ since: day - 90, until: null });
      },
      'a harvest that never failed': ({ state }) => {
        state.farm.past.pop();
      },
      'an end': ({ state }) => {
        state.outcome = { kind: 'died-out', day, event: state.log.length - 1 };
      },
      'a later clock': ({ state }) => {
        state.clock.step += 1;
        state.clock.day += 10;
      },
      'an earlier clock': ({ state }) => {
        state.clock.step -= 1;
        state.clock.day -= 10;
      },
      'another luck': ({ experiment }) => {
        experiment.seed += 1;
      },
    };
    for (const [name, attack] of Object.entries(attacks))
      expect(() => throughRules(before, attack), name).toThrow('The new rules would');
    // Nothing that was tried has left a trace in what is stored.
    expect(JSON.stringify(before)).toBe(text);
  });

  it('is not computed again by other rules', () => {
    const before = fromOlderRules({ ...context, state: moments[2]! });
    expect(() => resume(before, before.day)).toThrow('lives by rules');
    expect(() => writeCheckpoint(context, before.eras)).toThrow('cannot sign');
    expect(() => adopt(before, 'after', {})).toThrow('No way leads');
    const ahead = { ...before, eras: [{ from: 0, rules: RULES_VERSION + 1, commit: 'next' }] };
    expect(() => adopt(ahead, 'after')).toThrow('only go forward');
    expect(() => resume(ahead, before.day)).toThrow('lives by rules');
  });

  it('gives new parts of the state a value, or says which one is missing', () => {
    const before = fromOlderRules({ ...context, state: moments[5]! });
    const nothing = (): void => undefined;
    expect(missingPart(throughRules(before, nothing))).toBeNull();
    const lacking = (cut: (state: ColonyState) => void): Checkpoint => {
      const checkpoint = structuredClone(before);
      cut(checkpoint.state);
      return checkpoint;
    };
    const without = (part: object, key: string): boolean => Reflect.deleteProperty(part, key);
    expect(() =>
      throughRules(
        lacking((state) => without(state, 'rules')),
        nothing,
      ),
    ).toThrow('state.rules');
    expect(() =>
      throughRules(
        lacking((state) => without(state.air, 'fire')),
        nothing,
      ),
    ).toThrow('state.air.fire');
    expect(() =>
      throughRules(
        lacking((state) => without(state.people[7]!, 'claim')),
        nothing,
      ),
    ).toThrow('state.people.7.claim');
    // What is empty in most colonies is compared as well: a shortage, a sick harvest, a tie.
    const { state: rich } = structuredClone(before);
    const { ties, farm, people } = rich;
    const [person] = people;
    const example = exampleFor(before.experiment, {
      ...rich,
      shortages: { parts: { ...({} as NonNullable<ColonyState['shortages']['parts']>) } },
    });
    const parts: [name: string, part: object | null | undefined, put: (part: never) => void][] = [
      ['shortages.parts', example.shortages.parts, (part) => (rich.shortages.parts = part)],
      ['farm.blight', example.farm.blight, (part) => (farm.blight = part)],
      ['farm.past.0', example.farm.past[0], (part) => (farm.past = [part])],
      ['ties.quarrels.0', example.ties.quarrels[0], (part) => (ties.quarrels = [part])],
      ['ties.friendships.0', example.ties.friendships[0], (part) => (ties.friendships = [part])],
      ['people.0.alone.0', example.people[0]!.alone[0], (part) => (person!.alone = [part])],
      ['rules.0', example.rules[0], (part) => (rich.rules = [part])],
      ['society.outbreak', example.society.outbreak, (part) => (rich.society.outbreak = part)],
    ];
    for (const [name, part, put] of parts) {
      for (const key of Object.keys(part!)) {
        const cut = { ...part };
        without(cut, key);
        put(cut as never);
        expect(missingPart({ ...before, state: rich })).toBe(`state.${name}.${key}`);
      }
      put({ ...part } as never);
      expect(missingPart({ ...before, state: rich }), name).toBeNull();
    }
    const poorer = structuredClone(before);
    without(poorer.experiment.planet.parameters, 'ringShare');
    expect(() => throughRules(poorer, nothing)).toThrow('planet.ringShare');
    const filled = throughRules(poorer, ({ experiment }) => {
      experiment.planet.parameters.ringShare = 0;
    });
    expect(filled.experiment.planet.parameters.ringShare).toBe(0);
  });

  it('has an example of everything that a colony comes to have', () => {
    /** The first thing in a colony for which the example has nothing to compare it with. */
    const strange = (value: unknown, example: unknown, path: string): string | null => {
      if (typeof value !== 'object' || value === null) return null;
      if (typeof example !== 'object' || example === null) return path;
      const isList = Array.isArray(value);
      for (const [key, part] of Object.entries(value)) {
        // A cause is an event or a fact, so no example could stand for all of them.
        if (key === 'causes') continue;
        const same = (example as Record<string, unknown>)[isList ? '0' : key];
        const found = strange(part, same, `${path}.${isList ? '*' : key}`);
        if (found) return found;
      }
      return null;
    };
    for (const state of [...moments, new SharedLife(SHORT).on(200 * YEAR).state])
      expect(
        strange(state, exampleFor(context.experiment, state), 'state'),
        'Add an example of it to src/core/colony/whole.ts',
      ).toBeNull();
  });

  it('is not handed to rules that cannot go on with it', () => {
    const before = fromOlderRules({ ...context, state: moments[5]! });
    const spoil = (change: (state: ColonyState) => void) => (): Checkpoint =>
      throughRules(before, ({ state }) => change(state));
    const broken = 'cannot go on';
    expect(spoil((state) => (state.stocks.water = NaN))).toThrow(broken);
    expect(spoil((state) => (state.society.technology = NaN))).toThrow(broken);
  });

  it('may get new kinds of entries, but none for days that are over', () => {
    const before = fromOlderRules({ ...context, state: moments[5]! });
    // As if the version before had known no rules that the dead leave behind.
    Reflect.deleteProperty(before.state, 'rules');
    const rule: Rule = {
      kind: 'distance',
      since: 0,
      until: null,
      lastBlow: 0,
      event: 3,
      reason: 2,
      dead: 4,
      author: null,
      dropped: null,
      droppedBy: null,
      memory: 1,
    };
    const fill = (since: number | null) => (saved: Saved) => {
      saved.state.rules = since === null ? [] : [{ ...rule, since }];
    };
    expect(() => throughRules(before, fill(null))).not.toThrow();
    expect(() => throughRules(before, fill(before.day - 100))).toThrow('rules');
  });

  it('keeps one era for each version that has lived a step', () => {
    const early = fromOlderRules({ ...context, state: moments[5]! });
    const nothing = (): void => undefined;
    const first = throughRules(early, nothing);
    // Two releases within the same eight hours.
    const second = adopt(first, 'again');
    expect(second.eras.map((era) => era.commit)).toEqual(['before', 'again']);
    const later = adopt(
      { ...second, ...store(resume(second, second.day + 10)), eras: second.eras },
      'x',
    );
    expect(later.eras.map((era) => [era.from, era.commit])).toEqual([
      [0, 'before'],
      [early.day, 'again'],
      [early.day + 10, 'x'],
    ]);
  });
});

describe('a shared colony that has ended', () => {
  const ended = new SharedLife(SHORT).on(200 * YEAR);
  const end = ended.state.outcome!;

  it('stays as it ended, however much time passes', () => {
    expect(end.kind).not.toBe('alive');
    expect(ended.state.clock.day).toBe(end.day);
    const text = JSON.stringify(ended.state);
    expect(JSON.stringify(resume(store(ended), 1_000 * YEAR).state)).toBe(text);
    const life = new SharedLife(writeCheckpoint(ended, ERAS));
    life.on(end.day + 5);
    expect(JSON.stringify(life.on(end.day + 9_999).state)).toBe(text);
  });

  it('does not end before its day', () => {
    const before = new SharedLife(SHORT).on(end.day - 1).state;
    expect(before.outcome).toBeNull();
    expect(changedPast(before, ended.state)).toBeNull();
  });

  it('is not woken up by new rules', () => {
    const stored = fromOlderRules(ended);
    const after = throughRules(stored, () => undefined);
    expect(resume(after, 500 * YEAR).state).toEqual(ended.state);
    expect(() =>
      throughRules(stored, ({ state }) => {
        state.outcome = null;
      }),
    ).toThrow('outcome');
    expect(() =>
      throughRules(stored, ({ state }) => {
        state.people.push({ ...structuredClone(state.people[0]!), id: state.people.length });
      }),
    ).toThrow('people');
  });
});

describe('colonies of earlier rules', () => {
  const files = readdirSync(FIXTURES).filter((name) =>
    /^shared-rules-\d+(-gradual)?\.json\.gz$/.test(name),
  );

  it('include one of the rules that hold now', () => {
    for (const kind of ['', '-gradual'])
      expect(files, 'Run: node tools/shared.ts fixture').toContain(
        `shared-rules-${RULES_VERSION}${kind}.json.gz`,
      );
  });

  it.each(files)('live on with their past in %s', (name) => {
    const text = gunzipSync(readFileSync(new URL(name, FIXTURES))).toString();
    const before = JSON.parse(text) as Checkpoint;
    const after = adopt(before, 'now');
    expect(changedPast(before.state, after.state)).toBeNull();
    const later = resume(after, before.day + 10 * YEAR);
    expect(changedPast(before.state, later.state)).toBeNull();
    expect(later.state.log.slice(0, before.state.log.length)).toEqual(before.state.log);
    expect(later.state.clock.day).toBeGreaterThan(before.day);
    // Nobody wakes up without friends because the record only now begins to know them.
    const lonely = later.state.people.filter(({ alone }) => alone.length > 0);
    expect(lonely.length).toBeLessThan(later.state.people.length / 4);
    // What the new rules make of it can be stored again, so no number got lost on the way.
    expect(() => writeCheckpoint(later, after.eras)).not.toThrow();
  });

  it('have a way to today for every version that was ever stored', () => {
    for (const name of files) {
      const rules = Number(/\d+/.exec(name)![0]);
      for (let version = rules; version < RULES_VERSION; version += 1)
        expect(UPGRADES[version], `UPGRADES[${version}]`).toBeTypeOf('function');
    }
    expect(() => upgradeColony({} as Saved, 3, 3)).not.toThrow();
  });
});

describe('the version of the rules', () => {
  it('rises whenever a colony lives in another way', () => {
    const known = JSON.parse(
      readFileSync(new URL('shared-fingerprints.json', FIXTURES), 'utf8'),
    ) as Record<string, string>;
    for (const [name, plan] of [
      [String(RULES_VERSION), REHEARSAL],
      [`${RULES_VERSION}-gradual`, GRADUAL_REHEARSAL],
    ] as const)
      expect(
        fingerprintOf(new SharedLife(plan).on(30 * YEAR).state),
        'The rules have changed. Raise RULES_VERSION, add a way in src/core/colony/upgrade.ts, and run: node tools/shared.ts fixture',
      ).toBe(known[name]);
  });
});
