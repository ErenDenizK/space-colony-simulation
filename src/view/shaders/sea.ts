/** Water: long waves that lift the surface, short ones that bend the light, and what they mirror. */

import { CHOP_LAYERS, FAR_LAYERS, SWELL_WAVES } from '../sea.ts';
import { SHORE_STONES } from '../shore-stones.ts';

/** Number of lamps on the shore that lie on the water. `Town` picks them. */
export const SEA_LAMPS = 24;

/**
 * The waves that arrive at the shore, one after the other. Kept word for word in step with
 * `src/view/shore.ts`.
 */
export const SURF = /* glsl */ `
const float HALF_TURN = 3.14159265;
uniform vec4 uTrain; // time in waves, height of the highest third in meters, what turns a height into the depth where it breaks, that depth
uniform vec4 uRun; // rise of the water at the beach, highest climb of a wave, both in meters, time that it takes, in waves, slope of the beach
uniform vec4 uBeyond; // delay of the waves outside of the map: a sum of the first, and the second times the root of the depth, down to the third; share of their height
uniform vec4 uPlane; // waves per meter on the open sea along x and z, seconds between two waves, root of gravity

/**
 * The water at a place, smooth enough that its edge is one even line: height above the still sea,
 * when waves arrive, how much of them does, and 1 where the map ends. Beyond the map, waves arrive
 * as they do over the same depth inside of it.
 */
vec4 coastAt(vec2 at, float otherwise) {
  float rim = max(abs(at.x), abs(at.y)) / max(uLayHalf, 1.0);
  float late = uBeyond.x + uBeyond.y * sqrt(clamp(-otherwise, 0.0, uBeyond.z) + 0.5) + dot(at, uPlane.xy);
  if (rim >= 0.97) return vec4(otherwise, late, uBeyond.w, 1.0);
  // A cubic B-spline, read as four taps between texels.
  vec2 size = vec2(textureSize(uLay, 0));
  vec2 q = (at / uLayHalf * 0.5 + 0.5) * size - 0.5;
  vec2 f = fract(q);
  q -= f;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 low = w0 + w1;
  vec2 a = (q - 0.5 + w1 / low) / size;
  vec2 b = (q + 1.5 + w3 / (1.0 - low)) / size;
  vec3 map = mix(
    mix(textureLod(uLay, b, 0.0).gba, textureLod(uLay, vec2(a.x, b.y), 0.0).gba, low.x),
    mix(textureLod(uLay, vec2(b.x, a.y), 0.0).gba, textureLod(uLay, a, 0.0).gba, low.x), low.y);
  float squeezed = clamp(map.x, -2.92, 2.92);
  float ends = smoothstep(0.8, 0.97, rim);
  vec4 here = vec4(squeezed / (1.0 - abs(squeezed) / 3.0), map.y + dot(at, uPlane.xy), map.z, 0.0);
  return mix(here, vec4(otherwise, late, uBeyond.w, 1.0), ends);
}

/** Change of the time at which waves arrive, per meter. \`fall\` is the change of the height of the ground. */
vec2 marchAt(vec2 at, vec4 coast, vec2 fall) {
  float depth = -coast.x;
  vec2 beyond = uPlane.xy - fall * (depth > 0.0 && depth < uBeyond.z ? 0.5 * uBeyond.y / sqrt(depth + 0.5) : 0.0);
  if (coast.w >= 1.0) return beyond;
  float step = 1.0 / float(textureSize(uLay, 0).x);
  vec2 uv = at / uLayHalf * 0.5 + 0.5;
  vec2 change = vec2(
    textureLod(uLay, uv + vec2(step, 0.0), 0.0).b - textureLod(uLay, uv - vec2(step, 0.0), 0.0).b,
    textureLod(uLay, uv + vec2(0.0, step), 0.0).b - textureLod(uLay, uv - vec2(0.0, step), 0.0).b);
  return mix(change / (4.0 * step * uLayHalf) + uPlane.xy, beyond, coast.w);
}

/** Height of one wave of the count, as a share. Every seventh or so is a large one. */
float tallOf(float n, vec2 at) {
  float number = mod(n, 64.0);
  float along = dot(at, vec2(-uPlane.y, uPlane.x)) / max(length(uPlane.xy), 1e-6);
  float side = 0.6 * sin(along * 0.031 + number * 1.7) + 0.4 * sin(along * 0.083 - number * 2.9);
  return (0.38 + 0.36 * (0.5 + 0.5 * cos(number * 0.8976)) + 0.28 * (0.5 + 0.5 * sin(number * 2.4 + 1.0))) * (1.0 + 0.34 * side);
}

/** One wave of the surf at a place. */
struct Roll {
  float height; // above the water without it, in meters
  float rise; // change of height from one wave to the next, where it stands now
  float past; // share of the wave that has come through, from 0 to 1
  float front; // share of the wave in front of its crest
  float tall; // from trough to crest, in meters
  float broken; // 0 before it breaks, 1 when it rolls on white
};

/** Share of a wave in front of its crest, for a depth in units of the depth where it breaks. */
float frontOf(float r) { return mix(0.5, 0.05, smoothstep(2.6, 0.95, r)); }

/** Moment in waves at a place. Whole numbers are crests, also where their fronts get steep. */
float momentAt(float depth, float arrival) { return uTrain.x - arrival + frontOf(1.4 * depth / uTrain.w); }

/** \`narrow\` is the least width of its front that can be drawn, as a share of a wave. */
Roll rollAt(vec2 at, float depth, float arrival, float reach, float narrow) {
  float phase = momentAt(depth, arrival);
  float n = floor(phase);
  float past = phase - n;
  float own = tallOf(n, at) * uTrain.y * reach;
  float breaks = pow(own * uTrain.z, 0.8) + 0.02;
  float r = depth / breaks;
  float broken = smoothstep(1.02, 0.8, r);
  float front = max(frontOf(r), min(narrow, 0.5));
  // It gets higher as it slows down, breaks where the water is hardly deeper than the wave, and shrinks.
  float tall = 0.8 * breaks * (r > 1.0 ? pow(r, -0.25) : 0.08 + r * (0.55 + 0.37 * smoothstep(0.55, 1.0, r)));
  float sharp = mix(1.0, 2.2, smoothstep(5.0, 1.3, r)) - 0.5 * broken;
  float turn = past < front ? HALF_TURN * past / front : HALF_TURN * (1.0 + (past - front) / (1.0 - front));
  float base = 0.5 - 0.5 * cos(turn);
  float body = pow(base, sharp);
  float drop = 0.3 * min(0.6 * uTrain.y * reach, 0.5 * depth);
  float bend = past < front ? HALF_TURN / front : HALF_TURN / (1.0 - front);
  float rise = tall * sharp * pow(max(base, 1e-4), sharp - 1.0) * 0.5 * sin(turn) * bend;
  // Far out, the waves have not lined up yet.
  float here = smoothstep(4.5 * uTrain.w, 1.7 * uTrain.w, depth);
  return Roll((tall * body - drop) * here, rise * here, past, front, tall * here, broken * here);
}

/** Rise of the still water toward the beach, because the waves push it there. */
float pushedUp(float depth, float reach) { return uRun.x * reach * smoothstep(1.2 * uTrain.w, 0.0, depth); }

/** How high one wave of the count climbs the beach, as a share. Its edge runs up in lobes. */
float climbOf(float n, vec2 at) {
  float number = mod(n, 64.0);
  float along = dot(at, vec2(-uPlane.y, uPlane.x)) / max(length(uPlane.xy), 1e-6);
  return tallOf(n, at) * (1.0 + 0.24 * sin(along * 0.31 + number * 2.3 + 1.7 * sin(along * 0.12 + number)));
}

/** How high above the still sea a wave and the one before it have climbed the beach. */
float climbAt(vec2 at, float arrival, float reach) {
  float highest = 0.0;
  for (int i = 0; i < 2; i++) {
    float phase = uTrain.x - arrival;
    float n = floor(phase) - float(i);
    float share = (phase - n) / uRun.z;
    if (share < 1.0) highest = max(highest, climbOf(n, at) * share * (1.0 - share) * 4.0);
  }
  return reach * (uRun.x + uRun.y * highest);
}
`;

/** The long waves. Kept word for word in step with `swellAt` in `src/view/sea.ts`. */
export const SWELL = /* glsl */ `
#define WAVES ${SWELL_WAVES}
uniform vec4 uWave[WAVES]; // wave vector along x and z, amplitude in meters, angle at the origin
uniform vec2 uSurfStep; // step of the mesh in the surf per meter, its least step
uniform vec4 uSeaScale; // depth from which the swell runs free, step of the mesh per meter, its least step, mean square slope

/** Share of the long waves at a place. Near the shore, the waves of \`SURF\` take over from them. */
float freeSwell(float depth, vec4 coast) {
  float lined = smoothstep(4.5 * uTrain.w, 1.7 * uTrain.w, depth);
  return smoothstep(0.0, uSeaScale.x, depth) * mix(coast.z, 1.0, coast.w) * (1.0 - 0.75 * lined);
}

/** Height of the water. Waves that the triangles are too coarse to draw are left out. */
float swellHeight(vec2 at, float depth, float grid, float free) {
  float height = 0.0;
  for (int i = 0; i < WAVES; i++) {
    vec4 w = uWave[i];
    float number = length(w.xy);
    float angle = dot(w.xy, at) + w.w;
    height += w.z * (cos(angle) + 0.5 * w.z * number * cos(2.0 * angle)) * smoothstep(2.1, 1.05, number * grid);
  }
  return height * free;
}

/** How far the water stands above the still sea, or above the beach where it climbs up. */
float seaLift(vec2 at, float sea, float grid) {
  vec4 coast = coastAt(at, sea);
  float reach = coast.z;
  float depth = max(-coast.x, 0.0);
  float lift = sea < 0.0 ? swellHeight(at, depth, grid, freeSwell(depth, coast)) : 0.0;
  // Triangles are small only where the sea meets the land beside the town.
  float rim = max(abs(at.x), abs(at.y)) / max(uLayHalf, 1.0);
  float fine = smoothstep(0.79, 0.7, rim) * smoothstep(8.8, 7.0, depth);
  float triangle = mix(max(grid, uSurfStep.y), max(length(at) * uSurfStep.x, uSurfStep.y), fine);
  float beach = max(coast.x, 0.0);
  if (uIce.x > 0.0) return uIce.x * (max(iceAt(at, coast.x, triangle).lift, beach) - beach);
  if (reach <= 0.001 || depth > 4.5 * uTrain.w) return lift;
  // The front of a wave is never narrower than the triangles that draw it.
  float narrow = 1.8 * triangle / (uPlane.z * uPlane.w * sqrt(depth + 0.5));
  float level = pushedUp(depth, reach);
  level += rollAt(at, depth + level, coast.y, reach, narrow).height;
  if (coast.x <= 0.0) return lift + level;
  return max(level, 0.0) * clamp(1.0 - coast.x / max(climbAt(at, coast.y, reach), 1e-3), 0.0, 1.0);
}
`;

/** Stones that stand in the surf, picked by `pickStones`. */
export const STONES = /* glsl */ `
uniform vec4 uStone[${SHORE_STONES}]; // x, z, radius in meters, strength from 0 to 1
uniform int uStones;
`;

/** Everything that makes the look of the water. Needs `AIR`, `LIGHT`, and `COVER`. */
export const WATER = /* glsl */ `
#define CHOPS ${CHOP_LAYERS}
#define LAYERS ${CHOP_LAYERS + FAR_LAYERS} // with the two that stand for the long waves far away
#define SEA_LAMPS ${SEA_LAMPS}
uniform sampler2D uChop; // slope along and across the wind, height, square of the slope
uniform vec4 uChopPlace[LAYERS]; // axis along the wind over the width of a tile, offset
uniform vec4 uChopSlope; // mean square slope of each layer
uniform vec4 uRipple; // mean square slope of the smallest waves, share mirrored from above, foam streaks, how high the last storm climbed the beach in meters
uniform vec4 uCaps; // where whitecaps begin, in deviations; their share; how well the liquid foams, 1 for sea water; time, as a share of a long while
uniform vec2 uSeaWind; // direction in which the wind blows
uniform vec2 uFoamDrift; // how far it has pushed the foam on the beach, in meters
uniform vec3 uSwallow; // light that the water swallows per meter
uniform vec4 uSeaLamp[SEA_LAMPS]; // place, area
uniform vec4 uSeaLampLight[SEA_LAMPS]; // color, direction that the window faces
uniform int uSeaLamps;
uniform float uSeaLampGain;
uniform float uPixelsPerRadian;
uniform vec4 uFree; // see RAY

/** Noise without any detail smaller than \`foot\`, a share of its width. */
vec4 noiseAt(vec3 q, float foot) { return textureLod(uNoise, q, log2(max(foot * 64.0, 1.0))); }

/** Cloud cover as in \`cloudField\`, over a wider place. */
float cloudBlurred(vec3 onSphere, float level) {
  float edge = 1.0 - uCloud.x;
  float n = textureLod(uCloudMap, cloudPlace(onSphere), level).r;
  float soft = 0.05 * level;
  return smoothstep(edge - 0.06 - soft, edge + 0.4 + soft * 0.5, n);
}

/** Light of the sky from one direction, seen from the ground. The same sum as in the air pass, in few steps. */
vec3 skyToward(vec3 from, vec3 ray, float spread) {
  const int STEPS = 3;
  float top = uRadius + uAirTop;
  float r0 = length(from);
  float b = dot(from, ray);
  float reach = -b + sqrt(max(b * b - r0 * r0 + top * top, 0.0));
  float cosine = dot(ray, uStarDirection) * (1.0 - min(4.0 * spread * spread, 0.3));
  vec3 phaseHaze = hazePhase(cosine);
  float phaseGas = 3.0 / (16.0 * PI) * (1.0 + cosine * cosine);
  // Light under thick smog has met many of its grains and taken on their color.
  vec3 filtered = pow(uHazeAlbedo, vec3(0.45 * smoothstep(1.0, 3.0, uHaze.g * uHazeHeight)));

  // Clouds count as one thin sheet.
  float cloudAt = 1e9;
  vec3 cloudLight = vec3(0.0);
  float cloudKept = 1.0;
  if (uCloud.x > 0.0) {
    float height = mix(uCloud.z, uCloud.w, 0.35);
    float shell = uRadius + height;
    cloudAt = -b + sqrt(max(b * b - r0 * r0 + shell * shell, 0.0));
    vec3 q = from + ray * cloudAt;
    vec3 up = q / length(q);
    float sine = dot(up, uStarDirection);
    // Waves blur what they mirror, and most of all a low, distant cloud.
    float texel = 6.283 * uRadius / float(textureSize(uCloudMap, 0).x);
    float cover = cloudBlurred(up * uRadius, log2(max(cloudAt * (0.06 + 2.5 * spread) / texel, 1.0)));
    float depth = uCloud.y * (uCloud.w - uCloud.z);
    cloudKept = 1.0 - cover * (1.0 - exp(-depth * 0.8));
    // Thin edges in front of the star burn, and thick bellies are gray.
    float through = exp(-cover * depth * 0.4);
    vec3 direct = starlightAt(uCloud.w, sine) * (0.055 + through * 0.5 * lobe(0.6, cosine));
    cloudLight = uCloudColor * (uStarLight * (direct + skyAt(height, sine) / PI * 0.75) + uNight * 0.7) * (1.0 - cloudKept);
  }

  vec3 light = vec3(0.0);
  vec3 kept = vec3(1.0);
  float before = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float share = float(i + 1) / float(STEPS);
    float after = reach * share * share;
    float dt = after - before;
    vec3 p = from + ray * (before + 0.5 * dt);
    before = after;
    float r = length(p);
    float height = max(r - uRadius, 0.0);
    float sine = dot(p, uStarDirection) / r;
    vec3 gas = uGas * exp(-height / uGasHeight);
    vec3 haze = uHaze * exp(-height / uHazeHeight);
    vec3 lost = max(gas + haze, vec3(1e-9));
    vec3 dust = haze * uHazeAlbedo;
    vec3 straight = dust * 0.75 * uHazeForward;
    vec3 source = uStarLight * (starlightAt(height, sine) * (gas * phaseGas + dust * phaseHaze)
      + scatteredAt(height, sine) * filtered * (gas + dust - straight) / max(lost - straight, vec3(1e-12)) * lost);
    source += uNight * (gas + haze * dot(uHazeAlbedo, vec3(0.333))) * 0.42;
    vec3 stay = exp(-lost * dt);
    if (cloudAt < after) {
      light += kept * cloudLight;
      kept *= cloudKept;
      cloudAt = 1e9;
    }
    light += kept * source * (1.0 - stay) / lost;
    kept *= stay;
  }
  return light;
}

/** Share of light mirrored by water whose waves lean by \`spread\` (after Bruneton et al. 2010). */
float mirrorShare(float cosine, float spread) {
  // Two directions that are nearly the same can have a cosine a little above 1.
  float grazing = pow(clamp(1.0 - cosine, 0.0, 1.0), 5.0 * exp(-2.69 * spread)) / (1.0 + 22.7 * pow(spread, 1.5));
  return uRipple.y + (1.0 - uRipple.y) * grazing;
}

/**
 * How much of a small light reaches the eye from countless little mirrors that lean by chance.
 * \`variance\` is the mean square slope along one axis.
 */
float glitter(vec3 n, vec3 eye, vec3 toLight, float variance, float ahead) {
  vec3 middle = normalize(eye + toLight);
  float c = clamp(dot(middle, n), 1e-3, 1.0);
  float c2 = c * c;
  float lean = (1.0 - c2) / c2;
  float crowd = exp(-min(lean / (2.0 * variance), 60.0)) / (2.0 * PI * variance * c2 * c2);
  float fresnel = uRipple.y + (1.0 - uRipple.y) * pow(clamp(1.0 - dot(eye, middle), 0.0, 1.0), 5.0);
  // Waves hide behind each other where the way is low.
  float low = max(dot(n, toLight), 0.0);
  float hidden = sqrt(variance) * 0.8;
  float seen = ahead / (ahead + hidden) * low / (low + hidden);
  return fresnel * crowd * seen / (4.0 * max(ahead, 0.015));
}

/** Share of a bell curve above a border, for a curve of a certain width. */
float bellAbove(float border, float middle, float width) {
  float x = (border - middle) / max(width, 0.05);
  return 1.0 / (1.0 + exp(1.7 * x));
}

/** Slope of the water, how much of it is too small to see, and how high the crests stand. */
struct Waves {
  vec2 slope;
  float lost;
  float crest; // in deviations
  float blind; // share of the height that is averaged away
};

/** Short waves from one layer of the texture: slope, height, and square of the slope that is too small to see. */
vec4 chopAt(vec2 at, vec2 across, vec2 along, float pixel, vec4 place) {
  // The texture repeats. It gives way to roughness before an eye could count its copies.
  float clear = smoothstep(1.0 / 45.0, 1.0 / 130.0, pixel * length(place.xy));
  if (clear <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  vec2 side = vec2(-place.y, place.x);
  vec2 uv = vec2(dot(at, place.xy) + place.z, dot(at, side) + place.w);
  vec4 chop = textureGrad(uChop, uv, vec2(dot(across, place.xy), dot(across, side)) * 0.8,
    vec2(dot(along, place.xy), dot(along, side)) * 0.8);
  chop.xyz *= clear;
  vec2 axis = normalize(place.xy);
  return vec4(axis * chop.x + vec2(-axis.y, axis.x) * chop.y, chop.z, max(chop.w - dot(chop.xy, chop.xy), 0.0));
}

/** \`across\` and \`along\` say how far one pixel reaches on the water, as seen by the eye. */
Waves wavesAt(vec2 at, vec2 across, vec2 along, float away, float depth, float free, float gust) {
  Waves w = Waves(vec2(0.0), 0.0, 0.0, 0.0);
  float pixel = sqrt(length(across) * length(along));
  // Ten waves cross in a pattern that an eye would know again from above. Some way off, the texture
  // takes their place. Close by, only what the CPU knows too is drawn, so that rafts fit. How many
  // waves are in the picture decides, so what looks close through a narrow lens counts as close.
  float far = smoothstep(120.0, 420.0, away * uFree.x);
  float tall = uSeaScale.w * free * free;
  float seen = 0.0;
  for (int i = 0; i < WAVES && far < 1.0; i++) {
    vec4 one = uWave[i];
    float number = length(one.xy);
    float steep = one.z * number * free;
    if (steep < 1e-4) continue;
    vec2 blur = vec2(dot(one.xy, across), dot(one.xy, along));
    float keep = exp(-dot(blur, blur) * 0.1);
    float angle = dot(one.xy, at) + one.w;
    w.slope -= one.xy * (one.z * free * keep * (sin(angle) + one.z * number * sin(2.0 * angle)));
    w.lost += 0.5 * steep * steep * (1.0 - keep * keep);
    // Steep waves break, not tall ones.
    w.crest += steep * keep * cos(angle);
    seen += 0.5 * steep * steep * keep * keep;
  }
  float swellShare = 0.4 * smoothstep(0.0, 0.002, tall);
  w.crest *= sqrt(swellShare / max(tall, 1e-6));
  float visible = swellShare * seen / max(tall, 1e-6);
  if (far > 0.0) {
    // Weights whose squares add up to 1 keep the steepness of the sea the same all the way.
    float near = sqrt(1.0 - far);
    w.slope *= near;
    w.crest *= near;
    w.lost *= 1.0 - far;
    visible *= 1.0 - far;
    for (int i = CHOPS; i < LAYERS; i++) {
      vec4 wide = chopAt(at, across, along, pixel, uChopPlace[i]);
      w.slope += wide.xy * sqrt(0.5 * far * tall);
      w.lost += wide.w * 0.5 * far * tall;
      w.crest += wide.z * sqrt(0.5 * far * swellShare);
      visible += 0.5 * far * swellShare * exp(-length(along) * length(uChopPlace[i].xy) * 7.0);
    }
  }

  // In the shelter of the shore, short waves are weaker too.
  float shelter = mix(0.5, 1.0, smoothstep(0.0, 3.0, depth)) * gust;
  for (int i = 0; i < CHOPS; i++) {
    float strength = uChopSlope[i] * shelter;
    vec4 chop = chopAt(at, across, along, pixel, uChopPlace[i]);
    w.slope += chop.xy * sqrt(strength);
    w.lost += chop.w * strength;
    if (i < 2) {
      float share = 0.5 * (1.0 - swellShare);
      w.crest += chop.z * sqrt(share);
      visible += share * exp(-length(along) * length(uChopPlace[i].xy) * 7.0);
    }
  }
  w.lost += uRipple.x * shelter;
  w.blind = clamp(1.0 - visible, 0.0, 1.0);
  return w;
}

/** Light of the lamps on the shore. Each lies on the water as a path toward the eye. */
vec3 lampsOnWater(vec3 p, vec3 n, vec3 eye, float ahead, float variance) {
  vec3 sum = vec3(0.0);
  if (uSeaLamps == 0 || dot(p, p) > 2.5e7) return sum;
  for (int i = 0; i < uSeaLamps; i++) {
    vec4 lamp = uSeaLamp[i];
    vec3 to = lamp.xyz - p;
    float d2 = dot(to, to);
    vec3 toLamp = to * inversesqrt(d2);
    float facing = uSeaLampLight[i].w;
    float front = facing > 90.0 ? 1.0 : smoothstep(-0.25, 0.5, -dot(toLamp.xz, vec2(sin(facing), cos(facing))));
    if (front <= 0.0) continue;
    // Most of the sea lies beside the path of any one lamp.
    vec3 middle = normalize(eye + toLamp);
    float c = clamp(dot(middle, n), 1e-3, 1.0);
    // Seen from the water, the window covers a part of the sky. Close by, its own size blurs it.
    float covers = lamp.w * front / (d2 + lamp.w);
    if (1.0 - c * c > c * c * 20.0 * (variance + covers * 0.08)) continue;
    float bright = covers * uSeaLampGain * glitter(n, eye, toLamp, variance + covers * 0.08, ahead);
    // A mirror is never brighter than the lamp itself.
    sum += uSeaLampLight[i].rgb * bright / (1.0 + bright);
  }
  return uWindowLight * sum;
}

/** What the waves do at the edge of the land. */
struct Shore {
  float sea; // height above the water as it stands right now
  float depth; // of the water, in meters
  float foam;
  float film; // how much water the last wave has left on the ground
  float damp; // how wet the ground below is
  vec2 slope; // of the wave that arrives
  float lost; // square of the slope that is too small to see
  float thin; // how much light shines through its top
  float lump; // bumps of its foam
  float free; // share of the waves of the open sea
  float murk; // how much sand the breakers have stirred up
  float salt; // what stays on the ground where a sea has dried
};

/** A place on the sea and two level directions there, as on a map whose middle is the settlement. */
struct Chart {
  vec2 at;
  vec3 east;
  vec3 south;
};
/**
 * Near the settlement, x and z are the way along the sea. Farther around the globe they fall short of
 * it, and patterns laid out by them would be drawn out into streaks. So there it is the arc that counts.
 */
Chart chartOf(vec3 p, vec3 up) {
  float beside = length(p.xz);
  if (beside < 8000.0 && up.y > 0.0) {
    vec3 east = normalize(vec3(1.0, 0.0, 0.0) - up * up.x);
    return Chart(p.xz, east, cross(east, up));
  }
  vec2 way = p.xz / max(beside, 1.0);
  vec3 outward = vec3(way.x * up.y, -length(up.xz), way.y * up.y);
  vec3 around = vec3(-way.y, 0.0, way.x);
  vec2 arc = way * uRadius * atan(length(up.xz), up.y);
  vec2 at = up.y > 0.0 ? mix(p.xz, arc, smoothstep(8000.0, 16000.0, beside)) : arc;
  return Chart(at, outward * way.x - around * way.y, outward * way.y + around * way.x);
}

/**
 * The light that comes from the sea to the eye.
 *
 * \`depth\` is the depth of the water in meters, \`bed\` the color of the ground below it, and
 * \`level\` the light that falls on level water. \`shore\` is what the edge of the land adds.
 */
vec3 waterAt(vec3 p, vec3 up, vec3 eye, float away, vec3 bed, vec3 planet, Light level, Shore shore) {
  float depth = shore.depth;
  Chart chart = chartOf(p, up);
  vec3 east = chart.east;
  vec3 south = chart.south;
  float steepness = max(dot(up, eye), 0.012);
  vec2 toward = vec2(dot(eye, east), dot(eye, south));
  toward /= max(length(toward), 1e-4);
  float foot = away / uPixelsPerRadian;
  vec2 across = vec2(-toward.y, toward.x) * foot;
  vec2 along = toward * foot / steepness;

  // Gusts roughen the sea in patches. Seen from high above, they are all that is left of the waves.
  float middle = foot / sqrt(steepness);
  vec2 lee = vec2(dot(chart.at, uSeaWind), dot(chart.at, vec2(-uSeaWind.y, uSeaWind.x)));
  float gust = noiseAt(vec3(lee.x / 2600.0, 0.31, lee.y / 900.0), middle / 900.0).r * 0.6 + noiseAt(planet / 9300.0, middle / 9300.0).g * 0.4;
  gust = mix(0.55, 1.45, gust);
  Waves waves = wavesAt(chart.at, across, along, away, depth, shore.free, gust);
  waves.slope += shore.slope;
  waves.lost += shore.lost;

  vec3 n = normalize(up - east * waves.slope.x - south * waves.slope.y);
  // A wave that turns away from the eye is hidden by the one before it.
  float turned = dot(n, eye);
  if (turned < 0.04) n = normalize(n + eye * (0.04 - turned));
  float ahead = clamp(dot(n, eye), 0.02, 1.0);
  float variance = 0.5 * waves.lost + 1e-5;
  float spread = sqrt(variance);

  // Where only low sight lines meet the sea, they meet the sides of the waves that lean toward the eye.
  vec3 leaning = normalize(n + (eye - up * dot(eye, up)) * spread * 1.1 * (1.0 - ahead));
  vec3 mirrored = reflect(-eye, leaning);
  float climb = dot(mirrored, up);
  mirrored = normalize(mirrored + up * (max(climb, 0.0) + 0.02 - climb));
  float share = mirrorShare(ahead, spread);
  vec3 sky = skyToward(p - uCenter, mirrored, spread);
  // The night sky is brighter on one side, as it is for the ground.
  float side = 0.5 + 0.5 * dot(mirrored, uNightSide);
  sky += uNight * (0.05 + 0.4 * side * side * side);
  vec3 light = sky * share;

  // The star. Its light arrives as the ground gets it, so clouds and hills hold it back here too.
  float sine = dot(up, uStarDirection);
  if (sine > 0.002) {
    light += level.beam * glitter(n, eye, uStarDirection, variance + 4e-5, ahead);
  }
  light += lampsOnWater(p, n, eye, ahead, variance);

  // What comes back out of the water: a little blue from the deep, or the bed where it is shallow.
  vec3 clear = exp(-uSwallow * depth * 2.2);
  vec3 body = mix(uSeaColor, bed, clear);
  body = mix(body, bed * 1.15, shore.murk * (1.0 - clear));
  // Low light shines through the thin tops of the waves.
  float behind = pow(max(dot(-eye, uStarDirection), 0.0), 3.0) * smoothstep(0.3, 2.0, waves.crest);
  body += uSeaColor * vec3(0.7, 1.3, 1.0) * (behind * 0.9 * (1.0 - clear) + shore.thin * (0.5 + 2.0 * behind));
  light += reflected(body, level) * (1.0 - share);

  // Whitecaps stand on the highest crests. What is too small to see counts as a share.
  float foam = 0.0;
  float blur = sqrt(waves.blind * waves.blind + 0.02);
  if (uCaps.y > 1e-5 && bellAbove(uCaps.x, waves.crest + 0.57, blur) > 0.002) {
    vec4 fine = noiseAt(vec3(lee.x / 2.3, uCaps.w * 4.0, lee.y / 3.1), middle / 2.3);
    float torn = noiseAt(vec3(lee.x / 9.0, uCaps.w * 2.0, lee.y / 21.0), middle / 9.0).r * 0.55 + fine.g * 0.45;
    // It is thick at the crest and thin at its torn edge.
    foam = bellAbove(uCaps.x, waves.crest + (torn - 0.62) * 1.5, blur) * gust * (0.45 + 0.7 * smoothstep(0.15, 0.85, fine.a));
    // Close by, foam is a net of bubbles with holes in it.
    float holes = noiseAt(vec3(lee.x / 0.9, uCaps.w * 6.0, lee.y / 0.6), middle / 0.6).b * 0.6
      + noiseAt(vec3(lee.x / 0.23, 0.7, lee.y / 0.17), middle / 0.17).g * 0.4;
    foam *= mix(1.0, 0.35 + 0.75 * smoothstep(0.1, 0.9, holes), smoothstep(0.3, 0.06, middle));
  }
  // Where the waves line up toward the shore, they break in long lines instead.
  foam *= smoothstep(0.25, 0.85, shore.free);
  if (uRipple.z > 1e-4) {
    // A strong wind draws old foam out into long lines.
    float line = noiseAt(vec3(lee.x / 420.0, 0.13, lee.y / 26.0), middle / 26.0).r * 0.62
      + noiseAt(vec3(lee.x / 90.0, 0.57, lee.y / 9.0), middle / 9.0).g * 0.38;
    float thin = smoothstep(4.0, 0.6, foot / steepness);
    foam += uRipple.z * mix(0.06, 0.4 * smoothstep(0.6, 0.86, line), thin) * smoothstep(1.0, 6.0, depth);
  }
  foam = clamp((foam * 0.8 + shore.foam) * uCaps.z, 0.0, 0.94);
  // Foam is a rough, white thing that stands in the light with the wave below it.
  float faces = dot(normalize(up - (east * shore.slope.x + south * shore.slope.y) * 0.8), uStarDirection) / max(sine, 0.08);
  level.star *= mix(1.0, clamp(faces, 0.25, 1.7), step(0.0, sine)) * (1.0 + 0.9 * shore.lump);
  level.sky *= (1.0 - 0.3 * min(length(shore.slope), 1.0)) * (1.0 + 0.5 * shore.lump);
  return mix(light, reflected(vec3(0.72, 0.75, 0.77), level), foam);
}

/** Change of a value per meter along x and z, from its change between pixels. */
vec2 fallOf(vec2 at, float value) {
  vec2 a = dFdx(at);
  vec2 b = dFdy(at);
  float area = a.x * b.y - a.y * b.x;
  vec2 change = vec2(dFdx(value), dFdy(value));
  return vec2(change.x * b.y - change.y * a.y, change.y * a.x - change.x * b.x) / (abs(area) < 1e-9 ? 1e-9 : area);
}

/** Share of white in a net of bubbles of which only \`share\` is left. */
float netOf(vec2 at, float share, float size, float seed, float foot) {
  if (share <= 0.03) return 0.0;
  // Thin walls stay longest, so old foam is a net with growing holes.
  float wide = 1.0 - noiseAt(vec3(at.x / (9.0 * size), seed + uCaps.w * 2.0, at.y / (9.0 * size)), foot / (9.0 * size)).b;
  float fine = 1.0 - noiseAt(vec3(at.y / (2.3 * size), seed - uCaps.w * 4.0, at.x / (2.3 * size)), foot / (2.3 * size)).b;
  float web = wide * 0.55 + fine * 0.45;
  float near = smoothstep(0.03, 0.008, foot / size);
  // Close by, every wall of it is made of bubbles.
  near *= smoothstep(0.08, 0.35, share);
  if (near > 0.0) web = mix(web, web * 0.62 + 0.38 * (1.0 - noiseAt(vec3(at.x / (0.62 * size), seed + 0.41, at.y / (0.62 * size)), foot / (0.62 * size)).b), near);
  float soft = mix(0.2, 0.55, smoothstep(0.02, 0.4, foot / size));
  return smoothstep(1.0 - share - soft, 1.0 - share + soft, web) * smoothstep(0.03, 0.5, share);
}

/**
 * What stones do to the water that hits them: foam on the side of the waves, which bursts when one
 * arrives, two lines of eddies behind them, and a pool in the hollow that the water has dug.
 */
vec2 aroundStones(vec2 at, vec2 ahead, float since, float tall) {
  vec2 sum = vec2(0.0);
  for (int i = 0; i < uStones; i++) {
    vec4 stone = uStone[i];
    vec2 to = at - stone.xy;
    float r = length(to);
    if (r > stone.z * 7.0 + 1.0) continue;
    float front = dot(to, ahead);
    float side = abs(dot(to, vec2(-ahead.y, ahead.x)));
    float hit = smoothstep(0.35, -0.8, front / max(r, 0.01));
    float burst = exp(-since / 1.4) * smoothstep(0.05, 0.7, tall);
    float wide = 0.14 + stone.z * (0.25 + 1.1 * burst);
    float ring = smoothstep(wide, 0.0, r - 0.85 * stone.z) * (0.4 + 0.6 * max(hit, burst));
    float line = 0.1 + 0.22 * stone.z + 0.07 * max(front, 0.0);
    float eddies = step(0.0, front) * smoothstep(stone.z * 6.5, 0.0, front) * smoothstep(line, 0.0, abs(side - 0.8 * stone.z - 0.08 * front));
    sum.x = max(sum.x, stone.w * max(ring, 0.65 * eddies));
    sum.y = max(sum.y, stone.w * smoothstep(1.9, 1.3, length(to + ahead * 0.35 * stone.z) / stone.z));
  }
  return sum;
}

/** The sea at its edge: waves arrive, break, climb the beach, and leave it wet. */
Shore shoreAt(vec2 at, float lift, vec4 coast, vec2 fall, float edge, float away, vec3 eye) {
  float sea = coast.x;
  // The map knows which bays the waves reach. Beyond it, only the way that the beach faces tells. The
  // film sees no such beach from nearby and keeps the waves that it has.
  float steep = length(fall);
  float faces = dot(fall, uPlane.xy) / max(steep * length(uPlane.xy), 1e-9);
  // Triangles are large there. One that lies nearly flat in the water is no shelf but a gap in what
  // is known, and waves all over it would show its outline.
  if (uFree.w > 0.0) coast.z *= mix(1.0, smoothstep(-0.4, 0.4, faces) * smoothstep(0.1, 0.5, steep / max(uRun.w, 1e-3)), coast.w);
  float reach = coast.z;
  float depth = max(-sea, 0.0);
  Shore shore = Shore(sea, depth, 0.0, 0.0, 0.0, vec2(0.0), 0.0, 0.0, 0.0, freeSwell(depth, coast), 0.0, 0.0);
  if (reach <= 0.001 || sea > 9.0 || depth > 4.5 * uTrain.w) return shore;

  float foot = away / uPixelsPerRadian;
  vec2 march = marchAt(at, coast, fall);
  float number = max(length(march), 1e-4);
  vec2 ahead = march / number;
  vec2 toward = eye.xz / max(length(eye.xz), 1e-4);
  // How much of a wave one pixel covers, along its way.
  float middle = foot / sqrt(max(eye.y, 0.04));
  float reachOut = foot * mix(1.0, 1.0 / max(eye.y, 0.04), abs(dot(ahead, toward)));
  float narrow = reachOut * number * 1.3;
  // Its front line is never as even as its way.
  float torn = noiseAt(vec3(at.x / 3.1, uCaps.w * 8.0 + lift / 2.6, at.y / 3.1), middle / 3.1).a * 0.6 + noiseAt(vec3(at.y / 0.9, 0.4 - uCaps.w * 12.0 + lift / 0.8, at.x / 0.9), middle / 0.9).r * 0.4;
  coast.y += (noiseAt(vec3(at.x / 23.0, uCaps.w, at.y / 23.0), middle / 23.0).r - 0.5) * 0.05 + (torn - 0.5) * 0.02;
  float pushed = pushedUp(depth, reach);
  Roll roll = rollAt(at, depth + pushed, coast.y, reach, narrow);
  // Waves that come in at a slant break in short pieces, one like the other. From far away, a row of
  // them would look like the teeth of a comb, so there it turns into an even line earlier.
  float slanted = uFree.w > 0.0 ? coast.w * smoothstep(0.95, 0.6, faces) : 0.0;
  float seen = 1.0 - smoothstep(0.25, 0.6, narrow * (1.0 + 5.0 * slanted));
  float seconds = uPlane.z;

  // Water that has just broken is a white wall with a carpet of foam behind it.
  float past = (roll.past - roll.front) * seconds;
  float n = floor(momentAt(depth + pushed, coast.y));
  float earlier = pow(tallOf(n - 1.0, at) * uTrain.y * reach * uTrain.z, 0.8) + 0.02;
  float before = smoothstep(1.02, 0.8, (depth + pushed) / earlier);
  float lasts = 0.8 + 2.2 * sqrt(max(roll.tall, 0.0));
  float carpet = max(past > 0.0 ? roll.broken * exp(-past / lasts) : 0.0, before * exp(-(past + seconds) / lasts));
  // It rides on with each wave and slides back behind it.
  float swing = roll.past < roll.front + 0.25 ? smoothstep(0.0, roll.front + 0.25, roll.past) : 1.0 - smoothstep(roll.front + 0.25, 1.0, roll.past);
  vec2 rides = at - ahead * swing * min(0.07 / number, 3.0) * smoothstep(0.2, -0.8, sea);
  float foam = 0.8 * netOf(rides, carpet * 0.9, 1.0, 0.17, middle);
  // The wall itself: thick at the top, torn at its foot.
  float up = clamp(roll.past / max(roll.front, 1e-3), 0.0, 1.0);
  float wall = roll.past < roll.front ? smoothstep(0.15, 0.75, up + (torn - 0.5) * 0.7 - 0.5 * (1.0 - roll.broken)) : smoothstep(0.09, 0.0, roll.past - roll.front + (torn - 0.5) * 0.06);
  float white = wall * smoothstep(0.0, 0.6, roll.broken - 0.5 * torn);
  foam = max(foam, white * (0.72 + 0.35 * torn));
  shore.lump = white * (torn - 0.5);
  vec2 stones = vec2(0.0);
  if (uStones > 0 && foot < 0.5 && sea > -3.0 && sea < 1.5) {
    stones = aroundStones(at, ahead, past > 0.0 ? past : past + seconds, roll.tall);
    foam = max(foam, 0.9 * netOf(at * 1.5 - ahead * swing, stones.x, 0.55, 0.61, middle));
  }
  // Lines narrower than a pixel turn into an even, faint white.
  float ends = 1.1 * uTrain.w;
  float mean = 0.3 * reach * clamp((min(depth + 0.5 * edge, ends) - max(depth - 0.5 * edge, 0.0)) / edge, 0.0, 1.0);
  // Beyond the map the bottom has corners, and an even band down to one depth would show them.
  if (uFree.w > 0.0) mean *= mix(1.0, 2.0 * pow(clamp(1.0 - depth / ends, 0.0, 1.0), 2.0), coast.w);
  shore.foam = mix(mean, foam, seen);
  shore.slope = -roll.rise * march * seen;
  shore.slope *= min(1.0, 1.6 / max(length(shore.slope), 1e-3));
  shore.lost = 0.05 * roll.broken + 0.5 * roll.rise * roll.rise * number * number * (1.0 - seen);
  shore.thin = smoothstep(0.35, 0.95, up) * step(roll.past, roll.front + 0.06) * smoothstep(0.1, 0.8, roll.tall) * (1.0 - roll.broken);

  // Breakers stir up the sand. It drifts in clouds, and the open sea stays clear.
  float cloudy = noiseAt(vec3(at.x / 46.0, uCaps.w, at.y / 46.0), middle / 46.0).g;
  // Only the wind of a storm raises enough of it to turn all of the surf gray.
  float raised = mix(0.3, 0.8, smoothstep(0.004, 0.04, uCaps.y)) * smoothstep(0.1, 0.9, uTrain.y * reach);
  shore.murk = raised * smoothstep(1.9, 0.2, depth / ends + (cloudy - 0.5) * 0.9);

  float level = pushed + roll.height;
  shore.depth = max(depth + level, 0.0);
  if (sea > -1.0) {
    // On the beach, a sheet of water runs up, gets thin, and sinks back.
    float ragged = (noiseAt(vec3(at.x / 5.3, 0.71, at.y / 5.3), middle / 5.3).r - 0.5) * 0.05 + (noiseAt(vec3(at.x / 1.3, 0.37, at.y / 1.3), middle / 1.3).g - 0.5) * 0.012;
    float place = sea + ragged * smoothstep(0.0, 0.1, sea);
    float edge = foot * uRun.w * mix(1.0, 1.0 / max(eye.y, 0.04), 0.7);
    float still = uRun.x * reach;
    float top = climbAt(at, coast.y, reach);
    float base = still + rollAt(at, still, coast.y, reach, narrow).height;
    float dry = place - top;
    if (sea > 0.0) {
      shore.sea = dry;
      shore.depth = max(base, 0.02) * clamp(1.0 - place / max(top, 1e-3), 0.0, 1.0);
      shore.slope = vec2(0.0);
      shore.thin = 0.0;
    } else shore.sea = -max(shore.depth, 0.01);
    float beach = smoothstep(-0.05, 0.02, sea);
    float sheet = 0.0;
    float line = 0.0;
    for (int i = 0; i < 3; i++) {
      float phase = uTrain.x - coast.y;
      float which = floor(phase) - float(i);
      float share = (phase - which) / uRun.z;
      float peak = still + reach * uRun.y * climbOf(which, at);
      float now = still + (peak - still) * max(4.0 * share * (1.0 - share), 0.0);
      float apart = (now - place) / max(uRun.w, 0.01);
      // White at the tip while it climbs, a thin net while it drains.
      if (share < 1.0) {
        float climbs = 1.0 - smoothstep(0.32, 0.62, share);
        sheet = max(sheet, step(place, now) * max(climbs * mix(0.4, 0.86, smoothstep(5.0, 0.3, apart)), 0.42 * (1.0 - share) + 0.5 * smoothstep(1.4, 0.2, apart) * (1.0 - share)));
      }
      // The water leaves a line where it has turned, and then the ground dries.
      float since = max(share - 0.5, 0.0) * uRun.z * seconds;
      float side = (peak - place) / max(uRun.w, 0.01);
      if (share > 0.5) line = max(line, exp(-since / 7.0) * smoothstep(0.5 + reachOut, 0.08, abs(side - 0.25)));
      float covered = smoothstep(-edge, edge + 0.002, peak - place);
      float left = 0.5 + 0.5 * sqrt(clamp((peak - place) / max(peak - still, 1e-3), 0.0, 1.0));
      float bared = max(share - left, 0.0) * uRun.z * seconds;
      if (share > left) shore.film = max(shore.film, covered * exp(-bared / 5.0));
      // Its edge blurs while it dries.
      if (share > 0.5) shore.damp = max(shore.damp, 0.9 * smoothstep(-edge - 0.012 * since, edge + 0.002 + 0.012 * since, peak - place));
    }
    // In the hollow at the foot of a stone, water stays when the wave has gone.
    shore.film = max(shore.film, stones.y * smoothstep(0.1, 0.4, shore.damp));
    float swash = max(0.9 * netOf(rides * 1.7, max(sheet, 0.8 * stones.x), 0.55, 0.53, middle), 0.0);
    float residue = netOf(at * 1.3, line * 0.8, 0.4, 0.29, middle);
    shore.foam = mix(shore.foam, dry < 0.0 ? max(swash, residue) : residue, beach);
    // Below the highest wave of the day, the ground never dries.
    shore.damp = max(shore.damp, 0.88 * smoothstep(still + 1.5 * uRun.y * reach, still + 0.85 * uRun.y * reach, place));
  }
  return shore;
}

/** A bell around 0 with a width of about 1. */
float bellOf(float x) { return exp(-x * x); }

/**
 * How much of a place the waves have smoothed since the last storm. What the wind and people have
 * pressed into the ground ends there, and so does the snow, because salt water melts it.
 */
float washed(vec4 coast) { return smoothstep(1.5, 0.95, coast.x / max(uRipple.w * coast.z, 0.12)); }

/** Share of the stones from the hills that still shows. Waves bury them in the sand that they move. */
float unburied(vec4 coast) {
  float climbs = uRipple.w * coast.z;
  return climbs < 0.12 ? 1.0 : smoothstep(0.35, 1.1, coast.x / climbs);
}

/**
 * Stones that waves have rolled until they were round, at most one per cell: slope of its side,
 * share of the pixel, and shade. Around it, a share below 0 tells how much light it takes away.
 */
vec4 cobble(vec2 at, float cell, float share, float foot) {
  float keep = seen(cell * 0.6, foot);
  if (keep <= 0.0 || share <= 0.0) return vec4(0.0);
  vec2 home = floor(at / cell);
  vec3 lot = hash3(home + cell * 3.1);
  if (lot.z > share) return vec4(0.0);
  // A stone wider than a hand would look like a coin, because this only bends the light.
  float radius = mix(0.14, 0.3, lot.x * lot.x);
  vec2 to = at / cell - home - mix(vec2(radius), vec2(1.0 - radius), fract(lot.xy * 7.7));
  vec2 turn = vec2(cos(lot.y * 6.28), sin(lot.y * 6.28));
  vec2 lies = vec2(dot(to, turn), dot(to, vec2(-turn.y, turn.x)) * mix(1.0, 1.6, lot.y)) / radius;
  float d = length(lies);
  float soft = foot / (cell * radius);
  float inside = smoothstep(1.0 + soft, 1.0 - soft, d);
  vec2 slope = -1.3 * (turn * lies.x + vec2(-turn.y, turn.x) * lies.y) * min(d, 1.0) * inside;
  return vec4(slope, inside - 0.6 * (1.0 - inside) * smoothstep(1.45, 1.0, d), fract(lot.x * 13.7)) * vec4(keep, keep, keep, 1.0);
}

/**
 * What the sea does to the ground: it soaks what the last waves have reached, and sorts what lies
 * there. Where waves break, only pebbles stay. The sheet that climbs the beach carries sand, and
 * drops the last of what it holds in a thin line where it turns. Storms carry stones up, and cut a
 * step into the beach, because the water that comes back is too weak to take them along.
 */
void wash(vec3 p, vec4 coast, vec2 fall, float foot, float away, inout Shore shore, inout vec3 n, inout float open, inout Cover cover, inout Land land) {
  float sea = coast.x;
  float reach = coast.z;
  // Seen from far away, the damp ground is a line that belongs to the coast.
  float rim = mix(0.4, 6.0, smoothstep(1500.0, 7000.0, away * uFree.x));
  float highest = uRipple.w * reach;
  float calm = smoothstep(0.35, 0.1, highest);
  float wide = noiseAt(vec3(p.x / 37.0, 0.83, p.z / 37.0), foot / 37.0).r;
  float ragged = noiseAt(vec3(p.x / 6.1, 0.27, p.z / 6.1), foot / 6.1).a;
  cover.damp = max(cover.damp, max(shore.damp, 0.8 * smoothstep(rim, 0.0, sea + (ragged - 0.5) * 0.08)));
  if (sea > 4.0 || sea < -2.5 || away * uFree.x > 3000.0) return;
  vec2 landward = fall / max(length(fall), 1e-4);

  if (calm > 0.0) {
    // Without waves, the water has sunk without a sound, and each time it stood still it left a line.
    float place = sea / 0.17 + (wide - 0.5) * 0.9 + (ragged - 0.5) * 0.25;
    float ring = place - floor(place);
    float older = floor(place);
    float mark = bellOf((ring - 0.5) / 0.1) * step(0.0, place) * exp(-older * 0.75) * (0.55 + 0.45 * sin(older * 2.4 + 0.5));
    shore.salt = max(shore.salt, 0.55 * calm * mix(mark, 0.12, smoothstep(0.02, 0.4, foot * uRun.w / 0.05)) * smoothstep(1.4, 0.4, sea));
  }
  if (highest < 0.12) return;

  float place = sea / highest + (wide - 0.5) * 0.3 + (ragged - 0.5) * 0.14;
  // Pebbles lie where the waves break on the beach, and in the line of the last storm.
  float bar = 0.9 * bellOf((sea + 0.12 + (wide - 0.5) * 0.3) / 0.16) * smoothstep(0.35, 0.6, wide + 0.3 * ragged);
  float line = bellOf((place - 1.0) / 0.11) + 0.6 * bellOf((place - 0.63) / 0.05) * smoothstep(0.35, 0.65, wide);
  // Both gather in heaps with clean sand between them. A few stones lie apart.
  line *= 0.1 + 0.9 * smoothstep(0.35, 0.7, ragged);
  float share = clamp(max(line, bar) + 0.012 * step(sea, highest), 0.0, 1.0);
  if (share > 0.02) {
    // The strongest waves carry the largest ones, and leave them highest.
    vec4 one = cobble(p.xz + 1.7, 0.25, share * mix(0.15, 0.85, smoothstep(0.55, 0.95, place)), foot);
    vec4 two = cobble(p.xz + 7.7, 0.14, share, foot);
    if (abs(two.z) > abs(one.z) && one.z < 0.5) one = two;
    n = normalize(n - vec3(one.x, 0.0, one.y));
    open *= 1.0 + min(one.z, 0.0);
    // They lie one by one. From afar, only the share that they cover is left.
    float covers = max(one.z, 0.55 * share * (1.0 - seen(0.11, foot)));
    if (covers > land.stone) {
      land.stone = covers;
      land.shade = mix(0.35, one.w, max(one.z, 0.0));
    }
  }

  // Foam that a storm beats out of the sea lies on the sand in flakes. Gusts push them on, inland.
  float stormy = smoothstep(0.012, 0.06, uCaps.y) * uCaps.z * smoothstep(0.6, 0.1, foot);
  if (stormy > 0.0 && place < 2.2) {
    vec2 blown = p.xz - uFoamDrift - uSeaWind * 0.5 * sin(HALF_TURN * 10.0 * uCaps.w + p.x * 0.13);
    float heaps = noiseAt(vec3(blown.x / 7.0, 0.43, blown.y / 7.0), foot / 7.0).r;
    float flakes = noiseAt(vec3(blown.x / 0.8, 0.91, blown.y / 0.8), foot / 0.8).b * 0.5 + noiseAt(vec3(blown.x / 0.23, 0.17, blown.y / 0.23), foot / 0.23).a * 0.5;
    float covered = 0.62 * stormy * smoothstep(2.2, 0.9, place) * smoothstep(0.35, 0.7, heaps);
    shore.salt = max(shore.salt, 0.85 * smoothstep(0.98 - covered, 1.22 - covered, flakes) * step(0.02, covered));
  }

  // The step that the last storm has cut.
  float cut = bellOf((place - 0.9) / 0.035) * smoothstep(0.45, 0.62, wide) * smoothstep(1.2, 0.2, foot);
  n = normalize(n - vec3(landward.x, 0.0, landward.y) * 0.9 * cut);
  open *= 1.0 - 0.35 * cut;
  if (foot > 0.3) return;

  // Each wave leaves an arc of dark grains where it turned. One that climbs higher wipes it out.
  float still = uRun.x * reach;
  float marks = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float arcs = abs(sin(p.x * (0.11 + 0.023 * k) + p.z * (0.09 - 0.031 * k) + k * 2.1 + 2.0 * wide));
    float peak = still + uRun.y * reach * (0.78 + 0.17 * k + 0.3 * arcs) + (ragged - 0.5) * 0.03;
    marks = max(marks, (1.0 - 0.25 * k) * bellOf((sea - peak) / max(0.05 * uRun.w, 1.4 * foot * uRun.w + 0.001)));
  }
  float grains = noiseAt(vec3(p.x / 0.6, 0.71, p.z / 0.6), foot / 0.6).a;
  land.shade = mix(land.shade, 0.2, step(land.stone, 0.01));
  land.stone = max(land.stone, 0.6 * marks * smoothstep(0.35, 0.65, grains) * smoothstep(0.3, 0.05, foot));

  // Water that drains out of the sand combs it, down the slope.
  float close = smoothstep(0.05, 0.01, foot) * cover.damp * step(0.0, sea);
  if (close <= 0.0) return;
  vec2 aside = vec2(-landward.y, landward.x);
  vec3 comb = vec3(dot(p.xz, aside) / 0.9, 0.19, dot(p.xz, landward) / 4.5);
  float ridge = noiseAt(comb + vec3(0.02, 0.0, 0.0), foot / 0.9).g - noiseAt(comb - vec3(0.02, 0.0, 0.0), foot / 0.9).g;
  n = normalize(n - vec3(aside.x, 0.0, aside.y) * ridge / 0.036 * 0.012 * close);
}

/** Light that a film of water on the beach throws to the eye: the sky, and the star. */
vec3 filmLight(vec3 p, vec3 up, vec3 eye, Light level) {
  float ahead = clamp(dot(up, eye), 0.02, 1.0);
  vec3 mirrored = reflect(-eye, up);
  vec3 light = skyToward(p - uCenter, mirrored, 0.03) * mirrorShare(ahead, 0.05);
  float sine = dot(up, uStarDirection);
  if (sine > 0.002) light += level.star / max(sine, 0.004) * glitter(up, eye, uStarDirection, 0.0016, ahead);
  return light;
}
`;
