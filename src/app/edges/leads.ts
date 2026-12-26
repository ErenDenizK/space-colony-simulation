/** Which things in the land a reading speaks of, so that somebody can go from a number to them. */

import { eventsOf } from '../../core/colony/colony.ts';
import type { ColonyState, StructureKind } from '../../core/colony/types.ts';
import { statusAt } from '../../view/windows.ts';
import type { MeasureName } from '../play/measures.ts';
import type { Thing } from '../play/things.ts';

/** Readings that count things of one kind. */
const KINDS: Partial<Record<MeasureName, StructureKind>> = {
  greenhouses: 'greenhouse',
  balloons: 'lifting-envelope',
  rafts: 'raft',
  reactors: 'reactor',
  fuel: 'reactor',
  solar: 'solar-field',
  turbines: 'wind-turbine',
  kites: 'high-kite',
  wells: 'heat-well',
  batteries: 'battery-bank',
};

/** Readings that speak of whatever is broken. */
const OF_BROKEN: ReadonlySet<MeasureName> = new Set([
  'buildings',
  'breakdowns',
  'waiting',
  'repairs',
]);

/** Houses that work, and in which nobody lives. */
function emptyHouses({ people, structures }: ColonyState, day: number): Thing[] {
  const lived = new Set(
    people
      .filter(({ arrivedDay, end }) => arrivedDay <= day && (!end || end.day > day))
      .map(({ homes }) => homes.findLast((home) => home.day <= day)?.house),
  );
  return structures
    .filter((one) => one.kind === 'house' && !lived.has(one.id) && statusAt(one, day) === 'working')
    .map(({ id }) => ({ kind: 'structure', structure: id }));
}

export function thingsOf(name: MeasureName, state: ColonyState, day: number): Thing[] {
  if (name === 'houses') return emptyHouses(state, day);
  if (name === 'council') {
    const election = eventsOf(state, 'election').findLast((event) => event.day <= day);
    const [person] = election?.people ?? [];
    return person === undefined ? [] : [{ kind: 'person', person }];
  }
  const kind = KINDS[name];
  if (!kind && !OF_BROKEN.has(name)) return [];
  const isBroken = new Map(
    state.structures
      .filter((one) => !kind || one.kind === kind)
      .map((one) => [one.id, statusAt(one, day)] as const)
      .filter(([, status]) => status === 'broken' || (kind && status === 'working'))
      .map(([id, status]) => [id, status === 'broken']),
  );
  // Whatever needs somebody comes first.
  return [...isBroken]
    .sort(([, a], [, b]) => Number(b) - Number(a))
    .map(([id]) => ({ kind: 'structure', structure: id }));
}
