/** What the town has in store, and how long it would last. */

import { oxygenShare } from '../../../core/colony/air.ts';
import { electronicsFor } from '../../../core/colony/colony.ts';
import {
  FOOD_USE,
  GREENHOUSE_WATER,
  STRUCTURE_TYPES,
  WATER_LOSS,
} from '../../../core/colony/content.ts';
import {
  OXYGEN_TARGET_DAYS,
  WATER_TARGET_DAYS,
} from '../../../core/colony/systems/life-support.ts';
import type { ColonyState, Sample, Stocks } from '../../../core/colony/types.ts';
import { clamp } from '../../../core/math.ts';
import { foodLevel } from './alarms.ts';
import { COUNTED, lasting, mass, percent, shared, type Draft, type Moment } from './draft.ts';
import type { Past } from './past.ts';

const IF_NO_MORE = `${COUNTED}, if no more came in`;
/** Until the town counts for the first time, only what came with the first ship is known. */
const LANDED = 'landed with the first ship';

/**
 * Spare parts with which the shelves are full, for each building in kilograms. As in `signs.ts`, so
 * that the number says the same as the picture.
 */
const PARTS_EACH = 600;
/** The same for electronics, as long as nobody here can build with fewer of them (invented). */
const ELECTRONICS_EACH = 40;

/** Whoever knows more needs fewer electronics for the same machine, so shelves are full sooner. */
function electronicsLevel(sample: Sample, state: ColonyState): number {
  const { electronicsKilograms, structures, technology } = sample;
  const then = { ...state, society: { ...state.society, technology } };
  const needed = electronicsFor(then, 'house') / STRUCTURE_TYPES.house.electronics;
  return electronicsKilograms / (ELECTRONICS_EACH * needed * Math.max(1, structures));
}

/** Something that lies in the stores. */
interface Stored extends Pick<Draft, 'name' | 'label' | 'telling'> {
  /** Days that it lasts, or kilograms. */
  readonly read: (sample: Sample) => number;
  readonly say: typeof lasting;
  readonly when: string;
  /** How full its store is. */
  readonly level: (sample: Sample, state: ColonyState) => number;
  /** What there was of it at the landing, or null where nobody has written that down. */
  readonly landed: (past: Past, cargo: Stocks) => number | null;
}

const STORED: readonly Stored[] = [
  {
    name: 'food',
    label: 'Food',
    telling: 0.8,
    read: ({ foodDays }) => foodDays,
    say: lasting,
    when: IF_NO_MORE,
    level: foodLevel,
    // Everybody on the first ship is grown up and eats a whole ration.
    landed: (past, { food }) => food / (past.people.on(0) * FOOD_USE),
  },
  {
    name: 'water',
    label: 'Water',
    telling: 0.4,
    read: ({ waterDays }) => waterDays,
    say: lasting,
    when: IF_NO_MORE,
    level: ({ waterDays }) => waterDays / WATER_TARGET_DAYS,
    landed: (past, { water }) =>
      water / (past.people.on(0) * WATER_LOSS + past.works(0, 'greenhouse') * GREENHOUSE_WATER),
  },
  {
    name: 'oxygen',
    label: 'Oxygen',
    telling: 0.3,
    read: ({ oxygenDays }) => oxygenDays,
    say: lasting,
    when: IF_NO_MORE,
    level: ({ oxygenDays }) => oxygenDays / OXYGEN_TARGET_DAYS,
    // What the walls lose and the first beds give back is not in the record.
    landed: () => null,
  },
  {
    name: 'parts',
    label: 'Spare parts',
    telling: 0.5,
    read: ({ partsKilograms }) => partsKilograms,
    say: mass,
    when: COUNTED,
    level: ({ partsKilograms, structures }) =>
      partsKilograms / (PARTS_EACH * Math.max(1, structures)),
    landed: (_, { parts }) => parts,
  },
  {
    name: 'electronics',
    label: 'Electronics',
    read: ({ electronicsKilograms }) => electronicsKilograms,
    say: mass,
    when: COUNTED,
    level: electronicsLevel,
    landed: (_, { electronics }) => electronics,
  },
];

/** How well the rooms are filled with nitrogen, found from the share of oxygen beside it. */
function fillingOf(share: number): number {
  return clamp((1 / share - 1) / (1 / oxygenShare(1) - 1), 0, 1);
}

export function readStores({ past, facts, day, sample }: Moment): Draft[] {
  const { state } = past;
  const cargo = state.flows['first cargo'];
  const drafts: Draft[] = [];
  for (const { name, label, telling = 0, read, say, when, level, landed } of STORED) {
    // Where people breathe the air outside, nobody stores any.
    if (name === 'oxygen' && facts.breathable) continue;
    const first = cargo ? landed(past, cargo) : null;
    if (!sample && first === null) continue;
    drafts.push({
      name,
      label,
      telling,
      ...say(sample ? read(sample) : first!),
      when: sample ? when : LANDED,
      level: sample ? clamp(level(sample, state), 0, 1) : null,
      past: past.lineOf(name, day, read, first),
      says: say,
    });
  }
  if (!sample) return drafts;
  if (!facts.breathable) {
    const filling = fillingOf(sample.oxygenShare);
    drafts.push({
      name: 'nitrogen',
      label: 'Nitrogen',
      value: percent(filling),
      unit: '% of the usual in the rooms',
      when: COUNTED,
      level: filling,
      past: past.lineOf('nitrogen', day, (one) => fillingOf(one.oxygenShare), 1),
      says: shared,
    });
  }
  const { metalShare } = sample;
  if (metalShare !== null)
    drafts.push({
      name: 'metal',
      label: 'Metal',
      value: percent(metalShare),
      unit: '% of what landed',
      when: 'the least so far',
      level: clamp(metalShare, 0, 1),
      past: past.lineOf('metal', day, (one) => one.metalShare ?? 1, 1),
      says: shared,
    });
  return drafts;
}
