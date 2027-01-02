/**
 * Stones near the eye that stand on the ground as bodies. `Stage.hasStandingGround` sets the uniform
 * `uStanding` to 1 for that, and everybody asks that one.
 *
 * Without it, the map of the floor draws whatever is smaller than two hands. Each such stone is a dark line
 * around a spot, and from eye height a field of them looks like rings in the soil. With it, they are bodies
 * of their own, and those that were there already rise with the ground.
 *
 * They also grow and shrink here, by the distance of the eye in each picture. Who lays them out works that
 * out only every few steps, and with every step a stone of a hand's width would jump.
 */

/** Meters that one whole step of a row stands for, where a stone tells how far away it can be seen. */
const REACH_ROW = 512;
/** A stone with this reach never fades: blocks are bodies only within half of it. In meters. */
export const STAYS = 250;
/**
 * A stone is whole up to this share of its reach. What comes closer then grows over some steps, while most
 * stones within the reach keep their size.
 */
const WHOLE_TO = 0.72;
/**
 * Square meters by which the square of the distance falls while a stone grows from nothing, for each meter
 * of its width. With it, nobody who walks 1.5 m sees any stone change by more than 0.0025 of a radian,
 * which is 3 pixels of a wide picture: 2 x 1.5 / 0.0025 = 1200, and more because a step is not
 * infinitely small against the distance.
 */
const SLOWLY = 1400;

/**
 * Row of a copy that lies loose near the eye. What its row lacks to the next whole one tells how far away it
 * can be seen, where a raised thing has how high it stands, see `raised.ts`. Each was put on the open
 * plain, and wind and feet have raised the ground since. Without this, most stones in a town would lie below
 * it, and only the shade at their feet would be left.
 */
export const looseRow = (row: number, reach = STAYS): number => row - reach / REACH_ROW;

/** How much of its size a stone shows from so far away, from 0 to 1. All lengths are in meters. */
export function shownOf(reach: number, width: number, away: number): number {
  const fades = Math.max((1 - WHOLE_TO ** 2) * reach ** 2, SLOWLY * width);
  return Math.min(Math.max((reach ** 2 - away ** 2) / fades, 0), 1);
}

/**
 * Lifts a loose stone with the ground below it, and gives it the size of `shownOf`. Every program that draws
 * stones needs it, those of the shadow maps too, or a stone would have the shadow of another one. Needs
 * `SETTLED_MAP`.
 */
export const LOOSE = /* glsl */ `
uniform vec3 uStrewnEye; // where the eye of the picture is, also while a shadow map is drawn
bool liesLoose(float row) { return floor(row + 0.5) > row; }
float shownOf(float reach, float width, float away) {
  float fades = max(${(1 - WHOLE_TO ** 2).toFixed(4)} * reach * reach, ${SLOWLY.toFixed(1)} * width);
  return clamp((reach * reach - away * away) / fades, 0.0, 1.0);
}
/** A corner of the stone that stands at \`place\`, whose corner would be at \`world\` on the open plain. */
vec3 strewnAt(vec3 world, mat4 place, float row) {
  vec3 foot = place[3].xyz;
  vec3 lifted = foot + vec3(0.0, settledLift(foot.xz), 0.0);
  float reach = (floor(row + 0.5) - row) * ${REACH_ROW.toFixed(1)};
  return lifted + (world - foot) * shownOf(reach, length(place[0].xyz), distance(lifted, uStrewnEye));
}
`;
