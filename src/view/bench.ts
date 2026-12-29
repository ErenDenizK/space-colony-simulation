/**
 * The bench on the heap of soil: who sits there in the evening, and what the wind does.
 *
 * It is the one place in the picture where people do nothing but look at their town. Once nobody
 * is left, the bench stays, and the pennant goes on telling what the wind does.
 */

import { inBedOn } from '../core/colony/colony.ts';
import { quarrelOf } from '../core/colony/ties.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import { clamp } from '../core/math.ts';
import type { Bench } from './afloat.ts';
import { inFrame, ON_WATCH, type Watch } from './aloft.ts';
import { heightWithHeap, placeOnHeap, standingBack, type Ground, type Lookout } from './lookout.ts';
import type { Movement } from './objects/motions.ts';
import type { Placement } from './settlement.ts';

/** The bench, right of the eye and ahead of it, in meters. */
const BENCH = { right: -2.2, ahead: 5 };
/** On a smaller heap there is no room between the eye and the edge, in meters. */
const ROOM = 6;
/** The pennant, right of the eye and ahead of it, in meters. */
const PENNANT = { right: 2.7, ahead: 8.5 };
/** How far from its pole each of the three cords ends, in meters. See `buildings/pennant/pole.ts`. */
const CORDS = 0.95;
/**
 * Weight of the cloth, in kilograms per square meter. The wind has to press harder than that, or
 * the cloth hangs. Canvas for tents weighs 0.1 to 0.4.
 */
const CLOTH = 0.12;
/** A wave runs along the cloth at about half the speed of the wind. The cloth is so long, in meters. */
const CLOTH_LENGTH = 1.5;

/** Versions of a sitting figure. */
const LEANING = 0;
const RESTING = 1;
const TURNED = 2;
const CHILD = 3;

/** Where each of them sits: to the left of the middle of the bench, and forward, in meters. */
const SEATS: Record<number, readonly [left: number, forward: number]> = {
  [LEANING]: [0.78, 0.1],
  [RESTING]: [-0.7, 0],
  [TURNED]: [-0.1, 0],
  [CHILD]: [-0.1, 0],
};

const isHere = (person: Person | undefined, day: number): person is Person =>
  person !== undefined && person.arrivedDay <= day && (!person.end || person.end.day > day);

/** Somebody on the bench. */
export interface Sitter {
  readonly person: number;
  /** Version of the sitting figure. */
  readonly look: number;
}

/**
 * Who sits on the bench on the evenings around a day. A parent with a child comes first, then a
 * couple, then somebody alone. The same people come back for years, until something changes. Two who
 * do not speak do not sit there side by side, and the sick stay in bed. `canSpare` tells whether the
 * others can do without some people on that evening.
 */
export function sittersOn(
  state: ColonyState,
  day: number,
  canSpare: (people: readonly number[]) => boolean = () => true,
): Sitter[] {
  const { people } = state;
  const inBed = inBedOn(state, day);
  const mayCome = (person: Person | undefined): person is Person =>
    isHere(person, day) && !inBed.has(person.id);
  const speak = (one: number, other: number): boolean => !quarrelOf(state, one, other, day);
  const age = (person: Person): number => (day - person.bornDay) / DAYS_PER_YEAR;
  const here = people.filter(mayCome);
  for (const child of here) {
    if (age(child) < 5 || age(child) >= 10) continue;
    const parent = child.parents?.find(
      (id) => mayCome(people[id]) && speak(id, child.id) && canSpare([id]),
    );
    if (parent !== undefined)
      return [
        { person: parent, look: RESTING },
        { person: child.id, look: CHILD },
      ];
  }
  const grown = here.filter((person) => age(person) >= 18);
  for (const { id, partners } of grown) {
    const bond = partners.find(({ from, until }) => from <= day && (until === null || until > day));
    if (bond && mayCome(people[bond.id]) && speak(id, bond.id) && canSpare([id, bond.id]))
      return [
        { person: id, look: RESTING },
        { person: bond.id, look: TURNED },
      ];
  }
  const first = grown.find(({ id }) => canSpare([id]));
  return first ? [{ person: first.id, look: LEANING }] : [];
}

/** People who have lost heart do not go and look at their town. A strike comes at 0.36. */
const SITTING_MORALE = 0.45;

/**
 * Whether anybody feels like sitting on the heap: not after a flare or in a deep storm. In an
 * outbreak (0.4 of the usual walks), the open air is still better than a room full of the sick.
 */
export const feelLikeSitting = (morale: number, outdoors: number): boolean =>
  morale >= SITTING_MORALE && outdoors > 0.3;

/** Whether people come to the bench at this hour. Without a day, some always do. */
export const isEvening = (clock: number | null): boolean =>
  clock === null || (clock > 0.66 && clock < 0.9);

/**
 * A pole on ground that falls away, dug in until the weights at all of its cords lie on it. The heap rounds off
 * toward its edge, where the pole stands, and the outer ones would hang half a meter in the air.
 */
function dugIn(pole: Spot, heading: number, heightAt: Ground): Spot {
  const feet = [1, 3, 5].map((part) => {
    const angle = heading + (part * Math.PI) / 3;
    return heightAt(pole.x + CORDS * Math.sin(angle), pole.z + CORDS * Math.cos(angle));
  });
  return { ...pole, y: Math.min(pole.y, ...feet) };
}

/** Which pennant hangs from its pole, and how the wind moves it. */
export interface Pennant {
  variant: 0 | 1;
  motion?: Movement;
}

/** What the wind does with the pennant after some seconds. */
export function pennantAt(
  { airDensity, windMetersPerSecond }: { airDensity: number; windMetersPerSecond: number },
  gravity: number,
  seconds: number,
): Pennant {
  const pressure = 0.5 * airDensity * windMetersPerSecond ** 2;
  if (pressure < CLOTH * gravity) return { variant: 1 };
  const waves = clamp((windMetersPerSecond * 0.5) / CLOTH_LENGTH, 0.5, 1.8);
  return { variant: 0, motion: { name: 'fly', share: seconds * waves } };
}

/** Who sits on a bench just now, and what the wind does beside it. */
interface Company {
  sitters: readonly number[];
  pennant: Pennant;
  wind: number;
}

type Spot = Pick<Placement, 'x' | 'y' | 'z'>;

/** A bench with those who sit on it, who all look in one direction. */
function bench(
  middle: Spot,
  heading: number,
  variant: number,
  sitters: readonly number[],
  thing: Pick<Placement, 'structure' | 'scale' | 'dug'>,
): Placement[] {
  return [
    { ...thing, ...middle, heading, kind: 'bench', variant },
    ...sitters.map((look): Placement => {
      const [left, forward] = SEATS[look]!;
      return {
        ...thing,
        // They sit on the bench, and not on the ground below them.
        x: middle.x + Math.cos(heading) * left + Math.sin(heading) * forward,
        y: middle.y,
        z: middle.z - Math.sin(heading) * left + Math.cos(heading) * forward,
        heading,
        kind: 'sitter',
        variant: look,
      };
    }),
  ];
}

/** The bench, those who sit on it, and the pennant, on a heap of this size. */
export function benchOn(
  lookout: Lookout,
  scale: number,
  ground: Ground,
  { sitters, pennant, wind }: Company,
): Placement[] {
  const back = standingBack(lookout, scale) - BENCH.ahead;
  if (back + BENCH.ahead < ROOM) return [];
  const middle = placeOnHeap(lookout, scale, BENCH.right, back, ground);
  const mast = placeOnHeap(
    lookout,
    scale,
    PENNANT.right,
    back + BENCH.ahead - PENNANT.ahead,
    ground,
  );
  const pole = dugIn(mast, wind, (x, z) => heightWithHeap(lookout, scale, x, z, ground));
  const thing = { structure: null, scale: 1, dug: true };
  return [
    ...bench(middle, lookout.heading, 0, sitters, thing),
    { ...thing, ...pole, heading: wind, kind: 'pennant', ...pennant },
  ];
}

/** The same on the watch of a floating town. */
export function benchAloft({ deck }: Watch, { sitters, pennant, wind }: Company): Placement[] {
  const at = ({ right, ahead }: { right: number; ahead: number }): Spot => {
    const { x, z } = inFrame(deck.heading, right, ahead);
    return { x: deck.x + x, y: deck.y, z: deck.z + z };
  };
  const thing = { structure: null, scale: 1 };
  return [
    // It stands on feet that suit a deck, and looks back at the town.
    ...bench(at(ON_WATCH.bench), deck.heading + Math.PI, 2, sitters, thing),
    { ...thing, ...at(ON_WATCH.pennant), heading: wind, kind: 'pennant', ...pennant },
  ];
}

/** The same on a raft, at the edge of the open sea. Nothing there needs a pennant: the waves tell. */
export function benchAfloat(at: Bench, { sitters }: Pick<Company, 'sitters'>): Placement[] {
  const { x, y, z, heading } = at;
  return bench({ x, y, z }, heading, 2, sitters, { structure: null, scale: 1 });
}
