/**
 * Stones near the eye that stand on the ground as bodies. A trial, see `Stage.hasStandingGround`.
 *
 * Without it, the map of the floor draws whatever is smaller than two hands. Each such stone is a dark line
 * around a spot, and from eye height a field of them looks like rings in the soil. With it, they are bodies
 * of their own, and those that were there already rise with the ground.
 */

/** Whether the trial runs. `Stage.hasStandingGround` sets it, and only for a world that comes after that. */
export const TRIAL = { isStanding: false };

/**
 * Added to the row of a stone that lies loose near the eye. It was put on the open plain, and wind and feet
 * have raised the ground since. Without this, most stones in a town would lie below it, and only the shade
 * at their feet would be left.
 */
export const LIES_LOOSE = -0.002;

/** Tells such a stone by its row. */
export const LOOSE = /* glsl */ `
uniform float uStanding; // 1 where small stones are bodies, else 0
bool liesLoose(float row) { return uStanding > 0.5 && fract(row) > 0.99; }
`;
