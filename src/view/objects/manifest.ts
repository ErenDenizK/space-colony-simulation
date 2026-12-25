/**
 * What is known about every designed object before its mesh arrives.
 *
 * `tools/objects/` makes the meshes and this list while the page is built.
 * The settlement is laid out with the sizes here, so it needs no meshes.
 */

export type Point = readonly [number, number, number];

/** A lamp in a room or over a door. Lamps of the same room add up. */
export interface ObjectLamp {
  at: Point;
  /** Number of the room that it lights. */
  room: number;
  /** Half the length of a row of lamps along x, in meters. */
  reach?: number;
  /** Linear color next to an ordinary warm lamp. */
  tint?: Point;
}

/** An opening that the light of a room falls out of. */
export interface Opening {
  /** Middle of the glass in the object's own space, in meters. */
  center: Point;
  /** Direction the window faces, as an angle around y. 0 looks along +z. */
  heading: number;
  width: number;
  height: number;
  room: number;
}

/** A place for someone, in the space of the object. */
export interface Stand {
  /** On the floor below them, also when they sit. */
  at: Point;
  /** Direction they face, as an angle around y. */
  heading: number;
  seated: boolean;
  /** Work that can only be done here. */
  task?: 'plant' | 'table';
  /** For children only: of grown people, one would not see the face, or nothing else. */
  low?: boolean;
}

export interface LevelEntry {
  /** Greatest distance from the designed surface, in meters. */
  error: number;
  corners: number;
  triangles: number;
  /** Where the mesh is: a file, and the bytes in it. */
  file: string;
  start: number;
  length: number;
}

export interface ObjectEntry {
  id: string;
  /** Lowest and highest corner, in meters. */
  low: Point;
  high: Point;
  lamps: readonly ObjectLamp[];
  windows: readonly Opening[];
  stands: readonly Stand[];
  /** Room whose lamps hang over doors and decks and light the object from outside. */
  outside: number | null;
  /** The most exact one first. */
  levels: readonly LevelEntry[];
}

export type Manifest = Readonly<Record<string, ObjectEntry>>;
