import { describe, expect, it } from 'vitest';
import { growthAt, heightOf, STATURES } from '../../objects/src/body/stature.ts';
import type { BodySelf } from '../../objects/src/body/traits.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import type { Appearance } from '../../src/view/appearance.ts';
import { momentOf, passageOf, tripSeconds, type Trip } from '../../src/view/doors.ts';
import { ErrandRecord, type Errand } from '../../src/view/errands.ts';
import { planSettlement, type Placement } from '../../src/view/settlement.ts';
import { shadeIn } from '../../src/view/shades.ts';
import { bondsOn, STRANGERS } from '../../src/view/stance.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { MOST_WALKERS, Traffic, type Outsider, type Plan } from '../../src/view/traffic.ts';
import { Places } from '../../src/view/places.ts';
import { Plot } from '../../src/view/plot.ts';
import { pathsAround, Yards } from '../../src/view/yards.ts';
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
/** Every point inside a door, and on the stair of the ship. */
const doors = [
  ...plan.placements.flatMap((placement, row) => passageOf(placement, row, flat)?.points ?? []),
  ...places.of({ place: 'pad' }, 0)!.passage!.points,
];
const fromDoor = ({ x, z }: Outsider): number =>
  Math.min(...doors.map(([a, , b]) => Math.hypot(a - x, b - z)));

const hasBed = (id: number, day: number): boolean =>
  (state.people[id]!.homes.findLast((home) => home.day <= day)?.house ?? null) !== null;
const looksOn =
  (day: number) =>
  (id: number): Appearance => {
    const { bornDay, bornHere, female } = state.people[id]!;
    const ageYears = (day - bornDay) / 365;
    const self = { key: id, female, ageYears, bornHere } as BodySelf;
    return { ageYears, height: heightOf(self, 3.7), shade: shadeIn(`${day}`, id) };
  };

interface How {
  anew?: boolean;
  fast?: boolean;
  hour?: number;
}

function crowdOn(): {
  traffic: Traffic;
  goTo: (day: number, seconds: number, how: How) => number;
} {
  const traffic = new Traffic(plan, places, flat, () => 1.1);
  return {
    traffic,
    goTo: (day, seconds, { anew = false, fast = false, hour = 0.78 }) => {
      const outings = record.on(day, hour);
      traffic.plan(
        {
          ...{ outings, seconds, anew, fast },
          ...{ near: { x: 0, z: 0 }, bondOf: bondsOn(state, day) },
          stands: (row) => {
            // What a test adds to the town stands from the first moment.
            const { structure = null, until } = plan.placements[row] ?? {};
            const works =
              structure === null || statusAt(state.structures[structure]!, day) === 'working';
            return works && (until === undefined || until > day);
          },
        },
        looksOn(day),
      );
      return outings.living;
    },
  };
}
const walkers = (traffic: Traffic, seconds: number): Outsider[] =>
  traffic.at(seconds).filter(({ kind }) => kind === 'walker');

describe('people outside', () => {
  it('come and go at doors while forty years pass, and never jump', () => {
    const { traffic, goTo } = crowdOn();
    goTo(1500, 0, { anew: true });
    let before = new Map<number, Outsider>();
    for (let frame = 0; frame < 700; frame += 1) {
      const seconds = frame / 20;
      const day = 1500 + frame * 20;
      const living = frame > 0 && frame % 5 === 0 ? goTo(day, seconds, { fast: true }) : Infinity;
      const now = new Map(walkers(traffic, seconds).map((one) => [one.figure, one]));
      expect(now.size).toBeLessThanOrEqual(MOST_WALKERS);
      for (const [figure, one] of now) {
        const old = before.get(figure);
        if (old) expect(Math.hypot(one.x - old.x, one.z - old.z)).toBeLessThan(0.2);
        else if (frame > 0) expect(fromDoor(one)).toBeLessThan(2);
      }
      if (living > before.size)
        for (const [figure, old] of before)
          if (!now.has(figure)) expect(fromDoor(old)).toBeLessThan(2);
      before = now;
    }
    expect(before.size).toBeGreaterThan(4);
  });

  it('are somebody with a reason once the years stand still', () => {
    const { traffic, goTo } = crowdOn();
    goTo(9000, 0, { anew: true });
    for (let i = 1; i < 40; i += 1) goTo(9000 + 60 * i, i / 4, { fast: true });
    const day = 9000 + 60 * 40;
    goTo(day, 10, {});
    const seen = walkers(traffic, 10);
    const known = seen.filter(({ errand }) => errand);
    expect(known.length).toBeGreaterThan(4);
    // Whoever was somebody else a moment ago still has to get in, and that door has to open first.
    // Nobody becomes somebody else before the last of their company has come out.
    const between = seen.filter((one) => fromDoor(one) > 2.6);
    const named = between.filter(({ errand }) => errand);
    expect(named.length / between.length).toBeGreaterThan(0.85);
    const people = known.map(({ person }) => person);
    expect(new Set(people).size).toBe(people.length);
    for (const id of people) {
      const { arrivedDay, end } = state.people[id]!;
      expect(arrivedDay <= day && (!end || end.day > day)).toBe(true);
    }
  });

  it('do the same whenever a moment is drawn again', () => {
    const { traffic, goTo } = crowdOn();
    goTo(12_000, 0, { anew: true });
    expect(traffic.at(77.7)).toEqual(traffic.at(77.7));
    expect(traffic.doorsAt(77.7)).toEqual(traffic.doorsAt(77.7));
    const { traffic: other, goTo: goThere } = crowdOn();
    goThere(12_000, 0, { anew: true });
    expect(other.at(77.7).map(({ x }) => x)).toEqual(traffic.at(77.7).map(({ x }) => x));
  });

  it('are gone when nobody is left', () => {
    const { traffic, goTo } = crowdOn();
    goTo(12_000, 0, { anew: true });
    goTo(state.clock.day + 5000, 1, { fast: true });
    const nobody = { ...state, people: [] };
    traffic.plan(
      {
        outings: new ErrandRecord(nobody, []).on(12_000, 0.5),
        ...{ seconds: 2, near: { x: 0, z: 0 }, anew: false, fast: true, stands: () => true },
        bondOf: () => STRANGERS,
      },
      () => ({ ageYears: 30, height: 1, shade: 0.5 }),
    );
    expect(traffic.at(2)).toEqual([]);
    expect(traffic.at(1e5)).toEqual([]);
  });
});

describe('a slow day', () => {
  const PICTURE = 1 / 10;
  /** Looks at a crowd picture by picture, and at how it got from each to the next. */
  const follow = (
    { traffic, goTo }: ReturnType<typeof crowdOn>,
    [from, until]: [number, number],
    planAt: (seconds: number) => Parameters<typeof goTo> | null,
  ): { met: number; errands: Map<number, Set<string>> } => {
    const errands = new Map<number, Set<string>>();
    let before = new Map<number, Outsider>();
    let met = 0;
    for (let frame = 0; from + frame * PICTURE < until; frame += 1) {
      const seconds = from + frame * PICTURE;
      const next = planAt(seconds);
      if (next) goTo(...next);
      const seen = walkers(traffic, seconds);
      expect(seen.length).toBeLessThanOrEqual(MOST_WALKERS);
      expect(new Set(seen.map(({ person }) => person)).size, `twice at ${seconds}`).toBe(
        seen.length,
      );
      const now = new Map(seen.map((one) => [one.figure, one]));
      for (const [figure, one] of now) {
        const old = before.get(figure);
        if (old) {
          met += 1;
          expect(one.person).toBe(old.person);
          expect(Math.hypot(one.x - old.x, one.z - old.z)).toBeLessThan(0.3);
        } else if (frame > 0) expect(fromDoor(one)).toBeLessThan(2);
        const kinds = errands.get(one.person) ?? new Set();
        errands.set(one.person, kinds.add(one.errand?.kind ?? 'none'));
      }
      for (const [figure, old] of before)
        if (!now.has(figure)) expect(fromDoor(old)).toBeLessThan(2);
      before = now;
    }
    return { met, errands };
  };

  it('leaves everybody who they are from one door to the next, and nobody is out twice', () => {
    const crowd = crowdOn();
    crowd.goTo(12_000, 0, { anew: true, hour: 0.3 });
    // Two days, each as long as four minutes, with a plan four times a second.
    const { met, errands } = follow(crowd, [0, 480], (seconds) => {
      const day = 12_000 + seconds / 240;
      const isPlanned = seconds > 0 && Math.round(seconds * 10) % 5 === 0;
      return isPlanned ? [Math.floor(day), seconds, { hour: (0.3 + day) % 1 }] : null;
    });
    expect(met).toBeGreaterThan(20_000);
    const kinds = [...errands.values()].filter((all) => all.size > 2);
    expect(kinds.length).toBeGreaterThan(10);
  }, 60_000);

  it('sends people out again who had to come in first, although no other plan comes', () => {
    const crowd = crowdOn();
    crowd.goTo(12_000, 0, { anew: true, hour: 0.45 });
    const early = record.on(12_000, 0.45).errands;
    const late = record.on(12_000, 0.78).errands;
    const out = new Set(walkers(crowd.traffic, 20).map(({ person }) => person));
    // Those who are out with others than the ones with whom they are to go next.
    const companyOf = (errands: typeof early, id: number): string | undefined =>
      errands
        .find(({ people }) => people.includes(id))
        ?.people.toSorted()
        .join();
    const waiting = late
      .flatMap(({ people }) => people)
      .filter((id) => out.has(id) && companyOf(early, id) !== companyOf(late, id));
    expect(waiting.length).toBeGreaterThan(2);
    const { errands } = follow(crowd, [20, 420], (seconds) =>
      seconds === 20 ? [12_000, 20, { hour: 0.78 }] : null,
    );
    const kindOf = (id: number): string => late.find(({ people }) => people.includes(id))!.kind;
    const came = waiting.filter((id) => errands.get(id)?.has(kindOf(id)));
    expect(came.length / waiting.length).toBeGreaterThan(0.6);
  }, 60_000);

  it('begins with a name for everybody who was somebody else in the flight', () => {
    for (const day of [6000, 9000, 12_000]) {
      const crowd = crowdOn();
      crowd.goTo(day, 0, { anew: true });
      for (let i = 1; i < 40; i += 1) crowd.goTo(day + 60 * i, i / 4, { fast: true });
      const { traffic } = crowd;
      const last = new Map(walkers(traffic, 10).map(({ figure, person }) => [figure, person]));
      const count = (id: number): number => [...last.values()].filter((one) => one === id).length;
      const now = day + 60 * 40;
      crowd.goTo(now, 10, {});
      for (const { figure, person } of walkers(traffic, 10)) {
        const { arrivedDay, end } = state.people[person]!;
        expect(arrivedDay <= now && (!end || end.day > now)).toBe(true);
        const was = last.get(figure);
        if (was === undefined || was === person) continue;
        // Only a name that two had, or one of somebody who is gone, is given up.
        const { end: ended } = state.people[was]!;
        expect(count(was) > 1 || (ended && ended.day <= now) || !hasBed(was, now)).toBeTruthy();
      }
      follow(crowd, [10, 60], () => null);
    }
  }, 60_000);

  it('sends everybody home as themselves when the years stop, although no other plan comes', () => {
    let [reached, renamed] = [0, 0];
    for (let day = 4000; day <= 14_000; day += 1000) {
      const crowd = crowdOn();
      const { traffic } = crowd;
      crowd.goTo(day, 0, { anew: true, hour: 0.69 });
      for (let i = 1; i < 40; i += 1) crowd.goTo(day + 60 * i, i / 4, { fast: true, hour: 0.69 });
      const last = new Map(walkers(traffic, 10).map(({ figure, person }) => [figure, person]));
      const now = day + 60 * 40;
      crowd.goTo(now, 10, { hour: 0.69 });
      const { errands, homes } = record.on(now, 0.69);
      const wanted = new Set(errands.flatMap(({ people }) => people));
      const seen = new Map<number, Outsider[]>();
      for (let seconds = 10; seconds < 400; seconds += 0.25)
        for (const one of walkers(traffic, seconds))
          seen.set(one.figure, [...(seen.get(one.figure) ?? []), one]);
      for (const [figure, way] of seen) {
        const { person } = way[0]!;
        const isRenamed = last.has(figure) && last.get(figure) !== person;
        if (!last.has(figure) || (wanted.has(person) && !isRenamed)) continue;
        // Whoever was at a door already is behind it before long, and says nothing until then.
        // Two who go through the lock one after the other take longer than somebody alone.
        const [start, stop] = [way[0]!, way.at(-1)!];
        const goesIn =
          !start.errand &&
          fromDoor(start) < 4 &&
          Math.hypot(start.x - stop.x, start.z - stop.z) < 5;
        if (way.length < 60) continue;
        const text = `${person} on day ${now}`;
        if (goesIn && way.length < 160) {
          expect(fromDoor(stop), text).toBeLessThan(0.5);
          expect(way.filter(({ errand, there }) => errand || there).length, text).toBe(0);
          continue;
        }
        expect(way.filter(({ errand }) => errand?.kind !== 'home').length, text).toBe(0);
        expect(way.filter(({ there }) => there !== null).length, text).toBe(0);
        const end = way.at(-1)!;
        // A group goes to the door of one of them.
        const { people, home } = end.errand!;
        expect(
          people.map((id) => homes.get(id)),
          text,
        ).toContain(home);
        const { passage } = places.of({ structure: home }, person)!;
        const away = passage!.points.map(([x, , z]) => Math.hypot(x - end.x, z - end.z));
        expect(Math.min(...away), text).toBeLessThan(2);
        reached += 1;
        if (isRenamed) renamed += 1;
      }
    }
    expect(reached).toBeGreaterThan(20);
    expect(renamed).toBeGreaterThan(4);
  }, 60_000);
});

describe('two who live in different houses', () => {
  it('part behind one door, and do not change their minds about which', () => {
    const day = 12_000;
    const { homes, living, idle } = record.on(day, 0.5);
    const grown = [...homes].filter(
      ([id, house]) => house >= 0 && looksOn(day)(id).ageYears > 20 && idle.has(house),
    );
    let pairs = 0;
    for (let i = 0; i + 1 < grown.length && pairs < 12; i += 2) {
      const [[one, home], [other, second]] = [grown[i]!, grown[i + 1]!];
      const goal = grown.at(-1 - i)![1];
      if (home === second || goal === home || goal === second) continue;
      pairs += 1;
      const { traffic } = crowdOn();
      const errand: Errand = {
        ...{ kind: 'visit', people: [one, other], home, about: one, to: { structure: goal } },
      };
      const planAt = (seconds: number, errands: Errand[]): void =>
        traffic.plan(
          {
            ...{ outings: { errands, homes, idle, living }, seconds, anew: seconds === 0 },
            ...{ near: { x: 0, z: 0 }, fast: false, stands: () => true },
            bondOf: bondsOn(state, day),
          },
          looksOn(day),
        );
      planAt(0, [errand]);
      const ends = new Set<number>();
      for (let seconds = 0.25; seconds < 60; seconds += 0.25) {
        if (seconds >= 5 && seconds % 1 === 0) planAt(seconds, []);
        for (const { errand: now } of walkers(traffic, seconds))
          if (now?.kind === 'home') ends.add(now.home);
      }
      expect([...ends].filter((house) => house !== home)).toEqual([]);
    }
    expect(pairs).toBeGreaterThan(5);
  });
});

describe('the height of somebody outside', () => {
  /** Meters from the sole to the hood. */
  const tall = ({ variant, scale }: Outsider): number => STATURES[variant]!.meters * scale;

  it('is their own, and only age makes a child of them', () => {
    const heights = new Map<number, number>();
    let [short, children] = [0, 0];
    for (let day = 4000; day < 16_000; day += 500) {
      const { traffic, goTo } = crowdOn();
      // School begins at this hour.
      goTo(day, 0, { anew: true, hour: 0.33 });
      for (const one of walkers(traffic, 0)) {
        const { ageYears, height } = looksOn(day)(one.person);
        expect(tall(one)).toBeCloseTo(1.75 * height, 6);
        const version = ageYears < 7.5 ? 1 : ageYears < 14 ? 2 : 0;
        expect(one.variant, `${one.person} at ${ageYears}`).toBe(version);
        if (ageYears < 14) children += 1;
        else if (ageYears >= 16) heights.set(one.person, height);
        // As tall as a child of thirteen, and yet a grown figure.
        if (ageYears >= 16 && height < growthAt(14)) short += 1;
      }
    }
    expect(children).toBeGreaterThan(4);
    expect(short).toBeGreaterThan(4);
    expect(new Set(heights.values()).size).toBe(heights.size);
    const women = [...heights].filter(([id]) => state.people[id]!.female).map(([, one]) => one);
    const men = [...heights].filter(([id]) => !state.people[id]!.female).map(([, one]) => one);
    const mean = (all: number[]): number => all.reduce((sum, one) => sum + one, 0) / all.length;
    expect(mean(men) / mean(women)).toBeGreaterThan(1.04);
  });

  it('comes bit by bit to a figure that becomes somebody else, whose legs do not whirl', () => {
    const { traffic, goTo } = crowdOn();
    goTo(6000, 0, { anew: true });
    let before = new Map<number, Outsider>();
    let grew = 0;
    const share = ({ motion }: Outsider): number =>
      motion && 'share' in motion ? motion.share : 0;
    for (let frame = 0; frame < 800; frame += 1) {
      const seconds = frame / 20;
      if (frame > 0 && frame % 5 === 0) goTo(6000 + frame * 12, seconds, { fast: true });
      const now = new Map(walkers(traffic, seconds).map((one) => [one.figure, one]));
      for (const [figure, one] of now) {
        const old = before.get(figure);
        if (!old) continue;
        const rises = Math.abs(tall(one) - tall(old));
        expect(rises).toBeLessThan(0.01);
        if (rises > 1e-6) grew += 1;
        // At 20 pictures a second, nobody takes a tenth of a stride from one to the next.
        if (one.variant === old.variant)
          expect(Math.abs(share(one) - share(old))).toBeLessThan(0.1);
      }
      before = now;
    }
    expect(grew).toBeGreaterThan(100);
  });
});

describe('the suit of somebody outside', () => {
  it('stays the same in sight, even if they move house, and is a new one after that', () => {
    const { traffic, goTo } = crowdOn();
    goTo(12_000, 0, { anew: true });
    const worn = new Map<number, number>();
    let [kept, changed] = [0, 0];
    // Each day has other households here. See `looksOn`.
    for (let frame = 0; frame < 3000; frame += 1) {
      const seconds = frame / 10;
      if (frame === 20) goTo(12_001, seconds, {});
      const seen = walkers(traffic, seconds);
      const now = new Set(seen.map(({ figure }) => figure));
      for (const figure of worn.keys()) if (!now.has(figure)) worn.delete(figure);
      for (const { figure, person, shade } of seen) {
        const before = worn.get(figure);
        if (before !== undefined) expect(shade).toBe(before);
        worn.set(figure, shade!);
        if (frame <= 20) continue;
        if (shade === looksOn(12_001)(person).shade) changed += 1;
        else kept += 1;
      }
    }
    expect(kept).toBeGreaterThan(100);
    expect(changed).toBeGreaterThan(100);
  });
});

describe('somebody in front of a door', () => {
  it('turns back when it has been shut, however fast the years fly', () => {
    const isHouse = (row: number): boolean => plan.placements[row]!.kind === 'house';
    let bound = 0;
    for (const day of [5000, 8000, 11_000, 14_000]) {
      const traffic = new Traffic(plan, places, flat, () => 1.1);
      const goOn = (seconds: number, more: Partial<Plan>): void =>
        traffic.plan(
          {
            ...{ outings: record.on(day, 0.4), seconds, anew: false, fast: true },
            ...{ near: { x: 0, z: 0 }, stands: () => true, bondOf: bondsOn(state, day), ...more },
          },
          looksOn(day),
        );
      goOn(0, { anew: true });
      const away = traffic.at(1).filter(({ homeward, errand }) => !homeward && errand);
      bound += away.length;
      // Nobody is at home who could be one of them.
      const outings = { ...record.on(day, 0.4), errands: [], idle: new Map() };
      goOn(1, { outings, stands: isHouse });
      const entered = new Set<number>();
      // Whoever was at the door already goes in at once.
      for (let seconds = 1; seconds < 240; seconds += 0.25) {
        // A family stops before it turns around.
        traffic.at(seconds);
        if (seconds < 15) continue;
        for (const [row, motion] of traffic.doorsAt(seconds))
          if ('share' in motion && motion.share > 0 && !isHouse(row)) entered.add(row);
      }
      expect([...entered]).toEqual([]);
    }
    expect(bound).toBeGreaterThan(4);
  });
});

describe('a town that grows', () => {
  const PICTURE = 1 / 12;
  const NOW = 40;
  /** A crowd that has been out for a while. */
  const crowd = (until: number): Traffic => {
    const { traffic, goTo } = crowdOn();
    goTo(12_000, 0, { anew: true });
    for (let seconds = PICTURE; seconds < until; seconds += PICTURE) traffic.at(seconds);
    return traffic;
  };
  const later = new Map(
    crowd(NOW + 12)
      .at(NOW + 12)
      .map((one, i) => [one.kind === 'rover' ? `rover ${i}` : one.figure, one]),
  );

  it('lets nobody walk into what was built on their way, and nobody jumps', () => {
    let built = 0;
    // The same for everybody who comes by, and dear to work out.
    const now = crowd(NOW).at(NOW);
    for (const [name, { kind, x, z, heading }] of later) {
      const house: Placement = {
        ...{ kind: 'house', variant: 0, structure: 9999, x, y: 0, z, heading, scale: 1 },
      };
      const plot = new Plot(house);
      // Nobody builds on a spot where somebody stands, or around the door of somebody else.
      if (now.some((one) => plot.holds([one.x, one.z], -2))) continue;
      if (doors.some(([doorX, , doorZ]) => plot.holds([doorX, doorZ], -4))) continue;
      if (Math.hypot(x, z) < 15) continue;
      built += 1;
      const placements = [...plan.placements, house];
      const paths = pathsAround(new Yards(placements), plan.paths);
      const grown = { ...plan, placements, paths };
      const traffic = crowd(NOW);
      let before = new Map(traffic.at(NOW).map((one) => [one.figure, one]));
      traffic.resettle(grown, new Places(grown, stones, flat));
      for (let seconds = NOW + PICTURE; seconds < NOW + 45; seconds += PICTURE) {
        const all = traffic.at(seconds);
        for (const one of all) {
          const inside = plot.holds([one.x, one.z], 0.6);
          expect(inside, `${one.kind} ${one.figure} at ${seconds}, ${name} ${kind}`).toBe(false);
          const old = before.get(one.figure);
          if (one.kind === 'rover' || !old) continue;
          expect(Math.hypot(one.x - old.x, one.z - old.z)).toBeLessThan(0.35);
        }
        before = new Map(all.map((one) => [one.figure, one]));
      }
    }
    expect(built).toBeGreaterThan(3);
  }, 60_000);
});

describe('a way through doors', () => {
  const trip: Trip = {
    ...{ outMeters: 3.8, wayMeters: 60, inMeters: 3.8, speed: 1 },
    ...{ outOpens: 1.4, inOpens: 1.4, moving: false, gaps: [0], staySeconds: 60 },
  };

  it('leads through open doors, and hides people only behind closed ones', () => {
    let last = 0;
    for (let t = 0; t < tripSeconds(trip); t += 0.05) {
      const { atMeters, hidden, inOpen, outOpen } = momentOf(trip, t);
      expect(atMeters).toBeGreaterThanOrEqual(last);
      expect(atMeters - last).toBeLessThan(0.06);
      last = atMeters;
      if (hidden) expect(Math.min(outOpen, inOpen)).toBe(0);
      if (atMeters > 0.05 && atMeters < 3.7) expect(outOpen).toBe(1);
      if (atMeters > 63.85 && atMeters < 67.5) expect(inOpen).toBe(1);
    }
    expect(last).toBeCloseTo(67.6, 5);
    expect(momentOf(trip, tripSeconds(trip) - 1).hidden).toBe(true);
  });

  it('brings all of a group to the end where no door is, wherever they come from', () => {
    for (const outMeters of [0, 4]) {
      const trip: Trip = {
        ...{ outMeters, wayMeters: 30, inMeters: 0, speed: 1.1, outOpens: 0, inOpens: 0 },
        ...{ moving: false, gaps: [0, 0.7, 1.4], staySeconds: 5 },
      };
      for (const rank of [0, 1, 2])
        expect(momentOf(trip, tripSeconds(trip) - 0.1, rank).atMeters).toBeCloseTo(outMeters + 30);
    }
  });

  it('opens the inner door of a lock only while the outer one is shut, and once', () => {
    const lock: Trip = { ...trip, innerOpens: 1.9 };
    let most = 0;
    let wasHidden = false;
    for (let t = 30; t < tripSeconds(lock); t += 0.05) {
      const { hidden, inOpen, innerOpen } = momentOf(lock, t);
      expect(Math.min(inOpen, innerOpen)).toBe(0);
      // They stand in the lock until they can leave it on the other side.
      if (hidden && !wasHidden) expect(innerOpen).toBeGreaterThan(0.95);
      wasHidden = hidden;
      most = Math.max(most, innerOpen);
    }
    expect(most).toBe(1);
    const last = momentOf(lock, tripSeconds(lock) - 1);
    expect([last.hidden, last.inOpen, last.innerOpen]).toEqual([true, 0, 0]);
  });

  it('leads over the sill of a lock, and opens every door that has a motion', () => {
    for (const kind of ['house', 'greenhouse'] as const) {
      const { door, joints } = objectModel(kind, 0);
      const building = { ...{ kind, variant: 0, structure: null }, ...{ x: 5, y: 1, z: 2 } };
      const way = passageOf({ ...building, heading: 0.7, scale: 1 }, 3, () => 0)!;
      expect(way.openSeconds).toBe(joints!.motions.door!.seconds);
      expect(way.innerSeconds).toBe(joints!.motions.inner!.seconds);
      const heights = way.points.map(([, y]) => y);
      expect(heights[0]).toBe(0);
      expect(heights[1]).toBeCloseTo(1 + door!.at[1], 6);
      expect(heights.at(-1)).toBeCloseTo(1 + door!.at[1] + (door!.sillMeters ?? 0), 6);
    }
  });
});

describe('ways', () => {
  it('lead from every door to the square', () => {
    for (const { points } of plan.paths)
      expect(Math.hypot(points.at(-2)!, points.at(-1)!)).toBeLessThan(6);
  });

  it('lead to the front of every stone and around all the others', () => {
    const slabs = plan.placements.filter(({ kind }) => kind === 'stone');
    expect(slabs.length).toBeGreaterThan(20);
    slabs.forEach((slab, i) => {
      const { path } = places.of({ stone: stones[i]!.person }, 0)!;
      const away = Math.hypot(path[0]! - slab.x, path[1]! - slab.z);
      expect(away).toBeGreaterThan(0.8);
      expect(away).toBeLessThan(1);
      let nearest = Infinity;
      for (let k = 0; k + 3 < path.length; k += 2)
        for (let t = 0; t <= 1; t += 0.1) {
          const x = path[k]! + (path[k + 2]! - path[k]!) * t;
          const z = path[k + 1]! + (path[k + 3]! - path[k + 1]!) * t;
          for (const other of slabs)
            if (other !== slab) nearest = Math.min(nearest, Math.hypot(other.x - x, other.z - z));
        }
      expect(nearest).toBeGreaterThan(0.55);
    });
  });
});
