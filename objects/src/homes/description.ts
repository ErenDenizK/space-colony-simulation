import type { ColonyObject, Footing, ObjectDefinition, ParameterValues } from '../contract';
import type { HomeDoorway } from './doorway';

export type Point = readonly [number, number, number];

/**
 * What the picture has to know about a home besides its mesh. It has the shape of `Description` in
 * `tools/objects/thread/recipe.ts`, so a recipe hands it on as it is. All of it is taken from the
 * design, never measured, in the space of its root.
 */
export interface HomeDescription {
  /** At most eight. The first five hang in the living rooms and belong to one resident each. */
  lamps: { at: Point; room: number }[];
  /** The first is the large window where the eye arrives, and it looks along +z. */
  windows: { center: Point; heading: number; width: number; height: number; room: number }[];
  /** Where people can be in the room behind the first window, the best seen place first. */
  stands: {
    at: Point;
    heading: number;
    seated: boolean;
    task?: 'plant' | 'table';
    low?: boolean;
  }[];
  /** Room of each mesh that lamps light, by its name. */
  rooms: Record<string, number>;
  /** Room whose lamps make each shining mesh shine, by its name. */
  shining: Record<string, number>;
  /** Meshes that the picture leaves out. */
  skip?: string[];
  /**
   * What stands in for what from afar: levels that are off by `from` meters or more show the meshes
   * in `only`, which are in `skip`, and not those in `without`.
   */
  far?: { from: number; only: string[]; without: string[] };
  /** How people go in and out. None where stairs lead aside: people walk straight out of a door. */
  door?: HomeDoorway;
}

/** What the module of a home exports. */
export interface HomeModule {
  definition: ObjectDefinition;
  describeHome: (built: ColonyObject, values: ParameterValues, footing: Footing) => HomeDescription;
}

/**
 * The parameters that every home has, with the words of `HomePlan` as numbers. A home may add its
 * own, such as the number of its bays.
 */
export const HOME_PARAMETERS = {
  hands: { label: 'Built by: landed, born here', min: 0, max: 1, step: 1, initial: 0 },
  matter: { label: 'Made of: soil, ice', min: 0, max: 1, step: 1, initial: 0 },
  weight: { label: 'Weight: light, usual, heavy', min: 0, max: 2, step: 1, initial: 1 },
  frigid: { label: 'Deep cold', min: 0, max: 1, step: 1, initial: 0 },
  lit: { label: 'Lamps', min: 0, max: 1, step: 0.1, initial: 1 },
} as const;
