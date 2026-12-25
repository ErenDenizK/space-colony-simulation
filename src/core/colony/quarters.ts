/**
 * The quarters of a town: thirty houses that stand together, and what they get when something
 * is scarce.
 *
 * A small colony shares a shortage. A town cannot switch off a third of every lamp, so it serves
 * one quarter after another, and the order hardly ever changes. The systems that hand out warmth,
 * spares, and food ask here who bears a shortage. All numbers are invented.
 */

import { currentHome } from './colony.ts';
import {
  STEP_DAYS,
  DAYS_PER_YEAR,
  type ColonyEvent,
  type ColonyState,
  type Grievance,
  type Person,
  type Quarter,
  type Structure,
} from './types.ts';

/** Houses that were built one after another and share a gate. */
export const QUARTER_HOUSES = 30;
/** How much more than the mean the very last goes without, and how much less the very first. */
const SLOPE = 0.9;
/** Share of their work that people keep for themselves behind a shut gate. */
export const KEPT_BEHIND_GATE = 0.4;

export function quarterOfHouse(house: Structure): number {
  return Math.floor((house.number - 1) / QUARTER_HOUSES);
}

/** The quarter where someone sleeps, or null without a home. */
export function quarterOf(state: ColonyState, person: Person): number | null {
  const home = currentHome(person);
  return home === null ? null : quarterOfHouse(state.structures[home]!);
}

/** How the log begins to tell that a quarter is locked in with a fever. */
export const LOCKED = 'The council locks the gate';

/** What a complaint in the log says, and how the report repeats it when all is over. */
export const GRUDGES: Record<Grievance, { says: string; told: string }> = {
  repairs: { says: 'wait longest for spares', told: 'which had always waited longest for spares' },
  warmth: { says: 'goes cold first', told: 'which had always gone cold first' },
  food: { says: 'gets its share last', told: 'which had always been fed last' },
  sickness: { says: 'who locked the gate', told: 'which the town had once locked in with a fever' },
};

const ORDINALS: readonly string[] = [
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
  'eleventh',
  'twelfth',
];

export function nameOfQuarter(id: number): string {
  const count = id + 1;
  const ending = count % 10 === 1 ? 'st' : count % 10 === 2 ? 'nd' : count % 10 === 3 ? 'rd' : 'th';
  return `the ${ORDINALS[id] ?? `${count}${count % 100 > 10 && count % 100 < 14 ? 'th' : ending}`} quarter`;
}

/** The quarter that the council's leader calls home, or null. */
export function seatOf(state: ColonyState): number | null {
  const { leader } = state.society.council;
  return leader === null ? null : quarterOf(state, state.people[leader]!);
}

/** True when a quarter left to live on its own. It takes machines along, and a ship does not. */
export function isSplit(event: ColonyEvent): boolean {
  return event.kind === 'departure' && event.structures.length > 0;
}

/**
 * Quarters in the order in which the council serves them: its leader's own, and then the oldest,
 * which lies next to the stores. Whoever has shut the gate takes a fair share and stands aside.
 */
export function inTurn(state: ColonyState): Quarter[] {
  const seat = seatOf(state);
  return state.town.quarters
    .filter((quarter) => quarter.shut === null)
    .sort((a, b) => Number(b.id === seat) - Number(a.id === seat) || a.id - b.id);
}

/**
 * Deals out a shortage: how much each quarter goes without, when the whole town lacks `missing`
 * of something. The later its turn, the more it goes without. The sum stays the same, because
 * the middle of the queue stands for the mean. Whoever is not in the queue bears the mean.
 */
export function dealOut(state: ColonyState, missing: number): (quarter: number | null) => number {
  const { quarters, lots } = state.town;
  if (missing <= 0 || lots !== null || quarters.length < 2) return () => missing;
  const open = inTurn(state);
  const all = open.reduce((sum, { people }) => sum + people, 0);
  // Nobody can go without more than everything.
  const slope = Math.min(SLOPE, 1 / missing - 1);
  const borne = new Map<number, number>();
  let before = 0;
  for (const { id, people } of open) {
    const place = (before + people / 2) / all;
    borne.set(id, missing * (1 + slope * (2 * place - 1)));
    before += people;
  }
  return (quarter) => (quarter === null ? missing : (borne.get(quarter) ?? missing));
}

/** Writes down for this step how much more each quarter goes without than the mean of the town. */
export function remember(
  state: ColonyState,
  grievance: Grievance,
  borne: (quarter: number) => number,
  mean: number,
): void {
  const { quarters } = state.town;
  if (quarters.length < 2) return;
  for (const quarter of quarters)
    quarter.behind[grievance] +=
      (Math.max(0, borne(quarter.id) - mean) * STEP_DAYS) / DAYS_PER_YEAR;
}
