import { describe, expect, it } from 'vitest';
import { inBedOn, SICK_HEALTH, tradeOn } from '../../src/core/colony/colony.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { crewOn } from '../../src/core/colony/sites.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { quarrelOf, tiesOf } from '../../src/core/colony/ties.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { sittersOn } from '../../src/view/bench.ts';
import {
  ABOARD,
  ErrandRecord,
  RARE,
  WORKPLACES,
  type Errand,
  type Goal,
} from '../../src/view/errands.ts';
import { GROWN } from '../../src/view/stance.ts';
import { FOUNDING_REHEARSAL, SharedLife, withWorkUnderWay } from '../../src/core/shared.ts';
import { shipAwayOn, touchdownsOf } from '../../src/view/pad.ts';
import { inGroups } from '../../src/view/together.ts';
import { statusAt } from '../../src/view/windows.ts';

const YEAR = 365;
/** Morning, noon, afternoon, evening, late evening, and a place without days. */
const HOURS = [0.33, 0.5, 0.6, 0.78, 0.86, null];

const mars = runColony(createExperiment(PRESETS[0]!, 2, {}, 45)).state;
const record = new ErrandRecord(mars, stonesOf(mars));
const days = Array.from({ length: 44 }, (_, i) => Math.round((i + 0.7) * YEAR));

/** All errands of many days, with the day. */
const all: { day: number; clock: number | null; errand: Errand }[] = days.flatMap((day) =>
  HOURS.flatMap((clock) => record.on(day, clock).errands.map((errand) => ({ day, clock, errand }))),
);

const person = (id: number): ColonyState['people'][number] => mars.people[id]!;
const age = (id: number, day: number): number => (day - person(id).bornDay) / YEAR;
const homeOf = (id: number, day: number): number | null =>
  person(id).homes.findLast((home) => home.day <= day)?.house ?? null;
const isHere = (id: number, day: number): boolean => {
  const { arrivedDay, bornDay, end } = person(id);
  return arrivedDay <= day && bornDay <= day && (!end || end.day > day);
};

describe('errands', () => {
  it('belong to people who live here, share a house, and have only one', () => {
    for (const day of days)
      for (const clock of HOURS) {
        const { errands, idle } = record.on(day, clock);
        const busy = errands.flatMap(({ people }) => people);
        const free = [...idle.values()].flat().map((one) => one.person);
        expect(new Set([...busy, ...free]).size).toBe(busy.length + free.length);
        for (const { people, home } of errands)
          for (const id of people) {
            expect(isHere(id, day)).toBe(true);
            expect(homeOf(id, day)).toBe(home);
            expect(age(id, day)).toBeGreaterThanOrEqual(6);
          }
      }
  });

  it('have a reason that the record holds', () => {
    const seen = new Set<string>();
    for (const { day, errand } of all) {
      const { kind, people, to, about } = errand;
      const [first] = people as [number];
      const who = person(first);
      seen.add(kind);
      const goal = 'structure' in to ? mars.structures[to.structure]! : null;
      if (kind === 'new stone' || kind === 'old stone') {
        const dead = person(about!);
        expect(dead.end!.kind).toBe('died');
        expect(dead.end!.day).toBeLessThan(day);
        const close = tiesOf(mars, about!, dead.end!.day - 1).filter(({ speaking }) => speaking);
        expect(close.map((tie) => tie.person)).toEqual(expect.arrayContaining([...people]));
        if (kind === 'old stone') {
          expect(people).toHaveLength(1);
          expect(close.find((tie) => isHere(tie.person, day))!.person).toBe(first);
        }
      } else if (kind === 'from the ship') expect(day - who.arrivedDay).toBeLessThan(20);
      else if (kind === 'to the ship') expect(who.end!.day - day).toBeLessThan(20);
      else if (kind === 'repair') {
        expect(tradeOn(who, day)).toBe('engineer');
        expect(statusAt(goal!, day)).toBe('broken');
        expect(goal!.timeline.findLast((one) => one.day <= day)!.workFrom).toBeLessThanOrEqual(day);
      } else if (kind === 'newborn') {
        expect(tradeOn(who, day)).toBe('medic');
        expect(day - person(about!).bornDay).toBeLessThan(20);
        expect(homeOf(about!, day)).toBe(goal!.id);
      } else if (kind === 'school') {
        expect(goal!.kind).toBe('school');
        const pupils = people.filter((id) => age(id, day) < GROWN);
        expect(pupils.length).toBeGreaterThan(0);
        if (age(first, day) >= GROWN) expect(pupils.some((id) => age(id, day) < 9)).toBe(true);
      } else if (kind === 'visit') {
        const tie = tiesOf(mars, first, day).find((one) => one.person === about);
        expect(tie?.speaking).toBe(true);
        expect(homeOf(about!, day)).toBe(goal!.id);
      } else if (kind === 'square')
        expect(
          who.partners.some(
            ({ id, from, until }) =>
              id === people[1] && from <= day && (until === null || until > day),
          ),
        ).toBe(true);
      else if (kind === 'together') {
        const { circle } = to as Extract<Goal, { circle: unknown }>;
        expect(record.on(day, null).circles!.map(({ key }) => key)).toContain(circle.key);
        for (const id of people) expect(circle.members).toContain(id);
      } else if (kind === 'play') {
        expect(age(first, day)).toBeGreaterThanOrEqual(6);
        expect(age(first, day)).toBeLessThan(14);
        const { play } = to as Extract<Goal, { play: unknown }>;
        expect(play.members).toContain(first);
      } else {
        expect(kind).toBe('work');
        expect(statusAt(goal!, day)).toBe('working');
        // Somebody who learned another trade later still goes to the old place on that day.
        expect(WORKPLACES[tradeOn(who, day)!]).toContain(goal!.kind);
      }
    }
    expect([...seen]).toEqual(expect.arrayContaining(['new stone', 'repair', 'school', 'work']));
  });

  it('lead people onto the ship that takes them home, while it stands on its pad', () => {
    const touchdowns = touchdownsOf(mars);
    const leaving = new Set(
      mars.people.flatMap(({ end }) => (end?.kind === 'left' ? [end.day] : [])),
    );
    expect(leaving.size).toBeGreaterThan(2);
    for (const day of leaving) {
      let boarding = 0;
      for (let before = 1; before <= 30; before += 1) {
        const { errands } = record.on(day - before, 0.5);
        if (!errands.some(({ kind }) => kind === 'to the ship')) continue;
        boarding += 1;
        expect(shipAwayOn(touchdowns, day - before), `${before} days before`).toBe(0);
      }
      expect(boarding).toBeGreaterThan(0);
    }
  });

  it('are the same whichever day was asked before', () => {
    const [early, late] = [days[12]!, days[30]!];
    const first = record.on(early, 0.78);
    record.on(late, 0.33);
    expect(record.on(early, 0.78)).toEqual(first);
  });

  it('that can wait do so in bad weather, and nobody goes who is needed at home', () => {
    const day = days[30]!;
    const usual = record.on(day, 0.33).errands;
    expect(usual.some(({ kind }) => !RARE.has(kind))).toBe(true);
    expect(record.on(day, 0.33, 0).errands.every(({ kind }) => RARE.has(kind))).toBe(true);
    const home = new Set(usual[0]!.people);
    const others = record.on(day, 0.33, 1, home).errands.flatMap(({ people }) => people);
    expect(others.some((id) => home.has(id))).toBe(false);
  });
});

/** The same run, in which some people have not spoken with each other since the first day. */
function withQuarrels(state: ColonyState, pairs: readonly (readonly [number, number])[]) {
  const people = [...state.people];
  const quarrels = [...state.ties.quarrels];
  for (const [a, b] of pairs) {
    for (const id of [a, b])
      people[id] = { ...people[id]!, quarrels: [...people[id]!.quarrels, quarrels.length] };
    quarrels.push({ a, b, since: 0, until: null, event: 0, over: 0 });
  }
  return { ...state, people, ties: { ...state.ties, quarrels } };
}

describe('two who do not speak', () => {
  const pairsOf = ({ people }: Errand): [number, number][] =>
    people.flatMap((a, i) => people.slice(i + 1).map((b): [number, number] => [a, b]));
  const areApart = (state: ColonyState, day: number, { people }: Errand): boolean =>
    pairsOf({ people } as Errand).every(([a, b]) => quarrelOf(state, a, b, day) === null);

  it('are in no group of a finished run', () => {
    expect(all.filter(({ errand }) => errand.people.length > 1).length).toBeGreaterThan(100);
    for (const { day, errand } of all) expect(areApart(mars, day, errand)).toBe(true);
  });

  it('go apart where they would have gone together, whatever it is for', () => {
    const kinds = new Set<string>();
    for (const { day, clock, errand } of all) {
      if (errand.people.length < 2 || kinds.has(errand.kind)) continue;
      kinds.add(errand.kind);
      const [pair] = pairsOf(errand) as [[number, number]];
      const state = withQuarrels(mars, [pair]);
      const { errands, idle } = new ErrandRecord(state, stonesOf(state)).on(day, clock);
      for (const one of errands) expect(areApart(state, day, one), errand.kind).toBe(true);
      // The first of them still has a reason, or is at home and knows whom to keep away from.
      const free = [...idle.values()].flat().filter(({ person }) => pair.includes(person));
      for (const { person: id, apart } of free)
        expect(apart).toContain(pair.find((other) => other !== id));
      const out = errands.flatMap(({ people }) => people).filter((id) => pair.includes(id));
      expect(out.length + free.length).toBe(2);
    }
    expect([...kinds]).toEqual(
      expect.arrayContaining(['new stone', 'from the ship', 'school', 'square', 'visit', 'work']),
    );
  });

  it('do not sit on one bench', () => {
    const days = Array.from({ length: 40 }, (_, i) => (i + 5) * YEAR);
    const day = days.find((one) => sittersOn(mars, one).length === 2)!;
    const [one, other] = sittersOn(mars, day).map((sitter) => sitter.person) as [number, number];
    const seated = sittersOn(withQuarrels(mars, [[one, other]]), day).map(({ person: id }) => id);
    expect(seated.includes(one) && seated.includes(other)).toBe(false);
  });

  it('are the only ones who go with another group', () => {
    const speak = (a: number, b: number): boolean => Math.abs(a - b) !== 1;
    expect(inGroups([1, 2, 3, 4, 5], 3, () => true)).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
    expect(inGroups([1, 2, 3, 4, 5], 3, speak)).toEqual([
      [1, 3, 5],
      [2, 4],
    ]);
  });
});

describe('the sick', () => {
  const last = mars.clock.day;
  const outOn = (state: ColonyState, day: number): Set<number> => {
    const asked = new ErrandRecord(state, stonesOf(state));
    return new Set(
      HOURS.flatMap((clock) => {
        const { errands, idle } = asked.on(day, clock);
        const free = [...idle.values()].flat().map((one) => one.person);
        return [...errands.flatMap(({ people }) => people), ...free];
      }),
    );
  };

  it('stay in on the last computed day, and the record says nothing about earlier ones', () => {
    const sick = mars.people.filter(({ end, health }) => !end && health < SICK_HEALTH);
    expect(sick.length).toBeGreaterThan(3);
    expect([...inBedOn(mars, last)]).toEqual(sick.map(({ id }) => id));
    const [now, before] = [outOn(mars, last), outOn(mars, last - 1)];
    expect(sick.filter(({ id }) => now.has(id))).toEqual([]);
    expect(sick.filter(({ id }) => before.has(id)).length).toBeGreaterThan(3);
    expect(now.size).toBeGreaterThan(100);
  });

  it('are in bed from the day of the event until they are well', () => {
    const event = mars.log.findIndex(({ day }) => day > last - 40);
    const from = mars.log[event]!.day;
    const [well] = [...outOn(mars, from - 1)].filter((id) => outOn(mars, last).has(id));
    const ship = { sick: [{ person: well!, event, until: last + 30 }] } as ColonyState['ship'];
    const state = { ...mars, ship };
    expect(inBedOn(state, from - 1).has(well!)).toBe(false);
    for (const day of [from, last, last + 29]) expect(inBedOn(state, day).has(well!)).toBe(true);
    expect(inBedOn(state, last + 30).has(well!)).toBe(false);
  });
});

describe('errands in a town that people found', () => {
  const life = new SharedLife(FOUNDING_REHEARSAL);
  const townOn = (day: number): { state: ColonyState; on: ErrandRecord['on'] } => {
    const state = structuredClone(withWorkUnderWay(life.on(day)));
    const errandsOf = new ErrandRecord(state, stonesOf(state));
    return { state, on: errandsOf.on.bind(errandsOf) };
  };
  const placeOf = (goal: Goal | undefined): string | undefined =>
    goal && 'place' in goal ? goal.place : undefined;
  const outOn = (day: number, clock: number, kind: Errand['kind']): Errand[] =>
    townOn(day)
      .on(day, clock)
      .errands.filter((errand) => errand.kind === kind);

  it('empty the hold and measure the first plots on the day of the landing', () => {
    const { state } = townOn(0);
    const carry = outOn(0, 0.5, 'carry');
    expect(carry.length).toBeGreaterThanOrEqual(3);
    for (const { home, from, to } of carry) {
      expect(home).toBe(ABOARD);
      expect(placeOf(from)).toBe('hold');
      expect(['yard', 'shelves']).toContain(placeOf(to));
    }
    const measured = outOn(0, 0.5, 'build').map(({ to }) => (to as { site: number }).site);
    expect(measured.length).toBeGreaterThan(0);
    for (const plot of measured)
      expect(state.projects.find((one) => one.plot === plot)!.begunDay ?? Infinity).toBeGreaterThan(
        0,
      );
  });

  it('take those to a site who have a turn there', () => {
    const { state, on } = townOn(40);
    const sites = on(40, 0.5).errands.filter(({ to }) => 'site' in to);
    expect(sites.map(({ kind }) => kind)).toEqual(expect.arrayContaining(['build', 'carry']));
    for (const { people, to } of sites) {
      const site = state.projects.find((one) => one.plot === (to as { site: number }).site)!;
      for (const person of people) expect(crewOn(site, 40)).toContain(person);
    }
  });

  it('keep everybody in who is seriously ill, on whatever they had a turn', () => {
    const { state } = townOn(40);
    const busy = outOn(40, 0.5, 'build').flatMap(({ people }) => people);
    expect(busy.length).toBeGreaterThan(1);
    const [ill] = busy as [number];
    state.ship!.sick.push({ person: ill, event: 0, until: 60 });
    const errandsOf = new ErrandRecord(state, stonesOf(state));
    for (const clock of HOURS) {
      const { errands, idle } = errandsOf.on(40, clock);
      expect(errands.flatMap(({ people }) => people)).not.toContain(ill);
      expect([...idle.values()].flat().map(({ person: id }) => id)).not.toContain(ill);
    }
    for (let day = 0; day < 60; day += 5)
      expect(sittersOn(state, day).map(({ person: id }) => id)).not.toContain(ill);
  });

  it('leave one or two awake by night, and nobody at the hold once it is empty', () => {
    for (const day of [0, 40]) {
      expect(outOn(day, 0.86, 'carry').length).toBeLessThanOrEqual(2);
      expect(outOn(day, 0.05, 'carry')).toEqual([]);
      // Two work through the night at the first house, for which people wait in the ship.
      expect(outOn(day, 0.05, 'build').length).toBeLessThanOrEqual(2);
    }
    for (const { from } of outOn(1_500, 0.5, 'carry')) expect(placeOf(from)).not.toBe('hold');
  });
});
