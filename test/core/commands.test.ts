import { describe, expect, it } from 'vitest';
import { commandsAt, type Command, type Thing } from '../../src/core/colony/commands.ts';
import {
  continueColony,
  foundColony,
  runColony,
  runColonyUntil,
} from '../../src/core/colony/engine.ts';
import { isYours } from '../../src/core/colony/events.ts';
import {
  askedOf,
  questionAbout,
  readQuestion,
  writeQuestion,
} from '../../src/core/colony/questions.ts';
import {
  DAYS_PER_YEAR,
  type ColonyState,
  type Experiment,
  type Intervention,
} from '../../src/core/colony/types.ts';
import { createExperiment, isShared } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import {
  readCheckpoint,
  rehearsalOf,
  sharedExperiment,
  writeCheckpoint,
} from '../../src/core/shared.ts';
import { RULES_VERSION } from '../../src/core/colony/engine.ts';
import { cracksOf } from '../../src/view/marks.ts';

const YEAR = 6;
const DAY = YEAR * DAYS_PER_YEAR;
const PLACES = ['sky', 'star', 'ground', 'pad', 'people'] as const;

/** A thing of a kind that works on a day. */
function workingOne(state: ColonyState, kind: string, day: number): number {
  const isWorking = (one: ColonyState['structures'][number]): boolean =>
    (one.timeline.findLast((change) => change.day <= day)?.status ?? 'working') === 'working';
  return state.structures.find((one) => one.kind === kind && one.builtDay <= day && isWorking(one))!
    .id;
}

const experiment = createExperiment(findPreset('mars'), 2, { crew: 40 }, 12);
const was = runColony(experiment).state;
const things: Thing[] = [
  ...PLACES,
  ...['greenhouse', 'house', 'water-plant'].map((kind) => workingOne(was, kind, DAY)),
];
const all = things.flatMap((thing) => commandsAt(was, experiment, DAY, thing));
const shared = runColonyUntil(experiment, all[0]!.day);
const live = (command: Command): ColonyState =>
  continueColony(shared, askedOf(experiment, command, true, null)).state;
const named = (kind: string): Command =>
  all.find(({ intervention }) => intervention.kind === kind)!;

describe('a command', () => {
  it('exists for everything that can happen to a town on Mars', () => {
    const kinds = new Set(all.map(({ intervention }) => intervention.kind));
    expect([...kinds].sort()).toEqual([
      'break-machine',
      'end-ships',
      'lose-ship',
      'send-ship',
      'shake-ground',
      'start-flare',
      'start-outbreak',
      'start-storm',
      'strike',
      'tear-wall',
    ]);
  });

  it('stands in the log on its day with the visitor as its first cause', () => {
    for (const command of all) {
      const { day } = command.intervention;
      const events = live(command).log.filter((event) => event.day === day && isYours(event));
      expect(events, command.order).toHaveLength(1);
      expect(events[0]!.weight, command.order).toBeGreaterThan(1);
      expect(questionAbout(was, events[0]!)).toBeNull();
    }
  });

  it('is a reason that later entries name', () => {
    const unnamed: string[] = [];
    for (const command of all) {
      const { log } = live(command);
      const id = log.findIndex((one) => one.day === command.intervention.day && isYours(one));
      const later = log.filter(({ causes }) =>
        causes.some((cause) => 'event' in cause && cause.event === id),
      );
      if (later.length === 0) unnamed.push(command.order);
    }
    expect(unnamed).toEqual([]);
  });

  it('leaves the time before it as it was', () => {
    for (const command of all) {
      const before = ({ log }: ColonyState): string =>
        JSON.stringify(log.filter(({ day }) => day <= command.day));
      expect(before(live(command)), command.order).toBe(before(was));
    }
  });

  it('can be written into an address and read back', () => {
    for (const { order, ...question } of all)
      expect(readQuestion(was, writeQuestion(question)), order).toEqual(question);
  });

  it('leaves something to be seen', () => {
    const { day } = named('shake-ground').intervention;
    const cracked = (state: ColonyState): number =>
      [...cracksOf(state).values()].flat().filter((one) => one.day === day).length;
    expect(cracked(was)).toBe(0);
    expect(cracked(live(named('shake-ground')))).toBeGreaterThan(0);
    expect(cracked(live(named('tear-wall')))).toBe(1);
    const storm = live(named('start-storm')).environment.storms.find(
      (one) => one.startDay === day,
    )!;
    expect(storm.endDay - storm.startDay).toBeGreaterThan(100);
    const strike = named('strike').intervention as { structure: number };
    expect(live(named('strike')).structures[strike.structure]!.timeline.at(-1)).toMatchObject({
      day,
      status: 'ruined',
      ending: 'struck',
    });
  });

  it('takes the next ship away, and the one after it still comes', () => {
    const { supply } = shared.state;
    const context = runColonyUntil(
      askedOf(experiment, named('lose-ship'), true, null),
      named('lose-ship').intervention.day,
    );
    expect(context.state.supply.nextShipDay!).toBeGreaterThan(supply.nextShipDay! + 300);
  });
});

describe('what can be commanded', () => {
  const kindsOf = (id: string, thing: Thing): string[] => {
    const one = createExperiment(findPreset(id), 1, {}, 3);
    const { state } = runColony(one);
    return commandsAt(state, one, 400, thing).map(({ intervention }) => intervention.kind);
  };

  it('follows from the world', () => {
    expect(kindsOf('venus', 'ground')).toEqual([]);
    expect(kindsOf('undine', 'ground')).toEqual([]);
    expect(kindsOf('starless', 'star')).toEqual([]);
    // No air, no storm; much air, no stones.
    for (const planet of PRESETS) {
      const { stormsPerYear } = derivePlanet(planet.parameters);
      if (stormsPerYear === 0) expect(kindsOf(planet.id, 'sky')).toEqual([]);
    }
    expect(kindsOf('titan', 0)).not.toContain('strike');
  });

  it('does nothing where it is not offered, even if an address asks for it', () => {
    const asked = [
      ['sky', 'start-storm'],
      ['star', 'start-flare'],
      ['ground', 'shake-ground'],
      [0, 'strike'],
      [0, 'tear-wall'],
    ] as const;
    for (const [thing, kind] of asked) {
      const other = PRESETS.map(({ id }) => createExperiment(findPreset(id), 1, {}, 1)).find(
        (one) => {
          const { state } = runColonyUntil(one, 100);
          return commandsAt(state, one, 100, thing).every((c) => c.intervention.kind !== kind);
        },
      );
      if (!other) continue;
      const intervention = { day: 110, kind, structure: 0 } as Intervention;
      const { state } = runColony({ ...other, interventions: [intervention] });
      expect(state.log.filter(isYours), `${kind} on ${other.planet.name}`).toEqual([]);
    }
  });

  it('is nothing before a thing is built, after it is gone, and where nobody is left', () => {
    const late = was.structures.find(({ builtDay }) => builtDay > DAY)!;
    expect(commandsAt(was, experiment, DAY, late.id)).toEqual([]);
    expect(commandsAt(was, experiment, DAY, 99_999)).toEqual([]);
    expect(commandsAt(was, experiment, 12 * DAYS_PER_YEAR, 'sky')).toEqual([]);
  });
});

describe('the shared colony', () => {
  const plan = rehearsalOf({ world: 'maren', crew: 80, cargoTonnes: 900 });
  const eras = [{ from: 0, rules: RULES_VERSION, commit: 'this' }];

  it('takes no command', () => {
    const everybodys = sharedExperiment(plan);
    expect(isShared(everybodys)).toBe(true);
    const { state } = foundColony(everybodys);
    for (const thing of [...PLACES, 0, 1, 2]) {
      expect(commandsAt(state, everybodys, 0, thing)).toEqual([]);
      // The same town of a visitor's own takes some.
      const own: Experiment = { ...everybodys, years: 100 };
      if (thing === 'pad') expect(commandsAt(state, own, 0, thing).length).toBeGreaterThan(2);
    }
  });

  it('is neither stored nor read with one in it', () => {
    const untouched = foundColony(sharedExperiment(plan));
    const text = writeCheckpoint(untouched, eras);
    expect(readCheckpoint(text).day).toBe(0);
    const touched = {
      ...untouched,
      experiment: {
        ...untouched.experiment,
        interventions: [{ day: 50, kind: 'start-storm' as const }],
      },
    };
    expect(() => writeCheckpoint(touched, eras)).toThrow('Nobody can change');
    const forged = text.replace(
      '"interventions":[]',
      '"interventions":[{"day":50,"kind":"spare"}]',
    );
    expect(forged).not.toBe(text);
    expect(() => readCheckpoint(forged)).toThrow('Nobody can change');
  });
});
