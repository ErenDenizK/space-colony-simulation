/**
 * The land as the eye sees it: its skin comes from pages that are drawn once and kept, see
 * `pages.ts`, and only what depends on the hour or on the eye is worked out for each pixel.
 */

import { LAND_AFAR } from './afar.ts';
import { AIR, LIGHT } from './air.ts';
import { CRATERS } from './craters.ts';
import { FIND_KEY } from './night-light.ts';
import { LEVELED, ON_MAP, PAGES } from './pages.ts';
import { BESIDE_SEA, SURF } from './sea.ts';
import { GROUND, MOLTEN } from './terrain.ts';
import { WORN, WORN_KEEPS } from './worn-land.ts';

/** Goes with `TERRAIN_VERTEX`. */
export const LAND_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${AIR}
${LIGHT}
${GROUND}
${CRATERS}
${LEVELED}
${ON_MAP}
${PAGES}
${WORN}
#ifdef DRY
${SURF}
${BESIDE_SEA}
#endif
uniform float uPixelsPerRadian;
${LAND_AFAR}
uniform vec4 uShadeFrom; // the lamp that the pages are shaded from in place of the star, and whether there is one
in vec3 vPosition;
in vec3 vNormal;
in float vRaise;
in float vSea;
centroid in vec4 vGround;
centroid in vec4 vCover;
centroid in float vHole;
centroid in vec2 vRiver;
#ifdef SEA
in float vLift;
#endif
layout(location = 0) out vec4 outColor;
#ifdef VENTS
${MOLTEN}
#endif

/** How steeply a drift rises along x and z. The same as settledSlope, which the pages are drawn with. */
vec2 driftSlope(vec2 at, float foot) {
  float fine = settledShare(uSettledNear, at);
  float e = 4.0 * mix(uSettledTown.z, uSettledNear.z, step(0.5, fine)) / float(textureSize(uSettled, 0).x);
  float shown = 1.0 - smoothstep(1.6, 6.0, foot / e);
  if (shown <= 0.0) return vec2(0.0);
  return shown * vec2(settledLift(at + vec2(e, 0.0)) - settledLift(at - vec2(e, 0.0)),
    settledLift(at + vec2(0.0, e)) - settledLift(at - vec2(0.0, e))) / (2.0 * e);
}

/** Share of a light that no ridge, stone, or drift holds back. The vector toward points to it from level ground. */
float unshaded(float horizon, vec3 toward) {
  float climb = toward.y / max(length(toward.xz), 1e-3);
  return 1.0 - 0.95 * smoothstep(-0.04, 0.1, horizon - climb);
}

void main() {
  ${FIND_KEY}
  vec3 fromCenter = vPosition - uCenter;
  float r = length(fromCenter);
  vec3 up = fromCenter / r;
  float altitude = r - uRadius;
  vec3 planet = onPlanet(vPosition);
  vec3 toEye = cameraPosition - vPosition;
#ifdef SEA
  toEye.y -= vLift;
#endif
  float away = length(toEye);
  vec3 eye = toEye / away;

  vec2 at = onMap(vPosition);
  vec2 dx = dFdx(at);
  vec2 dy = dFdy(at);
  vec2 mapped = onWorn(up);
  WornAt aged = wornAt(mapped, dFdx(mapped), dFdy(mapped));
  aged.share *= smoothstep(0.0, 4.0, vSea);
  vec3 broad = wornNormal(normalize(vNormal), up, aged); // the ground without anything smaller than what is known of its shape
  Page page = landOf(at, dx, dy);
  vec3 held = broad; // the same with what the sea takes from it
#ifdef DRY
  // A page has the slopes beside the sea evened out as for an eye close by. From farther away the shore
  // evens them less, so they rise again here. The triangles tell by how much.
  float still = aboveSea(vPosition, vSea);
  held = normalize(mix(broad, up, evenedBySea(still, away)));
  vec3 seen = leveled(held, up);
  vec3 kept = leveled(mix(broad, up, evenedBySea(still, 0.0)), up);
  page.rises += kept.xz / max(kept.y, 0.05) - seen.xz / max(seen.y, 0.05);
#endif
  // Halfway down, hills are too gentle to read. Drawn steeper, as on a map, they give the land its shape.
  float region = smoothstep(700.0, 2400.0, away) * (1.0 - smoothstep(9000.0, 24000.0, away));
  // Where the land has been worn, it has hills of its own.
  vec2 rises = page.rises * (1.0 + 1.5 * region * (1.0 - ${WORN_KEEPS} * aged.share));
  vec3 n = unleveled(normalize(vec3(-rises.x, 1.0, -rises.y)), up);
  float afar = afarAt(away);
  // From orbit a wall is thinner than a pixel. Its light would break up into dashes.
  float flatter = 0.5 * smoothstep(9000.0, 34000.0, away) * (1.0 - afar);
  n = normalize(mix(n, up, flatter));
#ifdef CRATERS
  starWide = key.wide;
  Craters craters = cratersAt(planet, turned(eye), turned(key.to), turned(normalize(mix(broad, up, flatter))), away / uPixelsPerRadian, afar);
#else
  Craters craters = NO_CRATERS;
#endif

  Skin skin;
  skin.film = page.film;
  skin.snow = page.snow;
  skin.foot = sqrt(max(min(dot(dx, dx), dot(dy, dy)), 1e-8));
  // By the slope of the triangles alone, snow beside the sea would go dark on this side of the border only.
  vec3 even = held;
  if (page.snow > 0.0) {
    // Snow glows only where the star reaches it, and that is not the far side of a drift.
    vec2 drift = driftSlope(vPosition.xz, away / uPixelsPerRadian / sqrt(max(dot(eye, broad), 0.03)));
    even = normalize(held - vec3(drift.x, 0.0, drift.y));
  }
  skin.day = smoothstep(-0.02, 0.14, dot(even, key.to));
  // Dust does not stay on walls.
  skin.powder = (1.0 - uFeel.z) * (1.0 - page.snow) * mix(0.45, 1.0, 1.0 - smoothstep(6e-5, 2e-4, uWindFeel.z)) * (1.0 - 0.6 * uFeel.y)
    * smoothstep(0.66, 0.9, dot(n, up));
  skin.crust = page.snow * uSnowFeel.x;
  skin.lit = skin.lamp = 1.0;
  if (uShadeFrom.w > 0.5) {
    // The lamp behind the window draws relief only where it shines. Farther away, the light of all lamps
    // together comes from everywhere.
    vec3 to = uShadeFrom.xyz - vPosition;
    float near = 1.0 - smoothstep(18.0, 26.0, length(to));
    if (near > 0.0 && isBeforeLamp(vPosition)) skin.lamp = mix(1.0, unshaded(page.horizon, to), near * page.fresh);
  } else skin.lit = mix(1.0, unshaded(page.horizon, leveled(key.to, up)), nightSharp() * page.fresh);

  vec3 color = page.color * grainsAt(at, skin.foot, skin.snow);
  float wide_ = length(vec2(dFdx(vRiver.x), dFdy(vRiver.x)));
  if (afar > 0.0) {
    Afar land = landAfar(planet, up, normalize(vNormal), vGround, vCover.w, away / uPixelsPerRadian, afar);
    land.color = rivered(land.color, vRiver, away / uPixelsPerRadian, wide_);
#ifdef CRATERS
    float thrown = 0.8;
#ifdef VENTS
    thrown *= 1.0 - 0.75 * uLava;
#endif
    // The pages have the rays in them already.
    if (uRays[0].w > 0.0) land.color = mix(land.color, min(land.color * 1.3 + 0.1, 0.72), thrown * raysAfar(planet, away / uPixelsPerRadian));
#endif
    color = mix(color, wornTone(land.color, aged), afar);
    land.n = wornFar(normalize(vNormal), land.n, up, aged);
    n = normalize(mix(n, land.n, afar));
    seenAfar(skin, land, afar);
  }
#ifdef DRY
  // The rim of the coast goes by the distance of the eye, which no page knows. Soil that is damp in
  // the page already gets darker than beside the water. Dry soil gets as dark.
  float rim = rimOnLand(vPosition, planet, still, away * uFree.x, away / uPixelsPerRadian);
  color *= mix(1.0, mix(0.4, 0.58, uCaps.z), rim * (1.0 - afar));
#endif
#ifdef VENTS
  vec2 fresh = molten(planet, away);
  layFlows(color, n);
  color = mix(color, FRESH_ROCK, 0.93 * fresh.x);
#endif
  n = leaned(n, up, craters.slope);
  filled = -up * vHole;
  facet = cross(dFdx(vPosition), dFdy(vPosition));
  // At night another lamp throws the shadows.
  if (key.night <= 0.0) farLit = mix(1.0, aged.lit, aged.share);
  Light light = lightAt(vPosition + up * vRaise, n, mix(page.open, 1.0, afar) * wornOpen(aged) * standingShade(vPosition) * craters.open, uPlain);
  holeLight(craters, 1.0, uPlain, altitude, dot(up, uStarDirection), color, light);
  vec3 result = answered(skin, color, vPosition, n, up, eye, light);
#ifdef VENTS
  result += ember(fresh.y) + emberLit(color, n, page.open);
#endif
  float imaged = 0.0;
  if (skin.film > 0.01) {
    // A page keeps no more of a puddle than where it lies.
    wetness = Wet(skin.film, 0.02 * skin.film, 0.0, 1.0, 1.0);
    vec3 pool = wetLight(result, uPlain * 0.3, vec3(9.0), 0.5, 0.0, vPosition, n, up, eye, away / uPixelsPerRadian, lightAt(vPosition, up, page.open, uPlain), imaged);
    result = pool;
    imaged += WATER_MARK;
  }
  // Above 1, the last number says how much of this light is a mirror image. See COMPOSE_FRAGMENT.
  outColor = vec4(result, 1.0 + imaged);
}
`;
