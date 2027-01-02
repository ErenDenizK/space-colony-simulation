import { describe, expect, it } from 'vitest';
import { BenchVisit } from '../../src/view/bench-visit.ts';
import { withBuilt, isTakenApart, packMarks } from '../../src/view/marks.ts';
import { shipAwayOn } from '../../src/view/pad.ts';
import { Rooms, type Inside } from '../../src/view/rooms.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { Following, ONLY, Pace, risenBy } from '../../src/view/unfolding.ts';

describe('the pace of the years', () => {
  it('gives something that is built the same seconds at any speed', () => {
    for (const daysPerSecond of [100, 1000]) {
      const pace = new Pace();
      const risen = new Following();
      const done = 5000;
      let began = 0;
      let ended = 0;
      for (let passed = 0; passed * daysPerSecond < 9000; passed += 0.09) {
        const day = passed * daysPerSecond;
        const seconds = pace.moveTo(day, passed, true);
        const wanted = [risenBy(done, day, pace.days(2.6, 40))];
        const [share] = risen.follow(ONLY, wanted, seconds, () => 2.6);
        if (share! > 0 && began === 0) began = passed;
        if (share! >= 1 && ended === 0) ended = passed;
      }
      expect(ended - began, `${daysPerSecond} days per second`).toBeGreaterThan(2);
      expect(ended * daysPerSecond).toBeLessThan(done + 0.3 * daysPerSecond);
    }
  });

  it('calls the first moment, a jump, and a step back a new picture', () => {
    const pace = new Pace();
    expect(pace.moveTo(100, 0, false)).toBeNull();
    expect(pace.moveTo(100, 0.1, false)).toBeCloseTo(0.1);
    expect(pace.moveTo(400, 0.2, false)).toBeNull();
    expect(pace.moveTo(430, 0.3, true)).toBeCloseTo(0.1);
    expect(pace.moveTo(410, 0.4, true)).toBeNull();
  });

  it('goes on after seconds without a moment, and never jumps to what has changed since', () => {
    const pace = new Pace();
    pace.moveTo(100, 0, false);
    // The small window tells the time every four seconds.
    expect(pace.moveTo(100.01, 4, false)).toBeCloseTo(0.1);
    expect(pace.moveTo(100.01, 4.1, false)).toBeCloseTo(0.1);
  });
});

describe('what follows a share', () => {
  it('never changes faster than told, and keeps what it holds', () => {
    const one = new Following();
    const names = ['a', 'b'];
    one.follow(names, [0, 1], null, () => 1);
    const next = one.follow(
      names,
      [1, 0],
      0.1,
      () => 1,
      (row) => row === 1,
    );
    expect(next[0]).toBeCloseTo(0.15);
    expect(next[1]).toBe(1);
    expect(one.isSettled).toBe(false);
  });

  it('goes on under its name when a town that has grown gives it another row', () => {
    const lamps = new Following();
    lamps.follow(['a', 'b'], [0.1, 0.2, 0.3, 0.4], null, () => 1);
    const wanted = [1, 1, 0.3, 0.4, 0.1, 0.2];
    const next = lamps.follow(['new', 'b', 'a'], wanted, 0, () => 1);
    expect([...next]).toEqual([0, 0, 0.3, 0.4, 0.1, 0.2]);
  });
});

describe('a ship that comes and goes', () => {
  it('stands, leaves, and comes back, and waits where two visits are too close', () => {
    const days = [0, 900];
    expect(shipAwayOn(days, 300)).toBe(0);
    expect(shipAwayOn(days, 600)).toBe(1);
    expect(shipAwayOn(days, 900)).toBe(0);
    expect(shipAwayOn(days, 5000)).toBe(1);
    expect(shipAwayOn(days, 600, 300)).toBe(0);
  });
});

describe('the marks of a building under work', () => {
  it('leave all others as they were', () => {
    const packed = packMarks({ burned: true, crack: 'open', takenApart: true });
    expect(isTakenApart(withBuilt(packed, 0.3))).toBe(true);
    expect(isTakenApart(withBuilt(0, 0.3))).toBe(false);
    expect(withBuilt(packed, 1)).toBe(packed);
  });
});

describe('the bench on the heap', () => {
  const seat = { x: 0, y: 0, z: 0, heading: 0, scale: 1 } as Placement;
  const sitters = [{ person: 3, look: 0, shade: 0.1 }];
  const walking = (visit: BenchVisit, seconds: number) =>
    visit.walking(
      seconds,
      () => seat,
      () => ({ ageYears: 30, height: 1, shade: 0.5 }),
      () => 0,
    );

  it('lets somebody get up and walk away, and later come and sit down', () => {
    const visit = new BenchVisit();
    visit.fit(sitters, 0, true);
    expect(visit.seated).toEqual(sitters);
    visit.fit([], 1, false);
    expect(visit.seated).toEqual([]);
    expect(walking(visit, 1)).toHaveLength(1);
    expect(walking(visit, 1)[0]!.x).toBeLessThan(0.1);
    expect(walking(visit, 3)[0]!.x).toBeGreaterThan(2);
    visit.fit([], 8, false);
    expect(walking(visit, 8)).toEqual([]);
    visit.fit(sitters, 9, false);
    expect(walking(visit, 9.1)[0]!.x).toBeGreaterThan(3.5);
    visit.fit(sitters, 15, false);
    expect(visit.seated).toEqual(sitters);
  });

  it('leaves everybody in the suit in which they came, whoever they live with by now', () => {
    const visit = new BenchVisit();
    const [guest] = sitters;
    visit.fit(sitters, 0, false);
    const moved = [{ ...guest!, shade: 0.9 }];
    visit.fit(moved, 1, false);
    expect(walking(visit, 1)[0]!.shade).toBe(0.1);
    visit.fit(moved, 8, false);
    expect(visit.seated).toEqual(sitters);
    visit.fit([], 9, false);
    expect(walking(visit, 10)[0]!.shade).toBe(0.1);
  });

  it('lets nobody walk through whoever sits beside them', () => {
    const [near, far] = [0.3, -0.3];
    for (const seats of [
      [near, far],
      [far, near],
    ]) {
      const two = seats.map((_, i) => ({ person: i, look: i, shade: 0.1 }));
      const visit = new BenchVisit();
      const least = (from: number): number =>
        Math.min(
          ...Array.from({ length: 80 }, (_, i) => {
            const [one, other] = visit.walking(
              from + i / 12,
              (look) => ({ ...seat, x: seats[look]! }),
              () => ({ ageYears: 30, height: 1, shade: 0.5 }),
              () => 0,
            );
            return one && other ? Math.hypot(one.x - other.x, one.z - other.z) : Infinity;
          }),
        );
      visit.fit(two, 0, true);
      visit.fit([], 1, false);
      expect(least(1)).toBeGreaterThan(0.5);
      visit.fit([], 9, false);
      visit.fit(two, 10, false);
      expect(least(10)).toBeGreaterThan(0.5);
    }
  });
});

describe('people at home', () => {
  const somebody = (variant: number): Inside => ({
    key: 'person 3',
    person: 3,
    house: 7,
    placement: {
      kind: 'person',
      variant,
      structure: null,
      x: 0,
      y: 0,
      z: 0,
      heading: 0,
      scale: 1,
      host: 7,
    },
  });

  it('change only while their lamp is out, or while nobody is near', () => {
    const rooms = new Rooms();
    const watch = { atOnce: false, playing: false };
    const [child, woman] = [somebody(1), somebody(2)];
    expect(rooms.fit([child], 0, () => 1, watch)).toEqual([child]);
    expect(rooms.fit([woman], 1, () => 1, watch)).toEqual([child]);
    expect(rooms.isWaiting(7)).toBe(true);
    expect(rooms.fit([woman], 2, () => 0, watch)).toEqual([woman]);
    expect(rooms.isWaiting(7)).toBe(false);
    // Without another look, the lamp would stay out for as long as the hour stands still.
    expect(rooms.isSettled).toBe(false);
    expect(rooms.fit([], 3, () => null, watch)).toEqual([]);
    expect(rooms.isSettled).toBe(true);
  });

  it('stay when the years stop, until something else changes there', () => {
    const rooms = new Rooms();
    const [runs, rests] = [true, false].map((playing) => ({ atOnce: false, playing }));
    rooms.fit([somebody(1)], 0, () => 1, runs!);
    rooms.fit([somebody(2)], 1, () => 1, runs!);
    // The last picture of the years may come a moment after the hand.
    for (const [passed, one] of [
      [1.1, 2],
      [1.4, 3],
      [2.5, 3],
      [60, 3],
    ] as const) {
      expect(rooms.fit([somebody(one)], passed, () => 1, rests!)).toEqual([somebody(1)]);
      expect(rooms.isWaiting(7)).toBe(false);
    }
    rooms.fit([somebody(4)], 61, () => 1, rests!);
    expect(rooms.isWaiting(7)).toBe(true);
  });

  it('stay as they are while the eye turns away from them', () => {
    const rooms = new Rooms();
    const watch = { atOnce: false, playing: false };
    const [child, woman] = [somebody(1), somebody(2)];
    rooms.fit([child], 0, () => 1, watch);
    expect(rooms.fit([woman], 1, () => 1, { ...watch, isLeft: () => true })).toEqual([child]);
    expect([rooms.isWaiting(7), rooms.hasKept]).toEqual([false, true]);
    rooms.fit([woman], 2, () => 1, watch);
    expect(rooms.hasKept).toBe(false);
    expect(rooms.isWaiting(7)).toBe(true);
  });

  it('stay for some seconds while years pass', () => {
    const rooms = new Rooms();
    const watch = { atOnce: false, playing: true };
    rooms.fit([somebody(1)], 0, () => 1, watch);
    rooms.fit([somebody(2)], 1, () => 1, watch);
    expect(rooms.isWaiting(7)).toBe(false);
    rooms.fit([somebody(2)], 4, () => 1, watch);
    expect(rooms.isWaiting(7)).toBe(true);
  });
});
