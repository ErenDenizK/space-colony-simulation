import type { ColonyObject } from '../objects/src/contract';

/**
 * One way in which a design moves: a door that opens, a rotor that turns, a step of both legs.
 *
 * A motion moves whole nodes of the design, or the bones of a `SkinnedMesh`. It never changes the
 * corners of a mesh. See "Objects that move" in `docs/objects.md`.
 */
export interface Motion {
  /** Length in seconds. */
  seconds: number;
  /** Whether the end runs on into the beginning. */
  loops: boolean;
  /** For a gait: how far a body moves over the ground in one loop, toward its front. */
  meters?: number;
  /** Puts the object into its pose at a time. Depends on nothing but the time. */
  pose: (secondsIntoMotion: number) => void;
}

/** What `build` returns when a design moves. The pose that it is returned in is its rest pose. */
export interface MovingObject extends ColonyObject {
  motions: Record<string, Motion>;
}

/** Adds motions to an object. */
export const withMotions = (
  built: ColonyObject,
  motions: Record<string, Motion>,
): MovingObject => ({ ...built, motions });
