import { describe, expect, it } from 'vitest';
import { SINKING_DAYS, sunkAt, type RaftLife } from '../../src/view/afloat.ts';
import { cellAt, placeOf } from '../../src/core/colony/honeycomb.ts';
import { PITCH, placeOfCell } from '../../src/view/honeycomb.ts';
import {
  indexOf,
  liftAround,
  nearestCell,
  planeOf,
  ride,
  RIDE_CELLS,
  riddenAt,
  ridersOn,
  rowsBefore,
  through,
} from '../../src/view/riding.ts';
import { phaseAt, type SeaState } from '../../src/view/sea.ts';

type Wave = SeaState['swell'][number];

const wave = (length: number, heading = 0.4, amplitude = 1): Wave => {
  const number = (2 * Math.PI) / length;
  return {
    x: Math.sin(heading) * number,
    z: Math.cos(heading) * number,
    amplitude,
    frequency: Math.sqrt(9.8 * number),
    phase: 0.7,
  } as Wave;
};
const heightOf = (one: Wave, x: number, z: number, seconds: number): number =>
  one.amplitude * Math.cos(one.x * x + one.z * z + phaseAt(one, seconds));

const town = (count: number, front = 0.3): RaftLife[] =>
  Array.from({ length: count }, (_, cell) => ({
    id: cell,
    cell,
    ...placeOfCell(placeOf(cell), front),
    from: 0,
    until: Infinity,
  }));

describe('honeycomb', () => {
  it('finds the cell that a place lies in', () => {
    for (let cell = 0; cell < 37; cell += 1) {
      const { x, z } = placeOfCell(placeOf(cell), 1.1);
      for (const [dx, dz] of [
        [0, 0],
        [18, -9],
        [-12, 17],
      ] as const)
        expect(cellAt(...nearestCell(x + dx, z + dz, 1.1))).toBe(cell);
    }
  });
});

describe('riding', () => {
  it('lies on waves that are much longer than a raft', () => {
    const long = wave(480);
    for (const seconds of [0, 3, 11, 40]) {
      const plane = planeOf({ swell: [long] }, 30, -20, seconds, 0);
      expect(plane.height).toBeCloseTo(heightOf(long, 30, -20, seconds), 1);
      const slope = (heightOf(long, 31, -20, seconds) - heightOf(long, 29, -20, seconds)) / 2;
      expect(Math.abs(plane.slopeX - slope)).toBeLessThan(0.05 * long.x);
    }
  });

  it('hardly feels waves that are shorter than itself', () => {
    const short = wave(21);
    for (let seconds = 0; seconds < 12; seconds += 0.7) {
      const { height, slopeX, slopeZ } = planeOf({ swell: [short] }, 0, 0, seconds, 0);
      expect(Math.abs(height)).toBeLessThan(0.15);
      expect(Math.hypot(slopeX, slopeZ)).toBeLessThan(0.02);
    }
  });

  it('is calmer behind each row of rafts, and long waves come through', () => {
    expect(through((2 * Math.PI) / 30)).toBeLessThan(0.13);
    expect(through((2 * Math.PI) / 600)).toBeGreaterThan(0.9);
    const rafts = town(19);
    const rows = [-300, -90, 0, 90].map((along) =>
      rowsBefore(rafts, Math.sin(0.8) * along, Math.cos(0.8) * along, 0.8),
    );
    expect(rows[0]).toBeCloseTo(0, 3);
    for (let i = 1; i < rows.length; i += 1) expect(rows[i]).toBeGreaterThan(rows[i - 1]!);
    // Far behind the town, the sea is whole again.
    expect(rowsBefore(rafts, Math.sin(0.8) * 1200, Math.cos(0.8) * 1200, 0.8)).toBeLessThan(0.1);
  });

  it('leaves everything where it is without waves', () => {
    const planes = new Float32Array(RIDE_CELLS * 4);
    const rafts = town(7);
    ride(planes, ridersOn(rafts, 100, SINKING_DAYS, 0.3, 1), 100, 1e9, 0.3, null);
    const at = riddenAt(planes, 0.3, 40, 3, 30);
    [40, 3, 30].forEach((value, i) => expect(at[i]).toBeCloseTo(value, 4));
  });

  it('takes a lost raft down on its free side, and never by a jump', () => {
    const rafts = town(7).map((raft) => (raft.cell === 4 ? { ...raft, until: 1000 } : raft));
    const middle = placeOfCell(placeOf(4), 0.3);
    const away = 1 / PITCH;
    let last = 3;
    const outside: number[] = [];
    for (let day = 990; day < 1000 + SINKING_DAYS; day += 1) {
      const planes = new Float32Array(RIDE_CELLS * 4);
      ride(planes, ridersOn(rafts, day, SINKING_DAYS, 0.3, 1), day, 1e9, 0.3, null);
      const [, y] = riddenAt(planes, 0.3, middle.x, 3, middle.z);
      expect(y).toBeLessThanOrEqual(last + 1e-5);
      expect(last - y).toBeLessThan(1.4);
      last = y;
      const edge = 1 + 20 * away;
      outside.push(riddenAt(planes, 0.3, middle.x * edge, 3, middle.z * edge)[1] - y);
      expect(planes[indexOf(placeOf(1)) * 4]).toBe(0);
    }
    expect(last).toBeLessThan(-8);
    expect(outside[0]).toBeCloseTo(0, 4);
    expect(outside.at(-1)).toBeLessThan(-6);
    expect(sunkAt(Infinity, 5000)).toEqual({ depth: 0, lean: 0 });
  });
});

describe('an eye that rides with what it looks at', () => {
  const front = 0.3;
  const planes = new Float32Array(RIDE_CELLS * 4);
  const swell = { swell: [wave(90, 0.4, 1.5)] };
  const rafts = town(7, front);
  ride(planes, ridersOn(rafts, 10, SINKING_DAYS, front, 1), 10, 3e6, front, {
    state: swell,
    seconds: 4,
  });

  it('is lifted like the raft in the middle of its picture', () => {
    for (const { x, z } of rafts)
      expect(liftAround(planes, front, { x, z })).toBeCloseTo(
        riddenAt(planes, front, x, 0, z)[1],
        6,
      );
  });

  it('feels no step from raft to raft, and nothing out on the water', () => {
    let before = liftAround(planes, front, { x: -200, z: 13 });
    expect(before).toBe(0);
    let most = 0;
    for (let x = -200; x <= 200; x += 0.5) {
      const now = liftAround(planes, front, { x, z: 13 });
      expect(Math.abs(now - before)).toBeLessThan(0.08);
      most = Math.max(most, Math.abs(now));
      before = now;
    }
    expect(most).toBeGreaterThan(0.1);
  });
});
