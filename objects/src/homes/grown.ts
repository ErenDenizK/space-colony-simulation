/**
 * How the houses from the ship grow with the years.
 *
 * What people add to a house, they make in the hours that work leaves them. So a house shows how
 * many years of how many people it has held, not the date: one that stood empty stays as it came.
 */

import type { Dweller, HomeWorld } from './plan';

/** What a world lets people add: soil or ice over the house, a wide roof, or light cloth. */
export type GrownWorld = 'soil' | 'ice' | 'windy' | 'afloat';
export const GROWN_WORLDS: readonly GrownWorld[] = ['soil', 'ice', 'windy', 'afloat'];

/** Years that people lived in a house, added up, after which it has grown once and twice. */
const LIVED_YEARS = [18, 75] as const;
const DAYS_PER_YEAR = 365;
/** From here on the air is thick enough to stop most of what falls from the sky. */
const THICK_BAR = 0.25;

/** The house from the ship that an addition was cut for, in the order of `house-0` to `house-5`. */
export const CRATES = [
  { bays: 6, windows: 1 },
  { bays: 4, windows: 2 },
  { bays: 7, windows: 2 },
  { bays: 5, windows: 1 },
  { bays: 6, windows: 2 },
  { bays: 5, windows: 2 },
] as const;

export function grownWorld(world: HomeWorld): GrownWorld {
  if (world.floats) return 'afloat';
  if (world.outsideBar >= THICK_BAR) return 'windy';
  return world.icy && world.kelvin < 268 ? 'ice' : 'soil';
}

/** Name of the object that stands at the same place as `house-{crate}`. */
export const grownId = (world: GrownWorld, stage: 1 | 2, crate: number): string =>
  `grown-${world}-${stage}-${crate}`;

/** Somebody in the record, with the day on which they died or left. */
export interface Lodger extends Pick<Dweller, 'homes'> {
  end: { day: number } | null;
}

/**
 * Days on which a house has grown once and twice, or null where that never came. The second stage
 * takes the place of the first.
 */
export function grownOn(
  house: number,
  people: readonly Lodger[],
  today: number,
): [first: number | null, second: number | null] {
  const steps = people.flatMap(({ homes, end }) =>
    homes.flatMap((home, i) => {
      if (home.house !== house) return [];
      const until = Math.min(homes[i + 1]?.day ?? Infinity, end?.day ?? Infinity, today);
      return until > home.day
        ? [
            { day: home.day, more: 1 },
            { day: until, more: -1 },
          ]
        : [];
    }),
  );
  steps.sort((a, b) => a.day - b.day);
  const reached = (years: number): number | null => {
    let [left, inside, day] = [years * DAYS_PER_YEAR, 0, 0];
    for (const step of steps) {
      const lived = (step.day - day) * inside;
      if (lived >= left) return day + left / inside;
      left -= lived;
      inside += step.more;
      ({ day } = step);
    }
    return null;
  };
  return [reached(LIVED_YEARS[0]), reached(LIVED_YEARS[1])];
}
