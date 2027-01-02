/** The sky of a world without air: the band of the galaxy with its depth, and the crown of the star. */

import { RAY } from './passes.ts';

/**
 * Light of the crown against the disc of a star, by the distance from its middle in radii. The law is that of
 * Baumbach for the quiet Sun (from memory): 1e-6 (0.0532 x^-2.5 + 1.425 x^-7 + 2.565 x^-17). Close to the disc,
 * it is as bright as dark ground under that star, and four radii out a 2300th of that.
 */
const CROWN = /* glsl */ `
uniform vec4 uCrown; // radius of the star as a tangent, light of its crown close to the disc, light of a veil in the eye, and the power by which it sees the crown fall off
uniform vec3 uCrownColor;
uniform vec3 uStarAxis; // pole of the star and of the orbits around it, or 0 where nobody knows it
float crownAt(float x) {
  float y = 1.0 / max(x, 1.0);
  float y2 = y * y;
  return (0.0532 * y2 * sqrt(y) + 1.425 * y2 * y2 * y2 * y + 2.565 * pow(y, 17.0)) / 4.04;
}
/**
 * Dust between the planets lies in the plane of the orbits. Lit by the star, it stands as a pale cone over it,
 * wide at its foot and leaning with that plane. Its light falls off about with the power 2.3 of the angle (from
 * memory), which is shown by half of that.
 */
float dustLight(vec3 ray) {
  if (dot(uStarAxis, uStarAxis) < 0.5) return 0.0;
  float apart = acos(clamp(dot(ray, uStarDirection), -1.0, 1.0));
  float above = dot(ray, uStarAxis);
  // Round at the middle of the plane, or a line would stand there.
  float aside = sqrt(above * above + 0.0025 * (0.3 + apart)) - 0.03;
  return 0.02 * pow(sqrt(apart * apart + 0.0035), -1.15) * exp(-aside / (0.05 + 0.15 * apart)) * smoothstep(1.2, 0.2, apart);
}
vec3 crown(vec3 ray) {
  float ahead = dot(ray, uStarDirection);
  if (ahead < 0.5 || uCrown.x <= 0.0) return vec3(0.0);
  vec3 aside = ray / ahead - uStarDirection;
  float x = length(aside) / uCrown.x;
  vec3 way = aside / max(length(aside), 1e-6);
  // Streamers leave along the equator, and short plumes stand over the poles.
  float pole = abs(dot(way, normalize(uStarAxis - uStarDirection * dot(uStarAxis, uStarDirection) + 1e-5)));
  float rays = textureLod(uNoise, way * 0.13 + 0.17, 0.0).r * 0.65 + textureLod(uNoise, way * 0.42 + 0.61, 0.0).g * 0.35;
  float stream = mix(0.25, 1.9, smoothstep(0.36, 0.64, rays)) * mix(1.25, 0.45, pole * pole);
  float out_ = smoothstep(1.0, 2.2, x);
  // The crown falls off over more than five powers of ten within its streamers, far more than any screen or eye holds at once. So its
  // light counts by a power, as when somebody lays many exposures of an eclipse over each other.
  float seen = pow(crownAt(x / mix(1.0, mix(0.72, 1.5, clamp(stream - 0.3, 0.0, 1.0)), out_)), uCrown.w) * mix(1.0, stream, out_);
  float veil = uCrown.z / (1.0 + 0.25 * x * x);
  return uCrownColor * (uCrown.y * seen * smoothstep(26.0, 5.0, x) + veil);
}
`;

/** A star as a round point with a soft edge, however bright it is. */
export const BLACK_STAR_FRAGMENT = /* glsl */ `
precision highp float;
uniform float uStars;
in vec3 vTint;
layout(location = 0) out vec4 outColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  float edge = max(1.0 - r2, 0.0);
  outColor = vec4(vTint * uStars * edge * edge * (exp(-r2 * 6.0) + 0.04), 0.0);
}
`;

/** Takes the place of `GALAXY_FRAGMENT`, along the same great circle. */
export const BLACK_SKY_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform mat4 uSkyTurn;
uniform vec3 uStarDirection;
uniform highp sampler3D uNoise;
uniform float uBand; // light of its brightest place
${CROWN}
in vec2 vUv;
layout(location = 0) out vec4 outColor;
/** Noise without the corners of its grid: read with a bent step between two points, as Quilez does. */
float soft(vec3 p) {
  float size = float(textureSize(uNoise, 0).x);
  vec3 at = p * size + 0.5;
  vec3 part = fract(at);
  return textureLod(uNoise, (floor(at) + part * part * (3.0 - 2.0 * part) - 0.5) / size, 0.0).r;
}
vec3 band(vec3 ray) {
  const vec3 POLE = normalize(vec3(-0.657, 0.5026, 0.5619));
  const vec3 CORE = normalize(vec3(-0.628, 0.05, -0.777));
  float off = dot(ray, POLE);
  float toCore = 0.5 + 0.5 * dot(ray, CORE);
  float core = toCore * toCore;
  // Everything there is drawn out along the disc, by its own turning.
  vec3 at = ray + POLE * off * 1.5;
  float wide = soft(at * 0.9) - 0.5;
  float bent = off + wide * 0.045;
  // Far stars, which the disc is made of, and the bulge around its middle.
  float disc = exp(-bent * bent / mix(0.008, 0.024, core));
  float around = exp(-bent * bent / mix(0.05, 0.11, core));
  vec3 from = ray - CORE;
  float bulge = exp(-(dot(from, from) + 2.5 * off * off) / 0.09);
  // Clouds of stars, and a grain of those that are too many to tell apart.
  float heaps = soft(at * 1.7 + 0.4) * 0.4 + soft(at * 4.9 + 0.2) * 0.35 + soft(at * 12.7) * 0.25;
  float grain = soft(ray * 31.0 + 0.1) * 0.5 + soft(ray * 67.0 + 0.6) * 0.5;
  // Lanes of dust lie before them and split the band along its middle. They thin out at their edges.
  float arms = soft(at * 1.3 + 0.7) * 0.36 + soft(at * 3.4 + 0.3) * 0.3 + soft(at * 8.3 + 0.5) * 0.22 + soft(at * 19.0 + 0.9) * 0.12;
  float lane = exp(-pow((bent + (arms - 0.5) * 0.12) / 0.045, 2.0));
  float deep = (1.1 * lane + 0.5 * around) * smoothstep(0.34, 0.72, arms) * 1.8;
  float light = disc * (0.18 + 0.62 * core) * (0.55 + 0.8 * smoothstep(0.25, 0.75, heaps)) * (0.7 + 0.6 * grain)
    + around * (0.04 + 0.08 * core) + 0.45 * bulge;
  vec3 tint = mix(vec3(0.82, 0.9, 1.06), vec3(1.14, 1.0, 0.82), clamp(core * disc + bulge, 0.0, 1.0));
  // Dust swallows blue light first, so its edges are a little warmer than the rest.
  return tint * light * exp(-deep * vec3(0.8, 0.95, 1.1));
}
void main() {
  vec3 ray = rayAt(vUv);
  outColor = vec4(uBand * (band(transpose(mat3(uSkyTurn)) * ray) + dustLight(ray) * vec3(1.0, 0.95, 0.86)) + crown(ray), 0.0);
}
`;
