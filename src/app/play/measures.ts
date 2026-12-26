/**
 * Everything that can be measured about a world and its colony on a day: the value with its unit,
 * when it holds, how it came there, and why. A page shows a few of them at a glance, one of them
 * with its past, or all of them, and never a number that the simulation does not have.
 *
 * Three kinds of values are true for a day that is over. Some follow from the dates in the record,
 * such as how many people live here, and hold on the very day. Some were counted with the whole
 * town every hundred days, and say so. Some follow from the world alone. What the simulation only
 * knows of its last day, such as who is ill, is not here, and neither is what nobody knew yet.
 *
 * The readings of each field are in `measuring/`, in the order in which a visitor asks for them.
 */

import type { ColonyState } from '../../core/colony/types.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import { ASKS, DANGER, Alarms } from './measuring/alarms.ts';
import { NOW, type Draft, type Moment } from './measuring/draft.ts';
import { Past } from './measuring/past.ts';
import { reasonOf } from './measuring/reasons.ts';
import { readShips } from './measuring/ships.ts';
import { readSky } from './measuring/sky.ts';
import { readStores } from './measuring/stores.ts';
import { readPeople, readTown } from './measuring/town.ts';
import { readWorks } from './measuring/works.ts';

export type MeasureName =
  // Who lives here
  | 'people'
  | 'mood'
  | 'leaving'
  | 'strike'
  | 'illness'
  | 'births'
  | 'deaths'
  | 'arrivals'
  | 'departures'
  | 'children'
  | 'natives'
  | 'age'
  | 'houses'
  | 'council'
  | 'caution'
  | 'knowledge'
  // What is in store
  | 'food'
  | 'water'
  | 'oxygen'
  | 'parts'
  | 'electronics'
  | 'nitrogen'
  | 'metal'
  // What runs
  | 'power'
  | 'power-made'
  | 'power-needed'
  | 'power-homes'
  | 'power-greenhouses'
  | 'power-works'
  | 'reactors'
  | 'solar'
  | 'turbines'
  | 'kites'
  | 'wells'
  | 'fuel'
  | 'batteries'
  | 'frost'
  | 'balloons'
  | 'rafts'
  | 'greenhouses'
  | 'crops'
  | 'buildings'
  | 'breakdowns'
  | 'waiting'
  | 'repairs'
  // What the world does
  | 'storm'
  | 'storm-strength'
  | 'temperature'
  | 'wind'
  | 'waves'
  | 'daylight'
  | 'pressure'
  | 'air'
  | 'gravity'
  | 'radiation'
  | 'starlight'
  | 'day'
  | 'year'
  | 'ship'
  | 'ships';

/** What a measure is about. */
export type Field = 'sky' | 'town' | 'stores' | 'works';

export interface Measure {
  readonly name: MeasureName;
  readonly field: Field;
  readonly label: string;
  /** The number alone, as short as it can be: "41", "98", "−62". A word where there is none. */
  readonly value: string;
  /** What it counts: "days", "%", "°C". Empty where the value says it. */
  readonly unit: string;
  /** When it holds: "now", "at the last count", "mean of the year". */
  readonly when: string;
  /** How full or how good it is, from 0 to 1, or null where that means nothing. */
  readonly level: number | null;
  /** How much it asks for attention, from 0 for nothing to 1 for a matter of life and death. */
  readonly alarm: number;
  /**
   * How much it tells on a day on which nothing is wrong, from 0 to 1. The world has a say: wind
   * comes before cold only where it is strong enough to live by.
   */
  readonly telling: number;
  /** Why it is as it is, in the words of the record. Empty where there is nothing to tell. */
  readonly why: string;
  /**
   * Its past up to the shown day, for a small line. Empty where none is kept. The values are plain
   * numbers, not always in the unit of `value`: shares from 0 to 1, days, and kilograms.
   */
  readonly past: readonly { readonly day: number; readonly value: number }[];
}

/** What never changes about a run is found once. A changed colony is another state. */
const known = new WeakMap<ColonyState, { past: Past; alarms: Alarms }>();

function recordOf(state: ColonyState): { past: Past; alarms: Alarms } {
  let record = known.get(state);
  if (!record) {
    const past = new Past(state);
    record = { past, alarms: new Alarms(past) };
    known.set(state, record);
  }
  return record;
}

/**
 * Reads everything there is on a day. With the hour of the picture, as a share of its day, the
 * temperature is that of this hour, and without it the mean of the day.
 */
export function measuresOn(
  state: ColonyState,
  facts: PlanetFacts,
  day: number,
  clock: number | null = null,
): Measure[] {
  const { past, alarms } = recordOf(state);
  const moment: Moment = { past, facts, day, clock, sample: past.sampleOn(day) };
  const finish =
    (field: Field) =>
    (draft: Draft): Measure => ({
      unit: '',
      when: NOW,
      level: null,
      telling: 0,
      past: [],
      ...draft,
      field,
      alarm: alarms.on(draft.name, day),
      why: reasonOf(draft.name, past, facts, day),
    });
  const sky = readSky(moment).map(finish('sky'));
  // Machines run on in the record after the last person is gone, but nobody measures them.
  if (past.people.on(day) === 0) return [finish('town')(readPeople(moment)), ...sky];
  return [
    ...readTown(moment).map(finish('town')),
    ...readStores(moment).map(finish('stores')),
    ...readWorks(moment).map(finish('works')),
    ...sky,
    ...readShips(moment).map(finish('sky')),
  ];
}

/** What kills the fastest, for the case that more goes wrong at once than there are places. */
const FASTEST_FIRST: readonly MeasureName[] = [
  'frost',
  'oxygen',
  'balloons',
  'water',
  'illness',
  'food',
  'leaving',
  'fuel',
  'power',
  'crops',
  'parts',
  'mood',
  'nitrogen',
  'electronics',
  'rafts',
];

/**
 * The few measures that deserve a place at this moment. People come first and always. Whatever
 * asks for attention takes the place of what is as usual, and keeps the order of the list, so that
 * nothing changes places while somebody reads. Alarms stay for a while after their trouble, so
 * that nothing comes and goes while years pass.
 */
export function atAGlance(measures: readonly Measure[], count = 4): Measure[] {
  const worth = ({ name, alarm, telling }: Measure): number => {
    if (name === 'people') return 4;
    if (alarm < ASKS) return telling;
    const place = FASTEST_FIRST.indexOf(name);
    const speed = place < 0 ? 0 : 1 - place / FASTEST_FIRST.length;
    return (alarm < DANGER ? 1 : 2) + speed;
  };
  const chosen = new Set([...measures].sort((a, b) => worth(b) - worth(a)).slice(0, count));
  return measures.filter((measure) => chosen.has(measure));
}
