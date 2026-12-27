import { describe, expect, it } from 'vitest';
import {
  dayOfComing,
  placeLights,
  shareOf,
  type Life,
  type Place,
  type Room,
} from '../../src/app/lights/places.ts';
import { townOf } from './lights-stand-in.ts';

const DAYS = 36_500;

function roomOf(width: number, height: number, gap = 3.4): Room {
  return { pixelsPerDay: (width - 40) / DAYS, left: -10, right: width - 10, half: height / 2, gap };
}

/** The least distance between any two places. */
function leastDistance(places: readonly Place[]): number {
  const inOrder = [...places].sort((a, b) => a.x - b.x);
  let least = Infinity;
  inOrder.forEach((one, i) => {
    for (let k = i + 1; k < inOrder.length && inOrder[k]!.x - one.x < least; k += 1)
      least = Math.min(least, Math.hypot(inOrder[k]!.x - one.x, inOrder[k]!.y - one.y));
  });
  return least;
}

/** The rule in its plainest form: everybody takes the first free place on their own spiral. */
function placeSlowly(people: readonly Life[], pixelsPerDay: number, gap: number): Place[] {
  const places: Place[] = [];
  const order = [...people].sort((a, b) => dayOfComing(a) - dayOfComing(b) || a.id - b.id);
  for (const person of order) {
    const { id, parents } = person;
    const parent = parents ? places[parents[0]!] : undefined;
    const homeY =
      (parent?.y ?? 0) * 0.88 + (shareOf(id, 'stray') - 0.5) * gap * (parent ? 3.5 : 1.5);
    const turn = shareOf(id, 'turn') * Math.PI * 2;
    const least = gap * (0.78 + 0.22 * shareOf(id, 'room'));
    for (let i = 0; !places[id]; i += 1) {
      const away = gap * 0.42 * Math.sqrt(i);
      const x = dayOfComing(person) * pixelsPerDay + Math.cos(turn + i * 2.399963) * away * 0.72;
      const y = homeY + Math.sin(turn + i * 2.399963) * away;
      if (places.every((other) => Math.hypot(other.x - x, other.y - y) >= least))
        places[id] = { x, y };
    }
  }
  return places;
}

describe('the places of the lights', () => {
  it('are the first free ones on the way of each person', () => {
    const people = townOf(700);
    const room = { ...roomOf(1200, 400), left: -100, right: 1400 };
    const { gap, places } = placeLights([people], room);
    const expected = placeSlowly(people, room.pixelsPerDay, room.gap);
    expect(gap).toBe(room.gap);
    people.forEach(({ id }) => {
      expect(places[0]![id]!.x).toBeCloseTo(expected[id]!.x, 6);
      expect(places[0]![id]!.y).toBeCloseTo(expected[id]!.y, 6);
    });
  });

  it('are inside the room and apart from each other at any size', () => {
    for (const count of [46, 1_500, 5_000])
      for (const [width, height] of [
        [1900, 128],
        [1200, 128],
        [410, 128],
        [1200, 64],
        [320, 28],
        [160, 14],
      ] as const) {
        const people = townOf(count);
        const room = roomOf(width, height);
        const { gap, places } = placeLights([people], room);
        const size = `${count} people on ${width} x ${height}`;
        expect(places[0]!.filter(Boolean).length, size).toBe(count);
        expect(gap, size).toBeLessThanOrEqual(room.gap);
        expect(leastDistance(places[0]!), size).toBeGreaterThanOrEqual(0.78 * gap - 1e-9);
        for (const [id, { x, y }] of places[0]!.entries()) {
          expect(Math.abs(y), size).toBeLessThan(room.half);
          expect(x, size).toBeGreaterThan(room.left);
          expect(x, size).toBeLessThan(room.right);
          // The years mean something, so nobody stands far from their own.
          const stray = Math.abs(x - people[id]!.arrivedDay * room.pixelsPerDay);
          expect(stray, size).toBeLessThan(height * 0.4);
        }
      }
  });

  it('are as far apart as the room allows', () => {
    const wide = placeLights([townOf(1_500)], roomOf(1900, 128));
    expect(wide.gap).toBe(3.4);
    const small = placeLights([townOf(5_000)], roomOf(320, 28));
    expect(small.gap).toBeLessThan(3.4);
    // Nothing is given away: the crowd reaches nearly to the edges.
    expect(Math.max(...small.places[0]!.map(({ y }) => Math.abs(y)))).toBeGreaterThan(10);
  });

  it('stay where they are while a colony lives on', () => {
    const later = townOf(5_000);
    for (const [width, height, before] of [
      [1200, 128, 3_000],
      [320, 28, 4_600],
    ] as const) {
      // Before, fewer had come, and some who are gone by now were still there.
      const earlier = later.slice(0, before).map((life) => ({ ...life, end: null }));
      const room = roomOf(width, height);
      const [one, other] = [placeLights([earlier], room), placeLights([later], room)];
      expect(other.gap).toBe(one.gap);
      expect(other.places[0]!.slice(0, before)).toEqual(one.places[0]);
    }
  });

  it('are the same in two futures until both part', () => {
    const people = townOf(5_000);
    const { places } = placeLights([people, people.slice(0, 900)], roomOf(1200, 64));
    expect(places[0]!.slice(0, 900)).toEqual(places[1]);
  });

  it('are found for whoever comes after the last day, and for nobody at all', () => {
    const late: Life = { id: 0, arrivedDay: 3 * DAYS, parents: null, end: null };
    const room = roomOf(320, 28);
    expect(placeLights([[late]], room).places[0]![0]!.x).toBeLessThan(room.right);
    expect(placeLights([[]], room).places).toEqual([[]]);
    expect(placeLights([], room).places).toEqual([]);
    expect(() => placeLights([[late]], { ...room, half: 0 })).toThrow(RangeError);
  });
});
