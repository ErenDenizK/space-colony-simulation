/** What must never go wrong while people build their first town, whoever lands and with what. */

import { describe, expect, it } from 'vitest';
import { currentHome, living, structureName, structuresOf } from '../../src/core/colony/colony.ts';
import { foundColony, stepColony } from '../../src/core/colony/engine.ts';
import { ask } from '../../src/core/colony/questions.ts';
import { panelsKept } from '../../src/core/colony/waiting.ts';
import {
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type Experiment,
  type Intervention,
} from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { sharedExperiment, FOUNDING_TRIAL } from '../../src/core/shared.ts';

/**
 * The trial with other people, or a preset world whose town is built by its people. A work crew
 * lands unless a test says otherwise, because grown-ups without ties meet all of these rules most
 * often: they find each other, share beds, and everybody carries.
 */
function land(
  world: string,
  seed: number,
  { party = 'crew', ...colony }: Partial<Experiment['colony']> = {},
  interventions: Intervention[] = [],
): ColonyContext {
  // That is the colony which everybody will watch, and a failing test would tell its future.
  if (world === 'trial' && party === FOUNDING_TRIAL.party && seed === FOUNDING_TRIAL.rehearsal)
    throw new Error('Nobody runs the trial with its own luck. Take another one.');
  const experiment: Experiment =
    world === 'trial'
      ? { ...sharedExperiment({ ...FOUNDING_TRIAL, rehearsal: seed }), years: 10 }
      : createExperiment(findPreset(world), seed, {}, 10);
  return foundColony({
    ...experiment,
    colony: { ...experiment.colony, ...colony, party },
    founding: 'gradual',
    interventions,
  });
}

const FAMILIES = { party: 'families' } as const;

/** Lives until a day, and looks at the colony after every step. */
function live(context: ColonyContext, days: number, look: (state: ColonyState) => void): void {
  const { state } = context;
  while (state.clock.day < days && !state.outcome) {
    stepColony(context);
    look(state);
  }
}

const facts = (state: ColonyState, event: number): string =>
  state.log[event]!.causes.flatMap((cause) => ('fact' in cause ? [cause.fact] : [])).join(' ');

const hasFoundry = ({ structures, projects }: ColonyState): boolean =>
  structures.some(({ kind, status }) => kind === 'foundry' && status !== 'ruined') ||
  projects.some(({ kind }) => kind === 'foundry');

describe('the trial', () => {
  it('is not lived ahead of its time, not even by a test', () => {
    expect(() => land('trial', FOUNDING_TRIAL.rehearsal!, FAMILIES)).toThrow('its own luck');
  });
});

describe('the last wall panels', () => {
  /** The longest time in which nobody builds and nobody will ever cast a panel, in days. */
  const longestHalt = (context: ColonyContext, days: number): number => {
    const { state } = context;
    let halt = 0;
    let longest = 0;
    while (state.clock.day < days && !state.outcome) {
      stepColony(context);
      halt = hasFoundry(state) || state.projects.length > 0 ? 0 : halt + STEP_DAYS;
      longest = Math.max(longest, halt);
    }
    return longest;
  };

  it('go into a foundry, however many people land', () => {
    for (const party of ['crew', 'families'] as const)
      for (const crew of [185, 190, 195, 200, 205, 210]) {
        const context = land('trial', 1, { crew, party });
        expect(longestHalt(context, 700), `${crew} people`).toBeLessThan(100);
        expect(hasFoundry(context.state), `${crew} people`).toBe(true);
      }
  });

  it('go into a foundry, however few of them there are', () => {
    for (const tonnes of [20, 60, 100, 130, 160, 200, 240]) {
      const context = land('trial', 2);
      const { stocks } = context.state;
      stocks.material = tonnes * 1000;
      expect(longestHalt(context, 700), `${tonnes} t`).toBeLessThan(100);
      expect(hasFoundry(context.state), `${tonnes} t`).toBe(true);
    }
  });

  it('stay back where a ship is far too small for its people', () => {
    for (const crew of [140, 180]) {
      const context = land('venus', 1, { crew });
      longestHalt(context, 500);
      expect(hasFoundry(context.state), `${crew} people`).toBe(true);
    }
  });

  it('are kept only until people begin their first foundry', () => {
    const context = land('trial', 3);
    const { state } = context;
    while (!hasFoundry(state)) {
      expect(panelsKept(context)).toBeGreaterThan(0);
      expect(state.stocks.material).toBeGreaterThanOrEqual(panelsKept(context));
      stepColony(context);
    }
    expect(panelsKept(context)).toBe(0);
  });
});

describe('a bed', () => {
  const homeless = (state: ColonyState): number =>
    living(state).filter((person) => currentHome(person) === null).length;

  it('is there for everybody while a house stands, also when the air aboard is used up', () => {
    // The starless world crowds its houses most, and 36 people come back aboard now and then.
    for (const context of [
      land('trial', 0),
      land('starless', 1),
      land('trial', 7, { crew: 36 }),
      land('trial', 5, FAMILIES),
      land('starless', 1, FAMILIES),
    ]) {
      let closed = 0;
      live(context, 1200, (state) => {
        const ship = state.ship!;
        expect(ship.aboard, `day ${state.clock.day}`).toBe(homeless(state));
        if (ship.filterDays > 0 || structuresOf(state, 'house').length === 0) return;
        closed += 1;
        expect(homeless(state), `day ${state.clock.day}`).toBe(0);
      });
      expect(closed).toBeGreaterThan(10);
    }
  });

  it.each([
    ['a crew', 'crew'],
    ['families', 'families'],
  ] as const)('is found for %s in the step in which the air is used up, and told', (_, party) => {
    const context = land('trial', 1, { party });
    live(context, 700, () => undefined);
    const { log, ship, people } = context.state;
    const end = log[ship!.ended!]!;
    expect(end.text).toMatch(/^The air filters aboard are used up/);
    expect(end.people.length).toBeGreaterThan(5);
    const moves = log.filter(
      ({ kind, causes }) =>
        kind === 'moved' && causes.some((cause) => 'event' in cause && cause.event === end.id),
    );
    expect(moves.every(({ day }) => day === end.day)).toBe(true);
    const named = new Set(moves.flatMap((move) => move.people));
    for (const person of end.people) {
      expect(named.has(person)).toBe(true);
      const { homes } = people[person]!;
      expect(homes.find(({ day }) => day === end.day)?.house).not.toBeNull();
    }
  });

  it('is under one roof for a couple, soon after they found each other', () => {
    const context = land('trial', 4);
    live(context, 1500, (state) => {
      if (state.clock.day < 600 || state.clock.step % 3 !== 0) return;
      const apart = living(state).filter(({ id, partner }) => {
        if (partner === null || partner < id) return false;
        const [one, other] = [state.people[id]!, state.people[partner]!];
        return other.end === null && currentHome(one) !== currentHome(other);
      });
      expect(apart.length, `day ${state.clock.day}`).toBeLessThanOrEqual(4);
    });
  });

  it('of a newborn is with its parents', () => {
    const context = land('trial', 2);
    live(context, 1500, () => undefined);
    const born = context.state.people.filter(({ bornHere }) => bornHere);
    expect(born.length).toBeGreaterThan(2);
    for (const { homes, parents, bornDay } of born) {
      const theirs = parents!.map(
        (id) => context.state.people[id]!.homes.findLast(({ day }) => day <= bornDay)!.house,
      );
      expect(theirs).toContain(homes[0]!.house);
      expect(homes[0]!.day).toBe(bornDay);
    }
  });
});

describe('the ship', () => {
  it('uses up its air for everybody who sleeps there, also for those who come back', () => {
    const context = land('trial', 7, { crew: 36 });
    let before = { ...context.state.ship! };
    live(context, 2000, (state) => {
      const ship = state.ship!;
      const used = Math.min(before.filterDays, before.aboard * STEP_DAYS);
      expect(before.filterDays - ship.filterDays).toBeCloseTo(used, 6);
      expect(ship.ended === null).toBe(ship.aboard > 0);
      before = { ...ship };
    });
  });

  it('leaves for the reason that was known at the landing, whatever happens later', () => {
    const ends: Intervention = { day: 100, kind: 'end-ships' };
    const context = land('mars', 3, {}, [ends]);
    const { ship } = context.state;
    expect(ship!.leaves).toBe('home');
    // With enough air, the ship stays until its way home is open.
    ship!.filterDays = 1e9;
    live(context, ship!.until + 60, () => undefined);
    expect(ship!.isOver).toBe(true);
    const { log } = context.state;
    const told = log.filter(({ text }) =>
      /^In \S+ \S+, nobody can live aboard|flies home/.test(text),
    );
    expect(told.length).toBeGreaterThan(0);
    for (const { id } of told) {
      expect(facts(context.state, id)).not.toMatch(/reactor/);
      expect(facts(context.state, id)).toMatch(/fly home|panels|houses/);
    }
    expect(land('maren', 3).state.ship!.leaves).toBe('fuel');
  });

  it('never holds more than there is, whatever a visitor does', () => {
    const changes: Intervention[] = [
      { day: 20, kind: 'burn-stores' },
      { day: 60, kind: 'send-ship', people: 40 },
    ];
    for (const change of changes) {
      const context = land('trial', 1, {}, [change]);
      live(context, 200, ({ ship, stocks }) => {
        const { parts, electronics, food, water, material } = stocks;
        const there = parts + electronics + food + water + Math.min(material, ship!.panels);
        expect(ship!.hold).toBeLessThanOrEqual(there + 1e-6);
        expect(ship!.panels).toBeLessThanOrEqual(ship!.hold + 1e-6);
      });
    }
  });

  it('burns with its crates while they are in it, and the question says so', () => {
    const context = land('trial', 1);
    live(context, 300, () => undefined);
    const fire: Intervention = { day: 20, kind: 'burn-stores' };
    expect(ask(context.state, 10, fire)!.text).toMatch(/in their ship/);
    expect(ask(context.state, 290, fire)!.text).toMatch(/all their spare parts/);
  });
});

describe('a handful of people', () => {
  it('build a greenhouse before the food from the ship is gone', () => {
    for (const crew of [5, 6, 8]) {
      const context = land('trial', 1, { crew });
      live(context, 1100, () => undefined);
      const { people } = context.state;
      expect(
        people.filter(({ end }) => end?.cause === 'hunger'),
        `${crew} people`,
      ).toEqual([]);
      expect(structuresOf(context.state, 'greenhouse').length).toBeGreaterThan(0);
    }
  });
});

describe('a council whose people share beds', () => {
  it('saves its panels for houses, and builds no school before them', () => {
    for (const seed of [0, 1, 3]) {
      const context = land('trial', seed);
      live(context, 1100, () => undefined);
      const { ship, structures } = context.state;
      const closed = context.state.log[ship!.ended!]!.day;
      const built = structures.filter(({ builtDay }) => builtDay > closed && builtDay < 900);
      expect(built.filter(({ kind }) => kind === 'house').length).toBeGreaterThan(2);
      expect(built.some(({ kind }) => kind === 'school')).toBe(false);
    }
  });
});

describe('a time without wall panels', () => {
  it('is kept with its days, and told only when it has another cause than the last one', () => {
    const context = land('trial', 0);
    live(context, 1500, (state) => {
      if (state.ship!.halts.at(-1)?.until === null) expect(state.projects.length).toBe(0);
    });
    const { log, ship } = context.state;
    expect(ship!.halts.length).toBeGreaterThan(0);
    for (const { from, until } of ship!.halts)
      if (until !== null) expect(until).toBeGreaterThan(from);
    const told = log.filter(({ text }) => text.startsWith('Nobody can build now.'));
    const changes = ship!.halts.filter(({ why }, i) => why !== ship!.halts[i - 1]?.why);
    expect(told.length).toBe(changes.length);
  });
});

describe('people whom one can tell apart', () => {
  it('never share a full name while they live, also where families share one', () => {
    for (const seed of [5, 6, 7])
      live(land('trial', seed, FAMILIES), 3000, (state) => {
        const names = living(state).map(({ name }) => name);
        expect(new Set(names).size).toBe(names.length);
      });
  });

  it('never share a full name while they live, and lead in turns', () => {
    const context = land('trial', 5);
    const check = (state: ColonyState): void => {
      const names = living(state).map(({ name }) => name);
      expect(new Set(names).size).toBe(names.length);
    };
    check(context.state);
    const families = context.state.people.map(({ name }) => name.split(' ')[1]);
    expect(new Set(families).size).toBeGreaterThan(50);
    live(context, 1500, check);
    const { structures } = context.state;
    const leads = structures.flatMap(({ lead }) => (lead === null ? [] : [lead]));
    expect(leads.length).toBeGreaterThan(30);
    // Three people once led nearly everything.
    expect(new Set(leads).size).toBeGreaterThan(9);
  });

  it('become couples with those they know, and the log says how', () => {
    const context = land('trial', 5);
    live(context, 700, () => undefined);
    const { state } = context;
    const couples = state.log.filter(({ text }) => text.endsWith('are a couple now.'));
    expect(couples.length).toBeGreaterThan(10);
    let known = 0;
    for (const { id, day, people } of couples) {
      const [one, other] = people.map((person) => state.people[person]!);
      expect(one!.partners.some((bond) => bond.id === other!.id && bond.from === day)).toBe(true);
      const site = /^They worked on (.+) together\.$/.exec(facts(state, id))?.[1];
      if (!site) continue;
      const { spells, crew } = [...state.structures, ...state.projects].find(
        (place) => structureName(place) === site,
      )!;
      // Who came in a large crew is forgotten as soon as the building stands.
      if (new Set(spells.map(({ person }) => person)).size < crew) continue;
      known += 1;
      for (const person of people)
        expect(spells.some((spell) => spell.person === person && spell.from < day)).toBe(true);
    }
    expect(known).toBeGreaterThan(3);
  });

  it('are seriously ill for a while before they die of an illness, and most of them recover', () => {
    let [ill, died, well, blamed] = [0, 0, 0, 0];
    for (const seed of [1, 2, 3, 4, 5, 6, 7]) {
      const context = land('trial', seed);
      live(context, 12_000, () => undefined);
      const { log } = context.state;
      const causeOf = (index: number, kind: string): boolean =>
        log[index]!.causes.some((cause) => 'event' in cause && log[cause.event]!.kind === kind);
      for (const { id, day, kind, text, causes, people } of log) {
        // Whoever is blamed is the one whom the log had named as the nurse.
        const death = /no longer speaks to .*who had cared for/.test(text) ? causes[0] : undefined;
        if (death && 'event' in death) {
          const nursed = log[death.event]!.causes.flatMap((cause) =>
            'event' in cause && log[cause.event]!.kind === 'illness' ? [log[cause.event]!] : [],
          );
          expect(people[1], text).toBe(nursed[0]!.people[1]);
          blamed += 1;
        }
        if (kind === 'illness') ill += 1;
        if (kind === 'illness-ended') well += 1;
        if (kind !== 'death' || !/after an illness/.test(text)) continue;
        died += 1;
        expect(causeOf(id, 'illness'), text).toBe(true);
        const [began] = causes.flatMap((cause) => ('event' in cause ? [log[cause.event]!] : []));
        expect(day - began!.day).toBeGreaterThanOrEqual(20);
      }
    }
    expect(ill).toBeGreaterThan(20);
    expect(blamed).toBeGreaterThan(0);
    expect(died / (died + well)).toBeGreaterThan(0.2);
    expect(died / (died + well)).toBeLessThan(0.6);
  });

  it('hear that somebody moves to their partner, not only that they worked on the house', () => {
    let couples = 0;
    for (const seed of [0, 1, 2, 3, 4, 5]) {
      const context = land('trial', seed);
      live(context, 460, () => undefined);
      const { log, people } = context.state;
      for (const { id, day, kind, text, people: who, structures } of log) {
        if (
          kind !== 'moved' ||
          who.length !== 1 ||
          !/A bed was free/.test(facts(context.state, id))
        )
          continue;
        const { partner } = people[who[0]!]!;
        const home = partner === null ? null : people[partner]!.homes.filter((h) => h.day < day);
        const since = log.find((one) => one.kind === 'tie' && one.people.includes(who[0]!));
        if (home?.at(-1)?.house !== structures[0] || !since || since.day > day) continue;
        couples += 1;
        expect(facts(context.state, id), text).toMatch(
          /already lives there, and they are a couple/,
        );
      }
    }
    expect(couples).toBeGreaterThan(3);
  });

  it('die in an accident at a place, and a name stands behind each repair', () => {
    let accidents = 0;
    for (const seed of [1, 2, 3, 4]) {
      const context = land('trial', seed);
      live(context, 4000, () => undefined);
      const { log, people } = context.state;
      for (const { id, kind, text, people: who } of log) {
        if (kind === 'repaired' && / has repaired /.test(text))
          expect(text.startsWith(people[who[0]!]!.name)).toBe(true);
        if (kind !== 'death' || !/in an accident/.test(text)) continue;
        accidents += 1;
        expect(facts(context.state, id)).toMatch(/led the work on|had worked on|^\S+s /);
      }
      expect(log.some(({ text }) => / has repaired /.test(text))).toBe(true);
    }
    expect(accidents).toBeGreaterThan(2);
  });
});

describe('whoever leads a site', () => {
  it('stays there to the end, and so gets the first bed of the first house', () => {
    for (const seed of [0, 1, 2, 3]) {
      const context = land('trial', seed);
      while (!context.state.log.some(({ kind }) => kind === 'moved')) stepColony(context);
      const [moved] = context.state.log.filter(({ kind }) => kind === 'moved');
      const house = context.state.structures[moved!.structures[0]!]!;
      expect(house.number).toBe(1);
      expect(moved!.people).toContain(house.lead);
      const theirs = house.spells.filter(({ person }) => person === house.lead);
      // One stretch from the first day to the last.
      expect(theirs).toHaveLength(1);
      expect(house.doneDay - theirs[0]!.until).toBeLessThan(1);
    }
  });
});

describe('the first day', () => {
  it('begins with crates that everybody carries, and then each crew goes to its site', () => {
    const context = land('trial', 0);
    stepColony(context);
    const { ship, projects, log } = context.state;
    const carried = Math.max(...ship!.unloading.map(({ until }) => until));
    expect(carried).toBeGreaterThan(0.5);
    expect(carried).toBeLessThan(4);
    expect(ship!.unloading.length).toBeGreaterThan(60);
    const begun = projects.flatMap(({ begunDay }) => (begunDay === null ? [] : [begunDay]));
    expect(begun.length).toBeGreaterThan(1);
    for (const day of begun) expect(day).toBeCloseTo(carried, 1);
    const when = (text: RegExp): number | undefined =>
      log.find((one) => text.test(one.text))?.trueDay;
    expect(when(/^The first crates/)).toBe(0);
    expect(when(/^The first crew/)).toBeCloseTo(carried, 1);
  });
});
