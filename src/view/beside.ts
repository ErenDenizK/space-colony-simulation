/**
 * Who gets what beside their door, and on which day.
 *
 * Nobody lives in a house for years and leaves nothing outside. Crates from the ship grow with the
 * years that people have lived in them. Coils are closed shells that nobody can add a room to, so
 * there the same years show beside the house. What broke in it stands on a rack, and what is
 * broken now lies open next to that.
 */

import { grownOn } from '../../objects/src/homes/grown.ts';
import type { ColonyState, Structure } from '../core/colony/types.ts';
import {
  MOST_PARTS,
  rackVariant,
  STAY,
  storeVariant,
  windbreakVariant,
  WORK,
} from './objects/beside.ts';
import { objectModel } from './objects/catalog.ts';
import { HOUSES } from './objects/homes.ts';
import type { WornPath } from './paths.ts';
import type { Placement } from './settlement.ts';

/** A place beside a home: to its right and in front of its middle, in meters. */
type Spot = readonly [right: number, ahead: number];

/** Where a household keeps its things, and where somebody repairs something. */
interface Spots {
  stay: Spot;
  work: Spot;
}

/**
 * Both places for each plan of a coil, clear of its walls, its windows, and the way out of its
 * door. Measured over 298 homes in three towns of 60 years on Mars.
 */
const SPOTS: Readonly<Record<'ahead' | 'aside' | 'left', Spots>> = {
  // A tower, with its door in front on the right.
  ahead: { stay: [6.8, -0.6], work: [-4.7, 4.2] },
  // A round house whose door looks to the right.
  aside: { stay: [-5.2, 4], work: [3.4, 4.6] },
  // A long house, with its door in front on the left.
  left: { stay: [5.4, 4], work: [7.9, -1.8] },
};

/** Room between such a thing and a wall, or the middle of a way, in meters. */
const FREE = { wall: 1.2, way: 0.7 };

function spotsOf(variant: number): Spots | null {
  if (!HOUSES[variant]!.includes('home-coil')) return null;
  const { door } = objectModel('house', variant);
  if (!door) return null;
  if (door.heading > 1) return SPOTS.aside;
  return door.at[0] > 0 ? SPOTS.ahead : SPOTS.left;
}

/** What stands at the rack of a house, one state after another. */
function repairsOf({ timeline }: Structure): { from: number; until?: number; variant: number }[] {
  const states: { from: number; variant: number }[] = [];
  let [parts, isOpen] = [0, false];
  for (const { day, status } of timeline) {
    if (status === 'ruined') break;
    if (isOpen && status === 'working') parts = Math.min(MOST_PARTS, parts + 1);
    isOpen = status === 'broken';
    if (parts > 0 || isOpen) states.push({ from: day, variant: rackVariant(parts, isOpen) });
  }
  return states.map((state, i) => ({
    ...state,
    ...(i + 1 < states.length && { until: states[i + 1]!.from }),
  }));
}

/**
 * What stands beside the coils among these placements. Where another building or a way needs the
 * ground, nobody puts anything.
 */
export function thingsBeside(
  placements: readonly Placement[],
  paths: readonly WornPath[],
  state: ColonyState,
  heightAt: (x: number, z: number) => number,
): Placement[] {
  return placements.flatMap((house, on): Placement[] => {
    const { kind, structure, variant } = house;
    if (kind !== 'house' || structure === null) return [];
    const spots = spotsOf(variant);
    if (!spots) return [];
    const at = (spot: Spot, size: typeof STAY | typeof WORK): Placement | null => {
      const [sin, cos] = [Math.sin(house.heading), Math.cos(house.heading)];
      const x = house.x + cos * spot[0] + sin * spot[1];
      const z = house.z - sin * spot[0] + cos * spot[1];
      const reach = Math.hypot(size.width, size.depth) / 2;
      if (!isFree({ x, z }, reach, placements, on) || !isOffWays({ x, z }, reach, paths))
        return null;
      return {
        ...{ kind: 'beside', variant: 0, structure: null, on, scale: 1 },
        ...{ x, y: heightAt(x, z), z, heading: house.heading },
      };
    };
    const things: Placement[] = [];
    const stay = at(spots.stay, STAY);
    const [first, second] = grownOn(structure, state.people, state.clock.day);
    if (stay && first !== null)
      things.push({
        ...{ ...stay, variant: windbreakVariant(structure), from: first },
        ...(second !== null && { until: second }),
      });
    if (stay && second !== null)
      things.push({ ...stay, variant: storeVariant(structure), from: second });
    const repairs = repairsOf(state.structures[structure]!);
    const work = repairs.length > 0 ? at(spots.work, WORK) : null;
    if (work)
      repairs.forEach((repair, i) =>
        things.push({
          ...{ ...work, ...repair },
          // The rack stays where it is while parts come and go.
          ...(i > 0 && { replaces: true }),
          ...(repair.until !== undefined && { isReplaced: true }),
        }),
      );
    // Names count up in this order, so what comes later has to stand at the end.
    return things.sort((a, b) => a.from! - b.from!);
  });
}

type Ground = Pick<Placement, 'x' | 'z'>;

/** What people walk through, sit on, or clear away. It keeps nobody from putting something there. */
const LOOSE: ReadonlySet<Placement['kind']> = new Set([
  ...(['person', 'walker', 'rover', 'boulder', 'landing-ship', 'stakes', 'pennant'] as const),
]);

function isFree(
  { x, z }: Ground,
  reach: number,
  placements: readonly Placement[],
  own: number,
): boolean {
  return placements.every((p, row) => {
    if (row === own || p.on === own || LOOSE.has(p.kind)) return true;
    const away = Math.hypot(p.x - x, p.z - z);
    if (away > 60) return true;
    const { width, depth } = objectModel(p.kind, p.variant);
    const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
    const right = Math.abs(cos * (x - p.x) - sin * (z - p.z)) - (width / 2) * p.scale;
    const ahead = Math.abs(sin * (x - p.x) + cos * (z - p.z)) - (depth / 2) * p.scale;
    return Math.hypot(Math.max(0, right), Math.max(0, ahead)) > reach + FREE.wall;
  });
}

function isOffWays({ x, z }: Ground, reach: number, paths: readonly WornPath[]): boolean {
  return paths.every(({ points }) => {
    for (let i = 0; i + 3 < points.length; i += 2) {
      const [ax, az] = [points[i]! - x, points[i + 1]! - z];
      const [bx, bz] = [points[i + 2]! - points[i]!, points[i + 3]! - points[i + 1]!];
      const share = Math.max(0, Math.min(1, -(ax * bx + az * bz) / (bx * bx + bz * bz || 1)));
      if (Math.hypot(ax + share * bx, az + share * bz) < reach + FREE.way) return false;
    }
    return true;
  });
}
