import { describe, expect, it } from 'vitest';
import { GOAL, Pace, SCALES } from '../../src/view/pace.ts';

/** A computer: milliseconds of a picture that do not depend on its size, and those of a whole one. */
interface Machine {
  fixed: number;
  painted: number;
  /** Beats of the screen in a second. */
  beats: number;
}

/** Plays pictures for some seconds and returns the scale and the time of each. */
function play(
  pace: Pace,
  machineAt: Machine | ((second: number) => Machine),
  seconds: number,
  rests = true,
): { scales: number[]; times: number[]; changes: number } {
  const scales: number[] = [];
  const times: number[] = [];
  let changes = 0;
  let done = 0;
  let shown = 0;
  while (shown < seconds * 1000) {
    const machine = typeof machineAt === 'function' ? machineAt(shown / 1000) : machineAt;
    const beat = 1000 / machine.beats;
    done = Math.max(done, shown - 2 * beat) + machine.fixed + machine.painted * pace.scale ** 2;
    const next = Math.max(shown + beat, Math.ceil(done / beat - 1e-6) * beat);
    times.push(next - shown);
    if (pace.take(next - shown)) changes += 1;
    // The eye rests now and then.
    if (rests && pace.refine()) changes += 1;
    scales.push(pace.scale);
    shown = next;
  }
  return { scales, times, changes };
}

const mean = (list: readonly number[]): number =>
  list.reduce((sum, one) => sum + one, 0) / list.length;
const late = (list: readonly number[]): number =>
  // One beat too many is still smooth on a screen with 120 of them.
  list.filter((time) => time > GOAL * 1.3).length / list.length;

describe('the pace', () => {
  it.each([60, 120])('finds the finest size that a card can hold, at %i beats', (beats) => {
    for (const painted of [10, 24, 36, 50, 80]) {
      const pace = new Pace();
      play(pace, { fixed: 8, painted, beats }, 60);
      const { scales, times } = play(pace, { fixed: 8, painted, beats }, 120);
      const best = SCALES.find((scale) => 8 + painted * scale ** 2 <= GOAL * 1.03) ?? 0.5;
      expect(mean(scales), `${painted} ms`).toBeGreaterThan(best * 0.9);
      expect(mean(scales), `${painted} ms`).toBeLessThanOrEqual(best * 1.03);
      expect(late(times), `${painted} ms`).toBeLessThan(0.05);
    }
  });

  it('gives way within a second to a card that is far too slow', () => {
    const pace = new Pace();
    const { scales } = play(pace, { fixed: 20, painted: 160, beats: 60 }, 2);
    expect(scales.at(-1)).toBe(0.5);
  });

  it('helps a computer whose every picture takes longer than a pause', () => {
    const pace = new Pace();
    play(pace, { fixed: 100, painted: 900, beats: 60 }, 6);
    expect(pace.scale).toBe(0.5);
  });

  it('does not swing between two sizes', () => {
    // The finer of two steps is just too much, which a screen shows only by late pictures.
    for (const painted of [28, 32, 36, 40, 44, 48, 60]) {
      const pace = new Pace();
      play(pace, { fixed: 6, painted, beats: 60 }, 20);
      expect(play(pace, { fixed: 6, painted, beats: 60 }, 120).changes).toBeLessThanOrEqual(8);
    }
  });

  it('keeps pictures fine where fewer pixels would not help', () => {
    // A screen with 50 beats, a browser that saves power, and a slow processor.
    for (const machine of [
      { fixed: 4, painted: 8, beats: 25 },
      { fixed: 2, painted: 4, beats: 30 },
      { fixed: 80, painted: 6, beats: 60 },
    ]) {
      const pace = new Pace();
      play(pace, machine, 40);
      expect(mean(play(pace, machine, 60).scales)).toBeGreaterThan(0.9);
    }
  });

  it('survives a slow first second, a hidden page, and a single long picture', () => {
    const pace = new Pace();
    const machine = { fixed: 6, painted: 18, beats: 60 };
    play(pace, (second) => (second < 1 ? { fixed: 150, painted: 200, beats: 60 } : machine), 25);
    expect(pace.scale).toBe(1);
    expect(pace.take(30_000)).toBe(false);
    expect(pace.take(Number.NaN)).toBe(false);
    for (let i = 0; i < 300; i += 1) expect(pace.take(i % 25 === 0 ? 120 : GOAL)).toBe(false);
    expect(pace.scale).toBe(1);
  });

  it('follows a picture that becomes heavier and lighter', () => {
    const pace = new Pace();
    const light = { fixed: 6, painted: 20, beats: 60 };
    const heavy = { fixed: 10, painted: 70, beats: 60 };
    play(pace, light, 20);
    expect(pace.scale).toBe(1);
    expect(late(play(pace, heavy, 10).times.slice(-200))).toBeLessThan(0.05);
    expect(pace.scale).toBeLessThan(0.65);
    play(pace, light, 40);
    expect(pace.scale).toBe(1);
  });

  it('begins with whole pictures', () => {
    expect(new Pace().scale).toBe(1);
  });

  it('becomes finer only when the eye rests', () => {
    const pace = new Pace();
    play(pace, { fixed: 10, painted: 70, beats: 60 }, 3);
    const coarse = pace.scale;
    expect(coarse).toBeLessThan(1);
    expect(play(pace, { fixed: 3, painted: 6, beats: 60 }, 20, false).changes).toBe(0);
    expect(pace.scale).toBe(coarse);
    expect(pace.refine()).toBe(true);
    expect(pace.scale).toBeGreaterThan(coarse);
  });

  it('keeps a pixel for each point as long as pictures move, and gives it up in need', () => {
    const pace = new Pace();
    pace.least = 0.67;
    play(pace, { fixed: 20, painted: 60, beats: 60 }, 10);
    expect(pace.scale).toBe(0.69);
    play(pace, { fixed: 40, painted: 300, beats: 60 }, 10);
    expect(pace.scale).toBe(0.5);
    play(pace, { fixed: 6, painted: 20, beats: 60 }, 30);
    expect(pace.scale).toBe(1);
  });

  it('takes no single work of the page for a slow card', () => {
    const pace = new Pace();
    for (let i = 0; i < 400; i += 1) pace.take(i % 12 === 0 ? 150 : 17);
    expect(pace.scale).toBe(1);
  });

  it('comes back to a place with the size that held there', () => {
    const pace = new Pace();
    expect(pace.comeTo(0.76)).toBe(true);
    expect(pace.scale).toBe(0.76);
    expect(pace.comeTo(1)).toBe(false);
    expect(pace.scale).toBe(0.76);
  });
});
