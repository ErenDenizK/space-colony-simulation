/**
 * Which lamps burn at a given hour of a given day.
 *
 * One lamp in the rooms of a home is one person who is awake there. Nothing is
 * scattered for effect: when people die or leave, their windows go dark.
 */

import { kindsWhere } from '../core/colony/content.ts';
import type { Person, Structure } from '../core/colony/types.ts';
import { smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import type { ObjectKind } from './objects/catalog.ts';
import { MAX_LAMPS } from './objects/model.ts';
import { ownerOrSpot } from './names.ts';
import type { Placement } from './settlement.ts';
import type { SignRecord } from './signs.ts';

const MACHINES: ReadonlySet<ObjectKind> = new Set(kindsWhere(({ form }) => form === 'machine'));

/** Where someone always is, or where people walk at any hour. A furnace that goes cold is lost. */
const NEVER_CLOSED: ReadonlySet<ObjectKind> = new Set<ObjectKind>([
  ...kindsWhere(({ openAtNight }) => openAtNight),
  'landing-pad',
  'gangway',
  'plumb-line',
  'pulpit',
  'stores-rack',
  'wreck-buoy',
]);

/**
 * One workshop near the homes goes on in the evening, as long as there is power to spare. So at dusk
 * a dark hall means that power is short, and not only that the day is over. Below the first share it
 * closes, and above the second one it is fully lit (invented).
 */
const EVENING_SHIFT = [0.65, 0.85] as const;

/** Lamps in a home that belong to one person each. The others hang at its entrance. */
export const HOME_LAMPS = 5;

/** Share of the power for the homes at which their entrance lamps are off, and the rooms still lit. */
const ENTRANCES_OFF = 0.7;

/** The ship in which people live until they have a house, where otherwise a house is named. */
export const ABOARD = -1;

/** One person's stay in one room. */
export interface Stay {
  person: number;
  house: number;
  slot: number;
  from: number;
  to: number;
  /** Set for whoever the eye follows. They are at home whenever they are awake. */
  followed: boolean;
}

/**
 * Gives every resident a lamp of their own. The one behind the large front window goes first, and
 * whoever is `followed` always gets it.
 */
export function assignWindows(
  people: readonly Person[],
  lastDay: number,
  followed: number | null = null,
): Stay[] {
  const moves: { person: number; house: number; from: number; to: number }[] = [];
  for (const person of people) {
    const end = person.end ? person.end.day : lastDay + 1;
    person.homes.forEach((home, i) => {
      if (home.house === null) return;
      const next = person.homes[i + 1];
      const to = Math.min(end, next ? next.day : lastDay + 1);
      if (to > home.day) moves.push({ person: person.id, house: home.house, from: home.day, to });
    });
  }
  const late = (person: number): number => (person === followed ? 0 : 1);
  moves.sort((a, b) => late(a.person) - late(b.person) || a.from - b.from || a.person - b.person);
  const rooms = new Map<number, Stay[]>();
  const stays: Stay[] = [];
  for (const move of moves) {
    const list = rooms.get(move.house) ?? [];
    const busy = new Set(
      list.filter((stay) => stay.to > move.from && stay.from < move.to).map((stay) => stay.slot),
    );
    let slot = 0;
    while (busy.has(slot) && slot < HOME_LAMPS - 1) slot += 1;
    const stay = { ...move, slot, followed: move.person === followed };
    list.push(stay);
    rooms.set(move.house, list);
    stays.push(stay);
  }
  return stays;
}

export interface LightInputs {
  placements: readonly Placement[];
  structures: readonly Structure[];
  stays: readonly Stay[];
  signs: SignRecord;
  /** Whether anybody is left. */
  populated: boolean;
  day: number;
  /** Position within the day, from 0 at midnight to 1. Null where no star sets the rhythm. */
  clock: number | null;
  /** People who sit at a table in a structure where they do not live. */
  guests?: ReadonlyMap<number, readonly number[]>;
  /** How far people have switched on their lamps because a day is dark, from 0 to 1. See `lid.ts`. */
  gloom?: number;
}

/** The rhythm that somebody lives by, the same from day to day. */
export interface Habit {
  /** How much later than others they live, as a share of the day. */
  late: number;
  /** From 0 to 1. Without a star, it says which of three shifts they keep. */
  shift: number;
  /** From 0 to 1. Whoever has a high one is seldom at home. */
  out: number;
}

const habits: Habit[] = [];

export function habitOf(person: number): Habit {
  const known = habits[person];
  if (known) return known;
  const luck = new RandomStream('habit', person);
  return (habits[person] = {
    late: luck.normal(0, 0.035),
    shift: luck.uniform(),
    out: luck.uniform(),
  });
}

/**
 * Whether someone is awake at home, by the clock that they live by.
 *
 * Habits stay the same from day to day. So when years pass quickly, a light
 * goes out only because someone moved, left, or died.
 */
export function awakeAtHome(
  { person, followed }: Pick<Stay, 'person' | 'followed'>,
  clock: number | null,
): boolean {
  const { late, shift, out } = habitOf(person);
  // Without a star, people keep three shifts, so some window is always lit.
  if (clock === null && followed) return true;
  if (clock === null) return shift > 0.34 && shift < 0.68 ? out < 0.9 : out < 0.12;
  const time = (((clock - late) % 1) + 1) % 1;
  if (followed) return time > 0.27 && time < 0.95;
  if (time > 0.27 && time < 0.35) return out < 0.8;
  if (time >= 0.35 && time < 0.71) return out < 0.18;
  if (time >= 0.71 && time < 0.95) return out < 0.86;
  return out < 0.06;
}

export function statusAt(
  structure: Structure,
  day: number,
): 'unbuilt' | 'working' | 'broken' | 'ruined' {
  if (day < structure.builtDay) return 'unbuilt';
  let status: 'working' | 'broken' | 'ruined' = 'working';
  for (const change of structure.timeline) {
    if (change.day > day) break;
    status = change.status;
  }
  return status;
}

/** Whether most people are at work at this hour. Without days, there is always a shift. */
export function atWork(clock: number | null): boolean {
  return clock === null || (clock > 0.3 && clock < 0.76);
}

/** Brightness of every lamp, `MAX_LAMPS` per placement. */
export function windowLights(inputs: LightInputs): Float32Array {
  const { placements, structures, stays, signs, populated, day, clock, guests } = inputs;
  const lights = new Float32Array(placements.length * MAX_LAMPS);
  const byStructure = new Map<number, number>();
  placements.forEach((placement, row) => {
    if (placement.structure !== null) byStructure.set(placement.structure, row);
  });

  const power = signs.power(day);
  const lit = signs.lit(day);
  // On a dark day, each home turns the lamps at its door up to twice what they give by night, and leaves one in
  // its front room for whoever is out (chosen by eye).
  const gloom = atWork(clock) ? (inputs.gloom ?? 0) : 0;
  // The homes come last. First they go without the lamps at their doors.
  const entrance = (0.7 + 0.7 * gloom) * smoothstep(ENTRANCES_OFF, 1, power.lifeSupport);
  const rooms = 0.45 + 0.55 * Math.min(1, power.lifeSupport / ENTRANCES_OFF);

  for (const stay of stays) {
    if (day < stay.from || day >= stay.to) continue;
    const row = byStructure.get(stay.house);
    if (row === undefined) continue;
    // Whoever has a home leaves its entrance lit, so that the others find it.
    for (let lamp = HOME_LAMPS; lamp < MAX_LAMPS; lamp += 1)
      lights[row * MAX_LAMPS + lamp] = entrance;
    if (!awakeAtHome(stay, clock)) {
      if (gloom > 0 && stay.slot === 0)
        lights[row * MAX_LAMPS] = Math.max(lights[row * MAX_LAMPS]!, gloom * rooms);
      continue;
    }
    const tone = new RandomStream('lamp', stay.person).between(0.72, 1.12);
    lights[row * MAX_LAMPS + stay.slot] = Math.max(
      lights[row * MAX_LAMPS + stay.slot]!,
      tone * rooms,
    );
  }

  const working = atWork(clock);
  // The first one of the plan stands where people see it from the heap.
  const evening = placements.findIndex(
    ({ kind, structure }) =>
      kind === 'workshop' &&
      structure !== null &&
      statusAt(structures[structure]!, day) === 'working',
  );
  placements.forEach((placement, row) => {
    if (placement.kind === 'house') return;
    const structure = placement.structure === null ? null : structures[placement.structure];
    if (structure && statusAt(structure, day) !== 'working') return;
    if (!populated) return;
    const luck = new RandomStream('shift', ownerOrSpot(placement));
    const open = NEVER_CLOSED.has(placement.kind) || luck.chance(working ? 0.85 : 0.4);
    for (let slot = 0; slot < MAX_LAMPS; slot += 1) {
      let level: number;
      if (placement.kind === 'greenhouse') level = 0.16 * lit.get(row)!;
      // Lamps of machines tell that they run, and nobody turns them off.
      else if (MACHINES.has(placement.kind)) level = 0.65 * (0.4 + 0.6 * power.whole);
      else if (placement.kind === 'mast') level = 1.4;
      // Whoever comes to the watch in the evening lights its lantern.
      else if (placement.kind === 'pulpit') level = working ? 0 : 0.65;
      // The cell of a lantern is carried there by hand, so nobody lets it burn on a bright day.
      else if (placement.kind === 'deck-lamp')
        level = (clock !== null && working ? gloom : 1) * 0.65 * (0.4 + 0.6 * power.lifeSupport);
      else if (placement.kind === 'landing-ship') level = 0.5;
      else if (row === evening && !working)
        level = 0.65 * lit.get(row)! * smoothstep(...EVENING_SHIFT, power.industry);
      else if (lit.has(row)) level = open ? 0.65 * lit.get(row)! : 0;
      else level = open ? 0.65 * (0.4 + 0.6 * power.lifeSupport) : 0;
      lights[row * MAX_LAMPS + slot] = level;
    }
  });
  // Whoever sits at a table away from home lights a lamp there.
  for (const [structure, people] of guests ?? []) {
    const row = byStructure.get(structure);
    if (row === undefined) continue;
    const lamps = lights.subarray(row * MAX_LAMPS, row * MAX_LAMPS + HOME_LAMPS);
    for (const person of people) {
      const dark = lamps.indexOf(0);
      if (dark < 0) break;
      lamps[dark] = new RandomStream('lamp', person).between(0.72, 1.12) * rooms;
    }
  }
  return lights;
}
