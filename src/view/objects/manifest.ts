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

/** The pose of an object without a motion, as its design was built. */
export const REST = 'rest';

/** One way in which an object moves. */
export interface MotionEntry {
  seconds: number;
  /** Whether the end runs on into the beginning. */
  loops: boolean;
  /** How far a body moves over the ground in one loop, toward its front. */
  meters?: number;
  /** Parts of equal length that it consists of. It has one moment more than that. */
  moments: number;
  /** Number of its first moment among all moments of the object. */
  first: number;
}

/** What moves in an object, and where that is written down. */
export interface JointsEntry {
  count: number;
  /** How far any corner leaves the space that the object takes at rest, in meters. */
  strays: number;
  /** Where the tracks are: a file, and the bytes in it. */
  file: string;
  start: number;
  length: number;
  motions: Readonly<Record<string, MotionEntry>>;
  /** For a skin: the number of each joint's bone in the skeleton, for poses worked out live. */
  bones?: readonly number[];
  /**
   * With `bones`: for each joint, the first three rows of the matrix that leads from the object into
   * the space of its bone, as the design was sculpted.
   */
  binds?: readonly number[];
}

/** Where people walk in and out. */
export interface Doorway {
  /** The motion that opens it. Without one, people go in through a door that stays shut. */
  motion?: string;
  /** Middle of the threshold, on the floor. */
  at: Point;
  /** Direction that it faces, as an angle around y. */
  heading: number;
  /** From the threshold out to where the floor ends, and to where the ground begins, in meters. */
  floorMeters: number;
  outMeters: number;
  /** From the threshold in to where nobody outside sees them once the door is closed. */
  inMeters: number;
  /** How much higher the floor behind the threshold is, where one steps over a sill. */
  sillMeters?: number;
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
  /** Only for objects that move. */
  joints?: JointsEntry;
  door?: Doorway;
}

export type Manifest = Readonly<Record<string, ObjectEntry>>;
