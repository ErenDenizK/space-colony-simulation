import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import type { Errand, ErrandKind, Goal } from '../../src/view/errands.ts';
import { Places } from '../../src/view/places.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import { STRANGERS } from '../../src/view/stance.ts';
import { Traffic, type Outsider } from '../../src/view/traffic.ts';
import { PICTURE_SECONDS } from './living.ts';

const { state } = runColony(createExperiment(PRESETS[0]!, 5, {}, 45));
const stones = stonesOf(state);
const flat = (): number => 0;
const plan = planSettlement(state.structures, () => ({ y: 0, steep: false }), 'lanes', 0, 'mars', {
  glow: null,
  giant: null,
  scale: 1,
  stones: stones.map(({ day }) => ({ day, size: 1 })),
});

const rowsOf = (kind: string): number[] =>
  plan.placements.flatMap((p) => (p.kind === kind && p.structure !== null ? [p.structure] : []));

/** Two groups of each house have the same errand, such as the way to school in the morning. */
function everybody(
  kind: ErrandKind,
  to: Goal,
  anew: boolean,
): { traffic: Traffic; groups: number } {
  const traffic = new Traffic(plan, new Places(plan, stones, flat), flat, () => 1.1);
  const errands = rowsOf('house').flatMap((home, i): Errand[] =>
    [0, 1].map((nth) => ({
      ...{ kind, home, to },
      people: Array.from({ length: 1 + ((i + nth) % 3) }, (_, k) => 10 * (2 * i + nth) + k),
    })),
  );
  traffic.plan(
    {
      outings: { errands, idle: new Map(), homes: new Map(), living: 500 },
      ...{ seconds: 0, anew, fast: false },
      ...{ near: { x: 0, z: 0 }, stands: () => true, bondOf: () => STRANGERS },
    },
    () => ({ ageYears: 30, height: 1, shade: 0.5 }),
  );
  return { traffic, groups: errands.length };
}

interface Seen {
  /** The longest that two bodies were in one place, and that somebody stood, in seconds. */
  together: number;
  stood: number;
  /** Figures that went into the building, and all that were outside. */
  entered: number;
  figures: number;
}

/** Looks at everybody for five minutes. */
function watch(traffic: Traffic): Seen {
  const near = new Map<string, number>();
  const stood = new Map<number, number>();
  let [longest, most, entered] = [0, 0, 0];
  let before = new Map<number, Outsider>();
  for (let picture = 1; picture < 300 / PICTURE_SECONDS; picture += 1) {
    const people = traffic.at(picture * PICTURE_SECONDS).filter(({ kind }) => kind === 'walker');
    for (const [i, one] of people.entries()) {
      const old = before.get(one.figure);
      const isStanding = old && Math.hypot(one.x - old.x, one.z - old.z) < 0.01;
      stood.set(one.figure, isStanding ? stood.get(one.figure)! + PICTURE_SECONDS : 0);
      longest = Math.max(longest, stood.get(one.figure)!);
      for (const other of people.slice(i + 1)) {
        const pair = `${one.figure} ${other.figure}`;
        const isIn = Math.hypot(one.x - other.x, one.z - other.z) < 0.3;
        near.set(pair, isIn ? (near.get(pair) ?? 0) + PICTURE_SECONDS : 0);
        most = Math.max(most, near.get(pair)!);
      }
    }
    const now = new Map(people.map((one) => [one.figure, one]));
    for (const [figure, { homeward }] of before) if (!now.has(figure) && !homeward) entered += 1;
    before = now;
  }
  return { together: most, stood: longest, entered, figures: stood.size };
}

/** As long as two people take to pass each other in a doorway, in seconds. */
const MOMENT = 1;

describe('a door that everybody uses', () => {
  it('has a line before it, and nobody inside anybody else', () => {
    const [structure] = rowsOf('workshop');
    const { traffic, groups } = everybody('work', { structure: structure! }, true);
    expect(groups).toBeGreaterThan(12);
    const { together, stood, entered } = watch(traffic);
    expect(together).toBeLessThan(MOMENT);
    // Whoever would have to wait for longer stays at home for now.
    expect(stood).toBeLessThan(45);
    // And yet somebody goes in there all the time.
    expect(entered).toBeGreaterThan(20);
  }, 60_000);

  it('lets one group after the other off the ship', () => {
    const { traffic } = everybody('from the ship', { place: 'pad' }, false);
    const { together, figures } = watch(traffic);
    expect(together).toBeLessThan(MOMENT);
    expect(figures).toBeGreaterThan(30);
  }, 60_000);
});
