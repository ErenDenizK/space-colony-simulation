/**
 * What can stand on the pier: each crate, what it weighs, and what home alone can make.
 *
 * A town makes walls, spare parts, food, air, and water by itself. It cannot make the tools that
 * make tools, bits that cut hot rock, a line for chips, fuel, medicine, or new kinds of seed, or
 * only slowly and with somebody who knows how (`crafts.ts`). So these few things carry the choice
 * at the pier through the years. All masses are engineering guesses unless a source is named.
 */

import { FOOD_USE } from './content.ts';
import { DAYS_PER_YEAR, type Crate, type Load } from './types.ts';

export interface CrateType {
  label: string;
  /** Mass aboard, with its packing. */
  kilograms: number;
  /** What it is good for, in one line for somebody who stands before it. */
  use: string;
}

/** People that one crate of food feeds for a year. */
export const FED_BY_A_CRATE = 10;
/** Kilograms of food in a crate. */
export const FOOD_IN_A_CRATE = Math.round(FED_BY_A_CRATE * FOOD_USE * DAYS_PER_YEAR);
export const SPARES_IN_A_CRATE = { parts: 4_400, electronics: 600 } as const;
/** Wells that one drill can cut before its bits are gone. */
export const WELLS_IN_A_CRATE = 6;
/** Years for which one crate of medicine would last one person. */
export const DOSES_IN_A_CRATE = 300;
/** Kinds of crops in a vault, beside the one that everybody has. */
export const SEEDS_IN_A_CRATE = 2;

export const CRATE_TYPES: Readonly<Record<Crate, CrateType>> = {
  food: {
    label: 'Food for ten people for a year',
    kilograms: FOOD_IN_A_CRATE,
    use: 'It bridges a sick harvest, and more people than the beds can feed.',
  },
  spares: {
    label: 'Spare parts',
    kilograms: SPARES_IN_A_CRATE.parts + SPARES_IN_A_CRATE.electronics,
    use: 'They become whatever breaks or is missing, as long as they last.',
  },
  reactor: {
    label: 'A reactor',
    kilograms: 8_000,
    use: '150 kilowatts for 14 years, day and night, whatever the place is like.',
  },
  drill: {
    label: 'A drill for deep wells',
    kilograms: 9_000,
    use: `Bits for ${WELLS_IN_A_CRATE} wells into hot rock. Somebody has to know how to drill.`,
  },
  'machine-tools': {
    label: 'Machine tools',
    kilograms: 5_000,
    use: 'Without them a new workshop is only a hall.',
  },
  'chip-line': {
    label: 'A line for chips',
    kilograms: 9_000,
    use: 'A town can make its own electronics, if it has 30 people and one who knows how.',
  },
  clinic: {
    label: 'A clinic',
    kilograms: 3_500,
    use: 'It stands on the first day, and not when the town finds the time.',
  },
  medicine: {
    label: 'Medicine',
    kilograms: 900,
    use: `Enough for 30 people for ${DOSES_IN_A_CRATE / 30} years.`,
  },
  'seed-vault': {
    label: 'A seed vault',
    kilograms: 1_500,
    use: 'Other kinds of crops. One sickness does not take them all.',
  },
  library: {
    label: 'Drawings and books',
    kilograms: 1_200,
    use: 'Crafts are learned faster, and even when nobody is left who could show them.',
  },
};

export const CRATES = Object.keys(CRATE_TYPES) as Crate[];

/** Mass of one more person on a first ship: a place to sleep and what they carry. */
export const BERTH_KILOGRAMS = 400;

export function countCrates(list: Load['crates']): Partial<Record<Crate, number>> {
  const counts: Partial<Record<Crate, number>> = {};
  for (const { crate, count } of list) counts[crate] = (counts[crate] ?? 0) + count;
  return counts;
}

const SEVERAL: Partial<Record<Crate, (count: number) => string>> = {
  reactor: (count) => `${count} reactors`,
  drill: (count) => `${count} drills for deep wells`,
  'machine-tools': (count) => `${count} sets of machine tools`,
  'chip-line': (count) => `${count} lines for chips`,
  clinic: (count) => `${count} clinics`,
  medicine: (count) => `medicine for 30 people for ${(count * DOSES_IN_A_CRATE) / 30} years`,
  'seed-vault': (count) => `${count} seed vaults`,
  library: (count) => `${count} chests of drawings and books`,
};

/** "2 crates of ..." would not fit a drill, so a list of crates is said by their names. */
export function sayCrates(counts: Partial<Record<Crate, number>>): string[] {
  return CRATES.flatMap((crate) => {
    const count = counts[crate] ?? 0;
    if (count === 0) return [];
    const { label } = CRATE_TYPES[crate];
    if (crate === 'food') return [`food for ${count * FED_BY_A_CRATE} people for a year`];
    if (crate === 'spares') return [`${count * 5} tonnes of spare parts`];
    const plain = label.charAt(0).toLowerCase() + label.slice(1);
    return [count === 1 ? plain : SEVERAL[crate]!(count)];
  });
}
