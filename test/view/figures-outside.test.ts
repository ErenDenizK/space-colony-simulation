/** What the new looks of people outside make of a real evening, without drawing it. */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { waitOf } from '../../objects/src/body/walk.ts';
import {
  bearingOf,
  circlesAmong,
  handsOf,
  newHabit,
  pairsAmong,
  withBearing,
  type Habit,
} from '../../src/view/bearing.ts';
import { chooseFigures } from '../../src/view/figures.ts';
import type { Outsider } from '../../src/view/traffic.ts';
import { Living, PICTURE_SECONDS, placeOn } from './living.ts';
import { storedTown } from './stored.ts';

const state = storedTown('mars', 3, 12);
const START = 4080;
const WAIT = waitOf(
  {
    ...{ key: 3, female: false, ageYears: 30, bornHere: false, yearsHere: 5 },
    ...{ health: 1, morale: 0.7, tired: 0.1, suitKilograms: 40 },
  },
  { gravity: 3.7, airDensity: 0, windSpeed: 0, windHeading: 0, storm: 0, footing: 'soil' },
);

describe('an evening on Mars in a new look', () => {
  const evenings: { people: Outsider[]; day: number; seconds: number }[] = [];
  beforeAll(() => {
    chooseFigures('weight');
    const living = new Living(placeOn(PRESETS[0]!), state, START, 1 / 86_400);
    for (let evening = 0; evening < 2; evening += 1) {
      living.skip(2);
      living.skipTo(0.77);
      for (let i = 0; i < 6; i += 1) {
        living.watch(10);
        const { day } = living;
        evenings.push({ people: living.people, day, seconds: 10 * evenings.length });
      }
    }
  }, 60_000);
  afterAll(() => chooseFigures(null));

  it('lets couples and families hold hands, each hand only once', () => {
    let pairs = 0;
    for (const { people, day } of evenings) {
      const joined = pairsAmong(people, state.people, day);
      const rows = joined.flat();
      expect(new Set(rows).size).toBe(rows.length);
      for (const [row, { grips }] of handsOf(people, joined)) {
        const at = (grips.L ?? grips.R)!;
        const { x, y, z, scale } = people[row]!;
        // Within reach of an arm.
        expect(Math.hypot(at[0] - x, at[2] - z)).toBeLessThan(0.65);
        expect(at[1] - y).toBeGreaterThan(0.5 * scale);
      }
      pairs += joined.length;
    }
    expect(pairs).toBeGreaterThan(0);
  });

  it('gives everybody something to do, and not the same to all', () => {
    const manners = new Set<string>();
    for (const { people, seconds } of evenings)
      people.forEach((_, row) => {
        const { manner, looks, still } = bearingOf(people, row, {
          ageYears: 30,
          lot: 0.4,
          seconds,
        });
        manners.add(manner);
        for (const value of [...looks, still]) expect(Number.isFinite(value)).toBe(true);
      });
    for (const manner of ['walks', 'talks', 'listens']) expect(manners).toContain(manner);
  });

  it('moves nobody by a jump, whoever speaks, comes, or goes', () => {
    const living = new Living(placeOn(PRESETS[0]!), state, START, 1 / 86_400);
    living.skip(2);
    living.skipTo(0.77);
    const wait = WAIT.at(0);
    const known = new Map<number, { habit: Habit; wrists: number[]; head: number; at: number }>();
    let seconds = 0;
    let changes = 0;
    living.watch(60, () => {
      const { people } = living;
      const circles = circlesAmong(people, seconds);
      people.forEach(({ figure, person }, row) => {
        const before = known.get(figure);
        const habit = before?.habit ?? newHabit();
        const about = { ageYears: 30, lot: (person * 0.37) % 1, seconds };
        const { arms, headTurn } = withBearing(wait, bearingOf(people, row, about, circles), habit);
        const now = { wrists: [...arms.L.wrist, ...arms.R.wrist], head: headTurn[1] };
        if (before && seconds - before.at < 0.2) {
          const passed = (seconds - before.at) * 60;
          const far = Math.max(...now.wrists.map((v, i) => Math.abs(v - before.wrists[i]!)));
          // 2 m/s for a hand, and 2.5 radians in a second for a head.
          expect(far).toBeLessThan(0.034 * passed);
          expect(Math.abs(now.head - before.head)).toBeLessThan(0.042 * passed);
          if (far > 0.005) changes += 1;
        }
        known.set(figure, { habit, ...now, at: seconds });
      });
      seconds += PICTURE_SECONDS;
    });
    expect(changes).toBeGreaterThan(0);
  }, 60_000);
});
