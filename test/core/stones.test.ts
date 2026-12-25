import { describe, expect, it } from 'vitest';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { lived } from './lived.ts';

describe('stones for the dead', () => {
  const runs = [0, 1, 2, 3, 6, 8, 11].map((index) => lived(index).state);

  it('are set after each death, one by one, by somebody who is still there', () => {
    for (const state of runs) {
      let before = 0;
      for (const { person, day } of stonesOf(state)) {
        const { end } = state.people[person]!;
        expect(end!.kind).toBe('died');
        expect(day).toBeGreaterThan(end!.day);
        expect(day).toBeGreaterThan(before);
        before = day;
        expect(
          state.people.some((one) => one.arrivedDay <= day && (!one.end || one.end.day > day)),
        ).toBe(true);
      }
    }
  });

  it('are missing for the last of a colony that died out, and for nobody in one that lives', () => {
    let gone = 0;
    for (const state of runs) {
      const dead = state.people.filter(({ end }) => end?.kind === 'died');
      const without = dead.length - stonesOf(state).length;
      if (state.outcome!.kind === 'died-out') {
        gone += 1;
        expect(without).toBeGreaterThan(0);
      } else if (state.outcome!.kind === 'alive') {
        const late = dead.filter(({ end }) => end!.day > state.clock.day - 200).length;
        expect(without).toBeLessThanOrEqual(late);
      }
    }
    expect(gone).toBeGreaterThan(1);
  });
});
