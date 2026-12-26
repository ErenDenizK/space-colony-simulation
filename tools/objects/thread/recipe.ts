/** What a tool has to know to make one object. */

import type {
  ColonyObject,
  Footing,
  ObjectDefinition,
  ParameterValues,
} from '../../../objects/src/contract';
import type { Color, Vector3 } from 'three';
import type { Motion } from '../../../buildings/motion';
import type { Doorway, ObjectLamp, Opening, Point, Stand } from '../../../src/view/objects/manifest.ts';
import type { Finish } from '../../../src/view/objects/model.ts';

export interface Description {
  /** At most eight. In a home, the first five belong to one person each. */
  lamps: ObjectLamp[];
  windows?: Opening[];
  stands?: Stand[];
  /** Room of each group of parts that lamps light, by the name of its mesh. */
  rooms?: Record<string, number>;
  /** What each group without a color of its own is, by the name of its mesh. */
  dyed?: Record<string, Finish>;
  /** Room whose lamps make each shining group shine, by the name of its mesh. */
  shining?: Record<string, number>;
  /** Share of the planet's soil in the color of walls made of it, by the name of their mesh. */
  earth?: Record<string, number>;
  /** Groups that the picture draws in its own way or not at all. */
  skip?: string[];
  /**
   * What stands in for what from afar: meshes that are off by `from` meters or more show the groups
   * in `only`, which are in `skip`, and not those in `without`.
   */
  far?: { from: number; only: string[]; without: string[] };
  /**
   * Windows, by number, that are a whole wall of clear film. No card may stand for them from afar,
   * because it would hide what grows behind them.
   */
  clear?: number[];
  /** Lamps of the design that shine on the outside, and the room that they belong to. */
  outside?: { room: number; lamps: number[] };
  /** Where people walk in and out, if the design can open there. */
  door?: Doorway;
}

export interface Recipe {
  id: string;
  definition: ObjectDefinition;
  seed: number;
  values: ParameterValues;
  footing: Footing;
  /** For what the eye meets from a few steps away: a finer first mesh, and shade in small folds. */
  fine?: boolean;
  /** Quarter turns to the left. Designs that drive along x have to drive along z here. */
  turns?: number;
  /** Soil that the design takes as that of the planet. Without one, it knows none. */
  soil?: Color;
  /** Seconds that the design has been moving for. */
  moment?: number;
  /** Motions of a design that has none of its own in `motions`. */
  motions?: (built: ColonyObject, recipe: Recipe) => Record<string, Motion>;
  /** Tells what is where, in the space of the design. */
  describe: (built: ColonyObject, recipe: Recipe) => Description;
}

export const pointOf = ({ x, y, z }: Vector3): Point => [x, y, z];

/** The door of an entrance from `buildings/hall-parts/entrance.ts`, which faces +z. */
export const doorway = ({ x, front, floor = 0.36 }: { x: number; front: number; floor?: number }): Doorway => ({
  motion: 'door',
  at: [x, floor, front - 0.56],
  heading: 0,
  floorMeters: 1.4,
  outMeters: 2.5,
  inMeters: 1.35,
});
