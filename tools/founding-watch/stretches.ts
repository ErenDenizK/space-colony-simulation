/** Chooses when to look: now and then, and whenever something is due that people have to do. */

import { STRUCTURE_TYPES } from '../../src/core/colony/content.ts';
import { shareDone } from '../../src/core/colony/sites.ts';
import { STEP_DAYS, type ColonyState } from '../../src/core/colony/types.ts';

/** Something that happens at a site. */
export interface Due {
  day: number;
  /** What it is, with its plot, such as "begins 9 house". */
  why: string;
}
export interface Stretch {
  from: number;
  until: number;
  why: string[];
}

/** Shares of the labor at which an act is due, a little before it. See `UP` and `DOWN` in `works.ts`. */
const SHARES = [
  ['begins', 0.055],
  ['cloth closes', 0.335],
  ['last poles', 0.965],
] as const;
/** How exactly the day is looked for on which a share is reached. */
const DAY_STEP = 0.02;
/** So long before something is due, the eye is there already, in seconds. */
const BEFORE = 12;

/** All that is due on the sites of some states, which follow each other step by step. */
export function duesOf(states: readonly ColonyState[]): Due[] {
  const dues: Due[] = [];
  states.forEach((state, i) => {
    const { day } = state.clock;
    for (const project of state.projects) {
      const { labor } = STRUCTURE_TYPES[project.kind];
      const name = `${project.plot} ${project.kind}`;
      for (const [what, share] of SHARES) {
        if (shareDone(project, day, labor) >= share) continue;
        if (shareDone(project, day + STEP_DAYS, labor) < share) continue;
        let at = day;
        while (at < day + STEP_DAYS && shareDone(project, at, labor) < share) at += DAY_STEP;
        dues.push({ day: at, why: `${what} ${name}` });
      }
    }
    // What is done is a building from the next state on, and families move into a house.
    const before = new Set(states[i - 1]?.structures.map(({ id }) => id));
    if (i > 0)
      for (const { id, kind, plot } of state.structures)
        if (!before.has(id))
          dues.push({
            day,
            why: `${kind === 'house' ? 'moves in' : 'done'} ${plot ?? id} ${kind}`,
          });
  });
  return dues.sort((a, b) => a.day - b.day);
}

/**
 * The stretches in which to look, in their order, and none of them overlap: one every so many days,
 * and one around all that is due. `perDay` is how many seconds a day there takes.
 */
export function stretchesFor(
  dues: readonly Due[],
  {
    from,
    until,
    every,
    seconds,
    perDay,
  }: { from: number; until: number; every: number; seconds: number; perDay: number },
): Stretch[] {
  const wanted = dues.map(({ day, why }) => ({ day: day - BEFORE / perDay, why }));
  for (let day = from; day < until; day += every) wanted.push({ day, why: 'now and then' });
  const all: Stretch[] = [];
  for (const { day, why } of wanted.sort((a, b) => a.day - b.day)) {
    // Rounded, so that somebody can type it and see the same.
    const begins = Math.max(from, Number(day.toFixed(3)));
    const ends = Math.min(until, day + seconds / perDay);
    if (ends <= begins) continue;
    const last = all.at(-1);
    if (last && begins <= last.until) {
      last.until = Math.max(last.until, ends);
      last.why.push(why);
    } else all.push({ from: begins, until: ends, why: [why] });
  }
  return all;
}
