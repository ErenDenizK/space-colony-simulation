import { describe, expect, it } from 'vitest';
import { foundShared, SharedLife, TRIAL } from '../../src/core/shared.ts';
import { makeRoom, type Body } from '../../src/view/crowd.ts';
import { curveAt, lengthOf, lineOver, pointAt } from '../../src/view/walk-line.ts';
import { Living, PICTURE_SECONDS, placeOn } from './living.ts';

/** Somebody who walks along z at a meter per second, unless something else is said. */
const body = (one: Partial<Body>): Body => ({
  ...{ group: {}, x: 0, z: 0, heading: 0, speed: 1, usual: 1, isFree: true, line: null, ticket: 0 },
  ...one,
});

describe('people who meet', () => {
  it('both go to their own right when they come toward each other', () => {
    const [one, other] = makeRoom([body({}), body({ z: 4, heading: Math.PI })]);
    expect(one!.left).toBeLessThan(0);
    expect(other!.left).toBeLessThan(0);
    // Once there is room between them, nobody goes any farther.
    const [past] = makeRoom([body({ x: -1 }), body({ z: 4, heading: Math.PI })]);
    expect(past!.left).toBeGreaterThanOrEqual(0);
  });

  it('do not stop for each other', () => {
    for (const { pace } of makeRoom([body({}), body({ z: 4, heading: Math.PI })]))
      expect(pace).toBe(1);
  });

  it('let the one behind wait, and never both', () => {
    const [ahead, behind] = makeRoom([body({ z: 0.6 }), body({})]);
    expect(ahead!.pace).toBe(1);
    expect(behind!.pace).toBeLessThan(0.5);
    const together = makeRoom([body({}), body({})]).map(({ pace }) => pace);
    expect(together.filter((pace) => pace === 1)).toHaveLength(1);
  });

  it('let whoever comes from the right go first where two ways cross', () => {
    // Whoever looks along z has the smaller x on the right.
    const [one, other] = makeRoom([body({}), body({ x: -2.5, z: 2.5, heading: Math.PI / 2 })]);
    expect(Math.min(one!.pace, other!.pace)).toBeLessThan(1);
    expect(Math.max(one!.pace, other!.pace)).toBe(1);
  });

  it('walk around whoever stands there', () => {
    const [one] = makeRoom([body({}), body({ z: 2, speed: 0, isFree: false })]);
    expect(Math.min(one!.left, one!.right)).toBeLessThan(-0.7);
    expect(one!.pace).toBe(1);
  });

  it('do not walk around somebody who stands beyond the place where they stop', () => {
    const other = body({ z: 3, speed: 0 });
    const goes = (stopsIn: number) => makeRoom([body({ stopsIn }), other])[0]!;
    expect(Math.min(goes(5).left, goes(5).right)).toBeLessThan(-0.7);
    expect(Math.min(goes(1).left, goes(1).right)).toBe(Infinity);
  });

  it('are not sent to the side on which a cart stands that their own way leads around', () => {
    const cart = body({ x: -1.6, z: 1.5, speed: 0, isFree: false, isThing: true, wide: 0.3 });
    const walker = body({ leadsAround: () => true });
    // The cart is on the right, where they would make room for whoever comes toward them.
    const [one] = makeRoom([walker, cart, body({ z: 4, heading: Math.PI })]);
    expect(one!.isShut).toEqual({ right: true });
    expect(makeRoom([walker, { ...cart, x: 1.6 }])[0]!.isShut).toEqual({ left: true });
    expect(makeRoom([walker, { ...cart, x: 2.5 }])[0]!.isShut).toBeUndefined();
  });

  it('leave those alone who go with them', () => {
    const group = {};
    const [one] = makeRoom([body({ group }), body({ group, z: 0.5 })]);
    expect(one).toMatchObject({ left: Infinity, right: Infinity, pace: 1, inFile: false });
  });
});

describe('a line that somebody walks along', () => {
  const flat = (): number => 0;

  it('takes corners in a curve, and turns back in a loop', () => {
    for (const corners of [
      [0, 0, 5, 0, 5, 5],
      [0, 0, 5, 0, 0, 0.1],
    ]) {
      const line = lineOver(corners, flat);
      const length = lengthOf(line);
      const steps = Array.from({ length: Math.floor(length / 0.1) }, (_, i) =>
        curveAt(line, i * 0.1, Math.min(0.6, i * 0.1, length - i * 0.1)),
      );
      expect(steps[0]).toEqual([0, 0]);
      const headings = steps
        .slice(1)
        .map(([x, z], i) => Math.atan2(x - steps[i]![0], z - steps[i]![1]));
      headings.slice(1).forEach((heading, i) => {
        // Nobody turns faster than that over ten centimeters.
        expect(Math.cos(heading - headings[i]!)).toBeGreaterThan(Math.cos(0.8));
      });
    }
  });

  it('keeps its ends', () => {
    const line = lineOver([1, 2, 3, 4, 3, 9], flat);
    expect(pointAt(line, 0)).toEqual([1, 0, 2]);
    expect(pointAt(line, lengthOf(line))).toEqual([3, 0, 9]);
  });
});

describe('a busy hour in the town', () => {
  /** Two bodies closer than this are inside each other, in meters. */
  const APART = 0.3;
  /** As people pass through a doorway, or get up from a bench, in seconds. */
  const MOMENT = 0.5;

  it('has nobody inside anybody else, and nobody who glides', () => {
    const { planet } = foundShared(TRIAL).experiment;
    const day = 1690;
    const { state } = new SharedLife(TRIAL).on(day);
    // Late in the afternoon many people come home while others are still out.
    const living = new Living(placeOn(planet), state, day + 1, TRIAL.daysPerDay! / 86_400);
    living.watch(PICTURE_SECONDS);
    living.skipTo(0.65);
    living.watch(1);
    const close = new Map<string, number>();
    const tooLong = new Set<string>();
    let [bodies, glides] = [0, 0];
    let before = new Map(living.people.map((one) => [one.figure, one]));
    living.watch(75, () => {
      const { people } = living;
      bodies += people.length;
      const now = new Map(people.map((one) => [one.figure, one]));
      people.forEach((one, i) => {
        const old = before.get(one.figure);
        if (old) {
          const [dx, dz] = [one.x - old.x, one.z - old.z];
          const aside = dx * Math.cos(one.heading) - dz * Math.sin(one.heading);
          const ahead = dx * Math.sin(one.heading) + dz * Math.cos(one.heading);
          if (Math.abs(aside) > 0.5 * PICTURE_SECONDS || ahead < -0.4 * PICTURE_SECONDS)
            glides += 1;
        }
        for (const other of people.slice(i + 1)) {
          const pair = `${one.figure} and ${other.figure}`;
          const away = Math.hypot(one.x - other.x, one.y - other.y, one.z - other.z);
          const seconds = away < APART ? (close.get(pair) ?? 0) + PICTURE_SECONDS : 0;
          close.set(pair, seconds);
          if (seconds > MOMENT) tooLong.add(pair);
        }
      });
      before = now;
    });
    expect(bodies).toBeGreaterThan(5000);
    expect([...tooLong]).toEqual([]);
    expect(glides / bodies).toBeLessThan(0.005);
  }, 90_000);
});
