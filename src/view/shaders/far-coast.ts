/**
 * Coasts for an eye far above them.
 *
 * Far from the town, a triangle of the ground is some hundred meters wide, so the line where its height
 * crosses the sea is a chain of smooth lobes. Here low noise lifts and lowers the land and the bed beside
 * the sea by a few meters. Flat shores move a long way with it and cliffs hardly at all, as coasts do. It is
 * the same noise that colors the land, and nothing of it is left where the eye is near, or beside the town.
 */

import { FRONT } from '../afar.ts';

/**
 * Most that the sea gains and loses, in meters. The triangles are sorted by what the sea can do to them
 * (`open-sea.ts`): dry land begins at 6.4 m and open water at 2.2 m. So no coast leaves the program that draws it.
 */
const GAINS = 4.6;
const LOSES = 1.7;
/** Heights and depths from which on the land and the bed are left as they are, in meters. */
const LEFT = { land: [4.8, 6.2], bed: [1, 2.1] } as const;
/** Distances from the town between which coasts go over into these, in meters. Nobody sees one move on the way down. */
const BEYOND = { from: 3_000, to: 8_000 };
/**
 * How much the liquid swallows on the way down and up again, for what `uSwallow` says of one meter. Beside a
 * beach that is 2.2, because waves stir up sand there. Farther out the water is clear, and from above one sees
 * banks through some ten meters of it (Pope and Fry 1997, from memory; the number itself is a choice).
 */
const CLEARER = 0.75;

/** Sand lies up to this height above the sea, in meters. */
const SAND = 3.2;

const number = (value: number): string => (Number.isInteger(value) ? `${value}.0` : `${value}`);

/** Needs `AIR`, `CUT`, `uSwallow`, and the place of the camera. */
export const FAR_COAST = /* glsl */ `
#ifndef FAR_SHARE
#define FAR_SHARE
uniform float uAfar; // 0 for an eye that is close enough for the details of the ground, 1 for one in orbit
#endif
/** How much of a place by the sea is drawn as from orbit. The same as \`afarAt\`, but 0 beside the town. */
float coastAfar(vec3 p, float away) {
  if (uAfar <= 0.0) return 0.0;
  float above = length(cameraPosition - uCenter) - uRadius;
  float share = smoothstep(0.0, 1.0, uAfar + ${number(FRONT)} * (uAfar - clamp(above / away, 0.0, 1.0)));
  return p.y < uCenter.y ? share : share * smoothstep(${number(BEYOND.from)}, ${number(BEYOND.to)}, length(p.xz));
}
/** Height above the sea at such a place. */
float raggedCoast(float sea, vec3 planet, float far) {
  if (far <= 0.0 || sea > ${number(LEFT.land[1])} || sea < -${number(LEFT.bed[1])}) return sea;
  float n = 0.5 * texture(uNoise, cutGently(planet / 7300.0)).g + 0.3 * texture(uNoise, cutGently(planet / 2100.0)).b
    + 0.2 * texture(uNoise, cutGently(planet.yzx / 640.0)).r - 0.5;
  float shift = clamp(n * 17.0, -${number(GAINS)}, ${number(LOSES)});
  shift *= sea > 0.0 ? 1.0 - smoothstep(${number(LEFT.land[0])}, ${number(LEFT.land[1])}, sea) : 1.0 - smoothstep(${number(LEFT.bed[0])}, ${number(LEFT.bed[1])}, -sea);
  return sea + shift * far;
}
/** Share of sand on the land beside such a coast. Some of it is rock. */
float beachAfar(float sea, vec3 planet, float far) {
  if (far <= 0.0 || sea > ${number(SAND)}) return 0.0;
  float some = smoothstep(0.3, 0.6, texture(uNoise, cutGently(planet / 3900.0)).r);
  return far * 0.75 * some * smoothstep(${number(SAND)}, 0.3 * ${number(SAND)}, sea);
}
/**
 * Share of the light of the bed that comes up through so much water, for that eye. The bed has banks and
 * channels that no triangle knows.
 */
vec3 clearAfar(float depth, vec3 p) {
  vec3 planet = turned(p - uCenter);
  float banks = 0.6 * texture(uNoise, cutGently(planet / 5100.0)).a + 0.4 * texture(uNoise, cutGently(planet.yzx / 1500.0)).g - 0.5;
  return exp(-uSwallow * ${number(CLEARER)} * depth * exp2(5.0 * banks));
}
`;
