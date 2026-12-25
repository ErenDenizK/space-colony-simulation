/** What a tool has to know to make one object. */

import type {
  ColonyObject,
  Footing,
  ObjectDefinition,
  ParameterValues,
} from '../../../objects/src/contract';
import type { Vector3 } from 'three';
import type { ObjectLamp, Opening, Point, Stand } from '../../../src/view/objects/manifest.ts';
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
  /** Groups that the picture draws in its own way or not at all. */
  skip?: string[];
  /** Lamps of the design that shine on the outside, and the room that they belong to. */
  outside?: { room: number; lamps: number[] };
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
  /** Seconds that the design has been moving for. */
  moment?: number;
  /** Tells what is where, in the space of the design. */
  describe: (built: ColonyObject, recipe: Recipe) => Description;
}

export const pointOf = ({ x, y, z }: Vector3): Point => [x, y, z];
