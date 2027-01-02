/**
 * Writes the job with which the looks of people outside are judged, for `tools/shoot.ts`.
 *
 *   node tools/look/outside.ts <file> [today,weight,drawn,seen] [mars,maren,titan] [m4-day,m15-day,m4-lamps,m15-lamps]
 *
 * In each picture, the same people stand in the same places before the same house: a couple, somebody
 * who tells an old neighbor something, a child of ten, somebody who walks past, and one with a small
 * child. Only their look differs, with all that belongs to it. So pairs of them can be compared.
 */

import { writeFileSync } from 'node:fs';
import type { LabShot } from '../../src/app/lab.ts';
import type { Bearing } from '../../src/view/bearing.ts';
import { FIGURE_LOOKS } from '../../src/view/figures.ts';

type Stand = NonNullable<LabShot['stand']>[number];

interface Somebody {
  key: number;
  years: number;
  female: boolean;
  skin: number;
  /** Shade of the suit. Those of one household have nearly the same. */
  shade: number;
  /** To the right of the middle and toward the eye, in meters, and where they look. */
  at: readonly [number, number];
  heading: number;
  does: Partial<Bearing>;
  /** Number of somebody whose hand they hold. */
  with?: number;
}

const stands = { still: 1 } as const;
const PEOPLE: readonly Somebody[] = [
  {
    ...{ key: 21, years: 34, female: true, skin: 5, shade: 0.02, at: [-1.62, 0], heading: 0.35 },
    ...{ does: { ...stands, manner: 'listens', looks: [0.45, 0] }, with: 1 },
  },
  {
    ...{ key: 22, years: 36, female: false, skin: 2, shade: 0.04, at: [-0.78, 0], heading: -0.3 },
    ...{ does: { ...stands, manner: 'listens', looks: [-0.5, 0] }, with: 0 },
  },
  {
    ...{ key: 12, years: 41, female: false, skin: 3, shade: 0.9, at: [0.35, -0.25], heading: 0.75 },
    does: { ...stands, manner: 'talks', looks: [0.3, 0] },
  },
  {
    ...{ key: 31, years: 79, female: true, skin: 1, shade: 0.1, at: [1.35, 0.1], heading: -0.7 },
    does: { ...stands, manner: 'listens', looks: [-0.3, 0] },
  },
  {
    ...{ key: 40, years: 10, female: true, skin: 2, shade: 0.11, at: [2.05, 0.45], heading: -0.5 },
    does: { ...stands, manner: 'waits' },
  },
  {
    ...{ key: 8, years: 28, female: true, skin: 6, shade: 0.06, at: [3.3, -0.6], heading: 1.35 },
    does: { manner: 'walks' },
  },
  {
    ...{ key: 50, years: 33, female: false, skin: 4, shade: 0.03, at: [-3.45, -0.5], heading: 0.9 },
    ...{ does: { manner: 'walks' }, with: 7 },
  },
  {
    ...{ key: 41, years: 5, female: false, skin: 4, shade: 0.035, at: [-2.75, -0.5], heading: 0.9 },
    ...{ does: { manner: 'walks' }, with: 6 },
  },
];

/** Where the middle of the group is before the house, in meters. */
const BEFORE_HOUSE = 8.5;
const STAND: NonNullable<Stand['motion']> = { name: 'stand', share: 0 };

function standing(look: string): Stand[] {
  const isNew = look !== 'today';
  return PEOPLE.map(({ key, years, female, skin, shade, at, heading, does, with: partner }) => {
    const other = partner === undefined ? undefined : PEOPLE[partner]!;
    // Today partners stand 0.7 m apart. See `stance.ts`.
    const near = !isNew && other && years > 16 && other.years > 16 ? 0.07 : 0;
    const aside = near * Math.sign((other?.at[0] ?? 0) - at[0]);
    const place: [number, number] = [at[0] + aside, BEFORE_HOUSE + at[1]];
    const self = { key, female, ageYears: years, yearsHere: 6 };
    const isStill = (does.still ?? 0) > 0.5;
    const base = { kind: 'walker', at: place, heading, shade } as const;
    // What people do with their bodies today: they walk, or they stand with both arms down.
    if (!isNew && isStill)
      return {
        ...{ ...base, variant: years < 7.5 ? 1 : years < 14 ? 2 : 0, motion: STAND },
        scale: years > 60 ? 0.95 : female ? 0.96 : 1,
      };
    const [dx, dz] = other ? [other.at[0] - at[0], other.at[1] - at[1]] : [0, 0];
    const joins = { aside: Math.atan2(dx, dz) - heading, meters: Math.hypot(dx, dz) };
    return {
      ...base,
      walks: { self, skin, does, later: (key % 7) * 0.13, ...(isNew && other && { joins }) },
    };
  });
}

/**
 * Lucks with which a town still lives after twenty years, so that its lamps burn. On
 * `r123` the hour never changes, so its pictures by day and by lamps are the same.
 */
const SEEDS: Readonly<Record<string, number>> = { mars: 3, maren: 1, titan: 2, r123: 4 };

/** Day and lamps are hours as shares of the day. */
const SHOTS: Readonly<Record<string, { away: number; fov: number; x: number; clock: number }>> = {
  'm4-day': { away: 4, fov: 42, x: 0.2, clock: 0.64 },
  'm15-day': { away: 15, fov: 21, x: 0, clock: 0.64 },
  'm4-lamps': { away: 4, fov: 42, x: 0.2, clock: 0.86 },
  'm15-lamps': { away: 15, fov: 21, x: 0, clock: 0.86 },
};

const [
  file,
  looks = FIGURE_LOOKS.join(),
  worlds = 'mars,maren,titan',
  shots = Object.keys(SHOTS).join(),
] = process.argv.slice(2);
if (!file) throw new Error('Usage: node tools/look/outside.ts <file> [looks] [worlds] [shots]');
const jobs = worlds.split(',').flatMap((planet) =>
  looks.split(',').map((look) => {
    if (!FIGURE_LOOKS.some((one) => one === look)) throw new Error(`There is no look "${look}".`);
    return {
      load: { planet, seed: SEEDS[planet] ?? 1, years: 21, width: 960, height: 600, people: look },
      shots: shots.split(',').map((name) => {
        const { away, fov, x, clock } = SHOTS[name]!;
        return {
          ...{ name: `${planet}-${name}-${look}`, year: 20, clock, storm: 0 },
          near: {
            ...{ kind: 'house', nth: 2, now: true },
            ...{ from: [x, 1.6, BEFORE_HOUSE + away], to: [x, 1, BEFORE_HOUSE], fov },
          },
          stand: standing(look),
        };
      }),
    };
  }),
);
writeFileSync(file, JSON.stringify(jobs, null, 1));
console.log(
  `${jobs.length} jobs with ${jobs.length * shots.split(',').length} pictures in ${file}`,
);
