/** The ground: quiet open plains, layered rock walls, frost, and water. */

import { AIR, LAY, LIGHT } from './air.ts';
import { COVER } from './cover.ts';
import { CRATERS } from './craters.ts';
import { SURF, SWELL, WATER } from './sea.ts';
import { SETTLED, SETTLED_MAP, SETTLED_VERTEX } from './settled.ts';

export const TERRAIN_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in vec3 normal;
in vec4 ground;
in vec4 cover;
in float sea;
in float hole;
${SETTLED_VERTEX}
#ifdef SEA
${LAY}
${SURF}
${SWELL}
out float vLift;
#endif
out vec3 vPosition; // on the still sea and the open plain
out vec3 vNormal;
out vec4 vGround;
out vec4 vCover;
out float vSea;
out float vHole;
void main() {
  vPosition = position;
  vNormal = normal;
  vGround = ground;
  vCover = cover;
  vSea = sea;
  vHole = hole;
  vec3 at = position;
#ifdef SEA
  vLift = 0.0;
  float away = length(position.xz);
  if (sea < 5.0 && away < 6000.0) {
    vLift = seaLift(position.xz, sea, max(away * uSeaScale.y, uSeaScale.z)) * smoothstep(6000.0, 4000.0, away);
    at.y += vLift;
  }
#endif
  // What stands or walks there has changed the ground. The light knows of it from the same map.
  if (sea > 0.0) at.y += settledHeight(position.xz);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
}
`;

/** Colors of open ground and rock. Objects banked with soil use the same function. */
export const GROUND = /* glsl */ `
uniform vec3 cameraPosition;
uniform vec3 uPlain;
uniform vec3 uPatch;
uniform vec3 uFrostColor;
uniform float uFrost; // at the settlement
uniform sampler2D uClimate; // snow and sea ice along the planet's axis
uniform sampler2D uStrata;
uniform float uStrataHeight;
uniform sampler2D uWorn;
uniform vec2 uWornArea; // half width in meters, strength
uniform float uRipples;
uniform vec2 uWind; // direction toward which the wind blows, along x and z
uniform vec3 uGrain; // streaks, unused, nets
uniform vec4 uSeam; // color of cracks between plates of ice, amount

/** A direction of the picture along the planet's own axes. */
vec3 turned(vec3 q) {
  return uTurn[0] * q.x + uTurn[1] * q.y + uTurn[2] * q.z;
}
vec3 onPlanet(vec3 p) {
  return turned(p - uCenter);
}

/** Snow and sea ice at a place. Weather and hills make their borders ragged. */
vec2 climateAt(vec3 planet) {
  float along = normalize(planet).y;
  float ragged = (texture(uNoise, planet / 21000.0).r - 0.5) * 0.16 + (texture(uNoise, planet / 5200.0).g - 0.5) * 0.05;
  return texture(uClimate, vec2((along + ragged) * 0.5 + 0.5, 0.5)).rg;
}

/** How far whatever is warm has cleared the ground of frost, from 0 to 1. */
float warmAt(vec3 p) {
  if (uWornArea.y <= 0.0 || max(abs(p.x), abs(p.z)) >= uWornArea.x) return 0.0;
  float warm = texture(uWorn, p.xz / uWornArea.x * 0.5 + 0.5).g;
  if (warm <= 0.0) return 0.0;
  // Its edge follows small hollows and stones.
  float uneven = texture(uNoise, vec3(p.x / 31.0, 0.29, p.z / 31.0)).r * 0.6 + texture(uNoise, vec3(p.z / 9.0, 0.61, p.x / 9.0)).g * 0.4;
  return smoothstep(0.36, 0.64, warm + (uneven - 0.5) * 0.36);
}

/** Color of the ground. \`walls\` is 1 on bare rock and 0 on open ground. */
vec3 groundColor(vec3 p, vec3 planet, float altitude, float level, float walls, float soft) {
  // Dust drifts over old ground in wide sheets. Halfway down, this is what the eye reads.
  vec4 wide = texture(uNoise, planet / 8800.0);
  vec4 near = texture(uNoise, planet / vec3(2900.0, 2100.0, 2900.0));
  float drift = smoothstep(0.26, 0.74, wide.g * 0.55 + near.r * 0.45);
  // From orbit, all these sheets together would look like camouflage.
  drift = mix(drift, 0.6, 0.45 * smoothstep(500.0, 2000.0, length(cameraPosition - p)) + 0.55 * smoothstep(5000.0, 30000.0, length(cameraPosition - p)));
  vec3 color = mix(uPlain, uPatch, clamp(smoothstep(0.35, 0.85, soft) * 0.6 + (1.0 - drift) * 0.4, 0.0, 1.0));
  color *= mix(0.8, 1.1, drift);
  float warp = texture(uNoise, planet / 2300.0).g - 0.5;
  float band = (altitude + warp * 26.0) / uStrataHeight;
  vec3 rock = texture(uStrata, vec2(band, 0.5)).rgb;
  color = mix(color, rock, walls);
  float hold = smoothstep(0.52, 0.8, level + (warp * 0.2));
  return mix(color, uFrostColor, climateAt(planet).r * hold * mix(1.0, 0.86, soft) * (1.0 - warmAt(p)));
}


/** Slow sway along a line, from 0 to 1. */
float swayAt(float along) {
  return texture(uNoise, vec3(along / 61.0, 0.13, 0.57)).r;
}

vec3 hash3(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}

/** Distance to the nearest line of an irregular net, as a share of its cells. */
float net(vec2 p) {
  vec2 home = floor(p);
  float first = 8.0;
  float second = 8.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 cell = home + vec2(x, y);
      vec2 to = cell + 0.15 + 0.7 * hash3(cell).xy - p;
      float d = length(to);
      if (d < first) { second = first; first = d; } else second = min(second, d);
    }
  return second - first;
}

/**
 * Open ground between 10 and 300 meters: too small for the mesh and too large for ripples.
 * Changes the normal and the shade, and returns how much of the second ground color shows.
 */
float grain(vec2 at, vec3 planet, float bare, inout vec3 n, inout float open, inout float tone) {
  // Beyond the site's own surroundings, none of this is wide enough to see.
  float near = bare * (1.0 - smoothstep(7000.0, 12000.0, length(at)));
  if (near <= 0.0) return 0.0;
  float foot = max(length(dFdx(at)), length(dFdy(at)));
  vec4 wide = texture(uNoise, planet / 910.0);
  vec4 middle = texture(uNoise, planet / 260.0);
  float soft = (wide.a - 0.5) * 0.9 + (middle.r - 0.5) * 0.7;
  tone += near * ((middle.a - 0.5) * 0.13 + (wide.g - 0.5) * 0.1);

  // Streaks lie along the wind, long and thin, and bend around hills.
  if (uGrain.x > 0.0) {
    vec2 bent = at + (wide.rg - 0.5) * 260.0;
    vec2 along = vec2(dot(bent, uWind), dot(bent, vec2(-uWind.y, uWind.x)));
    float long_ = texture(uNoise, vec3(along.x / 2600.0, along.y / 430.0, 0.37)).r;
    float thin = texture(uNoise, vec3(along.x / 1100.0, along.y / 120.0, 0.71)).g;
    float streak = smoothstep(0.35, 0.95, long_) * 0.6 + smoothstep(0.4, 1.0, thin * (0.6 + 0.5 * long_)) * 0.7;
    tone += near * uGrain.x * (streak - 0.42) * 0.24;
    soft += uGrain.x * (streak - 0.42) * 0.8;
  }
  if (uGrain.z > 0.0) {
    // Large nets split into smaller ones.
    vec2 bent = at + (middle.rg - 0.5) * 22.0;
    float big = net(bent / 84.0) * 84.0;
    float small = net(bent / 23.0 + 5.0) * 23.0;
    float seams = smoothstep(max(7.0, foot * 1.6), 0.0, big) * (1.0 - smoothstep(5.0, 16.0, foot))
      + 0.55 * smoothstep(max(2.2, foot * 1.6), 0.0, small) * (1.0 - smoothstep(1.2, 4.5, foot));
    seams *= near * uGrain.z * smoothstep(0.25, 0.7, wide.b);
    tone -= seams * 0.17;
    open *= 1.0 - 0.12 * seams;
  }
  return clamp(soft, -1.0, 1.0) * near;
}

/** How far feet and wheels have pressed the ground flat, from 0 to 1. */
float wornAt(vec3 p) {
  if (uWornArea.y <= 0.0 || max(abs(p.x), abs(p.z)) >= uWornArea.x) return 0.0;
  return texture(uWorn, p.xz / uWornArea.x * 0.5 + 0.5).r * uWornArea.y;
}

/** Fine relief near the eye, so that the ground has a scale. It fades before it can shimmer. */
void ripple(vec3 p, vec3 planet, float away, float worn, inout vec3 n, inout float open) {
  float close = (1.0 - smoothstep(20.0, 150.0, away)) * (1.0 - 0.75 * worn);
  if (close <= 0.0) return;
  // Wind lays loose ground into long ripples that bend, fork, and die out in patches.
  vec2 at = p.xz;
  vec4 wide = texture(uNoise, planet / 310.0);
  vec4 bend = texture(uNoise, planet / 95.0);
  float phase = dot(at, uWind) * 2.0 + (wide.r - 0.5) * 34.0 + (bend.a - 0.5) * 7.0;
  float patches = smoothstep(0.3, 0.75, wide.g) * uRipples;
  float fine = 1.0 - smoothstep(0.14, 0.6, fwidth(phase));
  float crest = sin(phase);
  vec3 slope = vec3(uWind.x, 0.0, uWind.y) * cos(phase + 0.35 * crest);
  n = normalize(n - slope * 0.13 * patches * fine * close + vec3(bend.r - 0.5, 0.0, bend.g - 0.5) * 0.12 * close);
  open *= 1.0 - 0.07 * close * fine * patches * (0.5 - 0.5 * crest);
}

/**
 * Ground that people dug out and tipped in a heap: darker than what the wind has covered, full of
 * clods, with a streak below the place where each load went over. The vector at is a place on the heap in
 * meters, with the ramp along z.
 */
vec3 dugSoil(vec3 p, vec3 planet, vec3 at, float altitude, float level, float away, inout vec3 n) {
  float steep = 1.0 - smoothstep(0.82, 0.97, level);
  // Loads differ, because they come from different depths. Each one runs down as a streak.
  float load = texture(uNoise, vec3(at.x / 71.0, at.y / 260.0, at.z / 71.0)).r;
  float rill = texture(uNoise, vec3(at.x / 26.0, at.y / 190.0, at.z / 26.0) + 0.37).g;
  // Older parts lie under dust or snow again, first where the heap is flat.
  float fresh = smoothstep(-34.0, 0.0, at.z + (load - 0.5) * 40.0);
  float settled = level * mix(mix(1.0, 0.86, steep), 0.5, fresh);
  vec3 color = groundColor(p, planet, altitude, settled, 0.0, load);
  // Some of it is crushed rock, which has no layers left.
  vec3 rock = (texture(uStrata, vec2(0.2, 0.5)).rgb + texture(uStrata, vec2(0.5)).rgb + texture(uStrata, vec2(0.8, 0.5)).rgb) / 3.0;
  color = mix(color, rock, 0.3 * (1.0 - climateAt(planet).r * smoothstep(0.52, 0.8, settled)));
  color *= mix(0.8, 1.0, smoothstep(0.3, 0.7, load)) * mix(1.0, mix(0.9, 1.06, smoothstep(0.35, 0.65, rill)), steep);
  // Stones and clods, as large as a fist or a head, fade before they can shimmer.
  float close = 1.0 - smoothstep(18.0, 90.0, away);
  if (close > 0.0) {
    // No flow in it, so three samples along different axes stand for one of finer grain.
    vec4 clods = texture(uNoise, p / 3.7);
    vec4 fine = texture(uNoise, p.zxy / 1.13);
    vec4 dust = texture(uNoise, p.yzx / 0.41);
    float near = 1.0 - smoothstep(6.0, 26.0, away);
    vec3 bumps = (clods.rgb - 0.5) * 0.05 * close + (fine.gbr - 0.5) * 0.12 * close + (dust.brg - 0.5) * 0.22 * near;
    // Light that only grazes the ground would cut it into dark and bright flecks, as on a uniform.
    bumps *= clamp(uStarDirection.y * 3.5, 0.2, 1.0);
    n = normalize(n + vec3(bumps.x, 0.0, bumps.z));
    float lump = clods.g * 0.3 + fine.r * 0.4 + dust.g * 0.3 - 0.5;
    color *= 1.0 + lump * 0.3 * close;
  }
  // Wheels keep the way up flat, in two tracks.
  float track = smoothstep(0.42, 0.2, abs(abs(at.x + (swayAt(at.z) - 0.5) * 1.6) - 0.95)) * (1.0 - steep) * smoothstep(-1.0, -9.0, at.z);
  color = mix(color, color * 0.78, track);
  return color;
}

/** The ground with all that lies on it: grain, cracks in ice, and paths. */
vec3 coveredGround(vec3 p, vec3 planet, float altitude, float level, float walls, float bare,
  float mixed, float dune, float worn, inout vec3 n, inout float open) {
  float tone = 1.0;
  float soft = grain(p.xz, planet, bare * (1.0 - 0.8 * worn), n, open, tone);
  vec3 color = groundColor(p, planet, altitude, level, walls, clamp(mixed + soft * 0.45, 0.0, 1.0)) * tone;
  color = mix(color * (1.0 - 0.1 * dune * (1.0 - uFrost) * (1.0 - uSeam.a)), uSeam.rgb, dune * uSeam.a * 0.62);
  // Trodden snow turns gray, and trodden dust shows the darker soil below.
  vec3 trodden = mix(uPlain * 0.66, mix(uFrostColor, uPlain, 0.3) * 0.62, uFrost * (1.0 - warmAt(p)));
  return mix(color, trodden, worn * 0.62);
}
`;

export const TERRAIN_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${AIR}
${LIGHT}
${GROUND}
${COVER}
${SETTLED}
${CRATERS}
uniform vec3 uSeaColor;
uniform vec3 uIceColor;
#ifdef SEA
${SURF}
${SWELL}
${WATER}
in float vLift;
#endif
uniform vec2 uBelts; // number, contrast
uniform float uLava; // how lively the volcanoes are, from 0 to 1
uniform int uVents;
uniform vec4 uVent[14]; // direction from the middle of the planet, and radius of the cone
uniform float uEmber; // its light
uniform vec4 uDeckShade; // middle of the settlement's shade on the deck, radius
in vec3 vPosition;
in vec3 vNormal;
in vec4 vGround;
in vec4 vCover;
in float vSea;
in float vHole; // meters that craters add to the ground, below 0 in them
layout(location = 0) out vec4 outColor;

/** Slope of small billows on a cloud deck. It fades where they get too small to see. */
vec3 billows(vec3 planet, float foot) {
  vec3 slope = vec3(0.0);
  float size = 3100.0;
  for (int i = 0; i < 3; i++) {
    float keep = (1.0 - smoothstep(0.02, 0.09, foot / size)) * (1.0 - 0.3 * float(i));
    if (keep <= 0.0) break;
    vec3 q = planet / size + float(i) * 0.37;
    const float E = 0.012;
    float here = texture(uNoise, q).b;
    slope += keep * vec3(texture(uNoise, q + vec3(E, 0.0, 0.0)).b - here,
      texture(uNoise, q + vec3(0.0, E, 0.0)).b - here, texture(uNoise, q + vec3(0.0, 0.0, E)).b - here) / E;
    size *= 0.36;
  }
  // From the planet's own axes back to the picture's.
  return vec3(dot(uTurn[0], slope), dot(uTurn[1], slope), dot(uTurn[2], slope));
}

const vec3 FRESH_ROCK = vec3(0.022, 0.02, 0.021);

/**
 * Molten rock of a volcano: a lake where the top has fallen in, and flows down the flanks. Returns
 * how much of the ground is fresh black rock, and how hot the part is that still glows.
 */
vec2 molten(vec3 planet, float away) {
  float foot = max(length(dFdx(planet)), length(dFdy(planet)));
  vec3 out_ = normalize(planet);
  float black = 0.0;
  float heat = 0.0;
  for (int i = 0; i < uVents; i++) {
    vec3 axis = uVent[i].xyz;
    float radius = uVent[i].w;
    vec3 to = (out_ - axis) * length(planet);
    float d = length(to);
    if (d > radius) continue;
    float r = d / radius;
    vec3 east = normalize(cross(axis, vec3(0.31, 0.9, 0.2)));
    float angle = atan(dot(to, cross(axis, east)), dot(to, east));
    vec4 middle = texture(uNoise, planet / (radius * 0.21));
    vec4 small = texture(uNoise, planet / (radius * 0.05));

    // The lake has a crust of plates. They drift apart, and the seams glow.
    float shore = r + (middle.r - 0.5) * 0.03;
    float lake = smoothstep(0.104, 0.098, shore);
    if (lake > 0.0) {
      vec2 at = vec2(dot(to, east), dot(to, cross(axis, east))) + (small.rg - 0.5) * radius * 0.012;
      float size = radius * 0.024;
      float seam = net(at / size) * size;
      float wideSeam = max(radius * 0.0016, foot * 0.7);
      float glowing = smoothstep(wideSeam * 1.6, wideSeam * 0.3, seam) * min(1.0, radius * 0.0022 / wideSeam);
      float rim = smoothstep(0.086, 0.1, shore);
      black = max(black, lake);
      heat = max(heat, lake * clamp(0.1 + 0.9 * glowing + 0.8 * rim * middle.g, 0.0, 1.0));
    }

    // Flows leave the edge, bend with the ground, and grow wide and cold on their way.
    for (int k = 0; k < 6; k++) {
      vec3 luck = hash3(vec2(float(i) * 7.0 + 3.0, float(k) * 13.0 + 1.0));
      if (luck.x > 0.35 + 0.5 * uLava) continue;
      // One path for each flow, so that it never breaks into crumbs. It swings wider as it slows.
      vec3 swing = hash3(vec2(float(i) * 5.0 + 11.0, float(k) * 9.0 + 2.0)) * 2.0 * PI;
      float down = smoothstep(0.08, 0.6, r);
      float bend = down * (0.17 * sin(r * 9.0 + swing.x) + 0.07 * sin(r * 23.0 + swing.y) + 0.03 * sin(r * 61.0 + swing.z));
      float turn = angle + bend + (small.a - 0.5) * 0.02 - (float(k) + 0.15 + 0.7 * luck.y) / 6.0 * 2.0 * PI;
      turn -= 2.0 * PI * floor(turn / (2.0 * PI) + 0.5);
      if (abs(turn) > 1.2) continue;
      // Where a path runs across the slope, the way to its middle is shorter than the arc.
      float across = r * down * (1.5 * cos(r * 9.0 + swing.x) + 1.6 * cos(r * 23.0 + swing.y) + 1.8 * cos(r * 61.0 + swing.z));
      float side = abs(sin(turn)) * d / sqrt(1.0 + across * across);
      float along = (r - 0.09) / (mix(0.3, 0.9, luck.z * luck.z) - 0.09);
      if (along < 0.0 || along > 1.1) continue;
      float reach = radius * mix(0.01, 0.034, along) * (0.8 + 0.5 * middle.b);
      float body = smoothstep(reach + foot, reach * 0.8, side) * smoothstep(1.06, 0.98, along + (side * side) / (reach * reach) * 0.05);
      black = max(black, body);
      // The middle still runs. Its skin breaks where the slope is steep, and at the front.
      float channel = max(reach * mix(0.5, 0.2, along), foot * 0.6);
      float run = smoothstep(channel, channel * 0.25, side) * min(1.0, reach * 0.5 / channel);
      float torn = smoothstep(0.3, 0.72, small.r * 0.6 + small.g * 0.4 + 0.3 * (1.0 - along));
      float front = smoothstep(0.86, 1.0, along) * smoothstep(0.55, 0.8, small.b);
      heat = max(heat, body * (run * torn * mix(1.0, 0.35, along) + 0.5 * front));
    }
  }
  // Nobody would have landed beside a flow.
  return vec2(black, heat) * smoothstep(900.0, 2600.0, length(vPosition));
}

/** Hot rock is orange, and what has begun to cool is red. */
vec3 ember(float heat) {
  return uEmber * heat * mix(vec3(1.0, 0.075, 0.008), vec3(1.0, 0.27, 0.04), clamp(heat, 0.0, 1.0));
}

void main() {
  vec3 fromCenter = vPosition - uCenter;
  float r = length(fromCenter);
  vec3 up = fromCenter / r;
  float altitude = r - uRadius;
  vec3 planet = onPlanet(vPosition);
  vec3 n = normalize(vNormal);
  vec3 toEye = cameraPosition - vPosition;
#ifdef SEA
  toEye.y -= vLift;
#endif
  float away = length(toEye);
  vec3 eye = toEye / away;
  // From orbit a wall is thinner than a pixel. Its light would break up into dashes.
  // Towers of cloud would look like a crust, so of a deck only the slow swells remain.
  n = normalize(mix(n, up, mix(0.5, 0.86, uCloudWorld) * smoothstep(9000.0, 34000.0, away)));
  // Level ground is seen at a low angle, so a pixel on it is far longer than it is wide.
  vec2 pixel = vec2(length(dFdx(planet)), length(dFdy(planet)));
  Craters craters = cratersAt(planet, turned(eye), turned(uStarDirection), turned(n), max(pixel.x, pixel.y), min(pixel.x, pixel.y));
  // Beside the town, a smooth map of the land hides the edges of the triangles.
  float near = uLayHalf > 0.0 ? smoothstep(0.95, 0.7, max(abs(vPosition.x), abs(vPosition.z)) / uLayHalf) : 0.0;
  near *= 1.0 - craters.touched;
  if (near > 0.0) {
    const vec2 E = vec2(4.0, 0.0);
    vec2 at = vPosition.xz;
    vec2 fall = vec2(layAt(at + E.xy, vPosition.y) - layAt(at - E.xy, vPosition.y),
      layAt(at + E.yx, vPosition.y) - layAt(at - E.yx, vPosition.y)) / (2.0 * E.x);
    n = normalize(mix(n, normalize(vec3(-fall.x, 1.0, -fall.y)), near));
  }
  float open = vGround.a * standingShade(vPosition);
  float level = dot(n, up);

  // Level ground is seen at a low angle, so a pixel is far longer than it is wide.
  float foot = sqrt(length(dFdx(vPosition)) * length(dFdy(vPosition)));
  Settled settled = settledAt(vPosition.xz, foot);
  float worn = mix(wornAt(vPosition), settled.packed, seen(3.0, foot) * settledShare(uSettledTown, vPosition.xz));
  // The triangles are too coarse to draw the water's edge beside a town.
#ifdef SEA
  vec4 coast = coastAt(vPosition.xz, vSea);
  float sea = coast.x;
  float edge = max(fwidth(sea), 0.02);
  // The same holds for the light on the last steps down to the water.
  n = normalize(mix(n, up, 0.85 * smoothstep(3.5, 0.0, sea) * smoothstep(2500.0, 900.0, away)));
  level = dot(n, up);
  // The border of the ice breaks up into floes.
  float floes = texture(uNoise, planet / 7400.0).b * 0.6 + texture(uNoise, planet / 1900.0).b * 0.4;
  float ice = smoothstep(0.42, 0.58, climateAt(planet).g * 1.3 - 0.15 + (floes - 0.5) * 0.5);
  Shore shore = shoreAt(vPosition.xz, vLift, coast, away, eye);
  sea = mix(shore.sea, sea, ice);
  float wet = smoothstep(edge, -edge, sea);
  if (wet >= 1.0 && ice <= 0.0 && sea < -4.0 * edge && shore.depth > 1.5) {
    // Open water has nothing in common with the ground, and most of the picture may be water.
    Light above = lightAt(vPosition, up, open, uPlain);
    outColor = vec4(waterAt(vPosition, up, eye, away, uPlain * 0.6, planet, above, shore), 1.0);
    return;
  }
#endif
  // Halfway down, hills are too gentle to read. Drawn steeper, as on a map, they give the land its shape.
  float region = smoothstep(700.0, 2400.0, away) * (1.0 - smoothstep(9000.0, 24000.0, away));
  if (uCloudWorld < 0.5) n = normalize(up + (n - up * dot(n, up)) / max(dot(n, up), 0.2) * (1.0 + 1.5 * region));
  n = normalize(n - vec3(settled.slope.x, 0.0, settled.slope.y));
  if (uCloudWorld < 0.5) ripple(vPosition, planet, away, worn, n, open);

  vec3 color;
  float walls = 0.0;
  Cover cover = Cover(1.0, 0.0, 0.0, 0.0);
  if (uCloudWorld > 0.5) {
    // Winds draw the clouds out into belts. Their borders wave and curl.
    float along = normalize(planet).y;
    float wave = (texture(uNoise, vec3(planet.x, planet.y * 2.2, planet.z) / 30000.0).r - 0.5) * 0.34
      + (texture(uNoise, vec3(planet.x, planet.y * 3.0, planet.z) / 9000.0).g - 0.5) * 0.08;
    float belt = 0.5 + 0.5 * sin((along + wave / uBelts.x * 2.4) * uBelts.x * PI * 2.0 + 0.8);
    float streak = clamp(vGround.g * 0.55 + texture(uNoise, vec3(planet.x, planet.y * 5.0, planet.z) / 26000.0).a * 0.45, 0.0, 1.0);
    // Under a high star the belts have to carry the picture alone, so their borders turn soft.
    float soft = smoothstep(5000.0, 22000.0, away) * smoothstep(0.3, 0.75, dot(up, uStarDirection));
    vec2 border = mix(vec2(0.15, 0.8), vec2(-0.1, 1.15), soft);
    color = mix(uPatch, uPlain, mix(1.0, smoothstep(border.x, border.y, belt * 0.65 + streak * 0.5), uBelts.y));
    float foot = max(length(dFdx(planet)), length(dFdy(planet)));
    vec3 slope = billows(planet, foot);
    slope -= up * dot(slope, up);
    // Warm air rises in some regions and leaves others calm and smooth.
    float lively = 0.22 + 0.78 * smoothstep(0.32, 1.05, texture(uNoise, planet / 17000.0).g * 0.7 + vGround.r * 0.5);
    // Seen whole, a planet shows its belts and storms. Towers would look like a crust on it.
    n = normalize(n - slope * mix(0.036, 0.012, smoothstep(8000.0, 30000.0, away)) * lively);
  } else {
    walls = max(smoothstep(0.9, 0.66, level), vGround.r * smoothstep(0.985, 0.86, level));
    float bare = 1.0 - walls;
#ifdef SEA
    bare *= smoothstep(0.0, 4.0, sea);
#endif
    Land land;
    // The wall of a young crater shows rock, and blocks lie around it.
    vec4 lies = vCover;
    lies.x = mix(lies.x, 0.42, clamp(craters.rocky, 0.0, 1.0));
    lies.y = max(lies.y, craters.coarse);
    lies.z = mix(lies.z, craters.fall, step(0.01, max(craters.coarse, craters.rocky)));
    vec3 even = n;
    cover = coverAt(vPosition, planet, up, lies, walls, altitude, foot, n, open, land);
    color = coveredGround(vPosition, planet, altitude, dot(n, up), 0.0, bare, vGround.b, vGround.g, worn, n, open);
    cover.packed = worn;
    settle(vPosition, settled, foot, even, n, open, cover, land, color);
    color = coverColor(cover, land, planet, altitude, color);
  }

#ifdef SEA
  wash(sea, shore, away, cover);
  float soaked = shore.film * (1.0 - wet) * (1.0 - ice);
  vec3 dry = color;
  color *= mix(1.0, 0.72, cover.damp * (1.0 - ice)) * mix(1.0, 0.7, soaked);
  if (ice > 0.0) {
    // Sea ice breaks into plates. Dark water shows where they part, wide in some places, closed in others.
    vec4 drifted = texture(uNoise, planet / 3300.0);
    vec2 bent = vPosition.xz + (drifted.rg - 0.5) * 900.0;
    float foot = max(length(dFdx(vPosition)), length(dFdy(vPosition)));
    float wide = mix(4.0, 60.0, smoothstep(0.45, 0.85, drifted.a));
    float leads = smoothstep(wide + foot, wide * 0.5, net(bent / 1500.0) * 1500.0) * smoothstep(0.3, 0.6, drifted.a)
      + 0.5 * smoothstep(9.0 + foot, 3.0, net(bent / 380.0 + 7.0) * 380.0) * smoothstep(0.42, 0.7, drifted.b);
    leads = min(leads, 1.0) * (1.0 - smoothstep(14.0, 60.0, foot)) * (1.0 - smoothstep(8000.0, 15000.0, length(vPosition.xz)));
    // From orbit these drifts would look like woven cloth.
    float snowed = 0.9 + (0.22 * texture(uNoise, planet / 1500.0).g - 0.1 * texture(uNoise, planet / 420.0).r - 0.06) * (1.0 - smoothstep(4000.0, 20000.0, away));
    color = mix(color, mix(uIceColor * snowed, uSeaColor * 1.6, leads * 0.75), wet);
  }
#endif

  // Thin cloud lies in the gaps between billows and in front of distant ones.
  float veil = 0.0;
  if (uCloudWorld > 0.5) {
    float steep = max(dot(eye, up), 0.03);
    veil = 1.0 - exp(-(0.42 + 1.2 * exp(-vGround.r * 4.0)) / (0.3 + steep));
    n = normalize(mix(n, up, veil * 0.85));
    vec3 aside = vPosition - uDeckShade.xyz;
    float edge = length(aside) / max(uDeckShade.w, 1.0);
    // Under a high star nothing casts a shadow, and only depth tells a hollow from a billow:
    // light that comes back out of it has met more cloud and taken on more of its color.
    float deep = 1.0 - smoothstep(0.08, 0.75, vGround.r + 0.5 * (texture(uNoise, planet / 5200.0).b - 0.5));
    float overhead = smoothstep(0.3, 0.75, dot(up, uStarDirection));
    // Seen whole, hollows would look like lichen. The belts stand out instead.
    float whole = smoothstep(5000.0, 22000.0, away);
    deep *= 1.0 - whole;
    color = max(mix(uPlain, color, 1.0 + 1.3 * overhead * whole), 0.0);
    color = pow(color, vec3(1.0 + 1.7 * deep * overhead)) * (1.0 - 0.3 * deep * overhead);
    color *= uDeckShade.w > 0.0 ? 1.0 - 0.5 * smoothstep(1.25, 0.55, edge) : 1.0;
  }

  vec2 fresh = uVents > 0 ? molten(planet, away) : vec2(0.0);
  color = mix(color, FRESH_ROCK, 0.93 * fresh.x);
  float dug = 1.0;
  if (uRays[0].w > 0.0) color = mix(color, min(color * 1.3 + 0.1, 0.72), 0.8 * raysAt(planet));
#ifdef SEA
  dug = 1.0 - wet;
#endif
  n = leaned(n, up, craters.slope * dug);
  filled = -up * vHole;
  Light light = lightAt(vPosition + up * settled.lift, n, open * mix(1.0, craters.open, dug), uPlain);
  if (settledShare(uSettledNear, vPosition.xz) > 0.0)
    light.star *= settledShade(vPosition.xz, settled.lift, dot(up, uStarDirection));
  holeLight(craters, dug, uPlain, altitude, dot(up, uStarDirection), color, light);
  vec3 result = reflected(color, light) + ember(fresh.y);

  if (uCloudWorld > 0.5) {
    // Cloud lets light in and scatters it on, so shaded sides glow and edges facing the star burn.
    float sine = dot(up, uStarDirection);
    vec3 arriving = uStarLight * starlightAt(altitude, sine);
    float wrap = max(0.0, (dot(n, uStarDirection) + 0.7) / 1.7);
    float thin = pow(1.0 - max(dot(n, eye), 0.0), 3.0);
    float forward = pow(max(dot(-eye, uStarDirection), 0.0), 6.0);
    result += color / PI * arriving * wrap * 0.5;
    result += arriving * color * thin * forward * 0.35;
  }
#ifdef SEA
  if (wet * ice > 0.0) {
    // Ice mirrors a little, most of all where the sight line is low.
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(up, eye), 0.0), 5.0);
    vec3 mirrored = reflect(-eye, up);
    float sine = dot(up, uStarDirection);
    float low = pow(1.0 - max(dot(mirrored, up), 0.0), 3.0);
    vec3 sky = uStarLight * skyAt(altitude, sine) / PI * (1.0 + 0.7 * low + 1.5 * pow(max(dot(mirrored, uStarDirection), 0.0), 4.0)) + uNight;
    float shine = pow(max(dot(normalize(eye + uStarDirection), up), 0.0), 60.0);
    result += wet * ice * 0.35 * fresnel * (sky + uStarLight * starlightAt(altitude, sine) * shine * 0.6);
  }
  if (soaked > 0.0) {
    // A film of water is left on the beach for a moment and shines.
    float film = 0.02 + 0.7 * pow(1.0 - max(dot(up, eye), 0.0), 5.0);
    result += soaked * film * light.sky / PI;
  }
  if (wet * (1.0 - ice) > 0.0) {
    Light above = lightAt(vPosition, up, open, uPlain);
    vec3 water = waterAt(vPosition, up, eye, away, mix(dry, uPlain, smoothstep(0.4, 1.5, shore.depth)) * 0.6, planet, above, shore);
    result = mix(result, water, wet * (1.0 - ice));
  }
#endif
  outColor = vec4(result, 1.0);
}
`;

/** Depth only, for shadow maps. */
export const TERRAIN_DEPTH_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uCenter;
uniform float uFilled;
${SETTLED_MAP}
in vec3 position;
in float hole;
void main() {
  // The widest map is too coarse for the rims of craters, whose shadows the ground works out alone.
  vec3 at = position - normalize(position - uCenter) * hole * uFilled;
  // This mesh is too coarse for drifts and hollows and would throw false shadows on them, so it
  // keeps below both. They throw their own, see \`settledShade\`.
  float share = settledShare(uSettledTown, at.xz);
  if (share > 0.0) {
    float lift = share * settledTile(uSettledTown, 0.0, at.xz).r;
    at.y += min(lift, 0.0) - 0.35 * smoothstep(0.0, 0.05, abs(lift));
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
}
`;
export const DEPTH_FRAGMENT = /* glsl */ `
precision highp float;
layout(location = 0) out vec4 outColor;
void main() { outColor = vec4(1.0); }
`;
