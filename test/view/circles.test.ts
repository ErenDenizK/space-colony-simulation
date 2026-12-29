/** Who meets whom, where they stand, and that all of them come and go home again. */

import { describe, expect, it } from 'vitest';
import { answerTo } from '../../src/app/answers.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { quarrelOf } from '../../src/core/colony/ties.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import {
  circlesOf,
  enoughOf,
  GAP_DAYS,
  isEveningOf,
  meetingAt,
  stillIn,
  type Circle,
} from '../../src/view/circles.ts';
import { ErrandRecord, type Errand } from '../../src/view/errands.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { Places } from '../../src/view/places.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import { bondsOn, GROWN } from '../../src/view/stance.ts';
import { MOST_WALKERS, Traffic, type Outsider } from '../../src/view/traffic.ts';
import { statusAt, windowLights } from '../../src/view/windows.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';
import { SignRecord } from '../../src/view/signs.ts';

const YEAR = 365;
const flat = (): number => 0;
const level = (): { y: number; steep: boolean } => ({ y: 0, steep: false });

const land = runColony(createExperiment(PRESETS[0]!, 2, {}, 45)).state;
const stones = stonesOf(land);
const landPlan = planSettlement(land.structures, level, 'lanes', 0, 'mars', {
  ...{ glow: null, giant: null, scale: 1 },
  stones: stones.map(({ day }) => ({ day, size: 1 })),
});
const sea = runColony(createExperiment(findPreset('undine'), 1, {}, 60)).state;
const seaPlan = planSettlement(sea.structures, level, 'sea', 0.7, 'undine');
const towns = [
  { name: 'on land', state: land, plan: landPlan, places: new Places(landPlan, stones, flat) },
  { name: 'at sea', state: sea, plan: seaPlan, places: new Places(seaPlan, [], flat) },
] as const;
type Town = (typeof towns)[number];
const daysOf = ({ state }: Town): number[] =>
  Array.from(
    { length: Math.floor(state.clock.day / YEAR / 3) },
    (_, i) => (3 * i + 1.3) * YEAR,
  ).map(Math.round);

const metersFrom = (a: { x: number; z: number }, b: { x: number; z: number }): number =>
  Math.hypot(a.x - b.x, a.z - b.z);

describe.each(towns)('circles $name', (town) => {
  const { state } = town;
  const circlesOn = circlesOf(state);
  const on = (day: number): readonly Circle[] => circlesOn(day, 0.77);

  it('are three to five people who are grown up, speak, and mostly know each other', () => {
    let count = 0;
    for (const day of daysOf(town)) {
      const circles = on(day);
      count += circles.length;
      const all = circles.flatMap(({ members }) => members);
      expect(new Set(all).size).toBe(all.length);
      expect(new Set(circles.map(({ key }) => key)).size).toBe(circles.length);
      const bondOf = bondsOn(state, day);
      for (const { members, missing = [], host } of circles) {
        expect(members.length).toBeGreaterThanOrEqual(3);
        expect(members.length).toBeLessThanOrEqual(5);
        expect(members).toContain(host);
        for (const id of members) {
          const { bornDay, arrivedDay, end } = state.people[id]!;
          expect(day - bornDay).toBeGreaterThanOrEqual(GROWN * YEAR);
          expect(arrivedDay).toBeLessThanOrEqual(day);
          // Whoever is gone leaves a gap for a while. See `empty-place.test.ts`.
          const isGone = !!end && end.day <= day;
          expect(isGone).toBe(missing.includes(id));
          if (isGone) expect(day - end.day).toBeLessThan(GAP_DAYS);
          const others = members.filter((other) => other !== id);
          for (const other of others) expect(quarrelOf(state, id, other, day)).toBeFalsy();
          const known = others.filter(
            (other) => !['stranger', 'silent'].includes(bondOf(id, other).kind),
          );
          expect(known.length * 2).toBeGreaterThanOrEqual(others.length);
        }
      }
    }
    expect(count).toBeGreaterThan(10);
  });

  it('are the same whenever somebody asks, and nearly the same a year later', () => {
    let [stays, all] = [0, 0];
    for (const day of daysOf(town).toReversed()) {
      const circles = on(day);
      expect(circlesOf(state)(day, 0.77)).toEqual(circles);
      const later = on(day + YEAR);
      for (const { key, members, at, hours, host } of circles) {
        all += 1;
        const same = later.find((other) => other.key === key);
        if (!same) continue;
        // Whoever is new changes neither where nor when the others meet.
        expect([same.at, same.hours, same.host]).toEqual([at, hours, host]);
        if (members.filter((id) => !same.members.includes(id)).length <= 1) stays += 1;
      }
    }
    expect(stays / all).toBeGreaterThan(0.6);
  });

  it('go on without somebody who dies, and part two who quarrel', () => {
    const day = daysOf(town).at(-2)!;
    // Three are left of a circle of four, and they still meet.
    const large = on(day).find(({ members: { length } }) => length > 3)!;
    const { key, members } = large;
    const founders = key.split(' ').map(Number);
    const other = members.find((id) => !founders.includes(id))!;
    const dead = structuredClone(state);
    dead.people[other]!.end = { ...dead.people[other]!.end!, day };
    const after = circlesOf(dead)(day, 0.77);
    const left = after.find((one) => one.key === key)!;
    expect([left.at, left.hours, left.host]).toEqual([large.at, large.hours, large.host]);
    expect(stillIn(left).filter((id) => members.includes(id)).length).toBeGreaterThanOrEqual(3);
    expect(after.flatMap(stillIn)).not.toContain(other);
    // Later, nobody leaves a place free any more.
    const later = circlesOf(dead)(day + GAP_DAYS + 1, 0.77);
    expect(later.flatMap((one) => one.members)).not.toContain(other);

    const angry = structuredClone(state);
    const [a, b] = [founders[0]!, other];
    const number = angry.ties.quarrels.length;
    angry.ties.quarrels.push({ a, b, since: day - 1, until: null, event: 0, over: 0 });
    for (const id of [a, b]) angry.people[id]!.quarrels.push(number);
    for (const one of circlesOf(angry)(day, 0.77))
      expect(one.members.includes(a) && one.members.includes(b)).toBe(false);
  });

  it('stand on ground that nobody else needs, five meters from the next circle', () => {
    const { plan, places } = town;
    let found = 0;
    let asked = 0;
    for (const day of daysOf(town)) {
      const circles = on(day);
      const { homes } = new ErrandRecord(state, []).on(day, 0.77);
      places.gather(circles, homes, bondsOn(state, day));
      const groups = circles.flatMap((circle) => {
        asked += 1;
        const place = places.of({ circle }, circle.members[0]!);
        return place ? [circle.members.map((id) => place.seats!.get(id)!)] : [];
      });
      found += groups.length;
      groups.forEach((group, i) => {
        for (const other of groups.slice(i + 1))
          for (const one of group)
            for (const two of other) expect(metersFrom(one, two)).toBeGreaterThanOrEqual(5);
        const middle = {
          x: group.reduce((sum, { x }) => sum + x, 0) / group.length,
          z: group.reduce((sum, { z }) => sum + z, 0) / group.length,
        };
        for (const at of group) {
          // Everybody looks into the circle.
          const toward = Math.atan2(middle.x - at.x, middle.z - at.z);
          expect(Math.cos(at.heading - toward)).toBeGreaterThan(0.7);
          for (const { points } of plan.paths)
            for (let k = 0; k + 3 < points.length; k += 2) {
              const [ax, az, bx, bz] = points.slice(k, k + 4) as unknown as number[];
              const [dx, dz] = [bx! - ax!, bz! - az!];
              const along = ((at.x - ax!) * dx + (at.z - az!) * dz) / (dx * dx + dz * dz || 1);
              const by = Math.min(1, Math.max(0, along));
              const on = { x: ax! + dx * by, z: az! + dz * by };
              expect(metersFrom(at, on)).toBeGreaterThan(1.2);
            }
          for (const { kind, variant, x, z, heading, scale } of plan.placements) {
            if (!['house', 'workshop', 'school', 'greenhouse', 'mast', 'stone'].includes(kind))
              continue;
            const { width, depth } = objectModel(kind, variant);
            const [dx, dz] = [at.x - x, at.z - z];
            const right = Math.cos(heading) * dx - Math.sin(heading) * dz;
            const ahead = Math.sin(heading) * dx + Math.cos(heading) * dz;
            const isIn =
              Math.abs(right) < (width / 2) * scale + 0.5 &&
              Math.abs(ahead) < (depth / 2) * scale + 0.5;
            expect(isIn).toBe(false);
          }
        }
      });
    }
    expect(found / asked).toBeGreaterThan(0.9);
  });
});

describe('an evening', () => {
  const record = new ErrandRecord(land, stones);
  const together = (day: number, clock: number | null): Errand[] =>
    record.on(day, clock).errands.filter(({ kind }) => kind === 'together');
  const [town] = towns;

  it('brings enough of a circle from their homes, and nobody by day', () => {
    let count = 0;
    for (const day of daysOf(town)) {
      expect(together(day, 0.5)).toEqual([]);
      expect(together(day, 0.2)).toEqual([]);
      const byCircle = new Map<Circle, number[]>();
      for (const { people, home, to } of together(day, 0.77)) {
        const { circle } = to as { circle: Circle };
        expect(people.length).toBeLessThanOrEqual(3);
        for (const id of people) {
          expect(circle.members).toContain(id);
          expect(record.on(day, 0.77).homes.get(id)).toBe(home);
        }
        byCircle.set(circle, [...(byCircle.get(circle) ?? []), ...people]);
      }
      for (const [circle, people] of byCircle)
        expect(people.length).toBeGreaterThanOrEqual(enoughOf(circle));
      count += byCircle.size;
    }
    expect(count).toBeGreaterThan(daysOf(town).length);
  });

  it('begins and ends with the hours of a circle', () => {
    const circle = { hours: { from: 0.67, to: 0.88 } };
    expect([0.6, 0.68, 0.77, 0.87, 0.9].map((clock) => isEveningOf(circle, clock))).toEqual([
      ...[false, true, true, true, false],
    ]);
  });

  it('names only those who come, and nobody who is needed elsewhere', () => {
    const firstName = (id: number): string => land.people[id]!.name.split(' ')[0]!;
    let missing = 0;
    for (let day = 700; day < land.clock.day; day += 97) {
      const { errands } = record.on(day, 0.77);
      const elsewhere = new Set(
        errands.filter(({ kind }) => kind !== 'together').flatMap(({ people }) => people),
      );
      for (const errand of errands) {
        if (!('circle' in errand.to)) continue;
        const { circle } = errand.to;
        const together = errands.filter(({ to }) => 'circle' in to && to.circle === circle);
        const all = together.flatMap(({ people }) => people);
        expect([...errand.comers!].sort()).toEqual([...all].sort());
        const absent = stillIn(circle).filter((id) => !all.includes(id));
        for (const id of absent) expect(elsewhere.has(id)).toBe(true);
        missing += absent.length;
        const [person] = errand.people as [number];
        for (const homeward of [false, true]) {
          const { text } = answerTo(land, { kind: 'walker', person, errand, homeward }, day)!;
          // Two people may have the same first name.
          for (const id of absent)
            if (!all.some((other) => firstName(other) === firstName(id)))
              expect(text).not.toContain(firstName(id));
          for (const id of all) expect(text).toContain(firstName(id));
        }
      }
    }
    expect(missing).toBeGreaterThan(10);
  });

  it('leaves everybody their usual errands whose circle is not seen', () => {
    const none = new ErrandRecord(land, stones, () => []);
    let [others, some] = [0, 0];
    for (const day of daysOf(town)) {
      const seen = record.on(day, 0.77, 1, new Set(), (coming) => {
        others += coming.length - 1;
        return new Set(coming.slice(0, 1).map(({ circle }) => circle));
      });
      some += seen.errands.filter(({ kind }) => kind === 'together').length;
      const left = record.on(day, 0.77, 1, new Set(), () => new Set());
      const usual = none.on(day, 0.77);
      expect(left.errands).toEqual(usual.errands);
      expect(left.idle).toEqual(usual.idle);
    }
    expect(others).toBeGreaterThan(10);
    expect(some).toBeGreaterThan(10);
  });
});

describe.each([
  { world: 'trappist-1e', seed: 1 },
  { world: 'trappist-1e', seed: 3 },
  { world: 'starless', seed: 5 },
])('where no star tells the hour, on $world $seed', ({ world, seed }) => {
  const { state } = runColony(createExperiment(findPreset(world), seed, {}, 60));
  const record = new ErrandRecord(state, stonesOf(state));
  const circlesOn = circlesOf(state);
  const HOURS = 24;

  it('is somebody together at nearly any time, and nobody without end', () => {
    let [asked, empty, longest] = [0, 0, 0];
    for (let start = 1200; start + 4 < state.clock.day; start += 501) {
      const since = new Map<number, number>();
      for (let hour = 0; hour < 4 * HOURS; hour += 1) {
        const day = start + hour / HOURS;
        const out = new Set(
          record
            .on(day, null)
            .errands.filter(({ kind }) => kind === 'together')
            .flatMap(({ people }) => people),
        );
        for (const id of since.keys()) if (!out.has(id)) since.delete(id);
        for (const id of out) {
          if (!since.has(id)) since.set(id, day);
          longest = Math.max(longest, day - since.get(id)!);
        }
        if (circlesOn(day, null).length < 3) continue;
        asked += 1;
        if (out.size === 0) empty += 1;
      }
    }
    expect(asked).toBeGreaterThan(500);
    expect(longest).toBeGreaterThan(0.3);
    expect(longest).toBeLessThan(0.95);
    expect(empty / asked).toBeLessThan(0.02);
  });

  it('do circles take turns, and stay until the next ones have come', () => {
    const turns = [0, 1, 2].map((turn) => ({ turn }) as Circle);
    const at = (day: number, able = turns): number[] =>
      meetingAt(turns, day, null, (one) => able.includes(one)).map(({ turn }) => turn);
    expect([5.2, 5.4, 5.6, 5.7, 5.9, 6.05].map((day) => at(day))).toEqual([
      ...[[0], [0, 1], [1], [1, 2], [2], [0, 2]],
    ]);
    // Somebody whom nobody follows stays for one more turn, and then goes home.
    const [first] = turns as [Circle];
    expect([5.2, 5.5, 5.7, 5.9, 6.05].map((day) => at(day, [first]))).toEqual([
      ...[[0], [0], [0], [], [0]],
    ]);
  });
});

/** A circle that nobody has read from friendships, of some people who are here on a day. */
function invented(day: number, count: number, at: Circle['at'], outOf?: number): Circle {
  // Nobody whom a stone or a broken machine calls away on this day.
  const { homes, errands } = new ErrandRecord(land, stones, () => []).on(day, 0.77);
  const busy = new Set(errands.flatMap(({ people }) => people));
  const members = [...homes]
    .filter(([id, home]) => home >= 0 && home !== outOf && !busy.has(id))
    .filter(([id]) => day - land.people[id]!.bornDay > 17 * YEAR)
    .slice(0, count)
    .map(([id]) => id);
  expect(members).toHaveLength(count);
  const hours = { from: 0.67, to: 0.88 };
  return { key: `invented ${count}`, members, host: members[0]!, at, hours, turn: 0 };
}

/** Plays what the record says about invented circles. `at` plans anew, and then looks. */
function evening(circles: readonly Circle[], day: number, crowd: readonly Errand[] = []) {
  const { places, plan } = towns[0];
  const record = new ErrandRecord(land, stones, () => circles);
  const traffic = new Traffic(plan, places, flat, () => 1.2);
  const planAt = (clock: number | null, seconds: number, anew = false): void => {
    const outings = record.on(day, clock);
    const errands = outings.errands.filter(({ kind }) => kind === 'together');
    const near = { x: 0, z: 0 };
    traffic.plan(
      {
        outings: { ...outings, errands: [...crowd, ...errands] },
        ...{ seconds, anew, fast: false, near, bondOf: bondsOn(land, day) },
        stands: (row) => {
          const { structure } = plan.placements[row]!;
          return structure === null || statusAt(land.structures[structure]!, day) === 'working';
        },
      },
      () => ({ ageYears: 30, height: 1, shade: 0.5 }),
    );
  };
  const look = (seconds: number): Outsider[] =>
    traffic.at(seconds).filter(({ kind }) => kind === 'walker');
  return { planAt, look, traffic, homes: record.on(day, 0.77).homes };
}

describe('a circle of any size', () => {
  const day = 9000;

  it.each([1, 2, 3, 5, 7, 10])('of %i comes on foot, stays, and goes home', (count) => {
    const { planAt, look, traffic, homes } = evening([invented(day, count, 'square')], day);
    planAt(0.7, 0);
    let last = new Map<number, Outsider>();
    let fastest = 0;
    const play = (from: number, to: number, each?: (out: Outsider[]) => void): void => {
      for (let seconds = from; seconds < to; seconds += 0.1) {
        // The page plans anew every few seconds, and nothing may come of that.
        if (Math.round(seconds * 10) % 100 === 0) planAt(seconds < 900 ? 0.77 : 0.93, seconds);
        const out = look(seconds);
        for (const one of out) {
          const before = last.get(one.figure);
          if (before) fastest = Math.max(fastest, metersFrom(one, before) / 0.1);
        }
        last = new Map(out.map((one) => [one.figure, one]));
        each?.(out);
      }
    };
    play(0.1, 600);
    // All of them are there now, and stay.
    play(600, 899, (out) => {
      expect(out).toHaveLength(count);
      for (const { there } of out) expect(there).toContain('circle');
    });
    expect([...traffic.whereabouts(899).away]).toHaveLength(count);
    if (count > 2) {
      const all = [...last.values()];
      for (const one of all) {
        const others = all.filter((other) => other !== one);
        const nearest = Math.min(...others.map((other) => metersFrom(one, other)));
        expect(nearest).toBeGreaterThan(0.6);
        expect(nearest).toBeLessThan(1.5);
      }
    }
    // Then each goes in at their own door, and nobody comes back.
    const lastSeen = new Map<number, Outsider>();
    play(900, 1700, (out) => {
      for (const one of out) lastSeen.set(one.person, one);
    });
    expect(last.size).toBe(0);
    expect(lastSeen.size).toBe(count);
    for (const [person, at] of lastSeen) {
      const { placements } = towns[0].plan;
      const house = placements.find(({ structure }) => structure === homes.get(person))!;
      expect(metersFrom(at, house)).toBeLessThan(9);
    }
    expect(traffic.whereabouts(1700).away.size).toBe(0);
    expect(fastest).toBeLessThan(4);
  });

  it.each([1, 4, 10])('of %i meets at a table behind a door, and lights a lamp there', (count) => {
    const table = land.structures.find(
      ({ kind, id }) => kind === 'house' && statusAt(land.structures[id]!, day) === 'working',
    )!.id;
    const circle = invented(day, count, { inside: table }, table);
    const { planAt, look, traffic } = evening([circle], day);
    planAt(0.77, 0);
    let seen = 0;
    for (let seconds = 0.1; seconds < 700; seconds += 0.1)
      seen = Math.max(seen, look(seconds).length);
    expect(seen).toBeGreaterThan(0);
    expect(look(700)).toEqual([]);
    const { guests, away } = traffic.whereabouts(700);
    expect([...(guests.get(table) ?? [])].sort()).toEqual([...circle.members].sort());
    expect(away.size).toBe(count);
    const { placements } = towns[0].plan;
    const lamps = (at: typeof guests): number => {
      const row = placements.findIndex(({ structure }) => structure === table);
      const lights = windowLights({
        ...{ placements, structures: land.structures, stays: [], populated: true, day },
        ...{ signs: new SignRecord(land, placements), clock: 0.77, guests: at },
      });
      return lights.slice(row * MAX_LAMPS, (row + 1) * MAX_LAMPS).filter((light) => light > 0)
        .length;
    };
    expect(lamps(new Map())).toBe(0);
    expect(lamps(guests)).toBe(Math.min(count, 5));
    // Once the evening is over, they come out at that door again and go home.
    let out = 0;
    for (let seconds = 700; seconds < 1500; seconds += 0.1) {
      if (Math.round(seconds * 10) % 100 === 0) planAt(0.93, seconds);
      out = Math.max(out, look(seconds).length);
    }
    expect(out).toBeGreaterThan(0);
    expect(look(1500)).toEqual([]);
    expect(traffic.whereabouts(1500).away.size).toBe(0);
  });

  it('closes up without anybody walking away when one more joins it', () => {
    const large = invented(day, 4, 'square');
    const small = { ...large, members: large.members.slice(0, 3) };
    const circles: Circle[] = [small];
    const { planAt, look } = evening(circles, day);
    planAt(0.77, 0, true);
    const stood = new Map(look(1).map((one) => [one.person, one]));
    expect(stood.size).toBe(3);
    circles[0] = large;
    planAt(0.77, 2);
    let last = stood;
    for (let seconds = 2; seconds < 400; seconds += 0.1) {
      const now = new Map(look(seconds).map((one) => [one.person, one]));
      for (const [person, before] of stood) {
        expect(metersFrom(now.get(person)!, before)).toBeLessThan(2.5);
        expect(metersFrom(now.get(person)!, last.get(person)!)).toBeLessThan(0.3);
      }
      last = now;
    }
    expect(last.size).toBe(4);
    for (const { there } of last.values()) expect(there).toContain('circle');
  });

  it('is there at once in a new picture, as a whole', () => {
    const circle = invented(day, 6, 'door');
    const { planAt, look } = evening([circle], day);
    planAt(0.77, 100, true);
    const out = look(100);
    expect(out.map(({ person }) => person).sort()).toEqual([...circle.members].sort());
    for (const { there } of out) expect(there).toContain('circle');
  });

  it('comes as a whole or not at all where the town is full', () => {
    const days = [8000, 10_000, 12_000, 14_000, 16_000];
    let shown = 0;
    for (const one of days) {
      const { planAt, look } = evening(circlesOf(land)(one, 0.77), one);
      planAt(0.77, 100, true);
      const byCircle = new Map<Circle, number>();
      for (const { errand } of look(100)) {
        const { circle } = errand!.to as { circle: Circle };
        byCircle.set(circle, (byCircle.get(circle) ?? 0) + 1);
      }
      for (const [circle, count] of byCircle)
        expect(count).toBeGreaterThanOrEqual(circle.missing ? enoughOf(circle) : 3);
      shown += byCircle.size;
    }
    expect(shown).toBeGreaterThan(days.length);

    const day = 12_000;
    const all = circlesOf(land)(day, 0.77);
    const { homes } = evening(all, day);
    // Now others who come first leave room for two people only, so no circle comes.
    const members = new Set(all.flatMap((circle) => circle.members));
    const crowd = [...homes]
      .filter(([id, home]) => home >= 0 && !members.has(id))
      .slice(0, MOST_WALKERS - 2)
      .map(([id, home]): Errand => {
        const to = { place: 'square' } as const;
        return { kind: 'newborn', people: [id], home, to };
      });
    expect(crowd).toHaveLength(MOST_WALKERS - 2);
    const full = evening(all, day, crowd);
    full.planAt(0.77, 100, true);
    expect(full.look(100).filter(({ errand }) => errand?.kind === 'together')).toEqual([]);
  });

  it('gets room in a full town, where those at work go home for it', () => {
    const one = 12_000;
    const circle = invented(one, 5, 'square');
    const bench = land.structures.find(
      ({ kind, id }) => kind === 'workshop' && statusAt(land.structures[id]!, one) === 'working',
    )!.id;
    const { homes } = evening([], one);
    const crowd = [...homes]
      .filter(([id, home]) => home >= 0 && !circle.members.includes(id))
      .slice(0, MOST_WALKERS)
      .map(([id, home]): Errand => ({
        ...{ kind: 'work', people: [id], home, to: { structure: bench } },
      }));
    expect(crowd).toHaveLength(MOST_WALKERS);
    const { planAt, look, traffic } = evening([circle], one, crowd);
    planAt(0.6, 0, true);
    expect(traffic.people.size).toBe(MOST_WALKERS);
    let [begun, whole] = [Infinity, Infinity];
    for (let seconds = 0.1; seconds < 240; seconds += 0.1) {
      if (Math.round(seconds * 10) % 40 === 0) planAt(0.77, seconds);
      const out = look(seconds);
      expect(traffic.people.size).toBeLessThanOrEqual(MOST_WALKERS);
      const members = out.filter(({ errand }) => errand?.kind === 'together');
      if (members.length === 5) begun = Math.min(begun, seconds);
      if (members.length === 5 && members.every(({ there }) => there)) {
        whole = seconds;
        break;
      }
    }
    // One of them has a long way.
    expect(begun).toBeLessThan(60);
    expect(whole).toBeLessThan(200);
  });

  it('sets out only if all of it can be there before it is over', () => {
    const one = 12_000;
    const circles = circlesOf(land)(one, 0.77);
    const { homes, traffic } = evening(circles, one);
    const coming = circles.map((circle) => ({ circle, people: circle.members }));
    const chosen = (secondsLeft: number, anew = false): number =>
      traffic.choose(coming, {
        ...{ circles, homes, anew, near: { x: 0, z: 0 }, bondOf: bondsOn(land, one) },
        ...{ stands: () => true, secondsLeft: () => secondsLeft },
      }).size;
    expect(chosen(Infinity)).toBeGreaterThan(1);
    expect(chosen(Infinity)).toBeLessThanOrEqual(5);
    expect(chosen(1)).toBe(0);
    // In a new picture, they have been there for a while.
    expect(chosen(1, true)).toBe(chosen(Infinity, true));
  });

  it('leaves no couple on the square in a wall because of its seats', () => {
    let couples = 0;
    const { places } = towns[0];
    for (const one of daysOf(towns[0]).filter((_, i) => i > 3)) {
      const circles = circlesOf(land)(one, 0.77);
      const { homes } = evening(circles, one);
      const members = new Set(circles.flatMap((circle) => circle.members));
      const pairs = [...homes]
        .filter(([id, home]) => home >= 0 && !members.has(id) && land.people[id]!.partners.length)
        .slice(0, 12)
        .map(([id, home]): Errand => {
          const people = [id, land.people[id]!.partners[0]!.id];
          return { kind: 'square', people, home, to: { place: 'square' } };
        })
        .filter(({ people: [a, b] }) => a! < b! && homes.has(b!));
      const { planAt, look } = evening(circles, one, pairs);
      planAt(0.77, 0, true);
      const stood = new Set<string>();
      for (let seconds = 0.1; seconds < 120; seconds += 0.2)
        for (const { errand, there, person, x, z } of look(seconds)) {
          if (errand?.kind !== 'square' || !there?.startsWith('square')) continue;
          stood.add(`${person}`);
          expect(places.isTaken([x, z]), `${person} on day ${one}`).toBe(false);
        }
      couples += stood.size / 2;
    }
    expect(couples).toBeGreaterThan(10);
  });

  it('says whom somebody meets, and that somebody else eats alone', () => {
    const told = (circle: Circle, homeward: boolean): string => {
      const [person] = circle.members as [number];
      const errand: Errand = { kind: 'together', people: [person], home: 0, to: { circle } };
      return answerTo(land, { kind: 'walker', person, errand, homeward }, day)!.text;
    };
    const [circle] = circlesOf(land)(day, 0.77) as [Circle];
    const text = told(circle, false);
    const [first, ...others] = circle.members.map((id) => land.people[id]!.name);
    expect(text.startsWith(`${first}, `)).toBe(true);
    expect(text).toContain(' meets ');
    for (const name of others) expect(text).toContain(name.split(' ')[0]);
    expect(told(circle, true)).toContain(' was with ');
    const table = land.structures.find(({ kind }) => kind === 'house')!.id;
    expect(told(invented(day, 1, { inside: table }), false)).toMatch(/ eats alone in House \d+\.$/);
    expect(told(invented(day, 1, 'square'), false)).toMatch(/ is out alone\.$/);
  });
});
