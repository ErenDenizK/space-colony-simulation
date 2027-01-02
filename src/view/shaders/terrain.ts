/** The ground: quiet open plains, layered rock walls, frost, and water. */

import { RAINED } from './rained.ts';
import { RAYS } from '../craters.ts';
import { LAND_AFAR } from './afar.ts';
import { AIR, CLOUDS, LAY, LIGHT } from './air.ts';
import { CUT } from './cut.ts';
import { ON_FLOOR } from './floor.ts';
import { COVER } from './cover.ts';
import { CRATERS } from './craters.ts';
import { ICE, ICE_LOOK } from './ice.ts';
import { MIDDLE_GROUND } from './middle.ts';
import { FIND_KEY } from './night-light.ts';
import { ROCK } from './rock.ts';
import { LEVELED, ON_SKETCH } from './pages.ts';
import { BEACH, BESIDE_SEA, STONES, SURF, SWELL, WATER } from './sea.ts';
import { CLIMATE_ROW, ROCK_ROW, TABLE_SIZE } from '../ground-table.ts';
import { BED, BED_LOOK } from './sea-bed.ts';
import { SETTLED, SETTLED_MAP, SETTLED_VERTEX } from './settled.ts';
import { STANDING } from './sea-standing.ts';
import { WASH } from './wash.ts';
import { ifAnswers } from '../wet-switch.ts';
import { GLINT, WET } from './wet.ts';
import { WORN, WORN_KEEPS } from './worn-land.ts';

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
in vec2 river;
${SETTLED_VERTEX}
#ifdef SEA
${LAY}
${SURF}
${ICE}
${SWELL}
out float vLift;
#endif
out vec3 vPosition; // on the still sea and the open plain
out vec3 vNormal;
// Beyond the edge of a triangle, these would be read far out of their range.
centroid out vec4 vGround;
centroid out vec4 vCover;
out float vSea;
centroid out float vHole;
centroid out vec2 vRiver;
out float vRaise; // how far the ground there has been lifted, in meters
uniform vec3 uBodies; // around which place blocks are bodies of their own, and within how many meters
// Dry land, shore, and open water share corners, but not programs. No gap may open between them.
invariant gl_Position;
void main() {
  vPosition = position;
  vNormal = normal;
  vGround = ground;
  vCover = cover;
  vSea = sea;
  vHole = hole;
  vRiver = river;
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
  bool isBlock = cover.w > 0.5;
#ifdef SEA
  // Snow drifts on ice as it does on land, and nothing lies on water.
  bool holds = sea > 0.0 || uIce.x > 0.0;
#else
  bool holds = sea > 0.0;
#endif
  vRaise = !holds ? 0.0 : isBlock ? settledLift(position.xz) : settledHeight(position.xz);
  at.y += vRaise;
  // Blocks lie on the finer mesh too, so they never sink with the coarse one.
  // Near the eye, a finer body takes the place of each block. See near-stones.ts.
  if (isBlock && distance(position.xz, uBodies.xy) < uBodies.z) at.y -= 40.0;
  if (!isBlock) at.y -= sunken(position.xz);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
}
`;

/** How high rain stands above a place, as all of it was told at first. */
const GATHERED = /* glsl */ `      // Rain that finds no way into the ground runs together, and stands level wherever the ground
      // around it is higher. So the depth of a puddle is its level less the height of the ground, and
      // clods, ruts, and prints draw its edge. All of these are meters.
      // The ground drinks the first of it, so there is none to stand yet.
      float stays = told * told / (told + 2.0);
      float full = 1.0 - exp(-stays / 2.5);
      vec2 wideX = vec2(max(1.1, wide), 0.0);
      vec4 round_ = floorAt(at, wideX, wideX.yx);
      rained = 0.085 * (round_.z - mix(0.62, 0.08, full)) - (here.x - round_.x) * 0.9;
      // It runs off a mound and into what lies lower than the ground a few steps around it.
      rained += 0.8 * clamp(hollow, -0.08, 0.03) - (lifted > 0.0 ? 0.9 : 0.5) * lifted;
      // Trodden soil is never quite level. The same dents that gather water on the map, see FLOOR_FRAGMENT.
      rained += 0.14 * (0.5 - textureLod(uNoise, cutAt(at / 13.0), 2.5).r) + 0.08 * (0.5 - textureLod(uNoise, cutAt(at / 5.3 + 2.0), 2.5).g);
      rained -= 0.5 * max(length(tilted) - 0.02, 0.0);
      // The first drops only wet the ground. Then the water rises in what is lowest.
      rained -= 0.14 * exp(-stays / 0.6);
`;
/**
 * The same where the ground holds the first of it as damp, see `waterAfter` in the core. What is more
 * stands, and the more there is, the farther its level climbs out of the hollows.
 */
const GATHERS = /* glsl */ `      float stands_ = max(told - SKIN, 0.0);
      float full = 1.0 - exp(-stands_ / 3.5);
      rained = basin - 0.085 * mix(0.62, -0.08, full) - 0.14 * exp(-stands_ / 0.6);
      // Down a slope it runs in threads a hand wide, which wind around clods.
      vec2 bends = vec2(texture(uNoise, cutAt(at / 1.9 + 7.0)).r, texture(uNoise, cutAt(at / 1.9 + 21.0)).g) - 0.5;
      float thread = smoothstep(0.05, 0.14, length(tilted)) * runnels(at * 11.0 + 9.0 * bends, -tilted);
      // They end with the rain, or they would lie on the slope like worms.
      rained = max(rained, 0.024 * thread * mix(0.3, 1.0, falls) - 0.012 - 0.03 * exp(-stands_ / 1.5));
`;
/** How much of the ground is dark with rain, as it was told at first. */
const DRIED = /* glsl */ `    // Later, the highest places turn pale first, long before the puddles are gone.
    float high = 14.0 * (here.x - around) * covered + 1.6 * (textureLod(uNoise, cutAt(at / 7.3 + 3.0), 1.5).g - 0.5) + 0.8 * (texture(uNoise, cutAt(at / 1.1 + 8.0)).r - 0.5);
    float left = smoothstep(-0.7, 0.7, 0.55 * (told - 2.8) - 2.0 * high);
    soak = mix(left, each, falls) * (1.0 - cover);
`;
/**
 * Ground that dries. Wind and light take the water first from what rises out of the ground, and last
 * from where it has gathered, from ruts and prints, and from the foot of a wall. The air dries the grains
 * from above, and the border where they turn pale is as sharp as they are, so dry flakes grow and join.
 */
const DRIES = /* glsl */ `    vec2 broad_ = vec2(max(1.1, wide), 0.0);
    round_ = floorAt(at, broad_, broad_.yx);
    // The depth of a puddle is its level less the height of the ground, and clods, ruts, and prints draw
    // its edge. All of these are meters. It runs off a mound, and into what lies lower than the ground a
    // few steps around it. Trodden soil is never quite level either.
    basin = 0.085 * round_.z - (here.x - round_.x) * 0.9;
    basin += 0.8 * clamp(hollow, -0.08, 0.03) - (lifted > 0.0 ? 0.9 : 0.5) * lifted;
    basin += 0.14 * (0.5 - textureLod(uNoise, cutAt(at / 13.0), 2.5).r) + 0.08 * (0.5 - textureLod(uNoise, cutAt(at / 5.3 + 2.0), 2.5).g);
    basin -= 0.5 * max(length(tilted) - 0.02, 0.0);
    if (falls < 1.0) {
      // Its ragged edge is noise, and where it runs is the shape of the ground.
      float flakes = 1.1 * (texture(uNoise, cutAt(at / 4.1 + 8.0)).r - 0.5) + 0.7 * (texture(uNoise, cutAt(at / 1.1 + 8.0)).r - 0.5) + 0.6 * (texture(uNoise, cutAt(at / 0.37 + 3.0)).g - 0.5);
      flakes += 0.45 * (texture(uNoise, cutAt(at / 0.09 + 6.0)).b - 0.5) * (1.0 - smoothstep(0.01, 0.06, skin.foot));
      float early = 0.5 + flakes - 11.0 * clamp(basin, -0.06, 0.06) + 13.0 * clamp(here.x - around, -0.04, 0.04) * covered;
      early += 0.2 * worn - 0.5 * (1.0 - smoothstep(0.45, 0.95, unpressed));
      // While the last puddles stand, what rises above them has long begun to dry.
      float front = 1.6 * (1.0 - exp(-told / 1.6)) + 0.06 * told - 0.45;
      float crisp = mix(0.07, 0.35, smoothstep(0.02, 0.3, skin.foot));
      float damp_ = smoothstep(-crisp, crisp, front - early) * smoothstep(0.0, 0.15, told) * mix(0.62, 1.0, smoothstep(0.0, 0.5, front - early));
      // Rain has washed the finest grains up, and they dry to a thin, pale crust.
      color *= 1.0 + 0.16 * (1.0 - falls) * (1.0 - damp_) * smoothstep(0.0, 0.5, told) * (1.0 - cover);
      // Below it the soil is still damp, and a little of that shows.
      each = mix(max(damp_, 0.15 * smoothstep(0.0, SKIN, told)), each, falls);
    }
    soak = each * (1.0 - cover);
`;

/** Colors of open ground and rock. Objects banked with soil use the same function. */
export const GROUND = /* glsl */ `
${CUT}
${SETTLED_MAP}
uniform vec3 cameraPosition;
uniform vec3 uPlain;
uniform vec3 uPatch;
uniform vec3 uFrostColor;
uniform float uFrost; // at the settlement
uniform sampler2D uStrata; // layers of rock below, and snow and sea ice along the planet's axis above, see \`groundTable\`
uniform float uStrataHeight;
uniform vec3 uGrain; // streaks, dust that no weather moves, nets
uniform vec4 uSeam; // color of cracks between plates of ice, amount
uniform float uDuneShade; // how much darker the sand of long dunes is than the plain, from 0 to 1
uniform vec4 uRays[${RAYS}]; // young craters: where, along the planet's axes, and their radius
#ifdef PAGE
${ON_SKETCH}
#else
${ON_FLOOR}
float floorShare(vec2 at) {
  if (uFloorTiles[2].z <= 0.0) return 0.0;
  return uFloorLeft
    * (1.0 - smoothstep(0.78, 0.97, max(abs(at.x - uFloorTiles[2].x), abs(at.y - uFloorTiles[2].y)) / uFloorTiles[2].z));
}
vec2 skinPlace(vec3 p) { return p.xz; }
float farFrom(vec3 p) { return length(cameraPosition - p); }
#endif
${MIDDLE_GROUND}

vec3 onPlanet(vec3 p) {
  return turned(p - uCenter);
}

/** A layer of rock: its color, and how well it holds. */
vec4 rockAt(float height) { return texture(uStrata, vec2(height, ${ROCK_ROW})); }
/** Snow and sea ice at a place. Weather and hills make their borders ragged. */
vec2 climateAt(vec3 planet) {
  float along = normalize(planet).y;
  float ragged = (texture(uNoise, planet / 21000.0).r - 0.5) * 0.16 + (texture(uNoise, planet / 5200.0).g - 0.5) * 0.05;
  float at = clamp((along + ragged) * 0.5 + 0.5, ${0.5 / TABLE_SIZE}, ${1 - 0.5 / TABLE_SIZE});
  return textureLod(uStrata, vec2(at, ${CLIMATE_ROW}), 0.0).rg;
}

/** How far whatever is warm has cleared the ground of frost, from 0 to 1. */
float warmAt(vec3 p) {
  if (uFrost <= 0.0) return 0.0;
  float warm = settledAt(p.xz).damp;
  if (warm <= 0.0) return 0.0;
  // Its edge follows small hollows and stones.
  float uneven = texture(uNoise, cutAt(p.xz / 31.0)).r * 0.6 + texture(uNoise, cutAt(p.xz / 9.0 + 5.0)).g * 0.4;
  return smoothstep(0.36, 0.64, warm + (uneven - 0.5) * 0.36);
}

/** Color of the ground. \`walls\` is 1 on bare rock and 0 on open ground. */
vec3 groundColor(vec3 p, vec3 planet, float altitude, float level, float walls, float soft) {
  // Dust drifts over old ground in wide sheets. Halfway down, this is what the eye reads.
  vec4 wide = texture(uNoise, planet / 8800.0);
  vec4 near = texture(uNoise, planet / vec3(2900.0, 2100.0, 2900.0));
  float drift = smoothstep(0.26, 0.74, wide.g * 0.55 + near.r * 0.45);
  // From orbit, all these sheets together would look like camouflage.
  float far = farFrom(p);
  drift = mix(drift, 0.6, 0.45 * smoothstep(500.0, 2000.0, far) + 0.55 * smoothstep(5000.0, 30000.0, far));
  vec3 color = mix(uPlain, uPatch, clamp(smoothstep(0.35, 0.85, soft) * 0.6 + (1.0 - drift) * 0.4, 0.0, 1.0));
  color *= mix(0.8, 1.1, drift);
  if (uRays[0].w > 0.0) {
    // Old ground without weather is never of one tone.
    float old = texture(uNoise, planet / 24000.0).r * 0.6 + near.g * 0.4;
    color *= 0.82 + 0.36 * old;
  }
  float warp = texture(uNoise, planet / 2300.0).g - 0.5;
  float band = (altitude + warp * 26.0) / uStrataHeight;
  vec3 rock = rockAt(band).rgb;
  color = mix(color, rock, walls);
  float hold = smoothstep(0.52, 0.8, level + (warp * 0.2));
  // Around the town, more is known about the snow than its share in the climate.
  float frost = climateAt(planet).r;
  frost = mix(max(frost, smoothstep(0.35, 0.95, uFeel.w)), frost, smoothstep(600.0, 4200.0, length(p.xz)));
  return mix(color, uFrostColor, frost * hold * mix(1.0, 0.9, soft) * (1.0 - warmAt(p)));
}

/** The layer of rock at a place, wherever it comes to light. */
vec3 layerAt(vec3 p) {
  float bend = (texture(uNoise, onPlanet(p) / 2300.0).g - 0.5) * 26.0;
  return rockAt((length(p - uCenter) - uRadius + bend) / uStrataHeight).rgb;
}

/** How much of a color of the ground is snow. */
float snowAt(vec3 color) {
  vec3 way = uFrostColor - uPlain;
  return clamp(dot(color - uPlain, way) / max(dot(way, way), 1e-4) * 1.15, 0.0, 1.0);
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

/** Twice the distance to the nearest line of an irregular net, as a share of its cells. */
float net(vec2 p) {
  vec2 home = floor(p);
  vec2 toFirst = vec2(8.0);
  vec2 toSecond = vec2(8.0);
  float first = 64.0;
  float second = 64.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 cell = home + vec2(x, y);
      vec2 to = cell + 0.15 + 0.7 * hash3(cell).xy - p;
      float d = dot(to, to);
      if (d < first) {
        second = first;
        toSecond = toFirst;
        first = d;
        toFirst = to;
      } else if (d < second) {
        second = d;
        toSecond = to;
      }
    }
  return (second - first) / max(length(toSecond - toFirst), 1e-4);
}

float windPasses = 1.0; // less in craters and on their walls, where no streak goes on

/**
 * Open ground between 10 and 300 meters: too small for the mesh and too large for ripples.
 * Changes the normal and the shade, and returns how much of the second ground color shows.
 */
float grain(vec2 at, vec3 planet, float bare, inout vec3 n, inout float open, inout float tone) {
  // Beyond the site's own surroundings, none of this is wide enough to see.
  float near = bare * (1.0 - smoothstep(7000.0, 12000.0, length(at)));
  if (near <= 0.0) return 0.0;
  float foot = max(length(dFdx(at)), length(dFdy(at)));
  vec4 wide = texture(uNoise, cutThrough(planet / 910.0));
  vec4 middle = texture(uNoise, cutThrough(planet / 260.0));
  float soft = (wide.a - 0.5) * 0.9 + (middle.r - 0.5) * 0.7;
  tone += near * ((middle.a - 0.5) * 0.17 + (wide.g - 0.5) * 0.12);

  // Streaks lie along the wind, on level ground alone. What stands or gapes there breaks them off.
  if (uGrain.x > 0.0) {
    // A bend that turns faster than a streak is wide would fold it, like the lines in marbled paper.
    vec2 bent = at + 80.0 * vec2(sin(at.y / 640.0 + 1.3 * sin(at.x / 970.0)), sin(at.x / 710.0 + 1.7 * sin(at.y / 1130.0))) + 12.0 * (wide.rg - 0.5);
    vec2 along = vec2(dot(bent, uWind), dot(bent, vec2(-uWind.y, uWind.x)));
    float long_ = texture(uNoise, cutAt(along / vec2(2600.0, 760.0))).r;
    float thin = texture(uNoise, cutAt(along / vec2(780.0, 240.0) + 5.0)).g;
    // They gather where one gust after the other has passed, and are missing beside it.
    float gust = smoothstep(0.5, 0.85, long_ + 0.5 * (middle.b - 0.5));
    float streak = smoothstep(0.3, 0.95, long_) * 0.6 + smoothstep(0.35, 0.8, thin) * mix(0.04, 0.45, gust);
    streak = mix(0.42, streak, windPasses);
    tone += near * uGrain.x * (streak - 0.42) * 0.14;
    soft += uGrain.x * (streak - 0.42) * 0.5;
    // Where sand has gathered, it lies in ridges across the wind, some 30 meters from one to the next.
    float gathered = smoothstep(0.55, 0.75, 0.6 * wide.b + 0.4 * middle.g) * windPasses * (1.0 - smoothstep(4.0, 11.0, foot)) * smoothstep(0.05, 0.4, foot);
    if (gathered > 0.0) {
      float wave = along.x / 31.0 + 0.5 * middle.r + 1.5 * wide.r + 0.3 * sin(along.y / 43.0 + 1.6 * sin(along.x / 59.0));
      float top = 0.5 + 0.5 * cos(2.0 * PI * wave);
      float rises = -sin(2.0 * PI * wave) * top * 0.2 * gathered * near * uGrain.x;
      n = normalize(n - vec3(uWind.x, 0.0, uWind.y) * rises);
      tone += near * uGrain.x * gathered * (top * top - 0.375) * 0.07;
    }
  }
  if (uGrain.z > 0.0) {
    // Large nets split into smaller ones. What is narrower than a pixel is drawn wider and paler, or
    // cracks far away would lie on the ground as dark bands.
    vec2 bent = at + (middle.rg - 0.5) * 22.0;
    float big = net(bent / 84.0) * 84.0;
    float small = net(bent / 23.0 + 5.0) * 23.0;
    float wideBig = max(3.0, fwidth(big) * 1.6);
    float wideSmall = max(1.1, fwidth(small) * 1.6);
    float seams = smoothstep(wideBig, 0.0, big) * 3.0 / wideBig * (1.0 - smoothstep(5.0, 16.0, foot))
      + 0.55 * smoothstep(wideSmall, 0.0, small) * 1.1 / wideSmall * (1.0 - smoothstep(1.2, 4.5, foot));
    seams *= near * uGrain.z * smoothstep(0.25, 0.7, wide.b);
    tone -= seams * 0.17;
    open *= 1.0 - 0.12 * seams;
  }
  return clamp(soft, -1.0, 1.0) * near;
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
  vec3 rock = (rockAt(0.2).rgb + rockAt(0.5).rgb + rockAt(0.8).rgb) / 3.0;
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
  color *= 1.0 - uDuneShade * dune;
  return mix(color * (1.0 - 0.1 * dune * (1.0 - uFrost) * (1.0 - uSeam.a)), uSeam.rgb, dune * uSeam.a * 0.62);
}

#ifndef PAGE
/**
 * The height alone, for a place beside the pixel. It takes one plain read where floorAt takes
 * up to eight, because nobody sees through a shadow how sharp the map is that throws it.
 */
float floorHeight(vec2 at, float foot) {
  float sum = 0.0;
  float open = 1.0;
  float size = float(textureSize(uFloor, 0).x);
  for (int i = 0; i < 3; i++) {
    float half_ = uFloorTiles[i].z;
    if (half_ <= 0.0) continue;
    vec2 q = (at - uFloorTiles[i].xy) / half_;
    float inside = uFloorLeft * (1.0 - smoothstep(0.78, 0.97, max(abs(q.x), abs(q.y))));
    if (inside <= 0.0) continue;
    sum += textureLod(uFloor, vec3(q * 0.5 + 0.5, float(i)), log2(foot * size / (2.0 * half_))).x * inside * open;
    open *= 1.0 - inside;
    if (open < 0.02) break;
  }
  return sum;
}

/** Share of light that passes over the ridges and stones toward a light in direction \`to\`. */
float shadedFrom(vec2 at, float height, vec3 to, float reach, float foot) {
  float flat_ = length(to.xz);
  if (flat_ < 1e-3 || to.y <= 0.0) return 1.0;
  vec2 way = to.xz / flat_;
  float climb = to.y / flat_;
  float lit = 1.0;
  float texel = floorTexel(at);
  // Between two texels the map is flat, and must not shade itself. Neither must a pixel that holds many.
  float spare = max(texel * 0.12, foot * 0.1);
  // More steps than the map has texels on the way would read the same ones again.
  float steps = clamp(ceil(1.6 * reach / max(texel, foot)), 2.0, 9.0);
  for (float i = 0.7; i < steps; i++) {
    float along = reach * pow(i / steps, 1.8);
    float over = floorHeight(at + way * along, foot) - height - along * climb - spare;
    // The light has a size, so shade softens on its way.
    lit = min(lit, 1.0 - smoothstep(-0.15, 0.85, over / (0.0035 + 0.12 * foot + along * 0.06)));
    if (lit <= 0.0) break;
  }
  return lit;
}
#endif

/**
 * Whether the lamp behind the window can shine on a place at all. By day nobody could see it, and
 * outside of its window there is only the soft light of all lamps together.
 */
bool isBeforeLamp(vec3 p) {
  if (uStarDirection.y > 0.12 && uStarLight.g > 0.0) return false;
  vec4 at = uLampMatrix * vec4(p, 1.0);
  return at.w > 0.0 && min(at.x, at.y) > -0.1 * at.w && max(at.x, at.y) < 1.1 * at.w;
}

${GLINT}
${WET}
/** What the skin of the ground does to light at one place. */
struct Skin {
  float film; // water on top
  float snow;
  float powder; // dry flour that throws light back where it came from
  float crust; // ice that shines a little
  float lit; // share of the star's light that no ridge or stone holds back
  float lamp; // the same for the lamp behind the window
  float day; // whether the slope as a whole faces the star
  float foot; // width of a pixel on the ground, in meters
  float relief; // what the map of the floor adds to the height, in meters
  float dark; // by how much damp soil and the banks of puddles have darkened it already
  float stone; // share of this place that is stone
};

/** Single grains show where they are coarse, and only close by. */
float grainsAt(vec2 at, float foot, float snow) {
  float close = 1.0 - smoothstep(0.004, 0.03, foot);
  if (close <= 0.0) return 1.0;
  vec4 grains = texture(uNoise, cutAt(at / 0.31));
  vec4 finer = texture(uNoise, cutAt(at / 0.093 + 5.0));
  float coarse = smoothstep(5e-5, 4e-4, uWindFeel.z) * (1.0 - snow);
  return 1.0 + close * mix(0.1, 0.42, coarse) * ((grains.a - 0.5) * 0.5 + (finer.r - 0.5) * 0.7) * (1.0 - 0.8 * snow);
}

/**
 * Presses the relief of the floor into a place: its slopes, its hollows, what lies in them, and
 * what boots have brought up. The vector land is the normal of the ground without all of that. The
 * number heaped is 1 on soil that people have piled up: there is no rock below it, and no crater in it.
 */
Skin skinOf(vec3 p, vec3 up, vec3 land, float cover, float worn, float firm, float heaped, inout vec3 color, inout vec3 n, inout float open) {
  Skin skin;
  vec2 at = skinPlace(p);
  vec2 tilted = n.xz / max(dot(n, up), 0.05); // slope of the ground without its relief
  vec2 dx = dFdx(at);
  vec2 dy = dFdy(at);
  skin.day = smoothstep(-0.02, 0.14, dot(n, key.to));
  skin.foot = sqrt(max(min(dot(dx, dx), dot(dy, dy)), 1e-8));
  float wide = sqrt(max(dot(dx, dx), dot(dy, dy)));
  float flat_ = smoothstep(0.75, 0.93, dot(n, up));
  vec4 here = floorAt(at, dx, dy);
  // Narrower than a pixel, the lit edge of a plate would break up into dots.
  float e = max(floorTexel(at) * mix(0.75, 1.5, uSand.a), max(skin.foot * 0.8, wide * 0.55 * uSand.a));
  // Three places around this one tell the slope as well as four.
  const vec2 LEFT = vec2(-0.8660254, -0.5);
  const vec2 RIGHT = vec2(0.8660254, -0.5);
  vec2 slope = (LEFT * floorAt(at + LEFT * e, dx, dy).x + RIGHT * floorAt(at + RIGHT * e, dx, dy).x
    + vec2(0.0, 1.0) * floorAt(at + vec2(0.0, e), dx, dy).x) / (1.5 * e);
  float covered = floorShare(at) * flat_;
  skin.relief = here.x * covered;
  float beyond;
  vec4 shades = mapAt(at, dx, dy, 3.0, beyond);
  if (beyond > 0.02) shades += meanShades(at) * beyond;
  shades.xyz = mix(shades.xyz, evenShades(), 0.9 * smoothstep(0.4, 2.4, skin.foot));
  // The map knows only the plain, and its cracks and ledges would go up a heap. A heap has its own grain.
  slope *= 1.0 - heaped;
  shades.xw *= 1.0 - heaped;
  // Hollows see less of the sky than the ground around them.
  float unpressed = open;
  float around = floorAt(at, vec2(0.3, 0.0), vec2(0.0, 0.3)).x;
  open *= mix(1.0, clamp(1.0 + (here.x - around) * mix(9.0, 4.5, cover), 0.45, 1.08), covered * (1.0 - heaped));
#ifdef PAGE
  n = normalize(n - unleveled(vec3(slope.x, 0.0, slope.y), up) * covered);
#else
  n = normalize(n - vec3(slope.x, 0.0, slope.y) * covered);
#endif

  float pressed = mix(worn, here.y, covered);
  float lying = here.z * covered;
  float stone = max(here.w, 0.0) * covered * (1.0 - heaped);
  skin.stone = stone;
  // Below its widest part a stone lets no light in, so the ground is dark where the two meet.
  float shaded = max(-here.w, 0.0) * covered * (1.0 - heaped);
  open *= 1.0 - 0.75 * shaded;
  color *= 1.0 - 0.45 * shaded;
  float wet = uFeel.z;
  float deep = smoothstep(0.03, 0.15, uSnowFeel.y);
  skin.snow = cover * (1.0 - stone);
#ifndef PAGE
  color *= grainsAt(at, skin.foot, skin.snow);
#endif
  if (stone > 0.0) {
    vec3 rock = rockAt(texture(uNoise, cutAt(at / 5.3 + 3.0)).r).rgb * 0.85;
    color = mix(color, rock * mix(1.0, 0.62, wet), stone);
  }
  // Below dry ground lies darker ground. Thin crust breaks through to the soil, deep snow only packs.
  // Packed snow is grayer than the powder around it, because its grains have grown together.
  vec3 below = mix(uPlain * mix(0.62, 0.55, uSnowFeel.z * (1.0 - wet) * (1.0 - uWindFeel.w)), mix(uPlain * 0.5, color * vec3(0.66, 0.72, 0.79), deep), cover);
  // Where most go, grains are pressed into each other until the ground is smooth and pale again. What
  // feet and wheels have loosened there lies dark and rough along the sides, and ends in prints.
  float soak = 0.0;
${ifAnswers(`  float basin = 0.0; // meters by which this place lies lower than what water runs off from
  vec4 round_ = vec4(0.0); // the floor a step around
`)}  if (told > 0.0) {
    // The first drops leave dark spots, more and more of them, until they join.
    float wets = 1.0 - exp(-told / 0.5);
    float spots = texture(uNoise, cutAt(at / 0.19 + 5.0)).g * 0.65 + texture(uNoise, cutAt(at / 0.47 + 1.0)).r * 0.35;
    float each = smoothstep(0.7, 0.62, spots + 0.42 * wets);
    each = mix(1.0 - each, wets, max(smoothstep(0.004, 0.02, skin.foot), smoothstep(0.75, 1.0, wets)));
${ifAnswers(DRIES, DRIED)}  }
  // Once all of it is wet, freshly trodden soil is hardly darker than the rest.
  float smooth_ = max(firm * mix(0.45, 0.2, cover), 0.55 * soak);
  // A pixel that holds many prints holds the light ground between them as well.
  float shown = (1.0 - stone) * (1.0 - 0.35 * smoothstep(0.03, 0.16, skin.foot)) * (1.0 - smooth_);
  color = mix(color, below, pressed * mix(0.85, 0.95, cover) * shown);
  color *= 1.0 - 0.24 * smoothstep(0.3, 0.95, mix(worn, pressed, 0.55)) * shown;
  // Where dust has settled on everything, whoever goes by stirs up the dark sand below it. From above, the
  // tracks of a rover on Mars are the darkest thing on the plain, whether or not anybody sees a print.
  color *= 1.0 - 0.5 * uSand.a * smoothstep(0.08, 0.6, worn) * (1.0 - cover) * (1.0 - stone);
  skin.snow *= 1.0 - pressed * (1.0 - deep) * 0.7;
  // Damp soil is dark, and darkest where water stands.
  float darkened = mix(1.0, 0.52, wet * (1.0 - cover) * (1.0 - 0.7 * smoothstep(900.0, 6000.0, length(at))));
  color *= darkened;
  float soaked = 0.0;
  float pool = 0.0;
  float stands = 1.0;
  if (wet > 0.0) {
    // Water stands only where it cannot run off: on level ground, and a little longer in a rut or a
    // print. On a slope it leaves dark streaks.
    float level = max(dot(land, up), 0.05);
    vec2 rises = -land.xz / level;
    float steep = length(rises);
    float holds = mix(0.035, 0.1, here.y * covered);
    stands = 1.0 - smoothstep(holds, 2.2 * holds, steep);
    // Read as wide as a pixel is long, which is many times its width where one looks along the ground.
    // Otherwise the small lumps at the edge of a puddle would become a row of steps.
    pool = floorAt(at, vec2(wide, 0.0), vec2(0.0, wide)).z * covered * stands;
    // The ground draws water up around it, over half a meter and more.
    float drawn = max(wide, 0.6);
    soaked = max(pool, floorAt(at, vec2(drawn, 0.0), vec2(0.0, drawn)).z * covered * stands);
    if (stands < 1.0) soaked += (1.0 - stands) * 0.5 * covered * runnels(at, rises) * smoothstep(0.0, 0.4, wet);
  }
  // Around each puddle the ground is wet and dark. A pixel that holds both water and bank shows a
  // share of each.
  // From far off, that ground and the water in it are one soft stain.
  float far = smoothstep(0.12, 0.5, skin.foot);
  float bank = 1.0 - mix(0.55, 0.36, far) * smoothstep(0.08, 0.62, soaked);
  color *= bank;
  float mixed = clamp(0.5 * fwidth(pool), 0.0, 0.4);
  skin.film = smoothstep(0.6 - mixed, 0.76 + mixed, pool) * mix(1.0, 0.75, smoothstep(0.02, 0.12, skin.foot));
  skin.dark = darkened * bank;
#ifdef WETTED
  if (ruled > 0.0) {
    // The height changes within a pixel, and only the share of it that lies below the water shines.
    float within = clamp(0.5 * (abs(dot(slope, dx)) + abs(dot(slope, dy))), 0.0015, 0.03);
    // Water that stands here on any day. Farther from it than it reaches, the ground knows nothing of it.
    float stood = 0.085 * (pool - 0.66) - 0.3 * smoothstep(0.3, 0.0, soaked);
    float lies = covered * (1.0 - heaped);
    float rained = -1.0; // how high rain water stands above the ground, in meters
    float soft = within;
    if (told > 0.0) {
${ifAnswers(GATHERS, GATHERED)}      soft += 0.012 * smoothstep(0.05, 0.5, wide);
      // Clods break the skin of water between the puddles, so only their banks shine.
      // The same clods keep a skin of water in all that is lower than they are, and it runs off a slope
      // in streaks. Once the rain has stopped, that skin goes first.
      float lower = 12.0 * (round_.x - here.x) + 1.1 * (texture(uNoise, cutAt(at / 2.3 + 4.0)).g - 0.5) + 1.6 * (texture(uNoise, cutAt(at / 0.41 + 9.0)).b - 0.5);
      float runs = smoothstep(0.03, 0.12, length(tilted)) * runnels(at * 4.0, -tilted);
      float speckled = texture(uNoise, cutAt(at / 0.13 + 2.0)).r;
      coats = soak * mix(1.0 - exp(-told / 3.0), 1.0, falls) * lies * min(0.06 + 0.7 * smoothstep(-0.25, 0.55, lower) + 0.6 * runs, 0.75) * mix(0.75, smoothstep(0.15, 0.6, speckled), 1.0 - smoothstep(0.004, 0.03, skin.foot));
${ifAnswers('      // The ground between the puddles turns dull at once, so that one sees where each of them ends.\n      coats *= mix(0.4, 1.0, falls);\n')}      // On a mound, water finds nothing to stand in. All that is left is a dark, even sheen.
      coats *= 1.0 - 0.85 * max(smoothstep(0.05, 0.16, length(tilted)), smoothstep(0.02, 0.09, lifted));
      float close = lies * soak * (1.0 - cover) * (1.0 - stone) * (1.0 - smoothstep(0.003, 0.018, skin.foot));
      if (close > 0.0) {
        // Drops beat small pits into bare soil, and wash the fines away from its pebbles.
        const float STEP = 0.006;
        float pit = texture(uNoise, cutAt(at / 0.21)).a;
        vec2 beaten = vec2(texture(uNoise, cutAt((at + vec2(STEP, 0.0)) / 0.21)).a, texture(uNoise, cutAt((at + vec2(0.0, STEP)) / 0.21)).a) - pit;
        n = normalize(n - 0.011 * close / STEP * vec3(beaten.x, 0.0, beaten.y));
        float bare = smoothstep(0.7, 0.8, texture(uNoise, cutAt(at / 0.11 + 6.0)).g);
        color *= 1.0 + close * (0.45 * bare + 0.6 * (pit - 0.5));
        coats *= 1.0 - 0.6 * close * bare;
      }
    }
    // What has stood there before the rain does not go away in it.
    // From far off, a pixel holds water, bank, and damp ground. With the hard border that one sees from
    // nearby, a puddle would be a dark hole cut out of the land.
    wetness = wetAt(max(rained, stood), soft + 0.02 * far, 0.02 * far, 0.03 + 0.05 * far, 0.0, 0.45, soak);
    // The height knows of the stones already, so those that lie below the water stay below it.
    wetness.under = max(smoothstep(-soft - 0.02 * far, soft + 0.02 * far, rained) * lies * (1.0 - cover), skin.film);
    wetness.gloss *= lies * (1.0 - cover) * (1.0 - stone);
    // Snow soaks the rain up, and does not turn to mud.
    wetness.moist *= 1.0 - cover;
    wetness.full *= 1.0 - cover;
    skin.film = wetness.under;
#ifdef BARED
    if (tide.share > 0.0) {
      // Rain on the bed runs down into the same pools, and fills the troughs of the ripples. High sand lets it through.
      coats = 0.5 * soak * falls;
      float level = tide.level + 0.0025 * ${ifAnswers('max(told - SKIN, 0.0)', 'told')} * exp(min(tide.level, 0.0) / 0.1);
      // Sand is uneven by a centimeter or two, which frays the edge of water on so gentle a slope.
      level += 0.014 * (0.5 - texture(uNoise, cutAt(at / 3.1 + 1.0)).b) + 0.006 * (0.5 - texture(uNoise, cutAt(at / 0.8 + 3.0)).r);
      wetness = blended(wetness, wetAt(level - skin.relief, within + tide.hidden, tide.hidden, tide.climbs, tide.mud, 1.0, soak), tide.share);
      skin.film *= 1.0 - tide.share;
    }
#endif
  }
#endif
  // Below water, little light and shadow is left of the relief.
  n = normalize(mix(n, land, 0.85 * skin.film));
  open = mix(open, unpressed, 0.85 * skin.film);
  float dusted = uFeel.z > 0.0 ? 0.0 : lying * (1.0 - cover);
  color = mix(color, uFrostColor, dusted * 0.85);
  skin.snow = max(skin.snow, dusted);
  skin.powder = (1.0 - wet) * (1.0 - skin.snow) * mix(0.45, 1.0, 1.0 - smoothstep(6e-5, 2e-4, uWindFeel.z)) * (1.0 - 0.6 * uFeel.y);
  skin.crust = skin.snow * uSnowFeel.x * (1.0 - pressed);

  float loose = 1.0 - stone;
  middleGround(shades, layerAt(p), color, skin.snow, skin.film, loose);
  skin.powder *= loose;

  skin.lit = 1.0;
  skin.lamp = 1.0;
#ifndef PAGE
  // From a hill, ledges and blocks still throw a shadow at their foot. Without it, they would not stand
  // on the ground. A wide pixel needs few steps, because it asks only for what is as high as a step.
  float skinned = covered * (1.0 - skin.film) * (1.0 - heaped);
  float thrown = skinned * (1.0 - smoothstep(0.15, 0.4, skin.foot));
  float sharp = skinned * (1.0 - smoothstep(0.02, 0.09, skin.foot));
  if (thrown > 0.0) {
    float sine = dot(up, key.to);
    // Seen at a flat angle, a pixel is long, and a shadow does not have to be sharper than that.
    float broad = min(sqrt(skin.foot * wide), 4.0 * skin.foot);
    // What faces away from the star has no light to lose.
    if (keyIsSharp() && sine > 0.0 && sine < 0.85 && dot(n, key.to) > 0.0) {
      float reach = max(clamp(0.085 / max(sine, 0.05), 0.1, 1.1), min(0.3 / max(sine, 0.1), 3.5 * skin.foot));
      skin.lit = mix(1.0, shadedFrom(at, floorHeight(at, broad), key.to, reach, broad), thrown);
    }
    if (sharp > 0.0) {
      vec3 to = uLampPosition.xyz - p;
      if (uLampPosition.w > 0.0 && dot(to, to) < 700.0 && isBeforeLamp(p))
        skin.lamp = mix(1.0, shadedFrom(at, here.x, to, 0.8, broad), sharp);
    }
  }
#endif
  return skin;
}

/**
 * Light that the ground sends to the eye. Each kind of ground does something else with it: flour
 * throws it back at its source, snow lets it in and hands it out bluer and softer, crust shines,
 * and damp soil shines at low angles. What stands on it as water is told by \`wetLight\`.
 */
vec3 answered(Skin skin, vec3 color, vec3 p, vec3 n, vec3 up, vec3 eye, Light light) {
  // Where the light is wide, no place lies right in front of it.
  float sharp = nightSharp();
  float back = max(dot(eye, key.to), 0.0) * sharp;
  light.star *= skin.lit * mix(1.0, 0.86 + 0.5 * pow(back, 5.0) + 0.75 * pow(back, 60.0), skin.powder);
  // Between coarse grains lie shadows. Whoever looks away from the star sees none of them, and
  // whoever looks toward it sees them all, so a plain has a bright side and a dark one.
  light.star *= 1.0 + (0.3 * dot(eye, key.to) + 0.12 * pow(back, 12.0)) * (1.0 - skin.powder) * (1.0 - skin.snow);
  light.colony *= skin.lamp;
  vec3 result = reflected(color, light);
  float facing = dot(n, key.to);
  if (skin.snow > 0.0) {
    // Light that went in comes out again some way off, and has lost its red.
    float wrap = max((facing + 0.55) / 1.55, 0.0) - max(facing, 0.0) * skin.lit;
    wrap *= skin.day * smoothstep(-0.02, 0.06, dot(up, key.to));
    result += skin.snow * color * vec3(0.5, 0.78, 1.0) * light.beam * max(wrap, 0.0) * 0.42 / PI;
    // Some crystals lie just so that they mirror the star or the lamp into the eye.
    float size = max(0.011, skin.foot * 2.4);
    float level = exp2(ceil(log2(size)));
    vec3 h = hash3(floor(p.xz / level) + level);
    vec2 to = fract(p.xz / level) - 0.5;
    float spot = smoothstep(0.42, 0.1, length(to));
    vec3 tilted = normalize(n + (h - 0.5) * 1.1);
    float glint = pow(max(dot(tilted, normalize(eye + key.to)), 0.0), 340.0) * sharp;
    vec3 lampWay = normalize(uLampPosition.xyz - p);
    float spark = pow(max(dot(tilted, normalize(eye + lampWay)), 0.0), 340.0);
    float seen = (1.0 - smoothstep(0.012, 0.06, skin.foot)) * spot * skin.snow;
    // Good crystals are rare, and those that mirror the star lie where one looks toward it.
    seen *= step(0.72, fract(dot(h, vec3(7.1, 13.7, 3.3))));
    float ahead = smoothstep(0.15, 0.85, -dot(eye, key.to));
    result += seen * (light.beam * skin.lit * glint * 2.6 * ahead + light.colony * spark * 2.2);
  }
  if (skin.crust > 0.0) {
    float shine = pow(max(dot(normalize(eye + key.to), n), 0.0), 46.0) * sharp;
    float graze = pow(clamp(1.0 - dot(eye, n), 0.0, 1.0), 4.0);
    result += skin.crust * (light.beam * skin.lit * shine * 0.34 + skyOnWet(reflect(-eye, n), up, light.sky) * graze * 0.35);
  }
  float damp = uFeel.z * (1.0 - skin.snow) * 0.28 * smoothstep(0.0, 0.3, uFeel.z);
#ifdef WETTED
  if (wetness.moist > 0.0) result += ruled * (1.0 - wetness.under) * wetSheen(wetness.moist, wetness.gloss, n, up, eye, light.sky, light.beam * skin.lit * skin.day);
#endif
  // Soil that is always damp shines a little on dry days too. Rain gives every grain a skin of water.
  damp *= (1.0 - skin.film) * (1.0 - wetness.moist * ruled);
  if (damp > 0.01) {
    float fresnel = 0.02 + 0.98 * pow(clamp(1.0 - dot(n, eye), 0.0, 1.0), 5.0);
    vec3 way = reflect(-eye, n);
    vec3 mirrored = skyOnWet(way, up, light.sky) * smoothstep(-0.05, 0.1, dot(way, up));
    float shine = pow(max(dot(normalize(eye + key.to), n), 0.0), 26.0) * 0.57 * sharp;
    mirrored += light.beam * skin.lit * shine * 0.6;
    if (uLampPosition.w > 0.0) {
      float lamp = 0.25 * pow(max(dot(way, normalize(uLampPosition.xyz - p)), 0.0), 18.0);
      mirrored += uWindowLight * lamp * min(1.0, dot(light.colony, vec3(0.333)) / max(dot(uWindowLight, vec3(0.333)), 1e-6) * 14.0);
    }
    result = mix(result, result * 0.92, damp) + damp * fresnel * mirrored;
  }
  return result;
}
`;

/** Lava. Needs `GROUND`, `LAND_AFAR`, and the place `vPosition`. */
export const MOLTEN = /* glsl */ `
uniform float uLava; // how lively the volcanoes are, from 0 to 1
uniform int uVents;
uniform vec4 uVent[14]; // direction from the middle of the planet, and radius of the cone
uniform float uEmber; // its light
const vec3 FRESH_ROCK = vec3(0.022, 0.02, 0.021);
/** Light that a flow throws on the ground beside it, where 1 is that of the flow, and the way to it. */
float besideFlow = 0.0;
vec3 toFlow = vec3(0.0);
/** A flow is drawn darker than it is, or it would burn out. Its light on the ground makes up for some of that. */
const float EMBER_LIGHTS = 3.4;
const vec3 COLD_LAVA = vec3(0.078, 0.07, 0.066);

// What flows have laid over the ground, for an eye far above: how much of it they hide, their own tone times
// that share, and how thick they are, in meters.
vec3 laid = vec3(0.0);

void layFlow(float share, float tone, float thick) {
  laid = laid * vec3(1.0 - share, 1.0 - share, 1.0) + share * vec3(1.0, tone, thick);
}

/**
 * Old lava on the flank of a volcano, as an eye far above sees it. Each flow runs away from the top, and ends
 * where luck lets it. Three sheets of them lie over each other. The older a sheet is, the wider its
 * flows and the more dust and soil on them. The number r is the way from the top to the foot, and foot
 * the width of a pixel in meters.
 */
void layOldFlows(vec3 planet, vec2 way, float r, float radius, vec4 middle, vec4 small, float foot, float lot) {
  // Ash falls around the top, and wind and rain take it away again farther down.
  layFlow(0.6 * exp(-7.0 * r) * (0.7 + 0.6 * middle.g), 0.7, 0.0);
  // The finest waves of the noise would fold a flow over itself, and its edge would go in steps.
  vec3 region = planet / (radius * 0.9);
  vec4 broad = 0.5 * (textureLod(uNoise, region + 0.02, 2.0) + textureLod(uNoise, turned(region) * 1.3, 2.0));
  // The ground turns a flow a little here and there, and more the longer it runs.
  vec2 run = way + (broad.rg - 0.5) * 0.5 * r;
  vec2 q = run + (middle.rg - 0.5) * 0.06 * r;
  // The block of noise has 64 places on each side.
  float wide = log2(max(64.0 * foot / (r * radius), 1e-3));
  float dusty = 0.6 * small.g + 0.4 * middle.a;
  for (int i = 0; i < 3; i++) {
    float age = 1.0 - 0.5 * float(i);
    float size = i == 0 ? 0.26 : i == 1 ? 0.42 : 0.68;
    // Between its places the block of noise is a plane, and a border drawn from one read goes in steps.
    // Four reads around the place make it round.
    vec3 at = vec3(q * size, lot + 0.31 * float(i));
    float blur = max(wide + log2(size), 1.0);
    vec4 luck = 0.25 * (textureLod(uNoise, at + vec3(0.012, 0.012, 0.0), blur) + textureLod(uNoise, at + vec3(-0.012, 0.012, 0.0), blur)
      + textureLod(uNoise, at + vec3(0.012, -0.012, 0.0), blur) + textureLod(uNoise, at - vec3(0.012, 0.012, 0.0), blur));
    // Side by side, one flow is darker than the next. In each, crusts and channels run along its way.
    vec4 crust = textureLod(uNoise, vec3(run * size * 4.0, lot + 0.17 * float(i) + 0.7 * r), max(wide + log2(size * 4.0), 0.0));
    // The farther down, the fewer of them get there. Their edges are thin, and dust drifts over them.
    float needs = mix(0.36 - 0.28 * age, 0.92 - 0.12 * age, r / mix(0.95, 0.85, age));
    float share = smoothstep(needs - 0.03, needs + 0.2 + 0.15 * age, luck.r + 0.1 * (crust.b - 0.5) + 0.22 * (middle.b - 0.5) + 0.12 * (small.r - 0.5)) * mix(0.92, 0.5, age);
    share *= 1.0 - mix(0.25, 0.8, age) * smoothstep(0.35, 0.85, dusty);
    layFlow(share, mix(0.55, 1.5, luck.g) * (0.65 + 0.7 * crust.r) * mix(0.85, 1.3, age), 14.0);
  }
}

/**
 * Molten rock of a volcano: a lake where the top has fallen in, and flows down the flanks. Returns
 * how much of the ground is fresh black rock, and how hot the part is that still glows.
 */
vec2 molten(vec3 planet, float away) {
  float afar = afarAt(away);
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
    if (afar > 0.0) {
      // The hills of the noise stand in rows, and a thin edge drawn from them goes in steps along the rows.
      // A second read across the first hides them.
      middle = mix(middle, 0.5 + 0.7 * (middle + texture(uNoise, turned(planet) / (radius * 0.16)) - 1.0), afar);
      small = mix(small, 0.5 + 0.7 * (small + texture(uNoise, turned(planet) / (radius * 0.038)) - 1.0), afar);
    }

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
      // From far above, the seams are thinner than a pixel, and a net of them would be a drawing.
      glowing = mix(glowing, 0.1 + 0.25 * smoothstep(0.55, 0.9, small.g), afar);
      heat = max(heat, lake * clamp(0.1 + 0.9 * glowing + 0.8 * rim * middle.g, 0.0, 1.0));
    } else {
      // The wall around the lake sees all of it. From outside, the edge hides it.
      besideFlow = max(besideFlow, 0.3 * smoothstep(0.15, 0.1, shore));
    }

    if (afar > 0.0) layOldFlows(planet, vec2(dot(to, east), dot(to, cross(axis, east))) / max(d, 1.0), r, radius, middle, small, foot, float(i) * 0.37);

    // Flows leave the edge, bend with the ground, and grow wide and cold on their way.
    for (int k = 0; k < 6; k++) {
      vec3 luck = hash3(vec2(float(i) * 7.0 + 3.0, float(k) * 13.0 + 1.0));
      if (luck.x > 0.35 + 0.5 * uLava) continue;
      // One path for each flow, so that it never breaks into crumbs. It swings wider as it slows.
      vec3 swing = hash3(vec2(float(i) * 5.0 + 11.0, float(k) * 9.0 + 2.0)) * 2.0 * PI;
      float down = smoothstep(0.08, 0.6, r);
      // From far above, the short bends would make it a zigzag.
      vec2 sharp = vec2(0.5, 1.0) * afar;
      float bend = down * (0.17 * sin(r * 9.0 + swing.x) + 0.07 * (1.0 - sharp.x) * sin(r * 23.0 + swing.y) + 0.03 * (1.0 - sharp.y) * sin(r * 61.0 + swing.z));
      float turn = angle + bend + (small.a - 0.5) * 0.02 - (float(k) + 0.15 + 0.7 * luck.y) / 6.0 * 2.0 * PI;
      turn -= 2.0 * PI * floor(turn / (2.0 * PI) + 0.5);
      if (abs(turn) > 1.2) continue;
      // Where a path runs across the slope, the way to its middle is shorter than the arc.
      float across = r * down * (1.5 * cos(r * 9.0 + swing.x) + 1.6 * (1.0 - sharp.x) * cos(r * 23.0 + swing.y) + 1.8 * (1.0 - sharp.y) * cos(r * 61.0 + swing.z));
      float side = abs(sin(turn)) * d / sqrt(1.0 + across * across);
      float long_ = mix(0.3, 0.9, luck.z * luck.z) - 0.09;
      float along = (r - 0.09) / long_;
      if (along < 0.0 || along > 1.5) continue;
      float reach = radius * mix(0.01, 0.034, min(along, 1.1)) * (0.8 + 0.5 * middle.b);
      // A flow is a band of light that lies on the ground. Its cracks are close together, so a few widths
      // away they are one. Most of what reaches the ground there comes back from its smoke.
      float wide = length(vec2(side, max(along - 1.0, 0.0) * long_ * radius)) / (1.7 * reach);
      float thrown = mix(1.0, 0.45, min(along, 1.0)) * smoothstep(0.0, 0.06, along) / pow(1.0 + wide * wide, 1.6);
      if (thrown > besideFlow) {
        besideFlow = thrown;
        toFlow = cross(axis, to / max(d, 1.0)) * (turn > 0.0 ? -1.0 : 1.0) * smoothstep(0.0, reach, side);
      }
      float body = smoothstep(reach + foot, reach * 0.8, side) * smoothstep(1.06, 0.98, along + (side * side) / (reach * reach) * 0.05);
      // Older flows lie to both sides of the young one. Dust has made them pale, and their edge is ragged.
      float ragged = reach * (1.35 + 2.2 * (middle.g - 0.5) + 1.2 * (small.b - 0.5));
      float old = smoothstep(ragged + foot, ragged * 0.45, side) * smoothstep(1.1, 0.9, along);
      float young = smoothstep(reach * 0.95, reach * 0.3, side + reach * 0.9 * (small.a - 0.5)) * body;
      black = max(black, max(old * (0.22 + 0.4 * small.g), young) * (1.0 - afar));
      // As wide as the young flow and its older sides together, with a front in lobes.
      float lobes = ragged * mix(0.8, 1.7, along);
      layFlow(0.95 * smoothstep(lobes + foot, lobes * 0.6, side) * smoothstep(1.1, 0.9, along + 0.25 * (middle.b - 0.5)), 0.4 + 0.7 * small.g, 18.0);
      // The middle still runs. Its skin breaks where the slope is steep, and at the front.
      float channel = max(reach * mix(0.5, 0.2, along), foot * 0.6);
      float run = smoothstep(channel, channel * 0.25, side) * min(1.0, reach * 0.5 / channel);
      float torn = smoothstep(0.3, 0.72, small.r * 0.6 + small.g * 0.4 + 0.3 * (1.0 - along));
      // It glows softly between the blocks there. Hard edges would break it into crumbs.
      float front = smoothstep(0.82, 1.0, along) * smoothstep(0.38, 0.86, small.b) * smoothstep(reach, 0.2 * reach, side);
      // A crust soon closes over the channel. From far above, the glow is a row of gaps in it, and no line.
      run *= mix(1.0, smoothstep(0.45, 0.8, 0.6 * middle.r + 0.4 * small.a + 0.25 * (0.6 - along)), afar);
      heat = max(heat, body * (run * torn * mix(1.0, 0.35, along) + 0.5 * front));
    }
  }
  // Nobody would have landed beside a flow.
  float beyond = smoothstep(900.0, 2600.0, length(vPosition));
  besideFlow *= beyond;
  laid *= beyond * afar;
  return vec2(black, heat) * beyond;
}

/** Lays the flows over the color of the ground, and tilts its normal where one of them ends. */
void layFlows(inout vec3 color, inout vec3 n) {
  vec3 along = dFdx(vPosition);
  vec3 down = dFdy(vPosition);
  vec2 rises = vec2(dFdx(laid.z), dFdy(laid.z));
  vec3 first = cross(down, n);
  vec3 second = cross(n, along);
  float size = dot(along, first);
  vec3 slope = (first * rises.x + second * rises.y) / (abs(size) + 1e-6) * sign(size);
  n = normalize(n - slope * min(1.0, 0.4 / max(length(slope), 1e-4)));
  color = color * (1.0 - laid.x) + COLD_LAVA * laid.y;
}

/** Hot rock is orange, and what has begun to cool is red. */
vec3 ember(float heat) {
  return uEmber * heat * mix(vec3(1.0, 0.075, 0.008), vec3(1.0, 0.27, 0.04), clamp(heat, 0.0, 1.0));
}

/**
 * Light of a flow that the ground beside it sends back. Even the blackest crust is glassy and sends some.
 * The normal n is along the axes of the picture.
 */
vec3 emberLit(vec3 color, vec3 n, float open) {
  if (besideFlow <= 0.0) return vec3(0.0);
  float faces = 0.3 + 1.1 * max(dot(turned(n), toFlow), 0.0);
  return max(color, vec3(0.07)) * ember(0.55) * EMBER_LIGHTS * besideFlow * faces * open;
}
`;

export const TERRAIN_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${AIR}
${LIGHT}
${GROUND}
${COVER}
${ROCK}
${SETTLED}
${CRATERS}
#ifndef PAGE
${LAND_AFAR}
${LEVELED}
#endif
${WORN}
#ifdef WETTED
${RAINED}
#endif
uniform vec3 uSeaColor;
uniform vec3 uIceColor;
#if defined(SEA) || defined(DRY)
${SURF}
${BESIDE_SEA}
#endif
#ifdef SEA
${ICE}
${SWELL}
${STONES}
${CLOUDS}
${WATER}
${BEACH}
${WASH}
${ifAnswers(STANDING)}#ifndef MILD
${ICE_LOOK}
#endif
#ifdef BARED
${BED}
${BED_LOOK}
#endif
in float vLift;
#else
uniform float uPixelsPerRadian;
#endif
#ifdef DRY
uniform vec4 uIce; // the first one: 1 where the sea at the town is frozen
#endif
in vec3 vPosition;
in vec3 vNormal;
centroid in vec4 vGround;
centroid in vec4 vCover;
in float vSea;
centroid in vec2 vRiver;
centroid in float vHole; // meters that craters add to the ground, below 0 in them
layout(location = 0) out vec4 outColor;

#if defined(VENTS) && !defined(PAGE)
${MOLTEN}
#endif
/**
 * Width of a pixel on the ground, in meters. Level ground is seen at a low angle, so a pixel is far
 * longer than it is wide. A width taken from the triangles themselves would show every one of them.
 */
float widthOf(float away, vec3 eye, vec3 n) {
#ifdef PAGE
  return uPage.w;
#else
  return away / uPixelsPerRadian / sqrt(max(dot(eye, n), 0.03));
#endif
}

#ifdef PAGE
layout(location = 1) out vec4 outShape;
/**
 * How steeply one has to look up from a place on the map to see past the ground in a direction. The
 * relief of this page counts for some centimeters, and what has settled for some meters.
 */
float horizonAt(vec2 at, vec2 way, float lift) {
  float height = floorAt(at, vec2(0.0), vec2(0.0)).x;
  float most = -0.5;
  if (floorShare(at) > 0.0)
    for (float i = 0.7; i < 9.0; i++) {
      float along = 26.0 * uPage.w * pow(i / 9.0, 1.8);
      vec2 there = way * along;
      // Between two texels the map is flat, and must not shade itself.
      float over = floorAt(at + there, vec2(0.25 * along, 0.0), vec2(0.0)).x - height - 0.12 * uPage.w - 0.002;
      most = max(most, over * floorShare(at) / along);
    }
  if (max(settledShare(uSettledTown, at), settledShare(uSettledNear, at)) > 0.0) {
    float far = max(0.22, 1.5 * uPage.w);
    for (int i = 0; i < 6; i++) {
      most = max(most, (settledLift(at + way * far) - lift - 0.01) / far);
      far *= 1.75;
    }
  }
  return most;
}
#endif

void main() {
  ${FIND_KEY}
  vec3 fromCenter = vPosition - uCenter;
  float r = length(fromCenter);
  vec3 up = fromCenter / r;
  float altitude = r - uRadius;
  vec3 planet = onPlanet(vPosition);
  vec2 mapped = onWorn(up);
#ifdef BLOCK
  WornAt aged = NOT_WORN;
#else
  WornAt aged = wornAt(mapped, dFdx(mapped), dFdy(mapped));
  aged.share *= smoothstep(0.0, 4.0, vSea);
#endif
  vec3 broad = wornNormal(normalize(vNormal), up, aged);
  vec3 n = broad;
  vec3 toEye = cameraPosition - vPosition;
#ifdef SEA
  toEye.y -= vLift;
#endif
#ifdef PAGE
  // A page is seen from straight above, and from so far away that a texel looks like a pixel.
  float away = farFrom(vPosition);
  vec3 eye = up;
  const float afar = 0.0;
#else
  float away = length(toEye);
  vec3 eye = toEye / away;
  float afar = afarAt(away);
  // From orbit a wall is thinner than a pixel. Its light would break up into dashes.
  n = normalize(mix(n, up, 0.5 * smoothstep(9000.0, 34000.0, away) * (1.0 - afar)));
#endif
  // A fallen block is a body of its own and keeps its sides. They say nothing about the land around it.
#ifdef BLOCK
  const bool block = true;
#else
  const bool block = false;
#endif
#ifdef PAGE
  float pixel = uPage.w;
#else
  float pixel = away / uPixelsPerRadian;
#endif
#ifdef CRATERS
  starWide = key.wide;
  Craters craters = cratersAt(planet, turned(eye), turned(key.to), turned(block ? up : n), pixel, afar);
#else
  Craters craters = NO_CRATERS;
#endif
  // Beside the town, a smooth map of the land hides the edges of the triangles.
  float near = uLayHalf > 0.0 && !block ? smoothstep(0.95, 0.7, max(abs(vPosition.x), abs(vPosition.z)) / uLayHalf) : 0.0;
  near *= 1.0 - craters.touched;
  if (near > 0.0) {
    const vec2 E = vec2(4.0, 0.0);
    vec2 at = vPosition.xz;
    vec4 round_ = vec4(layAt(at + E.xy, vPosition.y), layAt(at - E.xy, vPosition.y),
      layAt(at + E.yx, vPosition.y), layAt(at - E.yx, vPosition.y));
    vec2 fall = (round_.xz - round_.yw) / (2.0 * E.x);
#ifdef WETTED
    if (uRain.x > 0.0) {
      float middle = layAt(at, vPosition.y);
      // The map does not know what the wind has heaped up against a wall.
      hollow = near * (dot(round_, vec4(0.25)) - middle - 0.5 * max(vPosition.y - middle - 0.12, 0.0));
    }
#endif
    // What lies against a wall has a slope of its own on top of that.
    vec3 lies = vSea > 500.0 ? vNormal - vec3(0.0, 1.0, 0.0) : vec3(0.0);
    n = normalize(mix(n, normalize(vec3(-fall.x, 1.0, -fall.y) + lies * 1.4), near));
  }
  float open = vGround.a;
#ifndef PAGE
  open *= standingShade(vPosition) * wornOpen(aged);
#endif
  float level = dot(n, up);

  float foot = widthOf(away, eye, up);
  Settled settled = settledAt(vPosition.xz);
  // From far away, single ways would break up into dots.
  float worn = settled.packed *= 1.0 - smoothstep(1.5, 6.0, foot);
#ifdef SEA
#ifdef BARED
  // What the tide has bared has bars, channels, and pools of its own.
  tide.share = block ? 0.0 : bedShare(vPosition.xz);
  vec4 bed = vec4(0.0);
  // Height above the last high water, and how far its waves climbed. The beach up there stays as they left it.
  vec4 stood = vec4(100.0, 0.0, 1.0, 0.0);
  if (tide.share > 0.0) {
    bed = bedAt(vPosition.xz, dFdx(vPosition.xz), dFdy(vPosition.xz));
    if (uBed.w > 0.5) stood.x = mix(100.0, aboveHighAt(bed), step(0.999, tide.share));
    tide.share *= everWet(bed);
    tide.mud = max(bed.w, 0.0);
    tide.level = bed.x;
    tide.climbs = uBedSand.y;
    n = normalize(mix(n, normalize(vec3(-bed.y, 1.0, -bed.z)), tide.share));
  }
#endif
#endif
#ifdef SEA
  // The triangles are too coarse to draw the water's edge beside a town.
  vec4 coast = coastAt(vPosition.xz, vSea);
#if !defined(PAGE) && !defined(BLOCK)
  float coastal = coastAfar(vPosition, away);
  coast.x = raggedCoast(coast.x, planet, coastal);
#endif
  float still = coast.x;
#elif defined(DRY)
  float still = aboveSea(vPosition, vSea);
#endif
#if defined(SEA) || defined(DRY)
  // The triangles would show in the light on the last steps down to the water as well.
#ifdef PAGE
  // From afar less of it is taken away. A page cannot know from where it will be seen, see land.ts.
  float levels = evenedBySea(still, 0.0);
#else
  float levels = evenedBySea(still, away);
#endif
#ifdef BARED
  levels *= 1.0 - tide.share;
#endif
  n = normalize(mix(n, up, levels));
  level = dot(n, up);
#endif
#ifdef SEA
  float sea = coast.x;
  float edge = max(fwidth(sea), 0.02);
#ifdef MILD
  // On this part of the ground no ice can form, whatever chance adds. See ice-border.ts.
  const float ice = 0.0;
#else
  float ice = iceOnSea(planet);
#endif
  vec2 landward = fallOf(vPosition.xz, sea);
#ifdef PAGE
  // Only land that no wave reaches is read from pages.
  Shore shore = Shore(sea, max(-sea, 0.0), 0.0, 0.0, 0.0, vec2(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
#else
  Shore shore = shoreAt(vPosition.xz, vLift, coast, landward, edge, away, eye);
#endif
#ifdef MILD
  sea = shore.sea;
#else
  float stride = max(length(dFdx(vPosition.xz)), length(dFdy(vPosition.xz)));
#ifdef ALL_AFAR
  Ice frozen = iceInOrbit(vPosition.xz, sea, stride);
#else
  Ice frozen = iceAt(vPosition.xz, sea, stride);
#endif
  sea = mix(shore.sea, sea - uIce.x * frozen.lift, ice);
#endif
  float wet = smoothstep(edge, -edge, sea);
#endif
#if defined(SEA) && !defined(PAGE)
  // Open water has nothing in common with the ground, and most of the picture may be water. So nobody
  // works out what lies below it. Its code stands at the end, where the edge of the water needs it too.
  // The card pays for what stands in a program twice, at every pixel, whether that is run or not.
  bool isOpen = wet >= 1.0 && ice <= 0.0 && sea < -4.0 * edge && shore.depth > 1.5;
#else
  const bool isOpen = false;
#endif
  // Halfway down, hills are too gentle to read. Drawn steeper, as on a map, they give the land its shape.
#ifndef PAGE
  float region = smoothstep(700.0, 2400.0, away) * (1.0 - smoothstep(9000.0, 24000.0, away));
  if (!block) n = normalize(up + (n - up * dot(n, up)) / max(dot(n, up), 0.2) * (1.0 + 1.5 * region * (1.0 - ${WORN_KEEPS} * aged.share)));
#endif
  vec2 rises = isOpen ? vec2(0.0) : settledSlope(vPosition.xz, foot);
  if (!block) n = normalize(n - vec3(rises.x, 0.0, rises.y));

  vec3 color = uPlain;
  Cover cover = Cover(1.0, 0.0, 0.0, 0.0);
  Skin skin;
  skin.film = skin.snow = skin.powder = skin.crust = 0.0;
  skin.lit = skin.lamp = skin.day = 1.0;
  skin.foot = pixel;
  skin.relief = skin.stone = 0.0;
  skin.dark = 1.0;
  // Stones on the ground shade the ground and not the water above them.
  float openSea = open;
#if defined(SEA) && !defined(PAGE)
  // Ice that floats hides all of the land below it, as open water does.
  bool floats = isOpen || (wet >= 1.0 && ice >= 1.0 && uSheet.y <= 0.0);
#else
  const bool floats = false;
#endif
  if (!floats && afar < 1.0) {
    // Without weather, dust stays wherever it does not slide, which is up to 35 degrees.
    float slides = 0.1 * smoothstep(0.7, 1.0, uGrain.y);
    float walls = block ? 0.0 : max(smoothstep(0.9 - slides, 0.66 - slides, level), vGround.r * smoothstep(0.985, 0.86, level));
    float bare = 1.0 - walls;
#if defined(SEA) || defined(DRY)
    bare *= grainBySea(still);
#endif
    foot = widthOf(away, eye, n);
    Land land = Land(0.0, 0.1, block ? 1.0 : 0.0, 0.5, 0.5, 0.5);
    // The wall of a young crater shows rock, and stones lie around it.
    vec3 thrown = vec3(clamp(craters.rocky, 0.0, 1.0), craters.coarse, vCover.z);
    vec4 lies = wornCover(vCover, aged);
#ifdef SEA
    lies.y *= unburied(coast);
#ifdef BARED
    lies.y *= unburied(stood);
#endif
#endif
    vec3 even = n;
    if (block) cover.deep = 9.0;
    else cover = coverAt(vPosition, planet, up, lies, thrown, walls, altitude, foot, n, open, land);
    windPasses = smoothstep(0.7, 1.0, craters.open) * smoothstep(0.16, 0.03, length(craters.slope));
    color = coveredGround(vPosition, planet, altitude, dot(n, up), 0.0, bare, vGround.b, vGround.g, worn, n, open);
    if (!block) settle(settled, even, n, cover, land, color);
    // What the wind drops behind a wall is the finest and palest of all dust.
    color *= 1.0 + 0.5 * uSand.a * smoothstep(0.04, 0.3, settled.lift) * (1.0 - settled.packed) * (1.0 - snowAt(color));
#ifdef SEA
    float rinsed = washed(coast) * (1.0 - ice);
#ifdef BARED
    // The bed itself has a skin of its own.
    rinsed = max(rinsed, washed(stood) * (1.0 - tide.share) * (1.0 - ice));
#endif
    color = mix(color, uPlain * 0.92, rinsed * snowAt(color));
#endif
    vec3 smoothColor = color;
    vec3 smoothNormal = n;
    float smoothOpen = open;
#ifdef WETTED
#ifdef BARED
    if (tide.share > 0.0) {
      float footLong = widthOf(away, eye, up) * widthOf(away, eye, up) / max(pixel, 1e-4);
      // Ripples that this pixel cannot show still reach out of the water, or into it.
      tide.hidden = 0.35 * RIPPLE_HEIGHT * rippled(vPosition.xz, tide.mud) * smoothstep(0.25, 0.6, footLong / uBedSand.x) + 0.02 * smoothstep(0.3, 6.0, footLong);
    }
#endif
    ruled = 1.0;
    closed = cloudCloses();
    if (uRain.x > 0.0) {
      float reached = rainAt(vPosition + up * (settled.lift + 0.1));
      told = uRain.x * reached;
      falls = min(beatenShare() * 8.0, 1.0);
      stirred = reached * ringsAt(vPosition.xz, eye, pixel);
      lifted = settled.lift;
    }
#endif
    skin = skinOf(vPosition, up, normalize(vNormal), snowAt(color), worn, settled.firm, 0.0, color, n, open);
    // What holds water is full of mud, so no rock looks out of a puddle.
    cover.deep = mix(cover.deep, max(cover.deep, 3.0 * land.unsure), smoothstep(0.0, 0.5, skin.film));
    // Only loose ground has this skin. Rock, blocks, and what the sea has washed have their own.
    float own = block ? 1.0 : smoothstep(land.unsure, -land.unsure, cover.deep);
#ifdef SEA
    own = max(own, rinsed);
#endif
    color = mix(color, smoothColor, own);
    n = normalize(mix(n, smoothNormal, own));
    open = mix(open, smoothOpen, own);
    skin.film *= 1.0 - own;
#ifdef WETTED
    // Rock lets no water in. It is wet as far as rain has reached it, and holds none.
    skin.dark = mix(skin.dark, 1.0, own);
    wetness.under *= 1.0 - own;
    wetness.gloss = mix(wetness.gloss, 0.5 * closed * wetness.moist, own * (1.0 - tide.share));
#endif
    skin.powder *= 1.0 - own;
    skin.lit = mix(skin.lit, 1.0, own);
    skin.lamp = mix(skin.lamp, 1.0, own);
#ifdef SEA
    if (ice < 1.0) wash(vPosition, coast, landward, foot, away, shore, n, open, cover, land);
#ifdef BARED
    if (tide.share < 1.0 && stood.x < 4.0 && ice < 1.0) {
      Shore last = Shore(stood.x, 0.0, 0.0, 0.0, 0.0, vec2(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
      float damp = cover.damp;
      wash(vPosition, stood, bed.yz, foot, away, last, n, open, cover, land);
      cover.damp = damp;
    }
#endif
#endif
#if defined(DRY) && !defined(PAGE)
    cover.damp = max(cover.damp, rimOnLand(vPosition, planet, still, away * uFree.x, foot));
#endif
    color = wornTone(coverColor(cover, land, planet, altitude, foot, color), aged);
    // The same rock as the body that takes the block's place near the eye. Its size counts as 1.
    if (block) color = rockColor(vPosition, vPosition, up, 1.0, 0.5 * vCover.y - 0.12, vCover.z, away, n);
    color = blackened(color, settled.dark);
    skin.powder *= 1.0 - settled.dark;
#ifdef WETTED
#ifdef BARED
    if (tide.share > 0.0) {
      // What the waves of now have just left is wet as well.
      wetness.moist = max(wetness.moist, cover.damp * tide.share);
      color = mix(color, bedGround(vPosition, bed, tide.mud, skin.foot, color, clamp(skin.stone, 0.0, 1.0)), tide.share);
      skin.dark = mix(skin.dark, 1.0, tide.share);
      shore.salt *= 1.0 - 0.6 * tide.share;
      skin.powder *= 1.0 - tide.share;
    }
#endif
#ifdef SEA
    ruled *= (1.0 - wet) * (1.0 - ice);
#endif
    if (ruled > 0.0) {
      // Ground gets no darker by having been damp before.
      color = mix(color, min(color, moistened(color / max(skin.dark, 0.05), wetness.moist, max(wetness.full, 0.6 * wetness.gloss))), ruled);
      cover.damp *= 1.0 - ruled * max(wetness.moist, tide.share);
      skin.powder *= 1.0 - ruled * wetness.moist;
    }
#endif
  }
#ifndef PAGE
  // Asked for at every pixel, because a card works a change out from its neighbors.
  float wide_ = length(vec2(dFdx(vRiver.x), dFdy(vRiver.x)));
  if (!floats && afar > 0.0) {
    Afar land = landAfar(planet, up, normalize(vNormal), vGround, vCover.w, pixel, afar);
    land.color = rivered(wornTone(land.color, aged), vRiver, pixel, wide_);
    color = mix(color, blackened(land.color, settled.dark), afar);
    land.n = wornFar(normalize(vNormal), land.n, up, aged);
    n = normalize(mix(n, land.n, afar));
    seenAfar(skin, land, afar);
    cover.damp *= 1.0 - afar;
    ruled *= 1.0 - afar;
#if defined(SEA) && !defined(BLOCK)
    // Waves have washed a strip of pale sand beside the water, as wide as the shore is flat.
    color = mix(color, uPlain * 1.15, beachAfar(still, planet, coastal) * (1.0 - skin.snow) * uCaps.z);
#endif
  }
#endif

#ifdef SEA
  float soaked = shore.film * (1.0 - wet) * (1.0 - ice);
  vec3 dry = color;
  // Methane turns the ground to a dark mud, and what was dissolved in it stays behind as a pale crust.
  color *= mix(1.0, mix(0.4, 0.58, uCaps.z), cover.damp * (1.0 - ice)) * mix(1.0, 0.7, soaked);
  color = mix(color, max(color * 1.3, mix(vec3(0.46, 0.38, 0.27), vec3(0.62, 0.61, 0.58), uCaps.z)), shore.salt * (1.0 - ice) * (1.0 - wet));
  float dust = 0.0;
  float bare = 0.0;
  float rough = 0.0;
#if !defined(PAGE) && !defined(MILD)
  if (ice * wet > 0.0) {
    // It lies level, and has neither the hills of the land nor its skin. Only under the dust of an
    // airless world do the two look alike.
    float share = ice * wet;
    float strange = share * (1.0 - uSheet.y);
    vec3 bent = normalize(mix(n, up - vec3(rises.x, 0.0, rises.y), 1.0 - uSheet.y));
    float openIce = mix(openSea, open, uSheet.y);
    IceTop top = iceLook(vPosition, planet, landward, frozen, away, up, settled, rises, bent, openIce);
    dust = top.dust;
    bare = strange * top.bare;
    rough = top.rough;
    n = normalize(mix(n, bent, share));
    open = mix(open, openIce, share);
    skin.lit = mix(skin.lit, top.lit, share);
    skin.lamp = mix(skin.lamp, 1.0, strange);
    skin.film *= 1.0 - strange;
    skin.powder *= 1.0 - strange;
    skin.crust *= 1.0 - strange;
    skin.snow = mix(skin.snow, top.snow, strange);
    skin.day = mix(skin.day, smoothstep(-0.02, 0.14, dot(n, key.to)), strange);
    // What stays behind from the ice is finer than the dust of the land, and grayer.
    vec3 left = mix(color, vec3(dot(color, vec3(0.3, 0.5, 0.2))), 0.4) * 0.9;
    color = mix(color, mix(mix(blackened(top.color, settled.dark), uSeaColor * 1.6, top.water), left, dust), wet);
  }
#endif
#endif

#ifdef DRY
  // Damp ground is as dark as beside the water, or a border would show where no wave has ever been.
  color *= mix(1.0, mix(0.4, 0.58, uCaps.z), cover.damp * (1.0 - uIce.x));
#endif

#ifdef PAGE
#ifdef CRATERS
  if (uRays[0].w > 0.0) color = mix(color, min(color * 1.3 + 0.1, 0.72), 0.8 * raysAt(planet));
#endif
  vec3 flat_ = leveled(n, up);
  vec3 toward = uShadeFrom.w > 0.5 ? uShadeFrom.xyz - vPosition : leveled(key.to, up);
  float far = length(toward.xz);
  float horizon = far > 0.05 * abs(toward.y) ? horizonAt(vMap, toward.xz / far, settled.lift) : -0.5;
  // Eight bits show steps in a smooth plain, unless chance decides where one ends.
  float chance = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  outColor = vec4(sqrt(clamp(color, 0.0, 1.0)), 0.5 + 0.5 * (skin.snow * (1.0 - skin.film) - skin.film)) + chance / 255.0;
  outShape = vec4(-flat_.xz / max(flat_.y, 0.05), open, horizon);
#else
  vec3 result = vec3(0.0);
  float mirrors = 0.0;
  float imaged = 0.0; // share of this light that is a mirror image in ice
  float dug = 1.0;
#ifdef VENTS
  vec2 fresh = vec2(0.0);
#endif
  if (!isOpen) {
#ifdef VENTS
    fresh = molten(planet, away);
    layFlows(color, n);
    color = mix(color, FRESH_ROCK, 0.93 * fresh.x);
#endif
#ifdef CRATERS
    float strewn = 0.8;
#ifdef VENTS
    // Where lava still runs, it has covered most of what a crater once threw that far.
    strewn *= 1.0 - 0.75 * afar * uLava;
#endif
    if (uRays[0].w > 0.0) {
      float rays = afar < 1.0 ? raysAt(planet) : 0.0;
      if (afar > 0.0) rays = mix(rays, raysAfar(planet, pixel), afar);
      color = mix(color, min(color * 1.3 + 0.1, 0.72), strewn * rays);
    }
#endif
#ifdef SEA
    // Small stones hit old ice as they hit the land.
    dug = 1.0 - wet * (1.0 - ice * uSheet.y);
#endif
    if (block) {
      craters.slope = vec3(0.0);
      craters.runs = 0.0;
    }
    n = leaned(n, up, craters.slope * dug);
    filled = -up * vHole;
  }
  // The light on the ground, and the light on level water: the sea, what a wave leaves on the beach, and
  // puddles. Few places need both. In the text it stands once, because it is long, and the card pays for it
  // at every pixel of this program.
  Light light;
  Light calm;
  bool isWet = isOpen;
#ifdef SEA
  isWet = isWet || soaked > 0.01 || wet * (1.0 - ice) > 0.0;
#endif
#ifdef WETTED
  isWet = isWet || (wetness.under > 0.01 && ruled * max(wetness.under, wetness.gloss) > 0.01);
#endif
  vec3 across = cross(dFdx(vPosition), dFdy(vPosition));
  // At night another lamp throws the shadows, and no map knows what shades the sea.
  float stays = key.night <= 0.0 ? mix(1.0, aged.lit, aged.share) : 1.0;
  for (int i = isOpen ? 1 : 0; i < (isWet ? 2 : 1); i++) {
    bool onLand = i == 0;
    facet = onLand ? across : vec3(0.0);
    farLit = onLand ? stays : 1.0;
    Light one = lightAt(onLand ? vPosition + up * settled.lift : vPosition, onLand ? n : up, onLand ? open * mix(1.0, craters.open, dug) : openSea, uPlain);
    if (onLand) light = one;
    else calm = one;
  }
  if (!isOpen) {
#ifdef BARED
    // Only the flat has no map that could tell what stands before its star.
    light.star *= mix(1.0, starFree(), bedShare(vPosition.xz));
#endif
    if (settledShare(uSettledNear, vPosition.xz) > 0.0 && key.wide < WIDE_LAMP)
      light.star *= settledShade(vPosition.xz, key.to, settled.lift, dot(up, key.to), foot);
#ifdef CRATERS
    // Without weather, only what slides or falls is fresh. So the walls of craters are paler than the land,
    // and the youngest have a bright ring around them. Under a high star, nothing else tells them apart.
    if (afar > 0.0) color *= 1.0 + afar * dug * (1.0 - uTones.w) * (0.45 * craters.fresh + 0.3 * smoothstep(0.12, 0.42, length(craters.slope)) * (0.4 + 1.2 * texture(uNoise, planet / 900.0).g));
#endif
    holeLight(craters, dug, uPlain, altitude, dot(up, uStarDirection), color, light);
    result = answered(skin, color, vPosition, n, up, eye, light);
#ifdef VENTS
    result += ember(fresh.y) + emberLit(color, n, open);
#endif
#ifdef WETTED
    if (ruled * max(wetness.under, wetness.gloss) > 0.01) {
      // A skin of water lies as the ground does, and so does its light. Only what stands is level.
      Light level_ = light;
      if (wetness.under > 0.01) level_ = calm;
      // Rain on mud stirs it up, so a puddle in a street hides its own ground until the mud has settled.
      // Whoever looks at it from far off sees that mud, and hardly his own image of the sky.
      vec3 body = uPlain * ${ifAnswers('mix(0.25, 0.46', 'mix(0.3, 0.5')}, smoothstep(0.12, 0.5, pixel));
      vec3 swallow = vec3(mix(9.0, 45.0, smoothstep(0.0, 1.5, told)));
#ifdef BARED
      level_.beam *= mix(1.0, starFree(), bedShare(vPosition.xz));
      // The sea leaves clear water behind. A shower brings some mud into it.
      body = mix(body, uSeaColor * 1.2, tide.share);
      body = mix(body, uPlain * 0.35, 0.6 * closed * tide.share);
      swallow = mix(swallow, uSwallow * 1.3 + 0.35 + 4.0 * closed, tide.share);
#endif
      vec3 wetted = wetLight(result, body, swallow, windyShare(), uRain.z, vPosition, n, up, eye, pixel, level_, mirrors);
      result = mix(result, wetted, ruled);
      mirrors *= ruled;
    }
#endif

#ifdef SEA
#ifndef MILD
    if (wet * ice > 0.0) {
      // Ice mirrors a little, most of all where the sight line is low.
      float fresnel = 0.02 + 0.98 * pow(clamp(1.0 - dot(up, eye), 0.0, 1.0), 5.0);
      vec3 mirrored = reflect(-eye, up);
      float sine = dot(up, uStarDirection);
      float low = pow(clamp(1.0 - dot(mirrored, up), 0.0, 1.0), 3.0);
      vec3 sky = uStarLight * skyAt(altitude, sine) / PI * (1.0 + 0.7 * low + 1.5 * pow(max(dot(mirrored, uStarDirection), 0.0), 4.0)) + uNight;
      float shine = pow(max(dot(normalize(eye + uStarDirection), up), 0.0), 60.0);
      vec3 sent = wet * ice * (1.0 - dust) * 0.22 * fresnel * (sky + uStarLight * starlightAt(altitude, sine) * shine * 0.6);
      if (bare > 0.01) {
        // Where the wind has swept it clean, it is a mirror as good as water, only a little rough. The
        // sky, the star, and the lamps of a town stand in it.
        float ahead = clamp(dot(n, eye), 0.02, 1.0);
        float spread = sqrt(rough);
        float share = mirrorShare(ahead, spread);
        vec3 ray = reflect(-eye, n);
        float climb = dot(ray, up);
        ray = normalize(ray + up * (max(climb, 0.0) + 0.02 - climb));
        float side = 0.5 + 0.5 * dot(ray, uNightSide);
        vec3 image = share * open * (skyMirrored(vPosition - uCenter, up, ray, spread) + uNight * (0.05 + 0.4 * side * side * side));
        if (sine > 0.002) image += light.beam * skin.lit * glitter(n, eye, uStarDirection, rough, ahead);
        else if (light.pale > 0.0) image += light.beam * skin.lit * nightRoad(n, eye, rough, ahead);
        image += lampsOnWater(vPosition, n, eye, ahead, rough);
        sent = mix(sent, image, bare);
        result *= 1.0 - share * bare;
      }
      result += sent;
      imaged = max(imaged * (1.0 - wet), wet * ice * clamp(dot(sent, vec3(0.333)) / max(dot(result, vec3(0.333)), 1e-9), 0.0, 1.0));
    }
#endif
    // A film of water is left on the beach for a moment and shines.
${ifAnswers(
  `    // Sand that is still full of water shines too, in patches, as long as waves come back to it. Near the
    // eye, all of it shows the picture itself: sky, houses, lamps, and whoever walks there.
    float shines = cover.damp * (1.0 - wet) * (1.0 - ice) * smoothstep(0.55, 0.88, cover.damp);
    shines *= 0.5 * smoothstep(0.3, 0.62, textureLod(uNoise, cutAt(vPosition.xz / 7.3 + 3.0), log2(max(foot / 7.3 * 64.0, 1.0))).g);
    float film = max(soaked, shines);
    float imagedFilm = film * smoothstep(900.0, 500.0, away);
    if (film > 0.01) {
      result *= 1.0 - 0.5 * imagedFilm * mirrorShare(clamp(dot(up, eye), 0.02, 1.0), 0.05);
      // The star is not in the picture, or too bright for it. So its own image stays.
      vec3 whole = filmLight(vPosition, up, eye, calm);
      float sine = dot(up, uStarDirection);
      vec3 star = sine > 0.002 ? calm.star / max(sine, 0.004) * glitter(up, eye, uStarDirection, 0.0016, clamp(dot(up, eye), 0.02, 1.0)) : vec3(0.0);
      result += film * mix(whole, star, smoothstep(900.0, 500.0, away));
      mirrors = max(mirrors, imagedFilm);
    }
`,
  `    if (soaked > 0.01) result += soaked * filmLight(vPosition, up, eye, calm);
`,
)}#endif
  }
#ifdef SEA
  if (wet * (1.0 - ice) > 0.0) {
    // It adds foam to the shore, so it comes before the water. No deck floats where the bed shows.
    float under = isOpen && uAfloat.z > 0.5 ? washed(vPosition.xz, vLift, foot, shore) : 1.0;${ifAnswers(`
    float gusts = gustAt(vPosition.xz, planet, foot);
    under *= aroundStanding(vPosition.xz, vLift, foot, shore, gusts);`)}
    vec3 water = waterAt(vPosition, up, eye, away, mix(dry, uPlain, smoothstep(0.4, 1.5, shore.depth)) * 0.6, ${ifAnswers('gusts', 'gustAt(vPosition.xz, planet, foot)')}, calm, shore) * under;
    result = mix(result, water, wet * (1.0 - ice));
    imaged *= 1.0 - wet * (1.0 - ice);
    mirrors *= 1.0 - wet * (1.0 - ice);
  }
#endif
#ifdef SEA
  if (imaged < 0.004) imaged = SEA_MARK * wet * (1.0 - ice);
#endif
  if (mirrors > 0.01) imaged = WATER_MARK + min(mirrors, 1.0);
  // Above 1, the last number says how much of this light is a mirror image. See COMPOSE_FRAGMENT.
  outColor = vec4(result, 1.0 + imaged);
#endif
}
`;

/** Depth only, for shadow maps. */
export const TERRAIN_DEPTH_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uCenter;
uniform float uFilled; // 0 leaves craters as they are, 0.5 takes away their rims, 1 fills them
${SETTLED_MAP}
in vec3 position;
in vec4 cover;
in float hole;
void main() {
  // The widest map is too coarse for the rims of craters, whose shadows the ground works out alone.
  float lower = uFilled > 0.75 ? hole : uFilled > 0.25 && cover.w < 0.5 ? max(hole, 0.0) : 0.0;
  vec3 at = position - normalize(position - uCenter) * lower;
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
