/** Where the people of a group stand once they have arrived, and which way they look. */

import { clamp } from '../core/math.ts';
import type { Errand } from './errands.ts';
import { movedTo, type Place, type Places } from './places.ts';
import {
  apartAt,
  apartOnTheWay,
  SILENT,
  standingAt,
  STRANGERS,
  type BondOf,
  type Stance,
  type Standing,
} from './stance.ts';
import { inCompany, shortestOrder, type Spot } from './together.ts';
import type { Stand, Walk } from './walk.ts';
import { lengthOf } from './walk-line.ts';

/** Whoever mends something stands at least this far beside its door, in meters. */
const BESIDE_DOOR = 1;
/** A group that finds others at its place looks for room in steps of so many meters to each side. */
const LOOKS_BESIDE = { step: 0.2, most: 3.2 };
/** The same ahead and behind, where there is room. */
const ROWS = 0.85;

/** The room in a wall is less than the least that others leave anywhere. */
const WALL = -2;

/** What people who look for room outside keep away from. */
type Ground = Pick<Places, 'seats' | 'isTaken'>;

/** Whether an errand leads to somebody who has died, at a stone or at a rail. */
const isMourning = (errand: Errand | null): errand is Errand => !!errand && 'stone' in errand.to;

/** How a group stands around some spot of a place, and which way right and ahead are there. */
function groupAt(
  { line, figures, company, errand }: Walk,
  { stance = 'work', heading, across = heading, looksAt }: Place,
  bondOf: BondOf,
): {
  group: readonly Standing[];
  toward: (right: number, ahead: number) => Spot;
  standsAround: (x: number, z: number) => Stand[];
} {
  const people = figures.map(({ person }) => person);
  // Those who mourn stand close together, also at a rail.
  const closeness = isMourning(errand) ? 'stone' : stance;
  const toward = (right: number, ahead: number): Spot => [
    Math.sin(across) * ahead - Math.cos(across) * right,
    Math.cos(across) * ahead + Math.sin(across) * right,
  ];
  const inOrder = (order: readonly number[]): Standing[] =>
    standingAt(
      stance,
      order
        .slice(1)
        .map((row, i) =>
          Math.min(
            apartOnTheWay(STRANGERS),
            apartAt(closeness, bondOf(people[order[i]!]!, people[row]!)),
          ),
        ),
    );
  // Nobody has to walk through the others to get to a place of their own.
  const order = shortestOrder(inCompany(line, lengthOf(line), company), (one) =>
    inOrder(one).map(({ right, ahead }) => toward(right, ahead)),
  );
  const group = inOrder(order);
  const standsAround = (x: number, z: number): Stand[] => {
    const stands: Stand[] = [];
    group.forEach(({ right, ahead, turn }, i) => {
      const [dx, dz] = toward(right, ahead);
      const at = { x: x + dx, z: z + dz };
      const looks = looksAt ? Math.atan2(looksAt[0] - at.x, looksAt[1] - at.z) : heading + turn;
      stands[order[i]!] = { ...at, heading: looks };
    });
    return stands;
  };
  return { group, toward, standsAround };
}

/**
 * Where each of a group stands around the spot at which the path of a place begins, and where they
 * look: as close to each other as their ties say.
 */
export const standsFor = (walk: Walk, place: Place, bondOf: BondOf): Stand[] =>
  seatsOf(walk, place) ?? groupAt(walk, place, bondOf).standsAround(place.path[0]!, place.path[1]!);

/** The places that a group has of its own at some place, or null where it has none. */
export function seatsOf({ figures }: Pick<Walk, 'figures'>, { seats }: Place): Stand[] | null {
  const own = figures.flatMap(({ person }) => seats?.get(person) ?? []);
  return own.length === figures.length ? own : null;
}

/**
 * The place around whose first corner a group has room, as far as their ties say from `others` who
 * are there already or on the way there. It is the place itself, or another spot of it. They leave
 * the seats of circles free for those who will come, and do not stand in what is built.
 */
export function placeFor(
  walk: Walk,
  place: Place,
  others: readonly Walk[],
  bondOf: BondOf,
  ground?: Ground,
): Place {
  if (seatsOf(walk, place)) return place;
  const usual = roomAround(walk, place, others, bondOf, ground);
  const { elsewhere } = place;
  const other =
    usual.room < 0 && elsewhere ? roomAround(walk, elsewhere, others, bondOf, ground) : null;
  const [{ spot }, at] = other && other.room > usual.room ? [other, elsewhere!] : [usual, place];
  const isUsual = Math.hypot(spot[0] - place.path[0]!, spot[1] - place.path[1]!) < 1e-3;
  return isUsual ? place : movedTo(at, spot);
}

/**
 * The spot of a place where a group has most room, and how much that is: below 0 where it is less
 * than their ties ask for, and up to 1 the farther away those are to whom they do not speak.
 */
function roomAround(
  walk: Walk,
  place: Place,
  others: readonly Walk[],
  bondOf: BondOf,
  ground?: Ground,
): { spot: Spot; room: number } {
  const { figures, errand } = walk;
  const { stance = 'work', key } = place;
  const people = figures.map(({ person }) => person);
  const { group, toward, standsAround } = groupAt(walk, place, bondOf);
  const spotAt = (beside: number, behind: number): Spot => {
    const [dx, dz] = toward(beside, -behind);
    return [place.path[0]! + dx, place.path[1]! + dz];
  };

  const taken = others.flatMap((other) => {
    const isSameLoss = isMourning(other.errand) && other.errand.about === errand?.about;
    // Whoever comes to the same work has something to do with those who are at it.
    const isSameWork = stance === 'work' && other.to.key === key;
    const as: Stance = isSameLoss ? 'stone' : isSameWork ? 'work' : 'meet';
    return (other.stands ?? []).map((at, i) => ({ at, as, person: other.figures[i]!.person }));
  });
  const kept = ground?.seats ?? [];
  /** 1 where there is room enough, and less the closer they are to somebody. */
  const roomAt = (stands: readonly Stand[]): number => {
    let [room, away] = [1, 1];
    // Other places are chosen for what stands there, or know how far there is room.
    const isInWall = stance === 'meet' && stands.some(({ x, z }) => ground?.isTaken([x, z]));
    if (isInWall) return WALL;
    for (const { x, z } of stands)
      for (const at of kept)
        room = Math.min(room, Math.hypot(x - at.x, z - at.z) / apartAt('meet', STRANGERS));
    stands.forEach((stand, i) => {
      for (const { at, as, person } of taken) {
        const meters = Math.hypot(stand.x - at.x, stand.z - at.z);
        if (meters > apartAt(as, SILENT)) continue;
        const bond = bondOf(people[i]!, person);
        const isSilent = bond.kind === 'silent';
        if (isSilent) away = Math.min(away, meters / apartAt(as, bond));
        room = Math.min(room, meters / apartAt(as, isSilent ? STRANGERS : bond));
      }
    });
    // Those who do not speak go to opposite ends, but not at the cost of anybody else.
    return room < 1 ? room - 1 : away;
  };
  const [least, farthest] = [group[0]!.right, group.at(-1)!.right];
  const [left, right] = place.room ?? [Infinity, Infinity];
  const isMending = key.startsWith('mend');
  const from = isMending ? BESIDE_DOOR - least : clamp(0, -left - least, right - farthest);
  let best = spotAt(from, 0);
  let most = roomAt(standsAround(...best));
  // Where it is known what is free, they may go as far as that.
  const reach = place.room ? left + right : LOOKS_BESIDE.most;
  const [ahead, back] = place.depth ?? [0, 0];
  const rows = [0];
  for (let row = ROWS; row <= Math.max(ahead, back); row += ROWS)
    rows.push(...(row <= back ? [row] : []), ...(row <= ahead ? [-row] : []));
  for (let away = 0; away <= reach && most < 1; away += LOOKS_BESIDE.step)
    for (const behind of rows)
      // Whoever mends something finds room on the other side of the door as well.
      for (const beside of [isMending ? -from - away : from - away, from + away]) {
        if (least + beside < -left - 1e-6 || farthest + beside > right + 1e-6) continue;
        const spot = spotAt(beside, behind);
        const room = roomAt(standsAround(...spot));
        if (room <= most) continue;
        [best, most] = [spot, room];
      }
  return { spot: best, room: most };
}
