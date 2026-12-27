import { describe, expect, it } from 'vitest';
import { Rovers } from '../../src/view/rovers.ts';

/** A track of 60 meters along x that ends on the square, as `plan.paths` lays them. */
const TRACK = Float32Array.from([60, 0, 30, 0, 0, 0]);
const STEP = 0.1;

function drive(): Rovers {
  const rovers = new Rovers(() => 0);
  rovers.lay(new Map([[0, TRACK]]));
  rovers.plan(20, 0, true);
  return rovers;
}

describe('a rover', () => {
  it('turns in a loop at both ends of its track, and never on the spot', () => {
    const rovers = drive();
    let [before] = rovers.at(0);
    let [least, most] = [Infinity, 0];
    for (let seconds = STEP; seconds < 120; seconds += STEP) {
      const [now] = rovers.at(seconds);
      const turn = Math.cos(now!.heading - before!.heading);
      expect(Math.hypot(now!.x - before!.x, now!.z - before!.z)).toBeLessThan(0.5);
      expect(turn).toBeGreaterThan(Math.cos(0.6));
      least = Math.min(least, now!.x);
      most = Math.max(most, now!.x);
      before = now;
    }
    // People meet on the square, so it turns before that.
    expect(least).toBeGreaterThan(4);
    expect(most).toBeGreaterThan(55);
  });

  it('has a track of its own, however many there are', () => {
    for (let count = 4; count < 30; count += 1) {
      const rovers = new Rovers(() => 0);
      rovers.lay(
        new Map(
          Array.from({ length: count }, (_, i) => [
            i,
            Float32Array.from([60, 40 * i, 30, 40 * i, 0, 40 * i]),
          ]),
        ),
      );
      rovers.plan(500, 0, true);
      const used = rovers.at(0).map(({ z }) => Math.round(z / 40));
      expect(new Set(used).size).toBe(4);
    }
  });

  it('follows somebody at their pace, and drives on when they are gone', () => {
    const rovers = drive();
    const [start] = rovers.at(0);
    const ahead = { x: 0, z: 0 };
    const [sin, cos] = [Math.sin(start!.heading), Math.cos(start!.heading)];
    const speeds: number[] = [];
    let before = start!;
    for (let i = 1; i <= 100; i += 1) {
      // Somebody walks ahead of it at one meter per second.
      ahead.x = start!.x + sin * (6 + i * STEP);
      ahead.z = start!.z + cos * (6 + i * STEP);
      rovers.makeRoom(i <= 80 ? [ahead] : [], i * STEP, STEP);
      const [now] = rovers.at(i * STEP);
      if (i <= 80) expect(Math.hypot(ahead.x - now!.x, ahead.z - now!.z)).toBeGreaterThan(3.5);
      speeds.push(Math.hypot(now!.x - before.x, now!.z - before.z) / STEP);
      before = now!;
    }
    expect(speeds[79]).toBeGreaterThan(0.7);
    expect(speeds[79]).toBeLessThan(1.3);
    expect(speeds[99]).toBeGreaterThan(2);
  });
});
