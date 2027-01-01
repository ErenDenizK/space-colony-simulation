/**
 * Whoever has died or left leaves their place in their circle empty for a while, and the others
 * still come.
 */

import { describe, expect, it } from 'vitest';
import { answerTo } from '../../src/app/answers.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { tiesOf } from '../../src/core/colony/ties.ts';
import type { ColonyState, Person } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import { sittersOn, type Sitter } from '../../src/view/bench.ts';
import { circlesOf, enoughOf, GAP_DAYS, stillIn, type Circle } from '../../src/view/circles.ts';
import { ErrandRecord, type Coming, type Errand } from '../../src/view/errands.ts';
import { Places } from '../../src/view/places.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import { apartBy, bondsOn } from '../../src/view/stance.ts';
import { Traffic, type Outsider } from '../../src/view/traffic.ts';
import type { Stand } from '../../src/view/walk.ts';
import { statusAt } from '../../src/view/windows.ts';
import { storedTown } from './stored.ts';

const flat = (): number => 0;
const level = (): { y: number; steep: boolean } => ({ y: 0, steep: false });

function townOf(world: string, seed: number, years: number, kind: 'lanes' | 'sea', wet: number) {
  const planet = findPreset(world);
  const state = storedTown(world, seed, years);
  const { dayHours } = derivePlanet(planet.parameters).site;
  const stones = stonesOf(state);
  const plan =
    kind === 'sea'
      ? planSettlement(state.structures, level, 'sea', wet, world)
      : planSettlement(state.structures, level, 'lanes', 0, world, {
          ...{ glow: null, giant: null, scale: 1 },
          stones: stones.map(({ day }) => ({ day, size: 1 })),
        });
  const clock = dayHours > 0 ? 0.77 : null;
  return { name: world, state, dayHours, clock, stones, plan };
}
type Town = ReturnType<typeof townOf>;
const mars = townOf('mars', 3, 60, 'lanes', 0);
const undine = townOf('undine', 3, 100, 'sea', 0.7);
const starless = townOf('starless', 3, 60, 'lanes', 0);
const towns = [mars, undine, starless];

const circleOf = (circles: readonly Circle[], person: number): Circle | undefined =>
  circles.find(({ members }) => members.includes(person));

/** Everybody who was in a circle on their last day, that circle, and what it is a day later. */
function lossesOf({ state, dayHours, clock }: Town) {
  const on = circlesOf(state, dayHours);
  return state.people.flatMap((person) => {
    const { end, id } = person;
    if (!end || end.day < 2 || end.day + 2 * GAP_DAYS > state.clock.day) return [];
    const before = circleOf(on(end.day - 1, clock), id);
    if (!before) return [];
    return [{ person, day: end.day, before, after: circleOf(on(end.day, clock), id) }];
  });
}

/** Where everybody of a circle stands on a day, or null where the town has no room for it. */
function standsOn({ state, plan, stones, dayHours, clock }: Town, day: number, key: string) {
  const places = new Places(plan, stones, flat);
  const { homes } = new ErrandRecord(state, []).on(day, 0.5);
  const circles = circlesOf(state, dayHours)(day, clock);
  places.gather(circles, homes, bondsOn(state, day));
  const circle = circles.find((one) => one.key === key)!;
  return places.of({ circle }, stillIn(circle)[0]!)?.seats ?? null;
}

const endedOn = (state: ColonyState, id: number, day: number, kind: 'died' | 'left' = 'died') => {
  const changed = structuredClone(state);
  const cause = kind === 'died' ? ('illness' as const) : null;
  changed.people[id]!.end = { day, kind, cause, event: 0 };
  return changed;
};

describe.each(towns)('an empty place on $name', (town) => {
  const { state, dayHours, clock } = town;
  const losses = lossesOf(town);

  it('is there from the day of a death on, among the same people, place, and hour', () => {
    expect(losses.length).toBeGreaterThan(20);
    let small = 0;
    for (const { person, day, before, after } of losses) {
      const left = stillIn(before).filter((id) => {
        const { end } = state.people[id]!;
        return !end || end.day > day;
      });
      if (left.length < 2) {
        // One who is left alone does not meet, and does not join others on the same evening.
        expect(after).toBeUndefined();
        const all = circlesOf(state, dayHours)(day, clock).flatMap(({ members }) => members);
        for (const id of left) expect(all).not.toContain(id);
        continue;
      }
      expect(after, `${person.id} on ${day}`).toBeDefined();
      const { key, members, at, hours, host } = before;
      expect(after).toMatchObject({ key, members, at, hours, host });
      expect(after!.missing).toContain(person.id);
      expect(stillIn(after!).sort()).toEqual([...left].sort());
      expect(enoughOf(after!)).toBe(Math.min(3, left.length));
      if (left.length === 2) small += 1;
    }
    expect(small).toBeGreaterThan(5);
  });

  it('is never one at which nobody stood', () => {
    const on = circlesOf(state, dayHours);
    let gaps = 0;
    for (let day = 20; day < state.clock.day; day += 53)
      for (const { key, missing = [] } of on(day, clock))
        for (const id of missing) {
          gaps += 1;
          const { end } = state.people[id]!;
          expect(end!.day).toBeLessThanOrEqual(day);
          expect(circleOf(on(end!.day - 1, clock), id)?.key).toBe(key);
        }
    expect(gaps).toBeGreaterThan(20);
  });

  it('is the same whichever day was asked before', () => {
    const days = losses.flatMap(({ day }) => [day - 1, day, day + 60, day + 200]);
    const on = circlesOf(state, dayHours);
    const forward = days.map((day) => on(day, clock));
    const back = circlesOf(state, dayHours);
    const backward = days.toReversed().map((day) => back(day, clock));
    expect(backward.reverse()).toEqual(forward);
  });

  it('is where they stood, and nobody else moves', () => {
    let [asked, wide] = [0, 0];
    for (const { person, day, before, after } of losses.filter((_, i) => i % 4 === 0)) {
      if (!after) continue;
      const [was, is] = [day - 1, day].map((one) => standsOn(town, one, before.key));
      if (!was || !is) continue;
      // The arc is the same if no other circle has moved.
      const isSame = [...was].every(([id, { x, z }]) => {
        const now = is.get(id)!;
        return Math.hypot(now.x - x, now.z - z) < 1e-6;
      });
      asked += 1;
      if (isSame) wide += 1;
      const apart = (stands: ReadonlyMap<number, Stand>, a: number, b: number): number =>
        Math.hypot(stands.get(a)!.x - stands.get(b)!.x, stands.get(a)!.z - stands.get(b)!.z);
      for (const id of before.members)
        expect(apart(is, person.id, id)).toBeCloseTo(apart(was, person.id, id), 6);
    }
    expect(asked).toBeGreaterThan(3);
    expect(wide / asked).toBeGreaterThan(0.8);
  });
});

describe('an empty place', () => {
  const losses = lossesOf(mars).filter(({ after }) => after);

  it('stays for half a year, and closes between two evenings', () => {
    const { state, dayHours } = mars;
    const on = circlesOf(state, dayHours);
    let inTheEvening = 0;
    for (const { person, day: died, before } of losses) {
      const isMissing = (day: number, clock: number): boolean =>
        circleOf(on(day, clock), person.id)?.missing?.includes(person.id) ?? false;
      if (!isMissing(died + GAP_DAYS - 2, 0.77)) continue;
      const { from, to } = before.hours;
      // The gap may end at any hour. Here that happens at three hours of an evening.
      for (const share of [0.1, 0.5, 0.9]) {
        const end = died + GAP_DAYS;
        const ends = from + share * (to - from);
        const dayAt = (clock: number): number => end + ((clock - ends) * dayHours) / 24;
        for (let clock = from; clock <= to; clock += 0.02)
          expect(isMissing(dayAt(clock), clock)).toBe(true);
        inTheEvening += 1;
        const next = dayAt(from + 1);
        for (let clock = from; clock <= to; clock += 0.02)
          expect(isMissing(next + ((clock - from) * dayHours) / 24, clock)).toBe(false);
      }
    }
    expect(inTheEvening).toBeGreaterThan(30);
  });

  it('closes between two turns where no star tells the hour', () => {
    const { state } = starless;
    const on = circlesOf(state, 0);
    let asked = 0;
    for (const { person, day: died, before, after } of lossesOf(starless)) {
      if (!after) continue;
      const end = died + GAP_DAYS;
      const seen: { day: number; circle: Circle | undefined }[] = [];
      for (let day = end - 2; day < end + 2; day += 1 / 48)
        seen.push({ day, circle: circleOf(on(day, null), person.id) });
      if (seen[0]!.circle?.key !== before.key) continue;
      const last = seen.findLast(({ circle }) => circle)!;
      const { turn } = last.circle!;
      // It ends when its turn comes around again, and never in the middle of one.
      expect(last.day).toBeGreaterThan(end - 1 / 24);
      const next = last.day + 1 / 48;
      expect(Math.abs((((next * 3 - turn) % 3) + 3 + 1.5) % 3) - 1.5).toBeLessThan(0.1);
      asked += 1;
    }
    expect(asked).toBeGreaterThan(20);
  });

  it('is left by those who go home as well, and two losses are two gaps', () => {
    const { state, dayHours } = mars;
    const [day] = [9000];
    const before = circlesOf(state, dayHours)(day - 1, 0.77).find(
      ({ members, missing }) => members.length > 3 && !missing,
    )!;
    // Without one of the two who began it, it would be another circle once the gap has closed.
    const founders = before.key.split(' ').map(Number);
    const [one, other] = before.members.filter((id) => !founders.includes(id)) as [number, number];
    const once = endedOn(state, one, day, 'left');
    const twice = endedOn(once, other, day + 20);
    const later = circlesOf(twice, dayHours)(day + 21, 0.77).find(({ key }) => key === before.key)!;
    expect(later.members).toEqual(before.members);
    expect([...later.missing!].sort()).toEqual([one, other].sort());
    // The first gap closes first.
    const after = circlesOf(twice, dayHours)(day + GAP_DAYS + 3, 0.77);
    const [first, second] = [one, other].map((id) => after.some((c) => c.members.includes(id)));
    expect([first, second]).toEqual([false, true]);
  });

  it('keeps the door at which the host has died', () => {
    const { state } = mars;
    let asked = 0;
    for (const { person, day, before, after } of losses) {
      if (before.at !== 'door' || before.host !== person.id) continue;
      const house = person.homes.findLast((home) => home.day < day)!.house;
      expect(after!.house).toBe(house);
      const was = standsOn(mars, day - 1, before.key);
      const is = standsOn(mars, day, before.key);
      if (!was || !is) continue;
      asked += 1;
      expect([...is.values()]).toEqual([...was.values()]);
    }
    expect(state.people.length).toBeGreaterThan(0);
    expect(asked).toBeGreaterThan(0);
  });

  it('is as wide as they were close', () => {
    const { state } = mars;
    for (const { person, day, before } of losses) {
      const [was, is, later] = [day - 1, day, day + 100].map((one) => bondsOn(state, one));
      for (const id of stillIn(before)) {
        if (id === person.id || (state.people[id]!.end?.day ?? Infinity) <= day + 100) continue;
        for (const bondOf of [is!, later!]) {
          expect(bondOf(id, person.id)).toEqual(was!(id, person.id));
          expect(apartBy(bondOf(person.id, id))).toBe(apartBy(was!(person.id, id)));
        }
      }
    }
  });

  it('keeps nobody from coming, although their friends go to the stone for weeks', () => {
    const { state, stones } = mars;
    const record = new ErrandRecord(state, stones);
    let [evenings, came, atStone] = [0, 0, 0];
    for (const { person, day: died, after } of losses) {
      const stone = stones.find((one) => one.person === person.id);
      for (const day of [died, died + 1, Math.ceil(stone?.day ?? died) + 3]) {
        const { errands } = record.on(day, 0.77);
        const those = errands.filter(({ to }) => 'circle' in to && to.circle.key === after!.key);
        const comers = those.flatMap(({ people }) => people);
        expect(comers).not.toContain(person.id);
        evenings += 1;
        came += Number(comers.length >= 2);
        // In the afternoon, they are at the stone.
        const visits = record.on(day, 0.55).errands.filter(({ to }) => 'stone' in to);
        const there = new Set(visits.flatMap(({ people }) => people));
        atStone += Number(comers.some((id) => there.has(id)));
      }
    }
    expect(evenings).toBeGreaterThan(100);
    expect(came / evenings).toBeGreaterThan(0.8);
    expect(atStone).toBeGreaterThan(20);
  });

  it('is seen if it is one of the nearest, and no nearer circle makes way for it', () => {
    const { state, plan, stones, dayHours } = mars;
    const record = new ErrandRecord(state, stones, circlesOf(state, dayHours));
    const places = new Places(plan, stones, flat);
    const traffic = new Traffic(plan, places, flat, () => 1.2);
    let [seen, crowded, farOff] = [0, 0, 0];
    for (const { day, after } of losses) {
      record.on(day, 0.77, 1, new Set(), (coming, circles, homes) => {
        const chosen = traffic.choose(coming, {
          ...{ circles, homes, near: { x: 0, z: 0 }, anew: true, bondOf: bondsOn(state, day) },
          stands: (row) => {
            const { structure } = plan.placements[row]!;
            return structure === null || statusAt(state.structures[structure]!, day) === 'working';
          },
          secondsLeft: () => Infinity,
        });
        const awayOf = ({ circle, people }: Coming): number => {
          const path = places.of({ circle }, people[0]!, false, people)?.path;
          return path ? Math.hypot(path[0]!, path[1]!) : Infinity;
        };
        const isWell = ({ people }: Coming): boolean =>
          people.every((id) => {
            const house = state.structures[homes.get(id)!];
            return house && statusAt(house, day) === 'working';
          });
        // Nobody comes out of a house that is broken.
        const able = coming.filter((one) => isWell(one) && awayOf(one) < Infinity);
        const own = able.find(({ circle }) => circle.key === after!.key);
        if (!own) return chosen;
        const isIn = chosen.has(own.circle);
        const left = able.filter(({ circle }) => !chosen.has(circle));
        const shown = able.filter(({ circle }) => chosen.has(circle));
        // Whoever is shown is nearer than whoever is not.
        const farthest = Math.max(...shown.map(awayOf));
        for (const one of left) expect(awayOf(one), `day ${day}`).toBeGreaterThanOrEqual(farthest);
        seen += Number(isIn);
        farOff += Number(!isIn);
        if (left.length > 2) crowded += 1;
        return chosen;
      });
    }
    expect(seen).toBeGreaterThan(10);
    expect(crowded).toBeGreaterThan(5);
    expect(farOff).toBeGreaterThan(0);
  });

  /** Plays one circle of a town whose hour stands still, and tells where everybody is. */
  function playing(key: string) {
    const { plan, stones, dayHours } = mars;
    const places = new Places(plan, stones, flat);
    const traffic = new Traffic(plan, places, flat, () => 1.2);
    const planAt = (of: ColonyState, day: number, seconds: number, anew: boolean): void => {
      const outings = new ErrandRecord(of, stonesOf(of), circlesOf(of, dayHours)).on(day, 0.77);
      const isAsked = ({ to }: Errand): boolean => 'circle' in to && to.circle.key === key;
      traffic.plan(
        {
          outings: { ...outings, errands: outings.errands.filter(isAsked) },
          ...{ seconds, anew, fast: false, near: { x: 0, z: 0 }, bondOf: bondsOn(of, day) },
          stands: (row) => {
            const { structure } = plan.placements[row]!;
            return structure === null || statusAt(of.structures[structure]!, day) === 'working';
          },
        },
        () => ({ ageYears: 30, height: 1, shade: 0.5 }),
      );
    };
    const look = (seconds: number): Map<number, Outsider> =>
      new Map(
        traffic
          .at(seconds)
          .filter(({ kind }) => kind === 'walker')
          .map((one) => [one.person, one]),
      );
    return { planAt, look };
  }

  it.each([
    { who: 'somebody who came alone', withOthers: false },
    { who: 'somebody who came with others of their house', withOthers: true },
  ])('opens for $who without anybody moving, while somebody looks', ({ withOthers }) => {
    const { state, stones, dayHours } = mars;
    const found = Array.from({ length: 60 }, (_, i) => 6000 + 100 * i).flatMap((one) => {
      const { errands } = new ErrandRecord(state, stones, circlesOf(state, dayHours)).on(one, 0.77);
      return circlesOf(state, dayHours)(one, 0.77).flatMap(({ key, members, missing }) => {
        const groups = errands.flatMap(({ to, people }) =>
          'circle' in to && to.circle.key === key ? [people] : [],
        );
        const group = groups.find(({ length }) => length > 1 === withOthers);
        const isWhole = members.length > 3 && !missing && groups.flat().length === members.length;
        // The first of a group leads it, and the last one does not.
        return isWhole && group ? [{ day: one, key, ends: [group[0]!, group.at(-1)!] }] : [];
      });
    });
    expect(found.length).toBeGreaterThan(1);
    for (const { day, key, dead } of found
      .slice(0, 3)
      .flatMap(({ ends, ...one }) => [...new Set(ends)].map((dead) => ({ ...one, dead })))) {
      const changed = endedOn(state, dead, day);
      const { planAt, look } = playing(key);
      planAt(state, day, 100, true);
      const stood = look(101);
      expect(stood.has(dead)).toBe(true);
      expect(stood.size).toBeGreaterThan(3);
      let last = stood;
      for (let seconds = 101.1; seconds < 400; seconds += 0.1) {
        if (Math.round(seconds * 10) % 100 === 20) planAt(changed, day, seconds, false);
        const now = look(seconds);
        for (const [person, { x, z, heading }] of stood) {
          const { x: nowX, z: nowZ, heading: nowHeading } = now.get(person) ?? {};
          if (person === dead) {
            // Whoever is gone walks off and does not vanish from among the others.
            const before = last.get(person);
            if (nowX !== undefined && before)
              expect(Math.hypot(nowX - before.x, nowZ! - before.z)).toBeLessThan(0.5);
            continue;
          }
          expect(Math.hypot(nowX! - x, nowZ! - z)).toBeLessThan(0.01);
          expect(Math.abs(nowHeading! - heading)).toBeLessThan(0.01);
        }
        last = now;
      }
      expect(look(400).has(dead)).toBe(false);
    }
  });

  it('closes only after the others have gone home, where the hour stands still', () => {
    const { state, dayHours } = mars;
    const on = circlesOf(state, dayHours);
    const closings = losses.flatMap(({ person, day, after }) => {
      const [with_, without] = [day + GAP_DAYS - 2, day + GAP_DAYS + 3];
      const [gap, closed] = [with_, without].map((one) =>
        on(one, 0.77).find(({ key }) => key === after!.key),
      );
      const isAsked = gap?.missing?.includes(person.id) && closed && !closed.missing;
      return isAsked ? [{ from: with_, until: without, key: after!.key }] : [];
    });
    let came = 0;
    for (const { from, until, key } of closings.slice(0, 8)) {
      const { planAt, look } = playing(key);
      planAt(state, from, 100, true);
      const stood = look(101);
      if (stood.size === 0) continue;
      const hasBeenIn = new Set<number>();
      let now = stood;
      for (let seconds = 102; seconds < 700; seconds += 0.1) {
        if (Math.round(seconds * 10) % 40 === 20) planAt(state, until, seconds, false);
        now = look(seconds);
        for (const person of stood.keys()) if (!now.has(person)) hasBeenIn.add(person);
        for (const [person, { there }] of now) {
          const before = stood.get(person);
          if (!before || !there || hasBeenIn.has(person)) continue;
          const moved = Math.hypot(now.get(person)!.x - before.x, now.get(person)!.z - before.z);
          expect(moved, `${person} of ${key}`).toBeLessThan(0.01);
        }
      }
      for (const person of stood.keys())
        came += Number(hasBeenIn.has(person) && !!now.get(person)?.there);
    }
    // They do come back, and stand there without the gap.
    expect(came).toBeGreaterThan(3);
  });

  it('is named by whoever stands beside it, with the day and nothing else', () => {
    const { state } = mars;
    const firstName = ({ name }: Person): string => name.split(' ')[0]!;
    let [died, left] = [0, 0];
    for (const { person, day, after } of losses) {
      const [id] = stillIn(after!) as [number];
      const errand: Errand = { kind: 'together', people: [id], home: 0, to: { circle: after! } };
      const textOn = (on: number): string =>
        answerTo(state, { kind: 'walker', person: id, errand, homeward: false }, on)!.text;
      const went = person.end!.kind === 'died' ? 'died' : 'went home by ship';
      const text = textOn(day + 12);
      expect(text).toContain(`${firstName(person)}`);
      expect(text).toMatch(new RegExp(`${person.name.split(' ')[0]}[^.]* ${went} 12 days ago\\.`));
      expect(textOn(day)).toContain(`${went} today.`);
      // Nobody meets the dead.
      expect(text.split('. ')[0]).not.toContain(` ${firstName(person)} `);
      if (went === 'died') died += 1;
      else left += 1;
    }
    expect(died).toBeGreaterThan(20);
    expect(left).toBeGreaterThan(0);
  });
});

describe('the bench', () => {
  it('takes nobody without whom too few would come to a circle', () => {
    let [seated, days, wouldMiss] = [0, 0, 0];
    for (const { state, dayHours, clock } of towns) {
      const on = circlesOf(state, dayHours);
      const record = new ErrandRecord(state, [], on);
      for (let day = 20; day < state.clock.day; day += 170) {
        const isShort = (sitters: readonly Sitter[]): boolean =>
          on(day, clock).some((circle) => {
            const all = stillIn(circle);
            const left = all.filter((id) => !sitters.some(({ person }) => person === id));
            return left.length < all.length && left.length < enoughOf(circle);
          });
        const sitters = sittersOn(state, day, record.canSpare(day, clock));
        expect(isShort(sitters)).toBe(false);
        days += 1;
        seated += Number(sitters.length > 0);
        wouldMiss += Number(isShort(sittersOn(state, day)));
      }
    }
    expect(wouldMiss).toBeGreaterThan(5);
    // The bench is hardly ever empty because of it.
    expect(seated / days).toBeGreaterThan(0.9);
  });

  it('knows on each day who is needed, also in the middle of a step of the record', () => {
    const { state, dayHours } = starless;
    const on = circlesOf(state, dayHours);
    const record = new ErrandRecord(state, [], on);
    // One of these circles gets smaller on day 18853, which is no first day of a step.
    for (let day = 18_800; day < 18_900; day += 1) {
      const sitters = sittersOn(state, day, record.canSpare(day, null)).map(({ person }) => person);
      for (const circle of on(day, null)) {
        const all = stillIn(circle);
        const left = all.filter((id) => !sitters.includes(id));
        const isEnough = left.length === all.length || left.length >= enoughOf(circle);
        expect(isEnough, `day ${day}, circle ${circle.key}`).toBe(true);
      }
    }
  });
});

describe('the first evenings', () => {
  it('have a circle as soon as the record holds friends, and none before', () => {
    let some = 0;
    for (const planet of PRESETS) {
      const { state } = runColony(createExperiment(planet, 3, {}, 1));
      const clock = derivePlanet(planet.parameters).site.dayHours > 0 ? 0.77 : null;
      const on = circlesOf(state);
      const first = Math.min(...state.ties.friendships.map(({ from }) => from));
      for (let day = 0; day < Math.min(first, 40); day += 1) {
        const friends = state.people.flatMap(({ id }) =>
          tiesOf(state, id, day).filter(({ relation }) => relation === 'friend'),
        );
        expect(friends).toEqual([]);
        expect(on(day, clock)).toEqual([]);
      }
      expect(first).toBeLessThan(30);
      some += Number(on(first, clock).length > 0);
    }
    expect(some).toBe(PRESETS.length);
  });

  it('and all others have none where nobody is close to anybody', () => {
    const lonely = structuredClone(mars.state);
    for (const person of lonely.people) person.friends = [];
    for (let day = 0; day < lonely.clock.day; day += 700)
      expect(circlesOf(lonely)(day, 0.77)).toEqual([]);
  });
});
