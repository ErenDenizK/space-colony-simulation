/** Fires in rooms whose air holds too much oxygen. */

import { nitrogenFor, oxygenShare, loseAir } from '../air.ts';
import { chanceWithin } from '../../random.ts';
import { clamp } from '../../math.ts';
import {
  countOf,
  currentHome,
  isSpared,
  living,
  luck,
  record,
  recordDeaths,
  setStatus,
  shortageCause,
  structureName,
  structuresOf,
} from '../colony.ts';
import { STRUCTURE_KINDS } from '../content.ts';
import {
  STEP_DAYS,
  type ColonyContext,
  type ColonySystem,
  type Person,
  type Structure,
  type StructureKind,
} from '../types.ts';

/**
 * Share of oxygen up to which this model has no great fires. NASA plans for 34% in thin air and
 * tests its materials up to 37% (excerpt only). That nothing burns down below it is optimistic:
 * in thin air with 32%, things already catch fire sooner than on Earth.
 */
const SAFE_SHARE = 0.37;
/** Great fires per building and year at 50% oxygen (invented). */
const FIRES_AT_HALF = 0.0016;

/** People who are inside at an ordinary hour, besides those who live there (invented). */
const INSIDE: Partial<Record<StructureKind, number>> = {
  greenhouse: 5,
  clinic: 9,
  school: 22,
  workshop: 10,
  foundry: 10,
  'electronics-works': 18,
};

/** Great fires per building and year. Most things burn faster and faster as the share rises. */
export function fireRate(share: number): number {
  const excess = Math.max(0, share - SAFE_SHARE) / (0.5 - SAFE_SHARE);
  return FIRES_AT_HALF * excess * excess;
}

/** The building where it starts, and those that it reaches through the corridors. */
function burningRooms(context: ColonyContext, share: number): Structure[] {
  const rooms = STRUCTURE_KINDS.filter((kind) => nitrogenFor(kind) > 0)
    .flatMap((kind) => [...structuresOf(context.state, kind)])
    .sort((a, b) => a.id - b.id);
  const random = luck(context, 'fire-spread');
  if (rooms.length === 0) return [];
  const start = random.integer(0, rooms.length - 1);
  const reach = clamp((share - SAFE_SHARE) * 2.2, 0.05, 0.75);
  const burning = [rooms[start]!];
  // What was built one after another stands side by side.
  while (burning.length < 6 && burning.length < rooms.length && random.chance(reach))
    burning.push(rooms[(start + burning.length) % rooms.length]!);
  return burning;
}

/** Who does not get out. */
function caughtIn(context: ColonyContext, rooms: readonly Structure[], share: number): Person[] {
  const { state } = context;
  const people = living(state);
  const homes = new Set(rooms.filter(({ kind }) => kind === 'house').map(({ id }) => id));
  const crowd = rooms.reduce((sum, { kind }) => sum + (INSIDE[kind] ?? 0), 0);
  // A small colony does not fill its halls.
  const halls = Math.min(crowd, people.length * 0.25) / Math.max(1, people.length);
  const risk = clamp(0.2 + 1.1 * (share - SAFE_SHARE), 0.2, 0.7);
  return people.filter((person) => {
    const random = luck(context, 'fire-inside', person.id);
    const home = currentHome(person);
    const inside = random.chance(halls) || (home !== null && homes.has(home));
    return inside && random.chance(risk);
  });
}

export const fireSystem: ColonySystem = {
  id: 'fire',
  purpose: 'Lets fires break out where the air holds too much oxygen.',
  reads: ['clock', 'people', 'structures', 'air', 'shortages'],
  writes: ['air', 'structures', 'people', 'society', 'stocks', 'flows', 'log'],
  step(context) {
    const { state } = context;
    if (living(state).length === 0 || isSpared(context)) return;
    const share = oxygenShare(state.air.filling);
    const rate = fireRate(share);
    if (rate === 0) return;
    let rooms = 0;
    for (const kind of STRUCTURE_KINDS)
      if (nitrogenFor(kind) > 0) rooms += structuresOf(state, kind).length;
    if (!luck(context, 'fire').chance(chanceWithin(rate * rooms, STEP_DAYS))) return;
    const burning = burningRooms(context, share);
    const [first] = burning;
    if (!first) return;
    const caught = caughtIn(context, burning, share);
    const others = burning.length - 1;
    const event = record(state, {
      kind: 'fire',
      weight: caught.length > 0 || others > 0 ? 2 : 1,
      text: `A fire runs through ${structureName(first)}${
        others > 0 ? ` and ${countOf(others, 'building')} next to it` : ''
      }. It burns out in minutes.`,
      causes: [
        ...shortageCause(state, 'nitrogen'),
        {
          fact: `The air holds ${Math.round(100 * share)}% oxygen. In such air, a small flame outruns people.`,
        },
      ],
      structures: burning.map(({ id }) => id),
    });
    if (caught.length > 0) {
      state.air.fire = event;
      recordDeaths(context, caught, 'fire', [{ event }], 'in the fire');
    }
    for (const structure of burning) {
      // The doors are shut and the air is let out. Nothing else stops such a fire.
      loseAir(context, structure, 1);
      setStatus(state, structure, 'ruined');
      structure.condition = 0;
      structure.brokenBy = event;
    }
  },
};
