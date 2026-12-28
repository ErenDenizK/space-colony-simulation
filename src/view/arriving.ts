/** Where the people of a group stand once they have arrived, and which way they look. */

import { clamp } from '../core/math.ts';
import type { Errand } from './errands.ts';
import type { Place } from './places.ts';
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
import { lengthOf, pointAt } from './walk-line.ts';

/** Whoever mends something stands at least this far beside its door, in meters. */
const BESIDE_DOOR = 1;
/** A group that finds others at its place looks for room in steps of so many meters to each side. */
const LOOKS_BESIDE = { step: 0.2, most: 3.2 };
/** The same ahead and behind, where there is room. */
const ROWS = 0.85;

/** Whether an errand leads to somebody who has died, at a stone or at a rail. */
const isMourning = (errand: Errand | null): errand is Errand => !!errand && 'stone' in errand.to;

/**
 * Where each of a group stands at the end of its line, and where they look: as close to each other
 * as their ties say, and as far from `others` who are there already or on the way there.
 */
export function standsFor(
  { line, figures, company, errand }: Walk,
  place: Place,
  others: readonly Walk[],
  bondOf: BondOf,
): Stand[] {
  const { stance = 'work', key, heading, across = heading, looksAt } = place;
  const [x, , z] = pointAt(line, lengthOf(line));
  const people = figures.map(({ person }) => person);
  // Those who mourn stand close together, also at a rail.
  const closeness = isMourning(errand) ? 'stone' : stance;
  /** From the middle of the group to somewhere, as x and z. */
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
  const standBeside = (beside: number, behind: number): Stand[] => {
    const stands: Stand[] = [];
    group.forEach(({ right, ahead, turn }, i) => {
      const [dx, dz] = toward(right + beside, ahead - behind);
      const at = { x: x + dx, z: z + dz };
      const looks = looksAt ? Math.atan2(looksAt[0] - at.x, looksAt[1] - at.z) : heading + turn;
      stands[order[i]!] = { ...at, heading: looks };
    });
    return stands;
  };

  const taken = others.flatMap((other) => {
    const isSameLoss = isMourning(other.errand) && other.errand.about === errand?.about;
    // Whoever comes to the same work has something to do with those who are at it.
    const isSameWork = stance === 'work' && other.to.key === key;
    const as: Stance = isSameLoss ? 'stone' : isSameWork ? 'work' : 'meet';
    return (other.stands ?? []).map((at, i) => ({ at, as, person: other.figures[i]!.person }));
  });
  /** 1 where there is room enough, and less the closer they are to somebody. */
  const roomAt = (stands: readonly Stand[]): number => {
    let [room, away] = [1, 1];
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
  let best = standBeside(from, 0);
  let most = roomAt(best);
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
        const stands = standBeside(beside, behind);
        const room = roomAt(stands);
        if (room <= most) continue;
        [best, most] = [stands, room];
      }
  return best;
}
