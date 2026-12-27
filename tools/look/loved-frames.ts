/**
 * The frames that the owner loves. They are the floor for every picture, so nobody changes them:
 * a view that no longer shows the same thing is drawn again and told to the owner.
 *
 * What he said about each, and how sure we are that a frame is the one he meant, stands in
 * `docs/look/choice.md`. `tools/look/loved.ts` draws them and compares them with the kept ones.
 */

import type { LabShot } from '../../src/app/lab.ts';
import { FRAMES } from './frames.ts';

export interface LovedFrame {
  name: string;
  /** What the lab loads. Frames with the same load share a page. */
  load: Record<string, unknown> & { planet: string };
  shot: LabShot;
}

type Near = NonNullable<LabShot['near']>;

/** A person who stands before a house, as in the six homes. */
const SOMEBODY: NonNullable<LabShot['stand']> = [
  {
    kind: 'walker',
    at: [0.4, 6.2],
    heading: 0.5,
    motion: { name: 'walk', share: 0, from: { name: 'stand', share: 0, kept: 1 } },
  },
];
const BEFORE_A_HOME: Near = { kind: 'house', from: [1.5, 1.75, 15.5], to: [-0.3, 2.1, 0], fov: 46 };

function home(
  world: string,
  seed: number,
  year: number,
  which: Partial<Near>,
  hour: LabShot,
): LovedFrame {
  return {
    name: `home-${world}`,
    load: { planet: world, seed, years: 80 },
    shot: { year, seconds: 20, ...hour, near: { ...BEFORE_A_HOME, ...which }, stand: SOMEBODY },
  };
}

/** Three moments of one walk against the storm, where wind has blown half of the snow away. */
const WALK: LovedFrame = {
  name: 'shore-walk',
  load: { planet: 'trappist-1e', seed: 1, years: 40 },
  shot: {
    year: 30,
    sine: 0.5,
    seconds: 20,
    storm: 3,
    near: { kind: 'house', nth: 2, from: [0, 1.45, 14.2], to: [0, 0.95, 9], fov: 40 },
    stand: [0, 1, 2].map((step) => ({
      kind: 'walker',
      at: [(step - 1) * 1.35, 9],
      heading: Math.PI / 2,
      walks: { self: { key: 7, ageYears: 34, yearsHere: 6 }, later: step * 0.2, storm: 0.8 },
    })),
  },
};

const WIND_WORLD = { planet: 'r123', seed: 4, years: 40 };
const MAREN = { planet: 'maren', seed: 1, years: 100 };
const MARS = { planet: 'mars', seed: 3, years: 60 };

/** Frames that were already the measure for the choice of the look. */
function chosen(name: string, which?: Partial<Near>): LovedFrame {
  const { setting, shot } = FRAMES.find((frame) => frame.name === name)!;
  const { planet, seed, crew, year } = setting;
  return {
    name,
    load: {
      planet: planet.id,
      custom: planet,
      seed,
      crew,
      years: 25,
      aim: { year, sine: 0.1 },
    },
    shot: which && shot.near ? { ...shot, near: { ...shot.near, ...which } } : shot,
  };
}

export const LOVED: readonly LovedFrame[] = [
  {
    name: 'wind-home',
    load: WIND_WORLD,
    shot: {
      year: 40,
      clock: 0.62,
      seconds: 20,
      near: { kind: 'house', nth: 1, from: [11, 1.7, 9], to: [1, 0.5, 1], fov: 50 },
    },
  },
  {
    name: 'wind-low-sun',
    load: WIND_WORLD,
    shot: {
      year: 40,
      clock: 0.62,
      seconds: 20,
      eye: { from: [40.61, 1.65, -36.1], to: [42.11, 0.15, -43.02], fov: 50, clearance: 2 },
    },
  },
  {
    name: 'wind-hill',
    load: WIND_WORLD,
    shot: {
      year: 40,
      clock: 0.62,
      seconds: 20,
      eye: { from: [-225.17, 2.96, -130], to: [-779.42, 52.89, -450], fov: 50 },
    },
  },
  {
    name: 'shore-bench',
    load: { planet: 'trappist-1e', seed: 4, years: 60 },
    shot: { year: 40, rest: true },
  },
  WALK,
  // Small craters near the town are filled farther out, so the town is laid out anew. This is the
  // house of the same kind that now stands before the light, with a lamp behind its window.
  home('mars', 924, 79, { id: 637, like: 'strata-born' }, { sine: 0.5 }),
  // The house that he saw stood before the star. The town is laid out anew since, and no house does
  // so now, so this eye stands at the corner from which the star is behind the roof again.
  home('trappist-1e', 1, 79, { id: 33, from: [-7.5, 1.75, 13.5] }, { sine: 0.5 }),
  home('titan', 1, 79, { nth: 9 }, { sine: 0.5 }),
  home('maren', 1, 79, { nth: 1, like: 'born' }, { sine: 0.5 }),
  home('starless', 1, 40, { nth: 1, like: 'born' }, { clock: 0.5 }),
  home('venus', 1, 10, { nth: 1, like: 'landed' }, { sine: 0.5 }),
  {
    ...home('starless', 1, 12, { nth: 1, like: 'landed' }, { clock: 0.5 }),
    name: 'night-round-window',
  },
  // He saw a home that came folded in a ship. Another kind of home stands in its place today.
  chosen('neral-window-night', { kind: 'house', like: 'house-', nth: -1 }),
  chosen('trappist-1e-town-dusk'),
  { name: 'volcano-morning', load: MAREN, shot: { year: 30, clock: 0.27, rest: true } },
  { name: 'volcano-noon', load: MAREN, shot: { year: 30, clock: 0.5, rest: true } },
  { name: 'volcano-evening', load: MAREN, shot: { year: 30, clock: 0.76, rest: true } },
  { name: 'volcano-night', load: MAREN, shot: { year: 30, clock: 0.95, rest: true } },
  { name: 'mars-space', load: MARS, shot: { year: 60, sine: 0.1, s: 0.03 } },
  { name: 'mars-above', load: MARS, shot: { year: 60, sine: 0.1, s: 0.3 } },
  // On the way down to the window of today, the star touches the rim of the valley a little earlier.
  { name: 'mars-town', load: MARS, shot: { year: 60, sine: 0.1, s: 0.56 } },
];
