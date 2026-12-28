/** How close people stand and walk, and where they look, by what they are to each other. */

import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { quarrelOf, tiesOf } from '../../src/core/colony/ties.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import { ErrandRecord, type Errand } from '../../src/view/errands.ts';
import { Places } from '../../src/view/places.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import {
  apartAt,
  apartBy,
  apartInLine,
  bondsOn,
  openArc,
  STRANGERS,
} from '../../src/view/stance.ts';
import { companyFor, regrouped, type Spot } from '../../src/view/together.ts';
import { Traffic, type Outsider } from '../../src/view/traffic.ts';
import { statusAt } from '../../src/view/windows.ts';

const { state } = runColony(createExperiment(PRESETS[0]!, 2, {}, 45));
const stones = stonesOf(state);
const flat = (): number => 0;
const plan = planSettlement(state.structures, () => ({ y: 0, steep: false }), 'lanes', 0, 'mars', {
  glow: null,
  giant: null,
  scale: 1,
  stones: stones.map(({ day }) => ({ day, size: 1 })),
});
const places = new Places(plan, stones, flat);
const record = new ErrandRecord(state, stones);
const LAST = state.clock.day;

const between = (a: number, b: number): number =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
interface At {
  x: number;
  z: number;
}
const metersFrom = (a: At, b: At): number => Math.hypot(a.x - b.x, a.z - b.z);
/** How far somebody would have to turn to look at a place, as an angle. */
const awayFrom = ({ x, z, heading }: Outsider, to: At): number =>
  between(heading, Math.atan2(to.x - x, to.z - z));

/** Sends people out on some errands of a day, each group from its own door. */
function sendOut(
  errands: readonly Errand[],
  day: number,
  where = { plan, places, state },
): (seconds: number) => Outsider[] {
  const traffic = new Traffic(where.plan, where.places, flat, () => 1.1);
  traffic.plan(
    {
      outings: { errands, idle: new Map(), homes: new Map(), living: 500 },
      ...{ seconds: 0, anew: false, fast: false, near: { x: 0, z: 0 }, stands: () => true },
      bondOf: bondsOn(where.state, day),
    },
    () => ({ ageYears: 30, height: 1, shade: 0.5 }),
  );
  return (seconds) => traffic.at(seconds).filter(({ kind }) => kind === 'walker');
}

/** A town at sea, where people stand along the rail. */
function seaTown(): { plan: typeof plan; places: Places; state: typeof state } {
  const sea = runColony(createExperiment(findPreset('undine'), 1, {}, 60)).state;
  const level = (): { y: number; steep: boolean } => ({ y: 0, steep: false });
  const town = planSettlement(sea.structures, level, 'sea', 0.7, 'undine');
  return { plan: town, places: new Places(town, [], flat), state: sea };
}

/** Everybody who has stood at a goal for long enough to turn, once there are so many of them. */
function onceThere(look: (seconds: number) => Outsider[], count: number): Outsider[] {
  const since = new Map<number, number>();
  for (let seconds = 0; seconds < 900; seconds += 0.25) {
    const there = look(seconds).filter(({ person, there: at }) => {
      if (at === null) since.delete(person);
      else if (!since.has(person)) since.set(person, seconds);
      return seconds - (since.get(person) ?? seconds) > 3;
    });
    if (there.length >= count) return there;
  }
  return [];
}

/** All groups of one kind that the record sends out, on days that are this far apart. */
function groupsOn(kind: Errand['kind'], step: number): { errand: Errand; day: number }[] {
  const found: { errand: Errand; day: number }[] = [];
  for (let day = 400; day < LAST; day += step)
    for (const errand of record.on(day, 0.78).errands)
      if (errand.kind === kind && errand.people.length > 1) found.push({ errand, day });
  return found;
}

describe('the bond of two people', () => {
  it('comes from the ties of that day, and says how close they are', () => {
    const seen = new Map<string, number[]>();
    let quarrels = 0;
    for (let day = 1000; day < LAST; day += 1900) {
      const bondOf = bondsOn(state, day);
      const here = state.people.filter(
        ({ arrivedDay, bornDay, end }) =>
          arrivedDay <= day && bornDay <= day && (!end || end.day > day),
      );
      for (const { id } of here) {
        const ties = tiesOf(state, id, day);
        for (const tie of ties) {
          const bond = bondOf(id, tie.person);
          // Both keep the same distance.
          expect(apartBy(bondOf(tie.person, id))).toBeCloseTo(apartBy(bond), 6);
          const child = tie.relation === 'child' ? tie.person : id;
          const years = (day - state.people[child]!.bornDay) / 365;
          const isKin = tie.relation === 'child' || tie.relation === 'parent';
          const what = !tie.speaking
            ? 'silent'
            : isKin
              ? years < 9
                ? 'small'
                : 'kin'
              : tie.relation;
          seen.set(what, [...(seen.get(what) ?? []), apartBy(bond)]);
        }
        const known = new Set([id, ...ties.map(({ person }) => person)]);
        const other = here.find((one) => !known.has(one.id));
        if (!other) continue;
        const isSilent = quarrelOf(state, id, other.id, day) !== null;
        quarrels += Number(isSilent);
        expect(bondOf(id, other.id).kind).toBe(isSilent ? 'silent' : 'stranger');
      }
    }
    const every = (what: string, least: number, most = least): void => {
      const meters = seen.get(what)!;
      expect(meters.length, what).toBeGreaterThan(0);
      expect(Math.min(...meters), what).toBeGreaterThanOrEqual(least - 1e-9);
      expect(Math.max(...meters), what).toBeLessThanOrEqual(most + 1e-9);
    };
    every('partner', 0.7);
    every('small', 0.7);
    every('kin', 0.8);
    every('sibling', 0.8);
    every('friend', 0.8, 0.9);
    // The closer the friends, the closer they stand.
    expect(new Set(seen.get('friend')!.map((meters) => meters.toFixed(3))).size).toBeGreaterThan(3);
    every('silent', 2, Infinity);
    expect(quarrels).toBeGreaterThan(0);
  });
});

it('two who do not speak have no less room at some work or before its door than strangers', () => {
  const silent = { ...STRANGERS, kind: 'silent' } as const;
  for (const stance of ['meet', 'work', 'stone', 'rail'] as const)
    expect(apartAt(stance, silent)).toBeGreaterThanOrEqual(2);
  expect(apartInLine(silent, true)).toBe(apartInLine(silent, false));
  expect(apartInLine(silent, true)).toBeGreaterThan(apartInLine(STRANGERS, true));
});

describe('an open arc', () => {
  it('has room for one to ten, who all look at its middle and leave one side open', () => {
    expect(openArc([])).toEqual([{ right: 0, ahead: 0, turn: 0 }]);
    for (let count = 2; count <= 10; count += 1) {
      const gaps = Array.from({ length: count - 1 }, (_, i) => 0.7 + 0.1 * (i % 3));
      const arc = openArc(gaps);
      expect(arc).toHaveLength(count);
      const apart = (i: number, k: number): number =>
        Math.hypot(arc[i]!.right - arc[k]!.right, arc[i]!.ahead - arc[k]!.ahead);
      gaps.forEach((gap, i) => expect(apart(i, i + 1)).toBeCloseTo(gap, 4));
      for (let i = 0; i < count; i += 1)
        for (let k = i + 1; k < count; k += 1) expect(apart(i, k)).toBeGreaterThan(0.699);
      // The lines along which they look meet in one place.
      const [a, b] = [arc[0]!, arc.at(-1)!];
      const look = ({ turn }: typeof a): [number, number] => [-Math.sin(turn), Math.cos(turn)];
      const [[ax, az], [bx, bz]] = [look(a), look(b)];
      const [dx, dz] = [b.right - a.right, b.ahead - a.ahead];
      const far = (dx * bz - dz * bx) / (ax * bz - az * bx);
      const [x, z] = [a.right + ax * far, a.ahead + az * far];
      expect(far).toBeGreaterThan(0);
      for (const { right, ahead, turn } of arc)
        expect(between(Math.atan2(-(x - right), z - ahead), turn)).toBeLessThan(1e-3);
      // Nobody stands ahead of the middle in a cone that is as wide as the place of one more.
      const nearest = Math.min(
        ...arc.map((one) => between(Math.atan2(one.right - x, one.ahead - z), 0)),
      );
      expect(nearest).toBeGreaterThan(count < 6 ? 0.6 : 0.3);
    }
  });

  it('turns two half to each other and half to what lies ahead', () => {
    const [left, right] = openArc([0.7]) as [
      ReturnType<typeof openArc>[0],
      ReturnType<typeof openArc>[0],
    ];
    expect(left.right).toBeCloseTo(-0.35, 4);
    expect(left.turn).toBeCloseTo(-Math.PI / 4, 4);
    expect(right.turn).toBeCloseTo(Math.PI / 4, 4);
  });
});

describe('people who go together', () => {
  it('keep the distance of their tie, and a third one comes close to neither', () => {
    for (const [one, two, three] of [
      [0.7, 0.7, 0.8],
      [0.7, 1.4, 0.8],
      [1.4, 0.7, 0.7],
    ] as const) {
      const meters = [
        [0, one, two],
        [one, 0, three],
        [two, three, 0],
      ];
      const [a, b, c] = companyFor(3, (i, k) => meters[i]![k]!) as [At3, At3, At3];
      const apart = (p: At3, q: At3): number => Math.hypot(p.left - q.left, p.behind - q.behind);
      expect(apart(a, b)).toBeCloseTo(one, 6);
      expect(apart(a, c)).toBeGreaterThan(two - 1e-6);
      expect(apart(b, c)).toBeGreaterThan(three - 1e-6);
      expect(Math.min(apart(a, c) - two, apart(b, c) - three)).toBeCloseTo(0, 6);
    }
  });

  it('walk as close as they are to each other where nobody else is', () => {
    const kinds = new Set<string>();
    for (const { errand, day } of [...groupsOn('square', 700), ...groupsOn('visit', 700)].slice(
      0,
      30,
    )) {
      const bond = bondsOn(state, day)(errand.people[0]!, errand.people[1]!);
      const look = sendOut([errand], day);
      const apart: number[] = [];
      let least = Infinity;
      for (let seconds = 0; seconds < 120; seconds += 0.1) {
        const [one, other] = look(seconds);
        if (!one || !other) continue;
        const meters = metersFrom(one, other);
        least = Math.min(least, meters);
        if (one.there === null) apart.push(meters);
      }
      if (apart.length < 300) continue;
      kinds.add(bond.kind);
      apart.sort((a, b) => a - b);
      const middle = apart[apart.length >> 1]!;
      expect(middle).toBeGreaterThan(0.69);
      expect(middle).toBeLessThan(apartBy(bond) + 0.15);
      // In a sharp bend they come closer for a moment, but never into each other.
      expect(apart[Math.floor(apart.length / 20)]).toBeGreaterThan(0.6);
      expect(least).toBeGreaterThan(0.38);
    }
    expect(kinds).toContain('partner');
  }, 60_000);

  it('turn around their middle where they change sides', () => {
    const [from, to] = [
      [
        [-0.35, 0],
        [0.35, 0],
      ],
      [
        [5.35, 1],
        [4.65, 1],
      ],
    ] as const;
    for (const near of [3, -3])
      for (let share = 0; share <= 1; share += 0.05) {
        const [a, b] = regrouped(from, to, share, near) as [Spot, Spot];
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeCloseTo(0.7, 6);
        // They go around on the side that was asked for.
        if (share > 0.1 && share < 0.9) expect(Math.sign(b[1] - a[1])).toBe(Math.sign(near));
      }
  });

  it('neither walk through each other nor shoot to their place when many are out', () => {
    let [pairs, there] = [0, 0];
    for (const where of [{ plan, places, state }, seaTown()]) {
      const last = where.state.clock.day;
      const log = new ErrandRecord(where.state, []);
      for (const day of [last - 1, last - 2000, last - 4000]) {
        const { homes } = log.on(day, 0.5);
        const houses = new Map<number, number[]>();
        for (const [id, house] of homes)
          if (house >= 0) houses.set(house, [...(houses.get(house) ?? []), id]);
        const errands = [...houses]
          .filter(([, people]) => people.length > 1)
          .slice(0, 20)
          .map(([home, people]): Errand => ({
            ...{ kind: 'square', people: people.slice(0, 2), home, to: { place: 'square' } },
          }));
        const groupOf = new Map(errands.flatMap(({ people }, i) => people.map((id) => [id, i])));
        const look = sendOut(errands, day, where);
        let before = new Map<number, Outsider>();
        for (let step = 0; step < 2400; step += 1) {
          const now = new Map(look(step / 10).map((one) => [one.person, one]));
          for (const [person, one] of now) {
            const old = before.get(person);
            // People walk at about 1.2 m/s, and whoever is on the outside of a turn a bit faster.
            const what = `${person} on day ${day} at ${step / 10} s`;
            if (old) expect(metersFrom(old, one) * 10, what).toBeLessThan(2.5);
            there += Number(one.there !== null);
            const [, other] = errands[groupOf.get(person)!]!.people;
            const beside = other === person ? undefined : now.get(other!);
            if (!beside) continue;
            pairs += 1;
            expect(metersFrom(one, beside), what).toBeGreaterThan(0.4);
          }
          before = now;
        }
      }
    }
    expect(pairs).toBeGreaterThan(10_000);
    expect(there).toBeGreaterThan(5000);
  }, 120_000);
});
interface At3 {
  left: number;
  behind: number;
}

describe('people who have arrived', () => {
  it('turn to each other on the square, and half to its middle', () => {
    const couples = groupsOn('square', 300);
    let seen = 0;
    for (const { errand, day } of couples.slice(0, 12)) {
      const there = onceThere(sendOut([errand], day), 2);
      if (there.length < 2) continue;
      const [one, other] = there as [Outsider, Outsider];
      seen += 1;
      expect(metersFrom(one, other)).toBeCloseTo(0.7, 2);
      for (const [a, b] of [
        [one, other],
        [other, one],
      ] as const) {
        expect(awayFrom(a, b)).toBeCloseTo(Math.PI / 4, 1);
        expect(awayFrom(a, { x: 0, z: 0 })).toBeLessThan(Math.PI / 3);
      }
    }
    expect(seen).toBeGreaterThan(5);
  }, 60_000);

  it('leave each other room when many couples come to one side of the square', () => {
    const day = LAST - 1;
    const bondOf = bondsOn(state, day);
    const houses = new Map<number, number[]>();
    for (const [id, house] of record.on(day, 0.5).homes)
      if (house >= 0) houses.set(house, [...(houses.get(house) ?? []), id]);
    // Those whose usual places are on one side of the square, so that they need the same ground.
    const toOneSide = (person: number): number => {
      const { path } = places.of({ place: 'square' }, person)!;
      return Math.hypot(path[0]!, path[1]! - 6.5);
    };
    const errands = [...houses]
      .filter(([, people]) => people.length > 1)
      .sort(([, a], [, b]) => toOneSide(a[0]!) - toOneSide(b[0]!))
      .slice(0, 12)
      .map(([home, people]): Errand => ({
        ...{ kind: 'square', people: people.slice(0, 2), home, to: { place: 'square' } },
      }));
    expect(errands.length).toBeGreaterThan(8);
    const groupOf = new Map(errands.flatMap(({ people }, i) => people.map((id) => [id, i])));
    const look = sendOut(errands, day);
    let met = 0;
    for (let seconds = 0; seconds < 300; seconds += 1) {
      const there = look(seconds).filter((one) => one.there !== null);
      for (const [i, one] of there.entries()) {
        const out = Math.hypot(one.x, one.z);
        expect(out).toBeGreaterThan(3);
        expect(out).toBeLessThan(11);
        for (const other of there.slice(i + 1)) {
          if (groupOf.get(one.person) === groupOf.get(other.person)) continue;
          met += 1;
          const least = Math.min(2, apartBy(bondOf(one.person, other.person)));
          expect(metersFrom(one, other)).toBeGreaterThan(least - 0.05);
        }
      }
    }
    expect(met).toBeGreaterThan(100);
  }, 60_000);

  it('all look at the stone, close together, and nobody stands on one', () => {
    const slabs = plan.placements.filter(({ kind }) => kind === 'stone');
    let [seen, strangers] = [0, 0];
    for (const { person, day: setDay } of stones) {
      const day = setDay + 3;
      const errands = record
        .on(day, 0.6)
        .errands.filter(({ kind, about }) => kind === 'new stone' && about === person);
      const count = errands.reduce((sum, { people }) => sum + people.length, 0);
      if (count < 3) continue;
      const there = onceThere(sendOut(errands, day), 2);
      const slab = slabs[stones.findIndex((stone) => stone.person === person)]!;
      const bondOf = bondsOn(state, day);
      for (const [i, one] of there.entries()) {
        seen += 1;
        expect(awayFrom(one, slab)).toBeLessThan(0.05);
        expect(metersFrom(one, slab)).toBeLessThan(4);
        expect(Math.min(...slabs.map((other) => metersFrom(one, other)))).toBeGreaterThan(0.6);
        for (const other of there.slice(i + 1)) {
          expect(metersFrom(one, other)).toBeGreaterThan(0.69);
          if (bondOf(one.person, other.person).kind === 'stranger') strangers += 1;
        }
      }
    }
    expect(seen).toBeGreaterThan(8);
    // They mourn the same person, and so they need not keep away from each other.
    expect(strangers).toBeGreaterThan(0);
  }, 60_000);

  it('keep two meters from strangers, and go to the other end from whoever they do not speak to', () => {
    const day = LAST - 1;
    const bondOf = bondsOn(state, day);
    const homes = [...record.on(day, 0.5).homes].filter(
      ([id, house]) =>
        house >= 0 &&
        (day - state.people[id]!.bornDay) / 365 > 16 &&
        plan.placements.some(({ structure }) => structure === house) &&
        statusAt(state.structures[house]!, day) === 'working',
    );
    const stone = stones[2]!.person;
    /** How far apart two stand who come to one place for reasons of their own. */
    const apartAs = (kind: string): number[] => {
      const found: number[] = [];
      for (const [one, home] of homes)
        for (const [other, second] of homes) {
          if (one >= other || home === second || bondOf(one, other).kind !== kind) continue;
          if (found.length >= 5) return found;
          const errands = [
            { kind: 'old stone', people: [one], home, to: { stone }, about: 0 },
            { kind: 'old stone', people: [other], home: second, to: { stone }, about: 1 },
          ] as const;
          const [a, b] = onceThere(sendOut(errands, day), 2);
          if (a && b) found.push(metersFrom(a, b));
        }
      return found;
    };
    const [strangers, friends, silent] = ['stranger', 'friend', 'silent'].map(apartAs) as [
      number[],
      number[],
      number[],
    ];
    expect(strangers.length).toBeGreaterThan(2);
    expect(friends.length).toBeGreaterThan(2);
    expect(silent.length).toBeGreaterThan(0);
    expect(Math.min(...strangers)).toBeGreaterThan(1.99);
    expect(Math.max(...strangers)).toBeLessThan(3);
    expect(Math.max(...friends)).toBeLessThan(1.4);
    expect(Math.min(...silent)).toBeGreaterThan(3);
  }, 60_000);

  it('leave room between them at some work, and turn half to it', () => {
    const { errand, day } = groupsOn('square', 300)[0]!;
    const broken = plan.placements.find(({ kind }) => kind === 'workshop')!.structure!;
    const there = onceThere(
      sendOut([{ ...errand, kind: 'repair', to: { structure: broken } }], day),
      2,
    );
    const [one, other] = there as [Outsider, Outsider];
    expect(metersFrom(one, other)).toBeGreaterThan(1.19);
    expect(metersFrom(one, other)).toBeLessThan(1.41);
    const { heading } = places.of({ structure: broken }, 0, true)!;
    for (const [a, b] of [
      [one, other],
      [other, one],
    ] as const) {
      expect(between(a.heading, heading)).toBeCloseTo(Math.PI / 4, 1);
      expect(awayFrom(a, b)).toBeCloseTo(Math.PI / 4, 1);
    }
  });

  it('stand in a row at a rail, look out, and go to another side when theirs is full', () => {
    const { plan: town, places: goals, state: sea } = seaTown();
    const day = sea.clock.day - 1;
    const { homes } = new ErrandRecord(sea, []).on(day, 0.5);
    const grown = [...homes].filter(
      ([id, house]) => house >= 0 && (day - sea.people[id]!.bornDay) / 365 > 16,
    );
    let [seen, crowded] = [0, 0];
    const bondOf = bondsOn(sea, day);
    for (const row of town.rail!.keys()) {
      // Two times two people whom chance sends to the same place at the rail.
      const same = grown.filter(([id]) => goals.of({ place: 'square' }, id)!.key === `rail ${row}`);
      const errands = [0, 1].flatMap((i): Errand[] => {
        const [one, other] = [same[2 * i], same[2 * i + 1]];
        if (!one || !other) return [];
        const people = [one[0], other[0]];
        return [{ kind: 'square', people, home: one[1], to: { place: 'square' } }];
      });
      if (errands.length < 2) continue;
      const there = onceThere(sendOut(errands, day, { plan: town, places: goals, state: sea }), 4);
      if (there.length < 4) continue;
      crowded += 1;
      for (const one of there) {
        seen += 1;
        // Nobody is pushed over the rail or into the way behind, whichever side they stand at.
        const isAtRail = town.rail!.some(({ x, z, across, room, heading }) => {
          const [dx, dz] = [one.x - x, one.z - z];
          const along = -dx * Math.cos(across) + dz * Math.sin(across);
          return (
            Math.abs(dx * Math.sin(across) + dz * Math.cos(across)) < 0.02 &&
            along > -room[0] - 0.01 &&
            along < room[1] + 0.01 &&
            between(one.heading, heading) < 0.6
          );
        });
        expect(isAtRail, `${one.person} at rail ${row}`).toBe(true);
      }
      for (const [i, one] of there.entries())
        for (const other of there.slice(i + 1)) {
          const isStranger = bondOf(one.person, other.person).kind === 'stranger';
          const isTogether = errands.some(
            ({ people }) => people.includes(one.person) && people.includes(other.person),
          );
          const least = isStranger && !isTogether ? 1.9 : 0.69;
          expect(metersFrom(one, other)).toBeGreaterThan(least);
        }
    }
    expect(crowded).toBeGreaterThan(1);
    expect(seen).toBeGreaterThan(7);
  }, 60_000);
});
