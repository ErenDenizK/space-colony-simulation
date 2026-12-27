/** Full-screen passes: air, composition, glow, and the final image. */

import { AIR, CLOUDS, LAY, SHADE_MAP, STAR_SHADOW } from './air.ts';
import { CLOUD_DECK } from './cloud-deck.ts';

export const SCREEN_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const RAY = /* glsl */ `
uniform vec3 uEye;
uniform vec4 uFree; // for a free eye: how much closer its lens makes things look, meters of air left out before it, height of the ground there, and how steeply it looks down, above 0
uniform vec3 uFreeUp; // way up at the place that the eye looks at
uniform mat4 uRay; // from clip space to a direction, without the camera's position
uniform vec2 uClip; // near, far
vec3 rayAt(vec2 uv) {
  vec4 far = uRay * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  return normalize(far.xyz / far.w);
}
/**
 * Meters before a free eye whose air is left out. They end at one height all over the picture, or
 * its upper edge would drown in haze while its lower one had none.
 */
float airless(vec3 ray) { return uFree.y * clamp(uFree.w / max(-dot(ray, uFreeUp), 0.001), 0.6, 1.6); }
/** Distance along the view axis for a stored depth. */
float axisDistance(float depth) {
  float z = depth * 2.0 - 1.0;
  return 2.0 * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x));
}
`;

/** Lies behind everything, also behind the stars and the bodies between them. */
export const GALAXY_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

/**
 * The disc of our galaxy, on the same great circle as the crowd of its stars. Lanes of dust lie in
 * front of it. Whatever has no light of its own shows as a dark shape against it.
 */
export const GALAXY_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform mat4 uSkyTurn; // how the sky of fixed stars has turned
uniform vec3 uNight;
uniform highp sampler3D uNoise;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
vec3 galaxy(vec3 ray) {
  const vec3 POLE = vec3(-0.657, 0.5026, 0.5619);
  const vec3 CORE = vec3(-0.628, 0.05, -0.777);
  float off = dot(ray, POLE);
  vec4 wide = textureLod(uNoise, ray * 1.3, 0.0) * 0.55 + textureLod(uNoise, ray * 3.1 + 0.4, 0.0) * 0.45;
  vec4 fine = textureLod(uNoise, ray * 7.3 + 0.3, 0.0) * 0.6 + textureLod(uNoise, ray * 17.0, 0.0) * 0.4;
  float bent = off + (wide.r - 0.5) * 0.05;
  float toCore = 0.5 + 0.5 * dot(ray, CORE);
  float disc = exp(-bent * bent / mix(0.012, 0.05, toCore * toCore));
  float dust = smoothstep(0.05, 0.0, abs(bent + (fine.g - 0.5) * 0.07 - 0.01)) * smoothstep(0.25, 0.75, wide.g * 0.5 + fine.r * 0.5);
  float clumps = 0.7 + 0.9 * (fine.r * 0.6 + wide.b * 0.4 - 0.4);
  vec3 tint = mix(vec3(0.75, 0.85, 1.1), vec3(1.25, 1.0, 0.8), toCore * toCore * disc);
  return dot(uNight, vec3(0.333)) * tint * disc * clumps * (1.0 - 0.8 * dust) * (0.35 + 1.5 * toCore * toCore);
}
void main() {
  outColor = vec4(galaxy(transpose(mat3(uSkyTurn)) * rayAt(vUv)) * 0.55, 0.0);
}
`;

/** Marches through the air once per pixel. Writes light gained and light kept. */
export const AIR_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${AIR}
${CLOUDS}
${RAY}
#define STEPS __STEPS__
#define CLOUD_STEPS __CLOUD_STEPS__
#define GLOWS 6
uniform sampler2D uDepth;
uniform vec3 uForward;
${STAR_SHADOW}
uniform vec4 uLow; // extinction at the ground, height, how far it scatters forward, extinction of spray
uniform vec3 uLowColor;
uniform vec4 uNoonHaze; // under a high star: extinction at the ground, height, share of the haze that has sunk into it, how often whirls draw up dust
#ifndef CLOUD_DECK
uniform vec3 uPlain;
#endif
uniform vec3 uFrostColor;
uniform float uFrost;
uniform vec3 uNoonColor;
uniform sampler2D uCloudShade; // see WEATHER
${SHADE_MAP}
uniform float uFogBanks; // how much of the haze is fog of a storm, from 0 to 1
uniform vec3 uShells[2]; // height, thickness, optical depth
uniform vec4 uLampPosition; // xyz, strength
uniform mat4 uLampMatrix;
uniform highp sampler2DShadow uLampShadow; // see LIGHT
uniform sampler2D uPools;
uniform vec4 uPoolArea;
uniform vec3 uWindowLight;
uniform vec2 uWind;
uniform vec4 uGlow[GLOWS]; // position, softness
uniform vec3 uGlowLight[GLOWS];
uniform float uExposure;
/** Brightness, as the eye sees it, that lit haze only approaches: near the ground and from orbit. */
const vec2 GLOW_LIMIT = vec2(0.006, 0.05);
uniform float uGlowBoost;
${LAY}
uniform vec4 uCrater; // middle of the lava lake that the town sees, and its radius, or 0
uniform vec3 uCraterLean; // way that its steam drifts for each meter it rises
uniform vec3 uCraterLight; // what the lake gives off
uniform vec4 uOpening; // where a free eye looks through the clouds, and how wide they open for it, or 0
in vec2 vUv;
layout(location = 0) out vec4 outLight;
layout(location = 1) out vec4 outKept;

/**
 * Where the way through the air begins. A narrow lens stands far away and makes things look close.
 * The air before the place where the usual lens would stand is left out, or it would lie over the
 * picture as a veil.
 */
vec3 airEye;

/** Enter and exit distances of a sphere around the planet's center. */
vec2 sphere(vec3 from, vec3 ray, float radius) {
  float b = dot(from, ray);
  // Written this way, it stays exact for large radii.
  vec3 nearest = from - ray * b;
  float inside = radius * radius - dot(nearest, nearest);
  if (inside < 0.0) return vec2(1.0, -1.0);
  float root = sqrt(inside);
  return vec2(-b - root, -b + root);
}

/** \`share\` is what haze takes from the light on this step. */
float hazePattern(vec3 p, float height, float share) {
  // Haze gathers in slow banks near the ground and evens out higher up.
  float low = max(exp(-height / (uHazeHeight * 1.4)) * 1.02 - 0.02, 0.0) * smoothstep(0.0002, 0.0008, share);
  if (low <= 0.0) return 1.0;
  float bank = texture(uNoise, (p + uDrift) / vec3(5200.0, 2600.0, 5200.0)).g;
  if (uFogBanks > 0.0) {
    // Fog lies in flat banks, one above the other, with clearer air between them.
    float layers = texture(uNoise, (p + uDrift * 2.0) / vec3(2300.0, 390.0, 2300.0)).r;
    bank = mix(bank, smoothstep(0.28, 0.72, layers), 0.75 * uFogBanks);
  }
  return mix(1.0, 0.35 + 1.3 * bank, low);
}

float farShadow(vec3 p) {
  if (uShadowOn < 0.5) return 1.0;
  vec3 at = (uShadowMatrix[3] * vec4(p, 1.0)).xyz;
  vec2 border = abs(at.xy - 0.5) * 2.0;
  float inside = 1.0 - smoothstep(0.8, 0.98, max(border.x, border.y));
  if (inside <= 0.0 || at.z >= 1.0 || at.z <= 0.0) return 1.0;
  return mix(1.0, starTap(3, at.xy, at.z), inside);
}

/** 0 near the ground and 1 in orbit, where small lumps of cloud would look like wool. */
float highAbove() { return smoothstep(4000.0, 22000.0, length(airEye - uCenter) - uRadius); }

/** Height of a deck's upper side, as a share of the layer. */
float deckTop(vec3 from, float high) {
  float over = smoothstep(0.4, 0.8, uCloud.x);
  vec3 q = from + uDrift * 1.3;
  float lumps = (textureLod(uNoise, q / 3900.0, 0.0).b - 0.5) * 0.5 * mix(1.0, 0.16, high)
    + (textureLod(uNoise, q / 1050.0, 0.0).g - 0.5) * 0.2 * (1.0 - high);
  return cloudField(normalize(from) * uRadius).y + lumps * mix(0.3, 1.0, over);
}

/** A place in the layer of clouds, and what two reads say about it. */
struct Spot {
  vec3 from;
  vec3 onSphere; // where to ask for its border
  float height; // 0 at the bottom of the layer, 1 at its top
  float grain; // meters between samples around the border
  float weather;
  float large; // size of the lumps here
  vec2 most; // border and top as \`cloudSides\` gives them, or more, but never less
};

/** Scale on which \`cloudSides\` tells how far a place lies inside. \`detail\` is 1 for the fullest lumps. */
vec3 cloudScale(vec3 sides, float detail) {
  // Lines that follow a smoothstep closely between 0.2 and 0.8.
  sides = 0.5 + (sides - 0.5) * 1.45;
  return (sides * 1.2 - (1.0 - detail) * 0.42 - 0.02) / 0.73;
}

/**
 * First look at a place. Most places hold no cloud, and mostly the map of the weather already says
 * so. \`grain\` is the distance between samples. Detail finer than that would only flicker.
 */
Spot cloudSpot(vec3 from, float grain) {
  Spot spot;
  spot.from = from;
  spot.height = (length(from) - uRadius - uCloud.z) / (uCloud.w - uCloud.z);
  // Waves as short as two steps would come and go from step to step and draw a comb.
  vec4 lumps = noiseLevel((from + uDrift * 1.3) / 3900.0, log2(grain / 30.0));
  spot.large = lumps.b;
  // Clouds end in tatters. Right above the town, the map keeps its word about the gap there: bent by
  // more than its own size, a small cloud close by would fold into ripples.
  float free = smoothstep(1200.0, 6000.0, length(from + uCenter));
  vec3 aside = vec3(lumps.r - 0.5, 0.5 - lumps.g, lumps.g - lumps.r) * mix(2600.0, 500.0, highAbove()) * free;
  spot.onSphere = normalize(from + aside) * uRadius;
  // Bent like this, the pattern changes faster along the ray than it does on the map.
  spot.grain = grain * mix(1.0, 3.0, free);
  spot.weather = cloudWeather(spot.onSphere, spot.grain);
  // Curls move the border by no more than this. See \`cloudBorder\`.
  float fine = log2(max(spot.grain, 1.0));
  float n = spot.weather + (fine - 6.6 < NOISE_FLAT ? 0.084 : 0.0) + (fine - 5.1 < NOISE_FLAT ? 0.052 : 0.0);
  float edge = 1.0 - uCloud.x;
  float border = (n - edge + 0.06) / 0.46;
  if (uFairClouds > 0.0) border = max(border, 0.72 - 2.0 * smoothstep(900.0, 5200.0, length(spot.onSphere + uCenter)));
  if (uCloud.x > 0.98) border = 1.0;
  float over = smoothstep(0.4, 0.8, uCloud.x);
  float top = mix(0.3 + 0.7 * smoothstep(0.0, 1.0, border), 1.0, over);
  spot.most = cloudScale(vec3(border, (1.0 - spot.height / top) / mix(0.55, 0.3, over), 0.0), 1.0).xy;
  return spot;
}

/**
 * Share of the clouds that is left before a free eye. They open around the line to the place that it
 * looks at. Only the picture opens: the ground keeps its shade, because there the weather goes on.
 */
float stillClosed(vec3 from) {
  if (uOpening.w <= 0.0) return 1.0;
  vec3 beside = from + uCenter - uOpening.xyz;
  beside -= uForward * dot(beside, uForward);
  return smoothstep(0.55, 1.5, length(beside) / uOpening.w);
}

/**
 * How far a place lies inside of a cloud, measured from its border, its base, and its top: 0 and less
 * is outside, 1 and more where it is densest. The least of the three counts.
 */
vec3 cloudSides(Spot spot, float grain) {
  float h = spot.height;
  vec2 field = cloudBorder(spot.onSphere, spot.grain, spot.weather);
  field.x *= stillClosed(spot.from);
  float large = spot.large;
  // Thick clouds tower and thin ones stay low, which gives a deck its hills.
  float over = smoothstep(0.4, 0.8, uCloud.x);
  float tall = clamp(field.y + (large - 0.5) * 0.5 * over * mix(1.0, 0.16, highAbove()), 0.12, 1.0);
  float base = 0.16 * (1.0 - large) * over;
  float small = noiseLevel((spot.from + uDrift * 1.3) / 1050.0, log2(grain / 8.0)).g;
  float detail = large * 0.5 + small * 0.5;
  // Seen from orbit, small lumps would look like wool. The large shapes stay.
  detail = mix(detail, 0.62, 0.72 * smoothstep(5000.0, 24000.0, length(airEye - uCenter) - uRadius));
  return cloudScale(vec3(field.x, (h - base) / 0.16, (tall - h) / (tall * mix(0.55, 0.3, over))), detail);
}

float least(vec3 v) { return min(v.x, min(v.y, v.z)); }

/** Adds up smoothstep(0.0, 1.0, u) from far below up to u. */
float cloudShare(float u) {
  return u <= 0.0 ? 0.0 : u < 1.0 ? u * u * u * (1.0 - 0.5 * u) : u - 0.5;
}
/** Mean of smoothstep(0.0, 1.0, u) on a straight way from one value to another. */
float cloudMean(float u, float v) {
  float slope = v - u;
  return abs(slope) < 0.01 ? smoothstep(0.0, 1.0, 0.5 * (u + v)) : (cloudShare(v) - cloudShare(u)) / slope;
}

/** Share of the lamps' light that a cloud sends on toward the eye. */
const float TOWN_IN_CLOUD = 0.9;

struct Cloud {
  float at;
  vec3 light;
  float kept;
};

vec3 townAt;
vec3 townLight = vec3(0.0);
/** Adds up all lamps of the colony. From inside a cloud they are one soft light. */
void gatherTown() {
  float sum = 0.0;
  townAt = vec3(0.0);
  townLight = vec3(0.0);
  for (int g = 0; g < GLOWS; g++) {
    float weight = dot(uGlowLight[g], vec3(0.333));
    townAt += (uGlow[g].xyz - uCenter) * weight;
    townLight += uGlowLight[g];
    sum += weight;
  }
  if (sum > 0.0) townAt /= sum;
}

#define PUFFS 9
/**
 * Steam over a lava lake. It stands over the mountain by day, and by night the lake lights it from
 * below. Each puff is a soft ball, whose share on a ray has a closed form.
 */
Cloud plumeOf(vec3 ray, float t1) {
  Cloud plume;
  plume.at = 1e9;
  plume.light = vec3(0.0);
  plume.kept = 1.0;
  vec3 to = uCrater.xyz - airEye;
  float lake = uCrater.w;
  float ahead = dot(to, ray);
  // Most rays pass far beside it.
  if (lake <= 0.0 || length(to - ray * ahead) > lake * 14.0) return plume;
  vec3 up = normalize(uCrater.xyz - uCenter);
  float thick = 0.0;
  vec3 light = vec3(0.0);
  for (int k = 0; k < PUFFS; k++) {
    float share = (float(k) + 0.4) / float(PUFFS);
    float rise = lake * (0.1 + 6.4 * share);
    vec3 middle = to + up * rise + uCraterLean * rise * (0.25 + share);
    float size = lake * (0.5 + 1.7 * share);
    float along = dot(middle, ray);
    vec3 beside = ray * along - middle;
    float near = exp(-dot(beside, beside) / (size * size)) * smoothstep(-0.7, 0.7, (t1 - along) / size);
    if (near < 0.002 || along < 0.0) continue;
    vec3 q = airEye + ray * along + uDrift * 2.0;
    float rough = texture(uNoise, q / (lake * 5.2)).g * 0.65 + texture(uNoise, q / (lake * 1.7)).a * 0.35;
    float part = 2.4 * near * (1.0 - share) * smoothstep(0.16, 0.86, rough + 0.34 * near - 0.12 * share);
    vec3 p = airEye + ray * along - uCenter;
    float height = length(p) - uRadius;
    float sine = dot(p, uStarDirection) / length(p);
    // The side toward the star is brighter.
    float side = 0.5 + 0.5 * dot(normalize(beside * sqrt(near) - ray * size * 0.5), uStarDirection);
    vec3 day = uStarLight * (starlightAt(height, sine) * 0.26 * (0.3 + side) + skyAt(height, sine) / PI * 0.8);
    float gap = rise / (lake * 1.5);
    light += part * (day + uNight * 0.7 + uCraterLight / (1.0 + gap * gap));
    thick += part;
  }
  if (thick <= 0.0) return plume;
  plume.at = ahead;
  plume.kept = exp(-thick);
  plume.light = light / thick * (1.0 - plume.kept);
  return plume;
}

/** What the shape of a deck and the sheet of ice above it make of the star's light on a ray. */
float cloudSlopes(vec3 from, vec3 ray, float t0, float t1) {
  // The steps are too coarse to see the slopes of a deck, so they come from its shape directly.
  float slopes = 1.0;
  float high = highAbove();
  float over = smoothstep(0.35, 0.7, uCloud.x);
  if (length(airEye - uCenter) - uRadius > uCloud.w) {
    vec3 q = from + ray * mix(t0, t1, 0.25);
    vec3 up = normalize(q);
    float sine = dot(up, uStarDirection);
    vec3 side = uStarDirection - up * sine;
    float leaning = length(side);
    if (leaning > 0.02 && sine > -0.2) {
      side /= leaning;
      float e = mix(170.0, 900.0, high);
      float rise = (deckTop(q + side * e, high) - deckTop(q - side * e, high)) / (2.0 * e);
      float wide = (deckTop(q + side * e * 3.2, high) - deckTop(q - side * e * 3.2, high)) / (6.4 * e);
      float tall = mix(1000.0, 3400.0, high);
      float tilt = -(rise * 0.6 + wide) * tall;
      slopes = mix(1.0, clamp(1.0 + tilt * leaning / max(sine, 0.25), 0.34, 1.6), max(high, over));
    }
    // The low parts of a deck lie deeper in the air and in the shade of the rest.
    slopes *= mix(1.0, 0.66 + 0.42 * smoothstep(0.2, 0.95, deckTop(q, high)), over);
    slopes *= 1.0 + over * high * clamp(cloudRelief(q) * 1.9, -0.45, 0.3);
  }
  // The sheet of ice above throws its own soft shade on the deck.
  vec3 middle = from + ray * mix(t0, t1, 0.3);
  float below = max(dot(normalize(middle), uStarDirection), 0.12);
  slopes *= exp(-veilAt(middle + uStarDirection * (uVeil.y - uCloud.w) / below) * 0.85);
  return slopes;
}

/** Meters after which the lumps of far clouds repeat. */
const float LUMPS = 2900.0;

/**
 * A cloud turns opaque within a few dozen meters, and a step is several times as long. If each step
 * had the density of one place, the near side of the cloud would lie on a few flat slices, and its
 * edges would look like combs. So between two samples, border, base, and top count as straight lines.
 * The part of the step that lies inside of all three is known exactly, and light is asked for where
 * the eye really meets the cloud. Straight up or down, a few steps are enough.
 */
Cloud marchCloud(vec3 from, vec3 ray, float t0, float t1, float cosine) {
  Cloud cloud;
  cloud.at = t0;
  cloud.light = vec3(0.0);
  cloud.kept = 1.0;
  if (t1 <= t0) return cloud;
  float dt = max((t1 - t0) / float(CLOUD_STEPS), (uCloud.w - uCloud.z) * 0.34);
  float sum = 0.0;
  float weight = 0.0;
  float phase = mix(lobe(0.72, cosine), lobe(-0.2, cosine), 0.35);
  float soft = mix(lobe(0.3, cosine), 1.0 / (4.0 * PI), 0.5);
  float slopes = -1.0;
  float shade = 0.0;
  float high = highAbove();
  // Light that bounced around for long makes up most of what a thick cloud sends back to space.
  float bounced = mix(0.9, 1.9, high);
  // Whoever comes down looks for the town. Clouds make way between it and an eye above them.
  vec3 home = -uCenter - from;
  float above = smoothstep(uCloud.z, uCloud.w, length(from) - uRadius) * (1.0 - high);
  float gap = above * step(0.0, dot(home, ray));
  vec3 p = from + ray * t0;
  if (gap > 0.0) {
    // The rim of that hole is as torn as any other.
    float rim = textureLod(uNoise, (p + uDrift * 1.3) / 1900.0, 1.0).r - 0.5;
    gap *= 1.3 * (1.0 - smoothstep(100.0, 800.0, length(cross(home, ray)) + rim * 900.0));
  }
  Spot next = cloudSpot(p, dt);
  vec3 after;
  bool known = false;
  for (int i = 0; i < CLOUD_STEPS; i++) {
    float start = t0 + float(i) * dt;
    float span = min(dt, t1 - start);
    if (span <= 0.0) break;
    Spot last = next;
    next = cloudSpot(from + ray * (start + span), dt);
    bool passed = known;
    known = false;
    vec2 most = max(last.most, next.most);
    if (min(most.x - gap, most.y) <= 0.0) continue;
    vec3 before = passed ? after : cloudSides(last, dt) - vec3(gap, 0.0, 0.0);
    after = cloudSides(next, dt) - vec3(gap, 0.0, 0.0);
    known = true;
    if (least(max(before, after)) <= 0.0) continue;
    vec3 slope = after - before;
    float enter = 0.0;
    float leave = 1.0;
    for (int k = 0; k < 3; k++) {
      if (before[k] < 0.0) enter = max(enter, -before[k] / slope[k]);
      else if (after[k] < 0.0) leave = min(leave, -before[k] / slope[k]);
    }
    if (leave <= enter) continue;
    float middle = least(before + slope * 0.5 * (enter + leave));
    float share = 0.5 * (leave - enter)
      * (cloudMean(least(before + slope * enter), middle) + cloudMean(middle, least(before + slope * leave)));
    // A cloud right before the eye would hide everything at once, so it thins out there.
    float t = start + 0.5 * (enter + leave) * span;
    float thick = share * uCloud.y * span * smoothstep(0.0, 500.0, t);
    if (thick <= 1e-5) continue;
    t = start + mix(enter, leave, 1.0 / (2.0 + thick)) * span;
    // Tatters are smaller than a step. They are asked for once, where the eye meets the cloud.
    p = from + ray * t;
    float r = length(p);
    vec3 up = p / r;
    // At a flat angle they lie closer together than pixels do.
    float flat_ = max(abs(dot(ray, up)), 0.04);
    float torn = textureLod(uNoise, (p + uDrift * 1.3) / 690.0, log2(max(t / (2900.0 * flat_), 1.0))).b;
    // From afar and near the horizon nothing is left of them. The eye sees the side of the cloud there,
    // so larger lumps take their place. They tear its rim and give it a lit side.
    float distant = smoothstep(4000.0, 14000.0, t);
    torn = mix(0.5, torn, 1.0 - distant);
    float aside = max(distant, 1.0 - smoothstep(0.15, 0.45, flat_)) * (1.0 - high);
    vec3 lump = (p + uDrift * 1.3) / LUMPS;
    float fine = log2(max(t / (LUMPS * 2.5), 1.0));
    float lumps = aside > 0.0 ? textureLod(uNoise, lump, fine).b : 0.5;
    thick *= mix(1.0, smoothstep(0.36, 0.6, lumps) * 1.6, aside);
    thick *= 0.25 + 1.5 * torn;
    float kept = exp(-thick);
    float height = r - uRadius;
    float sine = dot(up, uStarDirection);
    if (slopes < 0.0) slopes = cloudSlopes(from, ray, t0, t1);
    // How much cloud lies between here and the star. What is hardly seen takes it from its neighbor.
    if (cloud.kept * (1.0 - kept) > 0.03) {
      shade = 0.0;
      float reach = (uCloud.w - uCloud.z) * 0.35;
      for (int k = 1; k <= 3; k++) {
        // A shade is soft, so the finest lumps are left out.
        Spot spot = cloudSpot(p + uStarDirection * reach * float(k) * 0.8, reach * 3.0);
        if (spot.height > 1.0) break;
        if (min(spot.most.x, spot.most.y) > 0.0) shade += smoothstep(0.0, 1.0, least(cloudSides(spot, reach * 3.0)));
      }
      shade *= uCloud.y * reach * 0.8;
    }
    vec3 direct = uStarLight * starlightAt(height, sine);
    float body = 1.0;
    if (aside > 0.0 && cloud.kept * (1.0 - kept) > 0.03) {
      float starward = textureLod(uNoise, lump + uStarDirection * 0.06, fine).b;
      body = mix(1.0, clamp(1.0 + 3.0 * (lumps - starward) + 1.2 * (lumps - 0.5), 0.45, 1.45), aside);
    }
    // Two terms stand for light that crossed the cloud once and light that bounced around in it.
    vec3 lit = direct * slopes * body * (0.8 + 0.4 * torn) * (phase * exp(-shade) + soft * bounced * exp(-shade * 0.22));
    float h = clamp((height - uCloud.z) / (uCloud.w - uCloud.z), 0.0, 1.0);
    vec3 around = body * uStarLight * skyAt(height, sine) / PI * (0.45 + 0.75 * h) + uNight * (0.5 + 0.7 * h);
    // Lamps shine into the clouds above the town, so it can be found under a closed deck. Whoever
    // stands below sees little of that, or a brown ceiling would take the place of the blue night.
    vec3 gap = p - townAt;
    vec3 below = townLight * (TOWN_IN_CLOUD * uGlowBoost * mix(0.12, 1.0, high)) / (dot(gap, gap) + 250000.0);
    vec3 gained = uCloudColor * (lit + around * 0.55 + below) * (1.0 - kept) * cloud.kept;
    cloud.light += gained;
    sum += t * cloud.kept * (1.0 - kept);
    weight += cloud.kept * (1.0 - kept);
    cloud.kept *= kept;
    if (cloud.kept < 0.01) break;
  }
  if (weight > 0.0) cloud.at = sum / weight;
  return cloud;
}

#ifdef CLOUD_DECK
${CLOUD_DECK}
#endif

/** Whether the star is seen from a place near the town, past houses and hills. */
float nearShadow(vec3 p) {
  if (uShadowOn < 0.5) return 1.0;
  for (int i = 1; i < 3; i++) {
    vec3 at = (uShadowMatrix[i] * vec4(p, 1.0)).xyz;
    if (max(abs(at.x - 0.5), abs(at.y - 0.5)) > 0.47 || at.z <= 0.0 || at.z >= 1.0) continue;
    return starTap(i, at.xy, at.z);
  }
  return farShadow(p);
}

/** Share of the star's light that clouds let through to a place in the air, seen from the planet's center. */
float underClouds(vec3 out_, float sine) {
  float height = length(out_) - uRadius;
  if (uCloud.x <= 0.0 || height > uCloud.w) return 1.0;
  float climb = (0.5 * (uCloud.z + uCloud.w) - height) / max(sine, 0.12);
  float cover = textureLod(uCloudShade, onShade(normalize(out_ + uStarDirection * climb)), 0.0).x;
  return exp(-cover * uCloud.y * (uCloud.w - uCloud.z) * 0.55 * uShadeKept);
}

/**
 * Light that clouds have taken from the star and give back from everywhere, for level ground. Under
 * a closed deck it is all there is, and between single clouds the blue sky takes its place.
 */
vec3 fromClouds(float sine, float open) {
  return uStarLight * starlightAt(uCloud.w, sine) * max(sine, 0.0) * 0.45 * uCloud.x * (1.0 - open);
}

/** 1 under a high star, for an eye that is down in the air. Below 30 degrees nothing of it is left. */
float noonHere(vec3 from) {
  float height = length(from) - uRadius;
  return smoothstep(0.52, 0.74, dot(from, uStarDirection) / length(from)) * (1.0 - smoothstep(500.0, 1500.0, height));
}

/** Meters between the places where a whirl of dust can stand. */
const float WHIRLS_APART = 760.0;
/**
 * Air over hot ground rises in whirls, which draw up dust. Gives the way to the nearest one that the ray
 * crosses, how much of the light it takes, and how far its lit side faces the eye there.
 */
vec3 whirlOn(vec3 ray, float t1) {
  float level = length(ray.xz);
  if (uNoonHaze.w <= 0.02 || level < 0.3) return vec3(1e9, 0.0, 0.0);
  vec2 way = ray.xz / level;
  vec2 aside = vec2(-way.y, way.x);
  vec2 start = airEye.xz + uDrift.xz;
  vec3 found = vec3(1e9, 0.0, 0.0);
  float s = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 cell = floor((start + way * (s + 0.5)) / WHIRLS_APART);
    vec2 toEdge = ((cell + step(0.0, way)) * WHIRLS_APART - start) / (abs(way) + 1e-5) * sign(way + 1e-9);
    s = max(min(toEdge.x, toEdge.y), s + 1.0);
    vec4 chance = fract(sin(vec4(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)), dot(cell, vec2(53.7, 97.3)))) * 43758.5453);
    if (chance.x > 0.7 * uNoonHaze.w) continue;
    vec2 foot = (cell + 0.3 + 0.4 * chance.yz) * WHIRLS_APART - start;
    if (length(foot + airEye.xz - uPoolArea.xy) < uPoolArea.z + 60.0) continue;
    float t = dot(foot, way) / level;
    if (t < 150.0 || t > t1) continue;
    vec3 p = airEye + ray * t;
    float risen = length(p - uCenter) - length(uCenter);
    float height = p.y - layAt(p.xz, p.y - risen);
    float tall = mix(110.0, 380.0, chance.w * chance.w);
    float up = height / tall;
    if (up > 1.0 || height < -30.0) continue;
    height = max(height, 0.0);
    // It leans with the wind and bends on its way up.
    vec2 bend = uWind * height * 0.22 + (textureLod(uNoise, vec3(height / 900.0, chance.yz), 0.0).rg - 0.5) * height * 0.35;
    float wide = tall * (0.03 + 0.09 * max(up, 0.0)) * (1.0 + 3.0 * exp(-height / (0.06 * tall)));
    float off = (dot(foot + bend, aside)) / wide;
    if (abs(off) > 1.6) continue;
    float torn = textureLod(uNoise, vec3(off * 0.22 + chance.y, height / 90.0 - off * 0.12, chance.z + uDrift.x / 300.0), 0.0).r * 0.6
      + textureLod(uNoise, vec3(off * 0.6, height / 34.0 - off * 0.3, chance.y), 0.0).g * 0.4;
    float body = 1.0 - smoothstep(0.1, 1.5, abs(off) + (torn - 0.5) * 1.1);
    // Where it stands, it spreads out into the dust on the ground and has no edge.
    float loss = 1.9 * body * (0.1 + 1.6 * torn) * pow(clamp(1.0 - up, 0.0, 1.0), 1.3) * mix(0.25, 1.0, smoothstep(0.0, 0.3, up))
      * smoothstep(0.0, tall, t1 - t) * uNoonHaze.w;
    if (loss > found.y) found = vec3(t, loss, clamp(-off, -1.0, 1.0) * dot(aside, uStarDirection.xz));
  }
  return found;
}

/**
 * Light of a high star in the air just above the ground. Some goes on almost straight, passed on by
 * several grains, so the haze glows toward the star. The rest has met the ground and comes from below.
 */
void noonLight(float sine, float cosine, out vec3 straight, out vec3 bounced) {
  vec3 star = uStarLight * starlightAt(0.0, sine);
  straight = star * 2.7 * (0.85 * lobe(0.38, cosine) + 0.15 * lobe(-0.2, cosine));
  bounced = star * sine * (0.25 + 0.65 * mix(uPlain, uFrostColor, uFrost)) / PI;
}

const int NOON_STEPS = 30;
/**
 * What a high star lifts from the ground: dust, vapor, spray, or crystals. It is thin beside the
 * eye and closes between the houses and the hills, so the feet of the hills stand in light and their
 * tops rise out of it. What clouds, cliffs, or houses shade keeps only the light of the sky.
 */
void throughNoon(vec3 ray, float t1, float foot, float cosine, float noon, inout vec3 light, inout vec3 kept) {
  if (uNoonHaze.x <= 0.0 || noon <= 0.0) return;
  vec3 from = airEye - uCenter;
  float deep = uNoonHaze.y * 5.0;
  float begins = max(sphere(from, ray, foot - uCenter.y + deep).x, 0.0);
  if (length(from) + uCenter.y - foot < deep) begins = 0.0;
  float far = min(t1, begins + 7000.0) - begins;
  if (far <= 0.0) return;
  vec3 up = normalize(from);
  float sine = dot(up, uStarDirection);
  vec3 sky = uStarLight * skyAt(0.0, sine) / PI;
  vec3 straight;
  vec3 bounced;
  noonLight(sine, cosine, straight, bounced);
  vec3 whirl = whirlOn(ray, t1);
  float before = 0.0;
  float gone = 0.0;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < NOON_STEPS; i++) {
    float after = pow(float(i + 1) / float(NOON_STEPS), 2.2);
    float t = begins + mix(before, after, 0.5) * far;
    float dt = (after - before) * far;
    float ends = begins + after * far;
    before = after;
    vec3 p = airEye + ray * t;
    float risen = length(p - uCenter) + uCenter.y - foot;
    bool out_ = risen > deep && dot(ray, p - uCenter) > 0.0;
    // A whirl stands higher than all else that has risen.
    if (whirl.x < ends || (out_ && whirl.x < 1e8)) {
      vec3 at = airEye + ray * whirl.x;
      vec3 here = (straight * (1.0 + 0.8 * whirl.z) + bounced * (1.0 + 0.9 * whirl.z)) * underClouds(at - uCenter, sine) + sky;
      float loss = whirl.y * noon;
      sum += here * exp(-gone) * (1.0 - exp(-loss));
      gone += loss;
      whirl.x = 1e9;
    }
    if (risen > deep) {
      if (out_) break;
      continue;
    }
    // It fills hollows first, so its floor follows the ground only by a third.
    float bowed = p.y - risen;
    float height = max(mix(risen, p.y - layAt(p.xz, bowed), 0.35), 0.0);
    // Wind draws it out in flat banks, one above the other, with clearer air between them.
    vec2 on = vec2(dot(p.xz, uWind), dot(p.xz, vec2(-uWind.y, uWind.x)));
    vec3 q = vec3(on.x + uDrift.x, risen * 9.0, on.y * 1.8);
    // Steps lie farther apart than the small ones, so their level of detail follows from the step.
    float grain = log2(dt * 64.0) + 0.5;
    float bank = 0.65 * noiseLevel(q / 1700.0, grain - 10.7).g + 0.35 * noiseLevel(q / 610.0, grain - 9.2).r;
    float loss = uNoonHaze.x * exp(-height / uNoonHaze.y) * (0.1 + 1.9 * smoothstep(0.34, 0.72, bank)) * noon * dt;
    // Thick dust overhead passes through as slow, wide shade. In clear air there is none.
    float above = textureLod(uNoise, vec3(on.x + uDrift.x, 900.0, on.y) / 2900.0, 1.0).b;
    float open = underClouds(p - uCenter, sine) * exp(-3.0 * uHaze.g * uHazeHeight * uNoonHaze.w * smoothstep(0.5, 0.75, above));
    float shade = nearShadow(p) * open;
    vec3 here = straight * shade + bounced * mix(0.3 * open, open, 0.4 + 0.6 * shade) + sky + fromClouds(sine, open) / PI;
    sum += here * exp(-gone) * (1.0 - exp(-loss));
    gone += loss;
  }
  light = uNoonColor * sum + light * exp(-gone);
  kept *= exp(-gone);
}

const int LOW_STEPS = 16;
/** Height of the mist that surf beats out of the sea, in meters. */
const float SPRAY_HEIGHT = 24.0;
/** How far hills in the picture may rise above the place that a free eye looks at, in meters. */
const float HILLS = 60.0;
/**
 * What hangs over the ground near the eye: blown sand or snow, fog, and crystals of ice. Houses
 * cut their shade out of it, so low light arrives in shafts. \`foot\` is how high the ground lies
 * above the town's level where no map tells it.
 */
void throughLow(vec3 ray, float t1, float foot, float cosine, float noon, inout vec3 light, inout vec3 kept) {
  float level = uFree.w > 0.0 ? length(airEye - uCenter) + uCenter.y : uEye.y;
  if (uLow.x <= 0.0 || level > 900.0) return;
  float deep = max(uLow.y, uLow.w > 0.0 ? SPRAY_HEIGHT : 0.0) * 6.0;
  // A free eye rests high above all of this, and its steps begin where the mist does.
  float begins = uFree.w > 0.0 ? max(sphere(airEye - uCenter, ray, foot - uCenter.y + deep + HILLS).x, 0.0) : 0.0;
  // Spray hangs thin and deep, so it takes a long way to see it.
  float far = min(t1, begins + (uLow.w > 0.0 ? 2600.0 : 620.0)) - begins;
  if (far <= 0.0) return;
  float share = uFree.w > 0.0 ? smoothstep(900.0, 500.0, level) : 1.0;
  float crowd = uLow.w > 0.0 ? 2.4 : 1.8;
  vec3 up = normalize(airEye - uCenter);
  float sine = dot(up, uStarDirection);
  vec3 star = uStarLight * starlightAt(max(length(airEye - uCenter) - uRadius, 0.0), sine) * (0.85 * lobe(uLow.z, cosine) + 0.15 * lobe(-0.2, cosine));
  if (uCloud.x > 0.0) {
    vec2 field = cloudField(normalize(airEye - uCenter + uStarDirection * uCloud.z / max(sine, 0.12)) * uRadius);
    star *= exp(-field.x * uCloud.y * (uCloud.w - uCloud.z) * 0.55);
  }
  // Over bright land or water, as much light comes from below as from the sky.
  vec3 above = skyAt(0.0, sine);
  // Mist is as bright as the sky around it, or it would stand before it as a dark strip.
  vec3 around = uStarLight * skySide(cosine) * (above * (uLow.w > 0.0 ? 0.95 : 0.6) + (above + starlightAt(0.0, sine) * max(sine, 0.0)) * 0.16) / PI + uNight;
  if (noon > 0.0) {
    vec3 straight;
    vec3 bounced;
    noonLight(sine, cosine, straight, bounced);
    star = mix(star, (0.5 * straight + bounced) * underClouds(airEye - uCenter, sine), 0.25 * noon * step(uFogBanks, 0.0));
  }
  float before = 0.0;
  float gone = 0.0;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < LOW_STEPS; i++) {
    float after = pow(float(i + 1) / float(LOW_STEPS), crowd);
    float t = begins + mix(before, after, 0.5) * far;
    float dt = (after - before) * far;
    before = after;
    vec3 p = airEye + ray * t;
    // Beyond the known land, the ground or the sea falls away with the curve of the planet.
    float risen = length(p - uCenter) + uCenter.y - foot;
    // The map lies below the town, and not on the other side of the globe.
    float bowed = uFree.w > 0.0 ? p.y - risen : -0.5 * dot(p.xz, p.xz) / uRadius;
    float height = max(p.y > -300.0 || uFree.w <= 0.0 ? p.y - layAt(p.xz, bowed) : risen, 0.0);
    if (height > deep) {
      // No hill rises as steeply as this, so the ray will not come back down to the mist.
      if (uFree.w <= 0.0 && ray.y > 0.7) break;
      continue;
    }
    // It drifts in sheets that the wind draws out.
    float sheet = texture(uNoise, vec3(dot(p.xz, uWind) + uDrift.x * 2.0, (uFree.w > 0.0 ? height : p.y) * 6.0, dot(p.xz, vec2(-uWind.y, uWind.x)) * 3.5) / 190.0).g;
    float loss = (uLow.x * exp(-height / uLow.y) * (0.35 + 1.3 * sheet) + uLow.w * exp(-height / SPRAY_HEIGHT)) * share * dt;
    vec2 at = (p.xz - uPoolArea.xy) / max(uPoolArea.z, 1.0);
    vec3 lamps = vec3(0.0);
    if (max(abs(at.x), abs(at.y)) < 1.0) {
      // Light that falls out of a door fills the fog above the ground that it reaches.
      lamps = uWindowLight * textureLod(uPools, at * 0.5 + 0.5, 0.0).rgb * exp(-height * mix(0.45, 0.24, uFogBanks))
        * (1.0 + 5.0 * uFogBanks) / PI;
    }
    vec3 here = star * nearShadow(p) + around + lamps;
    sum += here * exp(-gone) * (1.0 - exp(-loss));
    gone += loss;
  }
  light = uLowColor * sum + light * exp(-gone);
  kept *= exp(-gone);
}

/** Radius of the lamp in the room, as a share of the map of what it sees. */
const float LAMP_SIZE = 0.035;
/** Light of the room behind the target window, on its way through the air outside. */
vec3 shaftOfWindow(vec3 ray, float t1) {
  if (uLampPosition.w <= 0.0) return vec3(0.0);
  vec3 to = uLampPosition.xyz - airEye;
  float b = dot(to, ray);
  float h2 = max(dot(to, to) - b * b, 0.02);
  if (h2 > 700.0) return vec3(0.0);
  // Samples crowd where the ray comes closest to the lamp, each for the same share of its light.
  float h = sqrt(h2 + 1.0);
  float a0 = atan(-b / h);
  float a1 = atan((t1 - b) / h);
  const int N = 26;
  float sum = 0.0;
  for (int i = 0; i < N; i++) {
    float t = b + h * tan(mix(a0, a1, (float(i) + 0.5) / float(N)));
    vec3 p = airEye + ray * t;
    vec4 at = uLampMatrix * vec4(p, 1.0);
    if (at.w <= 0.0) continue;
    vec3 q = at.xyz / at.w;
    if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0 || q.z > 1.0) continue;
    vec3 away = p - uLampPosition.xyz;
    // The lamp has a size, and each sample asks another part of it. For a lamp that is a point, a
    // bar in the window would throw a black sheet into the air, seen as a line from its own plane.
    float turn = float(i) * 2.3999632;
    q.xy += vec2(cos(turn), sin(turn)) * LAMP_SIZE * sqrt(fract(float(i) * 0.618 + 0.5)) * smoothstep(1.4, 4.0, length(away));
    float lit = texture(uLampShadow, vec3(clamp(q.x, 0.001, 0.999) * 0.5, q.y, q.z));
    float height = max(p.y - layAt(p.xz, 0.0), 0.0);
    // The room itself has clean air.
    lit *= smoothstep(1.4, 3.2, length(away));
    sum += lit * exp(-height / 6.0) * (0.55 + 0.45 * lobe(0.5, dot(normalize(away), -ray)) * 4.0 * PI * 0.4);
  }
  float scatter = uLow.x * 2.4 + 6.0 * dot(uGas + uHaze * uHazeAlbedo, vec3(0.333));
  return uWindowLight * uLampPosition.w * sum * (a1 - a0) / float(N) / h * scatter / (4.0 * PI);
}

/** Path of a ray through a thin sheet around the planet, over the sheet's thickness. */
float throughShell(vec3 from, vec3 ray, float low, float high, float t1) {
  vec2 outer = sphere(from, ray, uRadius + high);
  if (outer.x >= outer.y || outer.y <= 0.0) return 0.0;
  vec2 inner = sphere(from, ray, uRadius + low);
  float a = max(outer.x, 0.0);
  float path = max(min(outer.y, t1) - a, 0.0);
  if (inner.x < inner.y && inner.y > 0.0) path -= max(min(inner.y, t1) - max(inner.x, 0.0), 0.0);
  return max(path, 0.0) / (high - low);
}

/** Light of the high sheets of haze. */
vec3 shellLight(vec3 from, vec3 ray, float t1, float cosine) {
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    if (uShells[k].z <= 0.0) continue;
    float low = uShells[k].x;
    float path = 0.0;
    // Three sheets inside each other give it soft edges.
    for (int j = 0; j < 3; j++) {
      float wide = uShells[k].y * (0.35 + 0.45 * float(j));
      path += throughShell(from, ray, low - wide, low + wide, t1) / 3.0;
    }
    float b = dot(from, ray);
    float t = clamp(max(-b, 0.0), 0.0, t1);
    vec2 face = sphere(from, ray, uRadius + low);
    if (face.x < face.y && face.x > 0.0) t = face.x;
    vec3 p = from + ray * t;
    float r = length(p);
    // Winds up there wrap it around the planet in bands.
    vec3 d = uTurn[0] * p.x + uTurn[1] * p.y + uTurn[2] * p.z;
    float bands = textureLod(uNoise, d / vec3(90000.0, 21000.0, 90000.0) + float(k) * 0.37, 0.0).r * 0.7
      + textureLod(uNoise, d / vec3(52000.0, 8000.0, 52000.0), 0.0).g * 0.3;
    path *= 0.25 + 1.5 * smoothstep(0.2, 0.8, bands);
    float sine = dot(p, uStarDirection) / r;
    vec3 lit = starlightAt(r - uRadius, sine) * smoothstep(-0.35, 0.1, sine);
    // Its grains are smaller than those below, so it turns blue light aside first.
    sum += (1.0 - exp(-path * uShells[k].z * vec3(0.55, 0.8, 1.15))) * lit * (0.6 * lobe(0.45, cosine) + 0.4 * lobe(-0.25, cosine));
  }
  return uStarLight * sum;
}

/** The sheet of ice crystals above all other clouds: the light it sends on, and what it lets by. */
vec4 veilLight(vec3 from, vec3 ray, float t1, float cosine) {
  vec2 at = sphere(from, ray, uRadius + uVeil.y);
  float t = at.x > 0.0 ? at.x : at.y;
  if (uVeil.x <= 0.0 || at.x >= at.y || t <= 0.0 || t >= t1) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 p = from + ray * t;
  vec3 up = normalize(p);
  float depth = veilAt(p) * stillClosed(p);
  // Far away and seen flat, it would only be a white line along the horizon.
  float flat_ = abs(dot(ray, up));
  depth *= smoothstep(0.03, mix(0.2, 0.34, highAbove()), flat_);
  float kept = exp(-depth / max(flat_, 0.22));
  float sine = dot(up, uStarDirection);
  // Ice throws most light straight on, so the sheet burns where the star stands behind it.
  float phase = 0.8 * lobe(0.78, cosine) + 0.075;
  vec3 light = uStarLight * (starlightAt(uVeil.y, sine) * phase + skyAt(uVeil.y, sine) / PI * 0.6) + uNight * 0.6;
  return vec4(light * (1.0 - kept), kept);
}

void main() {
  vec3 ray = rayAt(vUv);
  float depth = texture(uDepth, vUv).r;
  bool open = depth >= 1.0;
  float skipped = airless(ray);
  airEye = uEye + ray * skipped;
  // From here on, all distances count from there, also those that are stored.
  float reach = open ? 1e7 : max(axisDistance(depth) / dot(ray, uForward) - skipped, 0.0);
  vec3 from = airEye - uCenter;
  vec2 shell = sphere(from, ray, uRadius + uAirTop);
  float t0 = max(shell.x, 0.0);
  float t1 = min(shell.y, reach);
  vec3 light = vec3(0.0);
  vec3 kept = vec3(1.0);
  // Distances are stored in units of 4 m, so that they fit into 16 bits.
  float stored = open ? 65000.0 : min(reach * 0.25, 60000.0);
  outLight = vec4(0.0, 0.0, 0.0, stored);
  outKept = vec4(1.0);
  if (t1 <= t0) return;

  float cosine = dot(ray, uStarDirection);
  vec3 phaseHaze = hazePhase(cosine);
  float phaseGas = 3.0 / (16.0 * PI) * (1.0 + cosine * cosine);

  // The ray can cross the cloud layer twice: near the eye and again beyond the horizon.
  Cloud first;
  Cloud second;
  first.at = 1e8; first.light = vec3(0.0); first.kept = 1.0;
  second = first;
  if (uCloud.x > 0.0) {
    gatherTown();
    // Seen edge-on from orbit, the layer is thinner than a pixel and would break into dashes.
    float across = dot(from, ray);
    float lowest = sqrt(max(dot(from, from) - across * across, 0.0)) - uRadius;
    float limb = across < 0.0 ? smoothstep(-400.0, 300.0, lowest)
      * smoothstep(4000.0, 16000.0, length(from) - uRadius) : 0.0;
    vec2 outer = sphere(from, ray, uRadius + uCloud.w);
    vec2 inner = sphere(from, ray, uRadius + uCloud.z);
    if (outer.y > 0.0 && outer.x < outer.y) {
      float a0 = max(outer.x, 0.0);
      float a1 = min(inner.x < inner.y && inner.x > 0.0 ? inner.x : (inner.x < inner.y && inner.y > 0.0 ? -1.0 : outer.y), t1);
      a1 = min(a1, a0 + 26000.0);
      if (a1 > a0) first = marchCloud(from, ray, a0, a1, cosine);
      if (inner.x < inner.y && inner.y > 0.0) {
        float b0 = inner.y;
        float b1 = min(min(outer.y, t1), b0 + 26000.0);
        if (b1 > b0) second = marchCloud(from, ray, b0, b1, cosine);
      }
      first.light *= 1.0 - 0.85 * limb;
      first.kept = mix(first.kept, 1.0, 0.85 * limb);
      second.light *= 1.0 - 0.85 * limb;
      second.kept = mix(second.kept, 1.0, 0.85 * limb);
    }
  }

#ifdef CLOUD_DECK
  gatherTown();
  first = marchDeck(from, ray, t0, t1, cosine);
  // Nothing is seen behind a closed deck, so the steps through the air end where it does.
  if (first.kept < 1.0) t1 = mix(min(t1, first.at + 400.0), t1, first.kept);
#endif

  // Where smog lies thicker, light has met more of its grains and taken on more of their color.
  vec3 filtered = vec3(1.0);
  float smog = smoothstep(1.0, 3.0, uHaze.g * uHazeHeight);
  if (smog > 0.0) {
    vec2 face = sphere(from, ray, uRadius + uHazeHeight);
    vec3 at = from + ray * (face.x < face.y ? max(face.x, 0.0) : max(-dot(from, ray), 0.0));
    vec3 d = uTurn[0] * at.x + uTurn[1] * at.y + uTurn[2] * at.z;
    vec3 swirl = textureLod(uNoise, d / 61000.0, 0.0).rgb - 0.5;
    d += swirl * 4500.0;
    float thick = textureLod(uNoise, d / vec3(83000.0, 26000.0, 83000.0), 0.0).r * 0.6
      + textureLod(uNoise, d / vec3(47000.0, 7300.0, 47000.0), 0.0).g * 0.4;
    filtered = pow(uHazeAlbedo, vec3(smog * 0.9 * smoothstep(0.1, 0.9, thick)));
  }
  filtered *= skySide(cosine);
  Cloud plume = plumeOf(ray, t1);

  // Steps crowd near an eye inside the air and spread evenly for an eye outside it.
  float height0 = length(from) - uRadius;
  float crowd = mix(2.1, 1.0, smoothstep(0.15, 1.0, height0 / uAirTop));
  // A ray that ends at a wall nearby crosses little air, and a few steps tell all about it.
  float crossed = max(uGas.b + uHaze.g, uGas.r + uHaze.r) * exp(-min(height0, uAirTop) / max(uGasHeight, uHazeHeight)) * (t1 - t0);
  if (height0 > 0.15 * uAirTop) crossed = 1.0;
  int steps = int(ceil(mix(min(6.0, float(STEPS)), float(STEPS), smoothstep(0.0, 0.35, crossed))));
  float noon = noonHere(from);
  float before = 0.0;
  vec3 along[STEPS + 1];
  along[0] = kept;
  for (int i = 0; i < steps; i++) {
    float after = pow(float(i + 1) / float(steps), crowd);
    float ta = t0 + (t1 - t0) * before;
    float tb = t0 + (t1 - t0) * after;
    before = after;
    float t = 0.5 * (ta + tb);
    float dt = tb - ta;
    vec3 p = from + ray * t;
    float r = length(p);
    float height = max(r - uRadius, 0.0);
    float sine = dot(p, uStarDirection) / r;
    vec3 site = p + uCenter;
    vec3 gas = uGas * exp(-height / uGasHeight);
    vec3 haze = uHaze * exp(-height / uHazeHeight);
    haze *= hazePattern(site, height, haze.g * dt) * (1.0 - noon * uNoonHaze.z * exp(-height / (0.45 * uHazeHeight)));
#ifdef CLOUD_DECK
    haze *= clearness(length(site));
#endif
    vec3 lost = max(gas + haze, vec3(1e-9));
    vec3 dust = haze * uHazeAlbedo;
    vec3 direct = starlightAt(height, sine) * farShadow(site);
    vec3 many = scatteredAt(height, sine) * filtered;
    if (noon > 0.0) {
      // Air below a cloud is dark next to the air beside it, though light still wanders in.
      float open = mix(1.0, underClouds(p, sine), noon);
      direct *= mix(0.4 * (1.0 - uCloud.x), 1.0, open);
      many *= mix(0.75 + 0.25 * open, 1.0, uCloud.x * uCloud.x);
    }
    // What haze throws straight on is neither scattered nor lost.
    vec3 straight = dust * 0.75 * uHazeForward;
    vec3 source = uStarLight * (direct * (gas * phaseGas + dust * phaseHaze)
      + many * (gas + dust - straight) / max(lost - straight, vec3(1e-12)) * lost);
    source += uNight * (gas + haze * dot(uHazeAlbedo, vec3(0.333))) * 0.42;
    vec3 stay = exp(-lost * dt);
    vec3 gained = source * (1.0 - stay) / lost;

    // A cloud inside this step splits it in two.
    if (first.at < tb) {
      float share = clamp((first.at - ta) / max(dt, 1e-3), 0.0, 1.0);
      light += kept * gained * share;
      vec3 at = kept * pow(stay, vec3(share));
      light += at * first.light;
      light += kept * gained * (1.0 - share) * first.kept;
      kept *= stay * first.kept;
      first.at = 1e9;
    } else if (second.at < tb) {
      float share = clamp((second.at - ta) / max(dt, 1e-3), 0.0, 1.0);
      light += kept * gained * share;
      light += kept * pow(stay, vec3(share)) * second.light;
      light += kept * gained * (1.0 - share) * second.kept;
      kept *= stay * second.kept;
      second.at = 1e9;
    } else if (plume.at < tb) {
      float share = clamp((plume.at - ta) / max(dt, 1e-3), 0.0, 1.0);
      light += kept * gained * share;
      light += kept * pow(stay, vec3(share)) * plume.light;
      light += kept * gained * (1.0 - share) * plume.kept;
      kept *= stay * plume.kept;
      plume.at = 1e9;
    } else {
      light += kept * gained;
      kept *= stay;
    }
    along[i + 1] = kept;
  }

  // The colony lights the air around it. For one lamp the sum along a ray has a closed form.
  vec3 glow = vec3(0.0);
  for (int g = 0; g < GLOWS; g++) {
    if (dot(uGlowLight[g], vec3(1.0)) <= 0.0) continue;
    vec3 to = uGlow[g].xyz - airEye;
    float b = dot(to, ray);
    float h = sqrt(max(dot(to, to) - b * b, 0.0) + uGlow[g].w * uGlow[g].w);
    float sum = (atan((t1 - b) / h) - atan((t0 - b) / h)) / h;
    float height = max(length(uGlow[g].xyz - uCenter) - uRadius, 0.0);
    vec3 scatter = uGas * exp(-height / uGasHeight) + uHaze * uHazeAlbedo * exp(-height / uHazeHeight);
    // Even clear air gets a trace, so that a settlement never looks cut out.
    scatter = max(scatter, vec3(2.5e-5) * smoothstep(0.0, 6e-6, dot(scatter, vec3(0.333))));
    float place = pow(clamp((b - t0) / max(t1 - t0, 1.0), 0.0, 1.0), 1.0 / crowd) * float(steps);
    int k = int(place);
    vec3 way = mix(along[min(k, steps)], along[min(k + 1, steps)], fract(place));
    // Dust and gas swallow what is thrown far, so the night beyond the town stays blue.
    float far = h / (150.0 + 0.13 * length(to));
    glow += uGlowLight[g] * scatter * sum / (4.0 * PI) * way * uGlowBoost / (1.0 + far * far);
  }
  // The eye gets used to a bright town. Without this, a large one would drown in its own haze.
  // Down in the haze, a halo as bright as from orbit would turn the whole blue night brown.
  // From orbit the town is a point of light, and its halo stays small.
  float above = length(airEye - uCenter) - uRadius;
  float limit = mix(GLOW_LIMIT.x, GLOW_LIMIT.y, smoothstep(800.0, 7000.0, above));
  limit = mix(limit, 0.018, smoothstep(6e4, 6e5, above));
  light += glow / (1.0 + dot(glow, vec3(0.333)) * uExposure / limit);
  vec4 veil = veilLight(from, ray, t1, cosine);
  if (height0 > uVeil.y) light = veil.rgb + light * veil.a;
  else light += kept * veil.rgb;
  kept *= veil.a;
  light += shellLight(from, ray, t1, cosine) * kept;
#ifndef CLOUD_DECK
  // Mist creeps over the ground. Below a town that floats, there is none.
  // Where no map tells how high the ground is, a free eye takes it from what it sees there. But the
  // ground before a far mountain does not lie as high as its slope, or all of the way would be mist.
  float foot = open || uFree.w <= 0.0 ? uFree.z : min(uFree.z, length(from + ray * reach) + uCenter.y);
  throughNoon(ray, t1, foot, cosine, noon, light, kept);
  throughLow(ray, t1, foot, cosine, noon, light, kept);
#endif
  light += shaftOfWindow(ray, t1);

  outLight = vec4(light, stored);
  outKept = vec4(kept, 1.0);
}
`;

/** The image of the air, and how to read it for something that stands in the middle of it. */
export const NEAR_AIR = /* glsl */ `
uniform sampler2D uAirLight;
uniform sampler2D uAirKept;
uniform vec2 uAirSize;
uniform vec3 uNearLoss; // over a deck of clouds: light that the air around the eye takes per meter
/** What the air in front of something close adds and lets through, guessed from a longer path. */
void shorten(inout vec3 light, inout vec3 kept, float far, float near) {
  if (far > 50000.0 && uNearLoss.g > 0.0) {
    // The long path ends in clouds, so nothing of what it lets through is known. All of the light
    // there has gone through the same haze and has its color.
    kept = exp(-uNearLoss * near * 4.0);
    light *= 1.0 - kept;
    return;
  }
  float length = min(far, 2000.0); // 8 km, in units of 4 m
  if (near >= length * 0.85) return;
  vec3 all = clamp(kept, 1e-4, 0.9999);
  vec3 some = pow(all, vec3(near / length));
  light *= (1.0 - some) / (1.0 - all);
  kept = some;
}
`;

/** Joins the scene and the air. */
export const COMPOSE_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform sampler2D uScene;
uniform sampler2D uDepth;
uniform vec3 uForward;
uniform mat4 uToClip; // from a place relative to the eye
uniform vec3 uCenter;
uniform float uExposure;
uniform highp sampler3D uNoise;
uniform float uAway; // 1 where the eye is so far out that no air is drawn
uniform vec2 uMist; // extinction of the air around the eye, per meter, and how fast it falls with height
in vec2 vUv;
layout(location = 0) out vec4 outColor;

${NEAR_AIR}
/** Where a place stands in the picture, and how far along the view axis. */
vec3 seenAt(vec3 p) {
  vec4 clip = uToClip * vec4(p - uEye, 1.0);
  return vec3(clip.xy / clip.w * 0.5 + 0.5, clip.w);
}

/**
 * Standing water shows what stands behind it: houses, lit windows, and the clouds. It is looked up
 * in the picture itself. What the picture does not hold keeps the plain sky that the ground drew.
 */
vec3 mirrored(vec3 light, float share, vec3 ray, float away) {
  vec3 p = uEye + ray * away;
  vec3 up = normalize(p - uCenter);
  // Wind keeps shallow water from lying quite still.
  vec2 ripple = textureLod(uNoise, vec3(p.xz * vec2(1.1, 1.7), 0.5), 0.0).rg - 0.5;
  ripple *= 0.02 * (1.0 - smoothstep(20.0, 160.0, away * uFree.x));
  vec3 n = normalize(up + vec3(ripple.x, 0.0, ripple.y));
  vec3 way = reflect(ray, n);
  float cosine = clamp(dot(-ray, n), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(max(1.0 - cosine, 0.0), 5.0);
  float grow = 1.16;
  float t = 0.12;
  float last = 0.0;
  for (int i = 0; i < 46; i++) {
    vec3 at = seenAt(p + way * t);
    if (at.z <= uClip.x || any(greaterThan(abs(at.xy - 0.5), vec2(0.5)))) break;
    float there = axisDistance(texture(uDepth, at.xy).r);
    if (at.z > there + 0.02 && at.z < there + max(3.0, (t - last) * 2.0)) {
      float a = last;
      float b = t;
      for (int k = 0; k < 6; k++) {
        float middle = 0.5 * (a + b);
        vec3 half_ = seenAt(p + way * middle);
        if (half_.z > axisDistance(texture(uDepth, half_.xy).r)) b = middle;
        else a = middle;
      }
      vec4 found = texture(uScene, seenAt(p + way * b).xy);
      return light * (1.0 - share) + min(found.rgb, vec3(60.0 / uExposure)) * fresnel * min(found.a, 1.0) * smoothstep(0.0, 0.3, share);
    }
    last = t;
    t = t * grow + 0.05;
  }
  // Nothing near stands in the way. Far land and clouds are seen where the picture holds them. Each
  // look says how far the land is, and so where the next one has to be.
  float far = 1000.0;
  vec3 at = seenAt(p + way * far);
  if (at.z <= 0.0) return light;
  float depth = 1.0;
  vec2 spot = at.xy;
  bool hidden = false;
  for (int i = 0; i < 16; i++) {
    spot = clamp(at.xy, 0.004, 0.996);
    depth = texture(uDepth, spot).r;
    if (depth >= 1.0) break;
    float there = axisDistance(depth);
    // A house before the eye can hide that place. What shows above it is much the same.
    if (there < 0.7 * t) { at.y += 0.007; hidden = true; continue; }
    float next = there / max(dot(way, uForward), 0.05);
    if (hidden || i > 3 || abs(next - far) < 0.05 * far) break;
    far = next;
    at.xy = seenAt(p + way * far).xy;
  }
  bool isLand = depth < 1.0 && axisDistance(depth) >= 0.7 * t;
  // Beyond the edge of the picture, land and sky go on much as they do there.
  vec2 inside = smoothstep(vec2(-0.5), vec2(-0.1), 0.5 - abs(at.xy - 0.5));
  float held = inside.x * inside.y;
  ivec2 air = ivec2(spot * uAirSize);
  vec4 behind = texelFetch(uAirLight, air, 0);
  if (isLand) behind.rgb += texture(uScene, spot).rgb * texelFetch(uAirKept, air, 0).rgb;
  else if (depth < 1.0 || behind.a <= 50000.0) return light;
  return mix(light, light * (1.0 - share) + behind.rgb * fresnel * smoothstep(0.0, 0.3, share), held);
}

void main() {
  vec4 scene = texture(uScene, vUv);
  if (uAway > 0.5) { outColor = vec4(scene.rgb, 1.0); return; }
  vec3 ray = rayAt(vUv);
  float depth = texture(uDepth, vUv).r;
  if (depth >= 1.0 && scene.a > 0.0) {
    // Something thin covers a part of this pixel. Its depth may only stand next to it.
    ivec2 at = ivec2(gl_FragCoord.xy);
    ivec2 last = textureSize(uDepth, 0) - 1;
    for (int y = -1; y <= 1; y++)
      for (int x = -1; x <= 1; x++)
        depth = min(depth, texelFetch(uDepth, clamp(at + ivec2(x, y), ivec2(0), last), 0).r);
  }
  float own = depth >= 1.0 ? 65000.0 : min(max(axisDistance(depth) / dot(ray, uForward) - airless(ray), 0.0) * 0.25, 60000.0);

  // Four air samples lie around this pixel. Solid parts use those at a like distance, and
  // open sky uses those that saw the sky. At an outline, both are mixed by how much of the
  // pixel each one covers.
  vec2 spot = vUv * uAirSize - 0.5;
  vec2 base = floor(spot);
  vec2 f = spot - base;
  vec3 solidLight = vec3(0.0);
  vec4 skyLight = vec4(0.0);
  vec3 solidKept = vec3(0.0);
  vec3 skyKept = vec3(0.0);
  float skySum = 0.0;
  float nearest = own;
  float distances[4];
  vec4 lights[4];
  vec3 kepts[4];
  float weights[4];
  float farthest = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i & 1, i >> 1);
    ivec2 at = ivec2(clamp(base + o, vec2(0.0), uAirSize - 1.0));
    lights[i] = texelFetch(uAirLight, at, 0);
    kepts[i] = texelFetch(uAirKept, at, 0).rgb;
    distances[i] = lights[i].a;
    weights[i] = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 0.002;
    nearest = min(nearest, distances[i]);
    farthest = max(farthest, distances[i]);
  }
  if (scene.a < 0.999 && farthest < 50000.0) {
    // Two ropes side by side can hide the sky from all four samples. Look around them for it.
    ivec2 last = ivec2(uAirSize) - 1;
    for (int k = 0; k < 24 && farthest < 50000.0; k++) {
      ivec2 way = ivec2(k % 3, (k / 3) % 3) - 1;
      ivec2 at = clamp(ivec2(floor(spot + 0.5)) + way * (2 + k / 9), ivec2(0), last);
      vec4 light = texelFetch(uAirLight, at, 0);
      if (light.a <= farthest) continue;
      farthest = light.a;
      skyLight = light;
      skyKept = texelFetch(uAirKept, at, 0).rgb;
      skySum = 1.0;
    }
  }
  float goal = depth >= 1.0 ? nearest : own;
  float solidSum = 0.0;
  for (int i = 0; i < 4; i++) {
    float like = 1.0 / (0.02 + abs(distances[i] - goal) / max(goal, 0.25));
    float w = weights[i] * like;
    vec3 light = lights[i].rgb;
    vec3 kept = kepts[i];
    shorten(light, kept, distances[i], goal);
    solidLight += light * w;
    solidKept += kept * w;
    solidSum += w;
    float s = weights[i] * (distances[i] >= farthest * 0.999 ? 1.0 : 1e-4);
    skyLight += lights[i] * s;
    skyKept += kepts[i] * s;
    skySum += s;
  }
  solidLight /= solidSum;
  solidKept /= solidSum;
  skyLight /= skySum;
  skyKept /= skySum;

  float solid = clamp(scene.a, 0.0, 1.0);
  if (scene.a > 1.004 && depth < 1.0 && own < 1500.0) scene.rgb = mirrored(scene.rgb, min(scene.a - 1.0, 1.0), ray, own * 4.0 + airless(ray));
  vec3 color = scene.rgb * mix(skyKept, solidKept, solid);
  color += solidLight * solid + skyLight.rgb * (1.0 - solid);
  // How clearly the eye sees what is here. Light spreads where the air is thick. The sky gets a minus,
  // because fog draws halos around lamps and not around the stars.
  float away = min(own * 4.0, 1500.0);
  float climb = dot(ray, uFreeUp) * uMist.y;
  float through = abs(climb * away) < 1e-3 ? away : (1.0 - exp(-climb * away)) / climb;
  outColor = vec4(color, exp(-uMist.x * min(through, 3000.0)) * (depth >= 1.0 ? -1.0 : 1.0));
}
`;

/**
 * What a real lens does to things that it is not focused on. Each point of them spreads over a
 * disc, whose size follows from the opening of the lens and from the two distances.
 */
export const LENS_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform sampler2D uImage;
uniform sampler2D uDepth;
uniform vec3 uLens; // radius of the disc per difference of inverse distances, inverse distance in focus, largest radius
in vec2 vUv;
layout(location = 0) out vec4 outColor; // with how clearly the eye sees it, see COMPOSE_FRAGMENT

/** Radius of the disc in pixels, and the distance of what is there. */
vec2 discAt(vec2 uv) {
  float depth = textureLod(uDepth, uv, 0.0).r;
  float away = depth >= 1.0 ? 1e9 : axisDistance(depth);
  return vec2(min(uLens.x * abs(1.0 / away - uLens.y), uLens.z), away);
}
void main() {
  vec4 here = texture(uImage, vUv);
  vec3 sharp = here.rgb;
  vec2 own = discAt(vUv);
  vec2 texel = 1.0 / vec2(textureSize(uImage, 0));
  // Most of a picture is in focus. There, only something near that spreads this far matters.
  float widest = own.x;
  for (int i = 0; i < 8; i++) {
    float turn = float(i) * 2.3999632;
    widest = max(widest, discAt(vUv + vec2(cos(turn), sin(turn)) * texel * uLens.z * (0.35 + 0.65 * float(i) / 7.0)).x);
  }
  if (widest < 0.7) { outColor = here; return; }
  vec3 sum = sharp;
  float count = 1.0;
  for (int i = 0; i < 40; i++) {
    float reach = sqrt((float(i) + 0.5) / 40.0) * widest;
    float turn = float(i) * 2.3999632;
    vec2 at = vUv + vec2(cos(turn), sin(turn)) * texel * reach;
    vec2 disc = discAt(at);
    // What lies behind a sharp edge cannot spread over it.
    float size = disc.y > own.y * 1.02 ? min(disc.x, own.x) : disc.x;
    float arrives = smoothstep(reach - 0.5, reach + 0.5, size);
    sum += mix(sum / count, texture(uImage, at).rgb, arrives);
    count += 1.0;
  }
  outColor = vec4(sum / count, here.a);
}
`;

/**
 * Halves an image with a wide, stable filter. The fourth value carries only what far outshines all
 * that the eye has adapted to: lamps, fire, and the star. Fog draws halos around that.
 */
export const DOWN_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform vec2 uTexel;
uniform float uLimit;
uniform vec2 uLamps; // brightness from which on something is a lamp, and the most that a pixel of it counts
in vec2 vUv;
layout(location = 0) out vec4 outColor;
vec4 at(float x, float y) {
  vec4 here = texture(uImage, vUv + vec2(x, y) * uTexel);
  here.rgb = min(here.rgb, vec3(uLimit));
  // Only the first of these passes has the picture before it, and there the fourth value tells how
  // clearly the eye sees the place. So the lamps of a town count, and the night sky does not.
  if (uLamps.y > 0.0) here.a = max(here.a, 0.0) * max(here.a, 0.0) * clamp(dot(here.rgb, vec3(0.25, 0.6, 0.15)) - uLamps.x, 0.0, uLamps.y);
  return here;
}
void main() {
  vec4 center = at(0.0, 0.0);
  vec4 inner = at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
  vec4 cross_ = at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0) + at(0.0, 2.0);
  vec4 corner = at(-2.0, -2.0) + at(2.0, -2.0) + at(-2.0, 2.0) + at(2.0, 2.0);
  outColor = center * 0.125 + inner * 0.125 + cross_ * 0.0625 + corner * 0.03125;
}
`;

export const UP_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform sampler2D uBelow;
uniform vec2 uTexel;
uniform vec2 uSpread; // share of what comes from below: of the light, and of the lamps
in vec2 vUv;
layout(location = 0) out vec4 outColor;
vec4 at(float x, float y) { return texture(uBelow, vUv + vec2(x, y) * uTexel); }
void main() {
  vec4 wide = at(0.0, 0.0) * 4.0
    + (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 2.0
    + at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
  outColor = mix(texture(uImage, vUv), wide / 16.0, uSpread.xxxy);
}
`;

/**
 * What a dazzled eye has settled to at each place: a wide average of the brightness in stops, which
 * still follows the edges of large shapes (a guided filter, after He 2010). Each of the four passes
 * goes one way. The first two gather mean and spread, and the last two smooth what follows from them.
 */
export const SETTLE_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform vec2 uWay; // from one sample to the next
uniform float uExposure;
uniform int uStep;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
void main() {
  vec2 sum = vec2(0.0);
  float count = 0.0;
  for (int i = -9; i <= 9; i++) {
    float w = exp(-float(i * i) / 32.0);
    vec4 here = textureLod(uImage, clamp(vUv + uWay * float(i), 0.0, 1.0), 0.0);
    if (uStep == 0) {
      float stops = log2(max(dot(here.rgb, vec3(0.25, 0.6, 0.15)) * uExposure, 1e-3));
      here.xy = vec2(stops, stops * stops);
    }
    sum += here.xy * w;
    count += w;
  }
  sum /= count;
  if (uStep == 1) {
    float spread = max(sum.y - sum.x * sum.x, 0.0);
    float kept = spread / (spread + 0.6);
    sum = vec2(kept, sum.x * (1.0 - kept));
  }
  outColor = vec4(sum, 0.0, 1.0);
}
`;

/** Brings the light into the range of a screen. */
export const DEVELOP_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform vec3 uStarDirection;
uniform vec3 uStarGlare; // light of the star that falls on the eye itself
uniform sampler2D uImage;
uniform sampler2D uGlowImage;
uniform float uExposure;
uniform float uGlowShare;
uniform float uContrast; // more from orbit, where no air lies in between
uniform float uColorfulness; // 1 leaves colors as they are
uniform float uPivot; // brightness that the contrast leaves as it is
uniform vec3 uHalo; // light that fog adds around a lamp, where it hides everything
uniform vec3 uShade; // color that dark places take on beside colored light
uniform sampler2D uSettled; // how the eye has settled at each place, see SETTLE_FRAGMENT
uniform vec4 uDazzle; // how far the light of the ground dazzles the eye, brightness of that ground, stops that the eye lets in more, and share of the light that haze overhead turns aside
in vec2 vUv;
layout(location = 0) out vec4 outColor;

/** Share of the light that has spread where fog hides everything. */
const float GLOW_IN_FOG = 0.4;

/** A soft shoulder that keeps hue, with highlights that lose color only near white. */
vec3 develop(vec3 c) {
  float peak = max(max(c.r, c.g), max(c.b, 1e-6));
  // Rises ever more slowly, so that even the sky around a star keeps its shades.
  float mapped = peak < 0.5 ? peak : 0.5 + 0.5 * (peak - 0.5) / (peak + 0.05);
  vec3 kept = c * (mapped / peak);
  vec3 each = mix(c, 1.0 - exp(-c * 1.15), smoothstep(0.35, 0.9, c));
  float over = smoothstep(0.55, 6.0, peak);
  return mix(kept, vec3(mapped), over * 0.42) * 0.75 + min(each, vec3(1.0)) * 0.25;
}
/** The shoulder of a dazzled eye: bright things crowd together near white and burn out softly. */
vec3 burn(vec3 c) {
  const float FROM = 0.42;
  float peak = max(max(c.r, c.g), max(c.b, 1e-6));
  float mapped = peak < FROM ? peak : 1.0 - (1.0 - FROM) * exp(-(peak - FROM) / (1.0 - FROM));
  vec3 each = mix(c, 1.0 - (1.0 - FROM) * exp(-(c - FROM) / (1.0 - FROM)), step(FROM, c));
  return mix(c * (mapped / peak), each, 0.6);
}
/** What a dazzled eye makes of a place, before the shoulder. */
vec3 dazzled(vec3 color, vec3 spread) {
  // Light that strays inside the eye. Only what outshines the ground counts, so shade stays dark.
  float strays = dot(spread, vec3(0.25, 0.6, 0.15)) / uDazzle.y;
  float glare = smoothstep(0.7, 2.4, strays);
  color += max(spread - color, 0.0) * 0.4 * glare;
  // The star itself veils what lies toward it, by the square of the angle (Stiles and Holladay, 1929).
  vec3 ray = rayAt(vUv);
  float toward = dot(ray, uStarDirection);
  float angle = max(degrees(acos(clamp(toward, -1.0, 1.0))), 6.0);
  color += uStarGlare * (10.0 / (angle * angle) * max(toward, 0.0));
  float light = max(dot(color, vec3(0.25, 0.6, 0.15)), 1e-4);
  float stops = log2(light);
  vec2 settled = texture(uSettled, vUv).xy;
  float ground = log2(uDazzle.y);
  float wide = settled.x * max(stops, -9.97) + settled.y - ground;
  float fine = stops - ground - wide;
  // Sunlit things crowd together. Large places that outshine the ground stay below white, and what is
  // small on them may still reach it. Far below the ground light falls away steeply.
  // An eye used to some haze tells more apart, but thick fog leaves nothing to tell apart.
  float used = uDazzle.w * (1.0 - uDazzle.w);
  float rise = 1.3 + 4.0 * used;
  float fall = mix(rise, uContrast + 0.75 + 1.9 * used, smoothstep(0.3, 2.2, ground - stops));
  float large = wide > 0.0 ? rise * wide / (1.0 + wide * rise / 1.15) : wide * mix(rise, fall, 0.86);
  // Where all is much alike, the eye gets used to that too, and sees small differences more clearly.
  float alike = 0.6 * used * (1.0 - smoothstep(0.0, 0.5, settled.x));
  float small = fine * (fine > 0.0 ? 1.5 : max(fall, 1.5)) + alike * clamp(fine, -0.7, 0.7);
  float seen = large + small;
  color = max(mix(vec3(light), color, uColorfulness), color * 0.55);
  color *= exp2(seen + ground + uDazzle.z - stops);
  // Strong light looks yellowish, and weak light bluish, whatever the color of the star.
  float over = stops - ground;
  color *= mix(vec3(1.0), over > 0.0 ? vec3(1.04, 1.0, 0.86) : vec3(0.93, 1.0, 1.14), over > 0.0 ? smoothstep(0.6, 2.6, over) : min(-over / 1.8, 1.0));
  // A lens gathers less light toward the edge of its picture. Bare glass loses it by the fourth power
  // of the angle from the middle, and a good lens by about half of that.
  float aside = dot(ray, rayAt(vec2(0.5)));
  color *= aside * aside;
  return burn(color * mix(uShade, vec3(1.0), smoothstep(-1.2, 1.4, seen)));
}
vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec4 image = texture(uImage, vUv);
  image.a = abs(image.a);
  vec4 spread = texture(uGlowImage, vUv);
  vec3 color = mix(image.rgb, spread.rgb, mix(GLOW_IN_FOG, uGlowShare, image.a));
  // A lamp shines in all directions, and fog sends some of that light here as well.
  color += uHalo * (spread.a * (1.0 - image.a));
  color *= uExposure;
  vec3 dazzle = uDazzle.x > 0.0 ? dazzled(color, spread.rgb * uExposure) : vec3(0.0);
  float light = dot(color, vec3(0.25, 0.6, 0.15));
  // Under smog blue is so faint that this would push it below black, and orange would turn to mustard.
  color = max(mix(vec3(light), color, uColorfulness), color * 0.55);
  color *= pow(max(light, 1e-5) / uPivot, uContrast - 1.0);
  color *= mix(uShade, vec3(1.0), smoothstep(-1.2, 1.4, log2(max(light, 1e-5) / uPivot)));
  vec3 shown = encode(mix(develop(color), dazzle, uDazzle.x));
  outColor = vec4(shown, dot(shown, vec3(0.299, 0.587, 0.114)));
}
`;

/** Smooths remaining stairs along edges (after Lottes, FXAA 3.11), then avoids banding. */
export const FINISH_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform vec2 uTexel;
uniform float uSmooth;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
float luma(vec2 at) { return texture(uImage, at).a; }
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  vec3 color = texture(uImage, vUv).rgb;
  float m = luma(vUv);
  float nw = luma(vUv + vec2(-1.0, -1.0) * uTexel);
  float ne = luma(vUv + vec2(1.0, -1.0) * uTexel);
  float sw = luma(vUv + vec2(-1.0, 1.0) * uTexel);
  float se = luma(vUv + vec2(1.0, 1.0) * uTexel);
  float low = min(m, min(min(nw, ne), min(sw, se)));
  float high = max(m, max(max(nw, ne), max(sw, se)));
  if (uSmooth > 0.5 && high - low > max(0.035, high * 0.11)) {
    vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
    float reduce = max((nw + ne + sw + se) * 0.03125, 0.0078125);
    float shrink = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
    dir = clamp(dir * shrink, vec2(-6.0), vec2(6.0)) * uTexel;
    vec3 a = 0.5 * (texture(uImage, vUv + dir * (1.0 / 3.0 - 0.5)).rgb
      + texture(uImage, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
    vec3 b = a * 0.5 + 0.25 * (texture(uImage, vUv + dir * -0.5).rgb + texture(uImage, vUv + dir * 0.5).rgb);
    float lb = dot(b, vec3(0.299, 0.587, 0.114));
    color = lb < low || lb > high ? a : b;
  }
  // Half a step of noise hides the steps of an 8-bit screen. It is too faint to see.
  float noise = hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.3) - 1.0;
  outColor = vec4(color + noise / 255.0, 1.0);
}
`;
