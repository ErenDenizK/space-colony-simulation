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
type Spots = Readonly<Record<NonNullable<Placement['spot']>, Spot>>;

/** From the end of a long wall to the middle of what stands beside it, in meters. */
const PAST_WALL = 1.95;

/** Room between such a thing and a wall, or the middle of a way, in meters. */
const FREE = { wall: 1.2, way: 0.7 };

/**
 * Both places for each plan of a coil, clear of its walls, its windows, and the way out of its door.
 * `test/view/beside.test.ts` measures that on every coil.
 */
function spotsOf(variant: number): Spots | null {
  if (!HOUSES[variant]!.includes('home-coil')) return null;
  const { door, width } = objectModel('house', variant);
  if (!door) return null;
  const end = width / 2 + PAST_WALL;
  // A round house whose door looks to the right.
  if (door.heading > 1) return { stay: [-5.6, 3.1], work: [3.4, 4.6] };
  // A tower with its door on the right, or a long house with its door on the left.
  return door.at[0] > 0
    ? { stay: [end, -0.6], work: [-4.7, 4.2] }
    : { stay: [end, -1.8], work: [5.4, 4.1] };
}

/** What stands at the rack of a house, one state after another. */
function repairsOf({ timeline }: Structure): Pick<Placement, 'from' | 'until' | 'variant'>[] {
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

/** Things that stood in the picture until now, and the ways between them. */
interface Before {
  placements: readonly Placement[];
  paths: readonly WornPath[];
}

/**
 * What stands beside the coils among these placements. Where another building or a way needs the
 * ground, nobody puts anything. In a town that grows, `before` tells what stands there already: a
 * new way leads around that, and nobody puts anything new on an old way.
 */
export function thingsBeside(
  { placements, paths }: Before,
  state: ColonyState,
  heightAt: (x: number, z: number) => number,
  before?: Before,
): Placement[] {
  const solids = solidsOf(placements);
  const most = Math.hypot(STAY.width, STAY.depth) / 2 + FREE.way;
  const wayFrom = waysNear([...paths, ...(before?.paths ?? [])], most);
  const kept = new Set(
    (before?.placements ?? []).flatMap(({ kind, x, z }) =>
      kind === 'beside' ? [`${x} ${z}`] : [],
    ),
  );
  return placements.flatMap((house, on): Placement[] => {
    const { kind, structure, variant } = house;
    if (kind !== 'house' || structure === null) return [];
    const spots = spotsOf(variant);
    if (!spots) return [];
    const at = (spot: keyof Spots, size: typeof STAY | typeof WORK): Placement | null => {
      const [right, ahead] = spots[spot];
      const [sin, cos] = [Math.sin(house.heading), Math.cos(house.heading)];
      const x = house.x + cos * right + sin * ahead;
      const z = house.z - sin * right + cos * ahead;
      const reach = Math.hypot(size.width, size.depth) / 2;
      if (!isFree({ x, z }, reach, solids, on)) return null;
      if (!kept.has(`${x} ${z}`) && wayFrom(x, z) < reach + FREE.way) return null;
      return {
        ...{ kind: 'beside', variant: 0, structure: null, on, spot, scale: 1 },
        ...{ x, y: heightAt(x, z), z, heading: house.heading },
      };
    };
    const things: Placement[] = [];
    const [first, second] = grownOn(structure, state.people, state.clock.day);
    const stay = first === null && second === null ? null : at('stay', STAY);
    if (stay && first !== null)
      things.push({
        ...{ ...stay, variant: windbreakVariant(structure), from: first },
        ...(second !== null && { until: second }),
      });
    if (stay && second !== null)
      things.push({ ...stay, variant: storeVariant(structure), from: second });
    const repairs = repairsOf(state.structures[structure]!);
    const work = repairs.length > 0 ? at('work', WORK) : null;
    if (work)
      repairs.forEach((repair, i) =>
        things.push({
          ...{ ...work, ...repair, since: repairs[0]!.from! },
          // The curb stays where it is while parts come and go.
          ...(i > 0 && { replaces: true }),
          ...(repair.until !== undefined && { isReplaced: true }),
        }),
      );
    return things;
  });
}

type Ground = Pick<Placement, 'x' | 'z'>;

/** What people walk through, sit on, or clear away. It keeps nobody from putting something there. */
const LOOSE: ReadonlySet<Placement['kind']> = new Set([
  ...(['person', 'walker', 'rover', 'boulder', 'landing-ship', 'stakes', 'pennant'] as const),
]);

/** A building or a part of one, with half of its size. */
interface Solid extends Ground {
  /** The row of the house that it belongs to, or its own one. */
  of: number;
  sin: number;
  cos: number;
  half: readonly [number, number];
}

const solidsOf = (placements: readonly Placement[]): Solid[] =>
  placements.flatMap(({ kind, variant, x, z, heading, scale, on }, row) => {
    if (LOOSE.has(kind)) return [];
    const { width, depth } = objectModel(kind, variant);
    const half = [(width / 2) * scale, (depth / 2) * scale] as const;
    return [{ x, z, of: on ?? row, sin: Math.sin(heading), cos: Math.cos(heading), half }];
  });

function isFree({ x, z }: Ground, reach: number, solids: readonly Solid[], own: number): boolean {
  return solids.every((p) => {
    const [dx, dz] = [x - p.x, z - p.z];
    const far = p.half[0] + p.half[1] + reach + FREE.wall;
    if (p.of === own || Math.abs(dx) > far || Math.abs(dz) > far) return true;
    const right = Math.abs(p.cos * dx - p.sin * dz) - p.half[0];
    const ahead = Math.abs(p.sin * dx + p.cos * dz) - p.half[1];
    return Math.hypot(Math.max(0, right), Math.max(0, ahead)) > reach + FREE.wall;
  });
}

/** Side of the squares into which the pieces of all ways are sorted, in meters. */
const SQUARE = 16;

/** Tells how far a place is from the middle of the nearest way, as long as that is nearer than `most`. */
function waysNear(paths: readonly WornPath[], most: number): (x: number, z: number) => number {
  const squares = new Map<string, number[]>();
  const squareOf = (meters: number): number => Math.floor(meters / SQUARE);
  for (const { points } of paths)
    for (let i = 0; i + 3 < points.length; i += 2) {
      const piece = [points[i]!, points[i + 1]!, points[i + 2]!, points[i + 3]!] as const;
      const [ax, az, bx, bz] = piece;
      const [right, front] = [squareOf(Math.max(ax, bx) + most), squareOf(Math.max(az, bz) + most)];
      for (let x = squareOf(Math.min(ax, bx) - most); x <= right; x += 1)
        for (let z = squareOf(Math.min(az, bz) - most); z <= front; z += 1) {
          const key = `${x} ${z}`;
          const there = squares.get(key);
          if (there) there.push(...piece);
          else squares.set(key, [...piece]);
        }
    }
  return (x, z) => {
    const pieces = squares.get(`${squareOf(x)} ${squareOf(z)}`) ?? [];
    let least = Infinity;
    for (let i = 0; i < pieces.length; i += 4) {
      const [ax, az] = [pieces[i]! - x, pieces[i + 1]! - z];
      const [bx, bz] = [pieces[i + 2]! - pieces[i]!, pieces[i + 3]! - pieces[i + 1]!];
      const share = Math.max(0, Math.min(1, -(ax * bx + az * bz) / (bx * bx + bz * bz || 1)));
      least = Math.min(least, Math.hypot(ax + share * bx, az + share * bz));
    }
    return least;
  };
}
