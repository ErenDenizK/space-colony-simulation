/**
 * How the programs of the ground read the land that has been worn. See `worn-land.ts` for where its shape
 * comes from, and `worn-map.ts` for who draws the map that is read here.
 */

import { AIR } from './air.ts';
import { LEVELED } from './pages.ts';
import { FINER } from '../worn-land.ts';

/** Most maps that lie within one another, the finest first. */
export const WORN_MAPS = 3;

/** Distances from the middle of a town between which the maps take over from the mesh, in meters. */
const TOWN = { from: 700, to: 1_500 };

/** How much steeper worn land is drawn for an eye far above it. */
const FAR_STEEPER = 1.45;
/** Share of the steepening halfway down that worn land does without, because it has hills of its own. */
export const WORN_KEEPS = 0.25;

/** Needs `LEVELED`, `uRadius`, and `uPlain`. */
export const WORN = /* glsl */ `
// The shore that the tide bares, a trial of the lab, has no room for one more number. Worn land ends above it.
#ifndef BARED
uniform highp sampler2DArray uWorn; // rise along x and z on level ground, share of the star's light that no far hill holds back, and how far it stands out
uniform vec4 uWornHalf; // half the width of each map in meters, or 0 where there is none, and how much of it an eye this high sees
#endif

struct WornAt {
  float share; // 0 where the mesh is all that is known
  vec2 rises;
  float lit;
  float stands; // out of the land around it, from -1 in a narrow valley to 1 on a crest
};
const WornAt NOT_WORN = WornAt(0.0, vec2(0.0), 1.0, 0.0);

/**
 * Where a place lies on the maps, by its direction from the center of the planet. Unlike on the map of the
 * pages, its height does not count: on a mountain far out, that would move it by hundreds of meters.
 */
vec2 onWorn(vec3 up) { return up.xz * uRadius * sqrt(2.0 / max(1.0 + up.y, 1e-6)); }

/** The worn land at a place on the maps. A pixel there reaches along dx and dy. */
WornAt wornAt(vec2 at, vec2 dx, vec2 dy) {
#ifdef BARED
  return NOT_WORN;
#else
  float strength = uWornHalf.w;
#ifdef PAGE
  // Nothing in a page may depend on where the eye is.
  strength = 1.0;
#endif
  if (uWornHalf.x <= 0.0 || strength <= 0.0) return NOT_WORN;
  vec4 sum = vec4(0.0);
  float left = 1.0;
  for (int i = 0; i < ${WORN_MAPS}; i++) {
    float half_ = uWornHalf[i];
    if (half_ <= 0.0 || left <= 0.0) break;
    float out_ = max(abs(at.x), abs(at.y)) / half_;
    float share = left * (1.0 - smoothstep(${FINER.to.toFixed(2)}, ${FINER.from.toFixed(2)}, out_));
    if (share <= 0.0) continue;
    float scale = 0.5 / half_;
    sum += share * textureGrad(uWorn, vec3(at * scale + 0.5, float(i)), dx * scale, dy * scale);
    left -= share;
  }
  float all = 1.0 - left;
  if (all <= 0.0) return NOT_WORN;
  sum /= all;
  // In a town nothing has worn, and its mesh knows the ground better than a map does.
  all *= smoothstep(${TOWN.from.toFixed(1)}, ${TOWN.to.toFixed(1)}, length(at));
  return WornAt(all * strength, sum.xy, sum.z, sum.w);
#endif
}

/** The direction that the ground faces, where a map knows it better than the triangles. */
vec3 wornNormal(vec3 n, vec3 up, WornAt worn) {
  if (worn.share <= 0.0) return n;
  return normalize(mix(n, unleveled(normalize(vec3(-worn.rises.x, 1.0, -worn.rises.y)), up), worn.share));
}

/**
 * The direction that worn land faces for an eye far above. There, the hills of a small planet are too gentle to
 * read, so the light draws them steeper, as on a map. The gullies of \`landAfar\` go by the triangles, and where the
 * land has gullies of its own, both together would cross like a hatching. \`plain_\` is the normal of the
 * triangles, and \`drawn\` what landAfar made of it.
 */
vec3 wornFar(vec3 plain_, vec3 drawn, vec3 up, WornAt worn) {
  vec3 n = wornNormal(plain_, up, worn) + (drawn - plain_) * (1.0 - 0.8 * worn.share);
  n -= unleveled(vec3(worn.rises.x, 0.0, worn.rises.y), up) * (worn.share * ${(FAR_STEEPER - 1).toFixed(2)});
  return normalize(n);
}

/**
 * What lies on worn land, see cover.ts: how deep and how coarse. Nothing loose stays on a flank that streams keep
 * cutting, so rock and rubble look out there. Wind strips a crest, and a hollow collects what comes down.
 */
vec4 wornCover(vec4 lies, WornAt worn) {
  float steep = worn.share * smoothstep(0.2, 0.55, length(worn.rises));
  lies.x = mix(lies.x, min(lies.x, 0.44), 0.85 * steep);
  lies.x += worn.share * (0.2 * max(-worn.stands, 0.0) * (1.0 - steep) - 0.05 * max(worn.stands, 0.0));
  lies.y = max(lies.y, 0.55 * steep);
  return lies;
}

/** Dust on a crest is pale and dry, and what a hollow collects is coarse, and damp if anything is. */
vec3 wornTone(vec3 color, WornAt worn) {
  return color * (1.0 + worn.share * (0.07 * max(worn.stands, 0.0) + 0.16 * min(worn.stands, 0.0)));
}

/** How much more or less of the sky a place sees than level ground. Under thick air, that is most of its light. */
float wornOpen(WornAt worn) {
  return 1.0 + worn.share * (0.06 * max(worn.stands, 0.0) + 0.42 * min(worn.stands, 0.0));
}
`;

/** Steps toward the star, and how far they go, in meters. */
const STEPS = 40;
const FARTHEST = 12_000;

/**
 * Draws one of the maps. Goes with `SCREEN_VERTEX`. The maps of shadows end some kilometers from the town, and a
 * hill behind their end would throw none. This looks for it once for each place, and not at every pixel.
 */
export const WORN_MAP_FRAGMENT = /* glsl */ `
precision highp float;
${AIR}
${LEVELED}
uniform highp sampler2DArray uWornLand; // height above the radius, rise along x and z, and how far it stands out
uniform vec4 uWornReach; // half the width of each map in meters, or 0 where there is none, and how many there are
uniform float uWornLayer;
uniform float uStarWidth; // half of its apparent size, in radians
in vec2 vUv;
layout(location = 0) out vec4 outColor;
float heightOn(vec2 at, float wide, float own) {
  int last = int(uWornReach.w) - 1;
  for (int i = 0; i <= last; i++) {
    float half_ = uWornReach[i];
    vec2 q = abs(at) / half_;
    if (max(q.x, q.y) > 0.99) continue;
    float cell = 2.0 * half_ / float(textureSize(uWornLand, 0).x);
    return textureLod(uWornLand, vec3(at * 0.5 / half_ + 0.5, float(i)), log2(max(wide / cell, 1.0))).x;
  }
  return own;
}
void main() {
  vec4 land = textureLod(uWornLand, vec3(vUv, uWornLayer), 0.0);
  float half_ = uWornReach[int(uWornLayer)];
  vec2 at = (vUv * 2.0 - 1.0) * half_;
  // The map keeps every area, see onWorn.
  float far = length(at);
  float sine = min(0.5 * far / uRadius, 1.0);
  float turn = 2.0 * asin(sine);
  vec3 up = vec3(far > 0.0 ? at / far * sin(turn) : vec2(0.0), cos(turn)).xzy;
  vec3 toward = leveled(uStarDirection, up);
  float flat_ = length(toward.xz);
  float lit = 1.0;
  if (flat_ > 0.02) {
    vec2 way = toward.xz / flat_;
    float climb = toward.y / flat_;
    float from = 3.0 * half_ / float(textureSize(uWornLand, 0).x);
    float grows = pow(${FARTHEST.toFixed(1)} / from, ${(1 / (STEPS - 1)).toFixed(6)});
    float highest = -1.0;
    float along = from;
    for (int i = 0; i < ${STEPS}; i++) {
      // Half numbers keep a height only to half a meter or so.
      float over = heightOn(at + way * along, along * (grows - 1.0), land.x) - land.x - 0.5 * along * along / uRadius - 1.0;
      highest = max(highest, over / along);
      along *= grows;
    }
    float soft = max(uStarWidth, 0.006) * (1.0 + climb * climb);
    lit = smoothstep(-1.5 * soft, 0.5 * soft, climb - highest);
  }
  outColor = vec4(land.yz, lit, land.w);
}
`;
