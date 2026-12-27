import { describe, expect, it } from 'vitest';
import { Telling, chooseBeats } from '../../src/app/beats.ts';
import { lastDayOf, populationOn } from '../../src/app/timeline.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { lived } from '../core/lived.ts';

const runs = [0, 1, 2, 3, 6, 8, 11, 16].map((index) => lived(index).state);

describe('the moments that tell a run', () => {
  it('begin with the landing, end with the end, and are few enough to read', () => {
    for (const state of runs) {
      const beats = chooseBeats(state);
      expect(beats[0]!.text).toContain('land and open the doors');
      expect(beats.at(-1)!.day).toBe(state.outcome!.day);
      expect(beats.length).toBeGreaterThanOrEqual(5);
      expect(beats.length).toBeLessThanOrEqual(10);
      const days = beats.map(({ day }) => day);
      expect(days).toEqual([...days].sort((a, b) => a - b));
      expect(new Set(beats.map(({ text }) => text)).size).toBeGreaterThanOrEqual(beats.length - 1);
    }
  });

  it('never leave out how most people were lost', () => {
    let falls = 0;
    for (const state of runs) {
      if (state.outcome!.kind !== 'died-out') continue;
      falls += 1;
      const told = chooseBeats(state).map((beat) => `${beat.text} ${beat.after}`);
      expect(told.join('\n')).toMatch(/\d+ people die/);
    }
    expect(falls).toBeGreaterThan(1);
  });

  it('leave no long silence while something happens', () => {
    for (const state of runs) {
      const beats = chooseBeats(state);
      const longest = Math.max(...beats.slice(1).map((beat, i) => beat.day - beats[i]!.day));
      expect(longest).toBeLessThan(Math.max(0.36 * state.outcome!.day, 9 * DAYS_PER_YEAR));
    }
  });
});

describe('the pace of the telling', () => {
  it('takes a minute or a little more and never runs backward', () => {
    for (const state of runs) {
      const telling = new Telling([state], chooseBeats(state));
      expect(telling.seconds).toBeGreaterThan(35);
      expect(telling.seconds).toBeLessThan(95);
      let before = 0;
      for (let at = 0; at <= telling.seconds; at += 0.1) {
        const day = telling.dayAt(at);
        expect(day).toBeGreaterThanOrEqual(before - 1e-6);
        before = day;
      }
      expect(telling.dayAt(telling.seconds)).toBe(lastDayOf(state));
      expect(telling.dayAt(telling.secondsAt(3000))).toBeCloseTo(3000, -3);
    }
  });

  it('leaves time to read each moment while hardly any people come or go', () => {
    const [state] = runs.filter((one) => one.outcome!.kind === 'alive');
    const telling = new Telling([state!], chooseBeats(state!));
    for (const [i, beat] of telling.beats.slice(0, -1).entries()) {
      const from = telling.secondsAt(beat.day);
      const next = telling.secondsAt(telling.beats[i + 1]!.day);
      const words = `${beat.text} ${beat.after}`.split(' ').length;
      expect(next - from).toBeGreaterThan(words / 4);
      expect(populationOn(state!, telling.dayAt(from + 2))).toBeGreaterThan(0);
    }
  });
});
