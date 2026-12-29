/** Those who live behind the watched window go out, come home on foot, and never leave it empty. */

import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { answerTo } from '../../src/app/answers.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import type { BenchVisit } from '../../src/view/bench-visit.ts';
import { passageOf } from '../../src/view/doors.ts';
import { ErrandRecord } from '../../src/view/errands.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';
import type { Outsider } from '../../src/view/traffic.ts';
import { awakeAtHome, statusAt } from '../../src/view/windows.ts';
import { Living, PICTURE_SECONDS, placeOn } from './living.ts';

const planet = PRESETS[0]!;
const { state } = runColony(createExperiment(planet, 3, {}, 12));
const place = placeOn(planet);
const record = new ErrandRecord(state, stonesOf(state));
const START = 4080;

/** Puts the eye at the window of a house, without anybody being followed. */
function goTo(living: Living, house: number): void {
  living.closeUp = true;
  living.colony.near = null;
  living.colony.target = { placement: living.colony.rowOf(house)!, slot: 0 };
}
const isGrown = (person: number, day: number): boolean =>
  day - state.people[person]!.bornDay >= 16 * DAYS_PER_YEAR;
const lampOf = (living: Living): number =>
  living.told.lights[living.colony.target!.placement * MAX_LAMPS]!;
const outside = (living: Living, person: number): Outsider | undefined =>
  living.people.find((one) => one.person === person);

describe('the watched window', () => {
  /** An evening on which somebody is still at work, and the house to which they belong. */
  const findEvening = (): { living: Living; house: number; able: number[] } => {
    const living = new Living(place, state, START, 1 / 86_400);
    for (let tries = 0; tries < 30; tries += 1) {
      living.skip(3);
      living.skipTo(0.77);
      const { errands } = record.on(living.day, living.clock);
      const busy = new Set(errands.flatMap(({ people, about = -1 }) => [...people, about]));
      const { placements } = living.colony.plan;
      for (const [row, { kind, structure }] of placements.entries()) {
        if (kind !== 'house' || living.colony.rowOf(structure!) !== row) continue;
        if (!(living.told.lights[row * MAX_LAMPS]! > 0)) continue;
        // Nobody goes in or out while a house is broken.
        if (statusAt(state.structures[structure!]!, living.day) !== 'working') continue;
        const home = errands.some((one) => one.home === structure);
        const able = record.backFromWork(living.day, living.clock, 1, structure!, busy);
        if (!home && able.length > 0)
          return { living, house: structure!, able: able.map(({ people }) => people[0]!) };
      }
    }
    throw new Error('Nobody is at work in the evening.');
  };

  it('sees somebody come home from work on foot, once, and has them in the room', () => {
    const { living, house, able } = findEvening();
    const { colony } = living;
    goTo(living, house);
    living.watch(10);
    // Until the eye has come to rest, nobody is on the way.
    for (const person of able) {
      expect(outside(living, person)).toBeUndefined();
      expect(living.inRoom(house)).not.toContain(person);
    }
    const home = colony.plan.placements[colony.target!.placement]!;
    const [sin, cos] = [Math.sin(home.heading), Math.cos(home.heading)];
    const eye = new Vector3(home.x + 7 * sin, home.y + 2, home.z + 7 * cos);
    colony.seenFrom(eye);
    colony.isWatched = true;
    const start = living.passed;
    const ways: { person: number; first: Outsider; last: Outsider; from: number; to: number }[] =
      [];
    let longest = 0;
    const before = new Map<number, Outsider>();
    living.watch(150, () => {
      for (const person of able) {
        const now = outside(living, person);
        const was = before.get(person);
        if (now && !was)
          ways.push({ person, first: now, last: now, from: living.passed, to: living.passed });
        if (now) {
          const way = ways.at(-1)!;
          if (was) longest = Math.max(longest, Math.hypot(now.x - was.x, now.z - was.z));
          Object.assign(way, { last: now, to: living.passed });
          before.set(person, now);
          expect(living.inRoom(house)).not.toContain(person);
        } else before.delete(person);
      }
    });
    expect(ways).toHaveLength(1);
    const [{ person, first, last, from, to }] = ways as [(typeof ways)[number]];
    // Where they began to be there, the eye could not see them. They were beside the picture or
    // behind it, or the house itself was before them.
    const [dx, dz] = [first.x - eye.x, first.z - eye.z];
    const share = (dx * -sin + dz * -cos) / Math.hypot(dx, dz);
    const isBehindHouse = share > 0.9 && Math.hypot(dx, dz) > 12;
    expect(isBehindHouse || share < Math.cos(Math.PI / 3) + 0.02, `${share}`).toBe(true);
    // The eye has not long to wait.
    expect(to - start).toBeGreaterThan(15);
    expect(to - start).toBeLessThan(62);
    expect(longest / PICTURE_SECONDS).toBeLessThan(4);
    const door = passageOf(home, colony.target!.placement, () => home.y)!.points;
    expect(Math.min(...door.map(([x, , z]) => Math.hypot(x - last.x, z - last.z)))).toBeLessThan(1);
    expect(to - from).toBeGreaterThan(5);
    expect(first).toMatchObject({ homeward: true, errand: { kind: 'work', home: house } });
    expect(answerTo(state, { ...first, kind: 'walker' }, living.day)!.text).toContain('comes from');
    // By their habits, they would not be there, but now they have come in and are up.
    expect(awakeAtHome({ person, followed: false }, living.clock)).toBe(false);
    expect(living.inRoom(house)).toContain(person);
    expect(lampOf(living)).toBeGreaterThan(0);
  }, 120_000);

  it('is never empty because somebody goes out, and nobody is in it and outside at once', () => {
    let [left, windows] = [0, 0];
    // An evening of three minutes, so that all who have a reason set out while somebody looks.
    const pace = (0.31 * place.facts.site.dayHours) / 24 / 180;
    const { errands } = record.on(START, 0.77);
    const houses = [...new Set(errands.map(({ home }) => home))].filter((one) => one >= 0);
    for (const house of houses.slice(0, 5)) {
      const living = new Living(place, state, START, pace);
      living.skipTo(0.655);
      goTo(living, house);
      living.watch(5);
      if (living.inRoom(house).length === 0) continue;
      windows += 1;
      const seen = new Set(living.inRoom(house));
      const gone = new Set<number>();
      living.watch(90, () => {
        const inside = living.inRoom(house);
        expect(inside.length, `${house} at ${living.clock.toFixed(3)}`).toBeGreaterThan(0);
        for (const person of inside) {
          expect(outside(living, person), `${person} is in two places`).toBeUndefined();
          seen.add(person);
        }
        for (const person of seen) if (outside(living, person)) gone.add(person);
      });
      left += gone.size;
    }
    expect(windows).toBeGreaterThan(2);
    expect(left).toBeGreaterThan(0);
  }, 240_000);

  it('changes its room also on a page on which the hour stands still', () => {
    const { living, house, able } = findEvening();
    const { colony } = living;
    const { day, clock } = living;
    goTo(living, house);
    let seconds = living.passed;
    const refresh = (): void => {
      colony.moveTo(day, clock, seconds, false);
      colony.appear(true, {
        ...{ walked: seconds, seen: true, exact: false, playing: false, calm: false },
      });
    };
    refresh();
    colony.isWatched = true;
    let refreshed = 0;
    for (let i = 0; i < 200 / PICTURE_SECONDS; i += 1) {
      seconds += PICTURE_SECONDS;
      if (colony.isUnfolding) {
        refresh();
        refreshed += 1;
      }
      colony.walk(seconds, true);
    }
    expect(living.inRoom(house).some((person) => able.includes(person))).toBe(true);
    // And then it rests again.
    expect(colony.isUnfolding).toBe(false);
    expect(refreshed).toBeLessThan(300);
  }, 120_000);
});

describe('whoever is followed', () => {
  /** Somebody who goes to their circle in the evening while others of the house are at home. */
  const { errands, homes } = record.on(START, 0.77);
  const able = errands
    .filter(({ kind, home }) => kind === 'together' && home >= 0)
    .flatMap(({ people }) => people)
    .filter((person) =>
      [...homes].some(
        ([other, house]) =>
          house === homes.get(person) &&
          other !== person &&
          isGrown(other, START) &&
          awakeAtHome({ person: other, followed: false }, 0.77) &&
          !errands.some(({ people }) => people.includes(other)),
      ),
    );

  it('goes out as their day says, leaves the lamp to somebody else, and comes back', () => {
    const [person] = able as [number];
    const house = homes.get(person)!;
    const pace = (0.31 * place.facts.site.dayHours) / 24 / 420;
    const living = new Living(place, state, START, pace);
    const { colony } = living;
    colony.follow(person);
    colony.host = person;
    living.skipTo(0.63);
    goTo(living, house);
    living.watch(5);
    expect(living.inRoom(house)[0]).toBe(person);
    const reasons: string[] = [];
    let isOut = false;
    living.watch(430, () => {
      const now = outside(living, person);
      if (now && !isOut) reasons.push(`${now.errand!.kind} ${now.homeward}`);
      isOut = now !== undefined;
      if (!isOut) return;
      expect(colony.goneOut(person)).not.toBeNull();
      expect(living.inRoom(house)).not.toContain(person);
      expect(living.inRoom(house).length).toBeGreaterThan(0);
    });
    expect(reasons.length).toBeGreaterThan(0);
    expect(reasons.some((one) => one.startsWith('together'))).toBe(true);
    expect(isOut).toBe(false);
    expect(colony.goneOut(person)).toBeNull();
  }, 240_000);

  it('stays in while the years fly by', () => {
    const [person] = able as [number];
    const living = new Living(place, state, START, 1);
    const { colony } = living;
    goTo(living, homes.get(person)!);
    colony.follow(person);
    let seconds = 0;
    for (let i = 0; i < 160; i += 1) {
      seconds += 0.25;
      colony.moveTo(START - 1000 + i * 6, 0.77, seconds, true);
      colony.appear(true, {
        ...{ walked: seconds, seen: true, exact: false, playing: true, calm: false },
      });
      // A figure that was out before the flight is nobody in it, and has no errand.
      if (i > 1) expect(outside(living, person)?.errand ?? null, `picture ${i}`).toBeNull();
    }
  }, 120_000);
});

describe('an evening that does not end', () => {
  /** Lets some seconds pass at a pace and an hour of its own. */
  const pass = (
    living: Living,
    seconds: number,
    momentAt: (share: number) => { day: number; clock: number },
    { playing = false, look = (): void => undefined } = {},
  ): void => {
    const count = Math.round(seconds / PICTURE_SECONDS);
    for (let i = 1; i <= count; i += 1) {
      living.passed += PICTURE_SECONDS;
      const { day, clock } = momentAt(i / count);
      living.colony.moveTo(day, clock, living.passed, playing);
      living.colony.appear(true, {
        ...{ walked: living.passed, seen: true, exact: false, playing, calm: false },
      });
      living.colony.walk(living.passed, true);
      look();
    }
  };
  const rest = (living: Living, house: number): void => {
    const { x, y, z, heading } = living.colony.plan.placements[living.colony.rowOf(house)!]!;
    living.colony.seenFrom(
      new Vector3(x + 7.5 * Math.sin(heading), y + 2, z + 7.5 * Math.cos(heading)),
    );
    living.colony.isWatched = true;
  };

  it('has nobody come home twice where no star tells the hour', () => {
    const dark = findPreset('starless');
    const { state: town } = runColony(createExperiment(dark, 5, {}, 15));
    // The pace of the shared page. A turn of a third of a day is over after 130 seconds.
    const pace = 30 / 86_400;
    let came = 0;
    // In the last house, all who are grown up are out at first, and one of them is called home.
    for (const house of [57, 27, 28]) {
      const living = new Living(placeOn(dark), town, 5200 + 1 / 3 - 130 * pace, pace);
      const { colony } = living;
      goTo(living, house);
      living.watch(8);
      rest(living, house);
      const ways = new Map<number, number>();
      let before = new Set<number>();
      living.watch(230, () => {
        const inside = living.inRoom(house);
        const out = new Set(
          living.people.map(({ person }) => person).filter((one) => colony.homeOf(one) === house),
        );
        for (const person of out) {
          expect(inside, `${person} is in two places`).not.toContain(person);
          if (!before.has(person)) ways.set(person, (ways.get(person) ?? 0) + 1);
        }
        before = out;
      });
      for (const [person, count] of ways) expect(count, `ways of ${person}`).toBe(1);
      came += [...ways.keys()].filter((person) => living.inRoom(house).includes(person)).length;
    }
    expect(came).toBeGreaterThan(0);
  }, 240_000);

  it('leaves whoever has come home in the room when the hour is chosen by hand', () => {
    let count = 0;
    // On these days, the hour of the page is not the one that the day would have.
    for (const [day, house] of [
      [4092, 12],
      [4092, 25],
      [4128, 25],
    ] as const) {
      const living = new Living(place, state, day, 1 / 86_400);
      const at = (clock: number) => () => ({ day, clock });
      pass(living, 1, at(0.77));
      goTo(living, house);
      pass(living, 5, at(0.77));
      rest(living, house);
      const before = new Set(living.inRoom(house));
      pass(living, 90, at(0.77));
      const came = living.inRoom(house).filter((person) => !before.has(person));
      count += came.length;
      for (const clock of [0.79, 0.84, 0.88, 0.7])
        pass(living, 12, at(clock), {
          look: () => {
            for (const person of came) {
              expect(outside(living, person), `${person} at ${clock}`).toBeUndefined();
              expect(living.inRoom(house), `at ${clock}`).toContain(person);
            }
          },
        });
    }
    expect(count).toBeGreaterThan(0);
  }, 240_000);

  it('keeps the lamp of the watched room lit while time plays slowly', () => {
    const { dayHours } = place.facts.site;
    for (const house of [48, 12, 50]) {
      const living = new Living(place, state, START, 1 / 86_400);
      living.skipTo(0.655);
      goTo(living, house);
      const { colony } = living;
      const { resident } = colony;
      colony.follow(resident);
      colony.host = resident;
      const { day, clock } = living;
      const evening = 0.24;
      let [dark, isOut] = [0, 0];
      pass(
        living,
        150,
        (share) => ({
          day: day + (share * evening * dayHours) / 24,
          clock: clock + share * evening,
        }),
        {
          playing: true,
          look: () => {
            if (outside(living, resident!)) isOut += 1;
            if (living.inRoom(house).length > 0 && lampOf(living) < 0.05) dark += 1;
          },
        },
      );
      expect(isOut, `house ${house}`).toBeGreaterThan(100);
      // It is dark for a moment whenever the people in the room change.
      expect(dark * PICTURE_SECONDS, `house ${house}`).toBeLessThan(5);
    }
  }, 240_000);

  it('calls somebody home if all who are grown up are out already', () => {
    const house = 23;
    const living = new Living(place, state, START, (0.24 * place.facts.site.dayHours) / 24 / 150);
    living.skipTo(0.715);
    goTo(living, house);
    const wasOut = living.people
      .filter(({ person }) => living.colony.homeOf(person) === house && isGrown(person, START))
      .map(({ person }) => person);
    expect(wasOut.length).toBeGreaterThan(0);
    living.watch(8);
    expect(living.people.some(({ person, homeward }) => wasOut.includes(person) && homeward)).toBe(
      true,
    );
    // Without that, they would stay out for the whole evening.
    let isBack = false;
    living.watch(130, () => {
      const inside = living.inRoom(house);
      isBack ||= inside.some((person) => wasOut.includes(person));
      if (isBack) expect(inside.length, `at ${living.clock.toFixed(3)}`).toBeGreaterThan(0);
    });
    expect(isBack).toBe(true);
  }, 240_000);
});

describe('a small child whom nobody could see', () => {
  it('does not take the lamp at the front, or somebody who comes later would not have it', () => {
    const [house, day] = [17, 3200];
    const living = new Living(place, state, day, 1 / 86_400);
    living.skipTo(0.7);
    goTo(living, house);
    living.watch(9);
    const up = [...record.on(living.day, living.clock).homes]
      .filter(([, home]) => home === house)
      .map(([person]) => person)
      .filter((person) => awakeAtHome({ person, followed: false }, living.clock))
      .filter((person) => living.colony.goneOut(person) === null);
    expect(up).toHaveLength(1);
    expect(living.day - state.people[up[0]!]!.bornDay).toBeLessThan(2 * DAYS_PER_YEAR);
    expect(living.inRoom(house)).toEqual([]);
    expect(lampOf(living)).toBe(0);
  }, 60_000);
});

describe('whoever sits on the bench', () => {
  it('is out for the page as well', () => {
    const living = new Living(place, state, START, 1 / 86_400);
    const { colony } = living;
    living.skipTo(0.77);
    goTo(living, 23);
    colony.follow(22);
    colony.host = 22;
    const { visit } = colony as unknown as { visit: BenchVisit };
    let seated = 0;
    living.watch(60, () => {
      const isSeated = visit.seated.some(({ person }) => person === 22);
      if (!isSeated) return;
      seated += 1;
      expect(living.inRoom(23)).not.toContain(22);
      expect(colony.goneOut(22)).toEqual({ homeward: false });
    });
    expect(seated).toBeGreaterThan(0);
  }, 120_000);
});
