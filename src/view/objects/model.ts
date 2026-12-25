/**
 * The one interface between the picture and the things that stand in it.
 *
 * An object is an `ObjectModel`: its size, its lamps and windows, and its mesh
 * at several levels of detail. The picture places copies of it, lights its
 * rooms, and shades it like everything else. `src/view/objects/catalog.ts`
 * says which object stands for what, and `docs/objects.md` describes the
 * interface for designers.
 */

import { BufferAttribute, BufferGeometry } from 'three';
import type { Corners } from './corners.ts';
import type { Doorway, MotionEntry, ObjectLamp, Opening, Stand } from './manifest.ts';

export type { Doorway, ObjectLamp, Opening, Stand };

/** How a surface responds to light. Stored per corner, so one model needs one draw call. */
export const FINISH = {
  /** Painted or bare solid surface. */
  solid: 0,
  /** Soil banked against a wall. It takes the color of the planet's ground. */
  soil: 1,
  /** Lit by the lamps of a room, besides the light from outside. Its gloss tells how free it stands. */
  room: 2,
  /** Glows when its room is lit, such as a small porthole or a door lamp. */
  lamp: 3,
  /** Cloth or paper that a lamp shines through. Its gloss tells how much of that light comes out. */
  membrane: 4,
  /** Bare rock. It takes the colors of the planet's layered walls. */
  rock: 5,
  /** Glass or clear film that the eye sees through. */
  film: 6,
  /**
   * Parts of a person indoors, lit like a room. Their paint is a share of a color that each copy
   * brings along. See `src/view/objects/people.ts`.
   */
  skin: 7,
  hair: 8,
  top: 9,
  trousers: 10,
  /**
   * A solid wall made of the soil of the place. Its gloss tells how much of its color is that soil:
   * the design draws it on brown loam, and the picture puts the color of the planet there.
   */
  earth: 11,
  /** The hull and the deck of a raft. What the sea does to it is in `src/view/shaders/deck.ts`. */
  deck: 12,
} as const;
export type Finish = (typeof FINISH)[keyof typeof FINISH];

/** Linear color of the loam that walls of earth are drawn in. */
export const BROWN_LOAM = [0.3231, 0.1441, 0.0648] as const;

/** Whether the lamps of a room light a finish. */
export const isIndoors = (finish: number): boolean =>
  finish === FINISH.room || (finish >= FINISH.skin && finish <= FINISH.trousers);

/** Whether lamps at doors and over decks light a finish. */
export const isOutdoors = (finish: number): boolean =>
  finish === FINISH.solid ||
  finish === FINISH.soil ||
  finish === FINISH.earth ||
  finish === FINISH.deck;

/** Most lamps that one object can light separately. */
export const MAX_LAMPS = 8;

/** One mesh of an object. */
export interface Level {
  /** Greatest distance from the designed surface, in meters. */
  error: number;
  /** The mesh, once it is there. */
  mesh: ObjectMesh | null;
  /** Asks for the mesh. Does nothing if it is there or on its way. */
  request: () => void;
}

export interface ObjectMesh {
  /**
   * Meters, y up, origin on the ground in the middle, front toward +z.
   * Attributes: `position`, `normal`, `paint`, and `trait`, as in `corners.ts`. What moves also
   * has `joint`.
   */
  geometry: BufferGeometry;
  /** Whether it has thin bars and clear films, which are drawn after the rest. */
  bars: boolean;
  films: boolean;
}

/** What moves in an object. */
export interface ModelJoints {
  count: number;
  /** How far any corner leaves the space of the object at rest, in meters. */
  strays: number;
  motions: Readonly<Record<string, MotionEntry>>;
  /** The bone of each joint, if the object is one body that can be posed live. */
  bones: readonly number[] | null;
  /** With `bones`: see `JointsEntry.binds`. */
  binds: readonly number[] | null;
  /** Where the motions begin in the texture of `motions.ts`. Null until they are there. */
  address: number | null;
  /** Asks for them. Does nothing if they are there or on their way. */
  request: () => void;
}

export interface ObjectModel {
  /** Space on the ground without heaped soil, in meters. */
  width: number;
  depth: number;
  height: number;
  /** The most exact one first. */
  levels: readonly Level[];
  /** At most `MAX_LAMPS`. In a home, one lamp that burns means one person awake. */
  lamps: readonly ObjectLamp[];
  windows: readonly Opening[];
  /** Where people stand or sit in its rooms, the most visible place first. */
  stands: readonly Stand[];
  /** Room whose lamps hang over doors and decks and light the object from outside. */
  outside: number | null;
  /** A thing inside a house. The lamps of that house light it. */
  hosted: boolean;
  /** Null for what never moves. */
  joints: ModelJoints | null;
  /** Where people walk in and out, if it can open there. */
  door: Doorway | null;
}

/** Puts corners where the graphics card finds them. */
export function meshOf({ position, normal, paint, trait, joint, index, parts }: Corners): ObjectMesh {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 4, true));
  geometry.setAttribute('paint', new BufferAttribute(paint, 4, true));
  geometry.setAttribute('trait', new BufferAttribute(trait, 4, true));
  if (joint) geometry.setAttribute('joint', new BufferAttribute(joint, 4));
  geometry.setIndex(new BufferAttribute(index, 1));
  let start = 0;
  parts.forEach((count, group) => {
    if (count > 0) geometry.addGroup(start, count, group);
    start += count;
  });
  return { geometry, bars: parts[1] > 0, films: parts[2] > 0 };
}
