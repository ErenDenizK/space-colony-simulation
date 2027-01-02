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
const CLEARER = 0.42;

/** Sand lies up to this height above the sea, in meters. */
const SAND = 3.2;

const number = (value: number): string => (Number.isInteger(value) ? `${value}.0` : `${value}`);

/** Needs `AIR`, `CUT`, `uSwallow`, and the place of the camera. */
export const FAR_COAST = /* glsl */ `
#ifndef FAR_SHARE
#define FAR_SHARE
uniform float uAfar; // 0 for an eye that is close enough for the details of the ground, 1 for one in orbit
#endif
/** How much of a place on the sea is drawn as from orbit. The same as \`afarAt\`. */
float seaAfar(float away) {
  if (uAfar <= 0.0) return 0.0;
  float above = length(cameraPosition - uCenter) - uRadius;
  return smoothstep(0.0, 1.0, uAfar + ${number(FRONT)} * (uAfar - clamp(above / away, 0.0, 1.0)));
}
/** The same for the line of the coast, which stays as it is beside the town. */
float coastAfar(vec3 p, float away) {
  float share = seaAfar(away);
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
/**
 * How bright and how green the deep sea is against its mean. Where currents bring up water from below, it is
 * cloudy with what it has dissolved and carried along, and eddies draw it out into long curled streaks. It is
 * paler and greener than the blue around it.
 */
vec3 currentsAfar(vec3 p) {
  vec3 planet = turned(p - uCenter);
  vec3 bend = texture(uNoise, cutGently(planet / 96000.0)).rgb - 0.5;
  float broad = texture(uNoise, cutGently(planet / 150000.0 + 0.16 * bend)).g;
  float streaks = texture(uNoise, cutGently(vec3(planet.x, planet.y * 2.2, planet.z) / 74000.0 + 0.25 * bend)).a;
  float bloom = smoothstep(0.25, 0.85, 0.5 * broad + 0.5 * streaks);
  return mix(vec3(0.67, 0.72, 0.81), vec3(1.28, 1.42, 1.23), bloom);
}
/**
 * Color of a frozen sea. A sheet that swells, shrinks, and is kneaded by tides tears along lines that run around a
 * good part of the planet, as on Europa. What wells up in them brings up dust and salt and freezes darker. In thin ice,
 * open water stands there. Between them lie regions of old, pale ice and of ice that has broken up.
 * The number thick is 0 where cracks reach the water, and works tells how much moves the sheet.
 */
vec3 iceAfar(vec3 p, vec3 ice, vec3 soil, vec3 water, float thick, float works, float pixel) {
  vec3 q = turned(p - uCenter);
  vec3 wide = texture(uNoise, cutGently(q / 88000.0)).rgb - 0.5;
  vec3 bends = texture(uNoise, cutGently(q / 260000.0)).rgb - 0.5;
  vec4 some = texture(uNoise, cutGently(q / 47000.0));
  vec4 small = texture(uNoise, cutGently(q.yzx / 5600.0));
  float lines = 0.0;
  for (int i = 0; i < 7; i++) {
    float k = float(i);
    // Each family of cracks lies in planes of its own, which gentle swells of the sheet have bent.
    vec3 across = normalize(vec3(sin(k * 2.4 + 0.4), cos(k * 1.7 + 1.1), sin(k * 3.1 + 2.0)));
    float apart = uRadius * (0.19 + 0.043 * k);
    float along = dot(q, across) / apart + 0.9 * bends[i % 3] + 0.13 * wide[i % 3] + 0.03 * (small[i % 4] - 0.5) + 0.37 * k;
    float which = floor(along);
    float lot = fract(sin(which * 12.9898 + k * 78.233) * 43758.5453);
    float off = abs(along - which - 0.5) * apart;
    float half_ = mix(40.0, 230.0, lot * lot) * (0.5 + small.r);
    float there = smoothstep(0.38, 0.62, some[(i + 1) % 4] + 0.35 * (lot - 0.35));
    float covers = clamp((half_ - off) / pixel + 0.5, 0.0, 1.0) * min(2.0 * half_ / pixel, 1.0);
    lines = max(lines, there * covers);
  }
  float broken = smoothstep(0.52, 0.72, 0.6 * some.b + 0.4 * small.g + 0.5 * wide.g);
  float stained = mix(0.25, 0.8, works) * thick;
  vec3 color = ice * (0.82 + 0.26 * some.r + 0.2 * wide.r + 0.1 * small.b);
  vec3 welled = mix(water, mix(ice, soil, 0.55) * 0.62, thick);
  color = mix(color, mix(ice, soil, 0.45) * 0.78, 0.6 * broken * stained);
  // Wind and waves push thin ice together again, so few of its cracks stay open.
  return mix(color, welled, lines * mix(0.65, 0.9, works) * mix(0.15, 1.0, thick));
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
