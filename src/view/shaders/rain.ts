/**
 * Rain: what falls, where it lands, and what runs off the roofs.
 *
 * A map looks down on the town along the way of the rain. What it sees gets wet, and what it does not
 * see stays dry: porches, rooms, and the ground behind a wall. Drops, splashes, and wet ground ask it.
 */

import { RAY } from './passes.ts';
import { RAINED } from './rained.ts';
import { RIDING } from './riding.ts';

/** Places on roofs from which water looks for an edge, one in each pixel of a small picture. */
export const EAVES = { wide: 120, high: 75 } as const;

/** What the small programs of the rain share: the picture behind it, and the light in a drop. */
const FALLING = /* glsl */ `
${RIDING}
/** Where a place on a raft would be if the sea were calm. The map shows all rafts like that. */
vec3 rested(vec3 p) { return 2.0 * p - ridden(p.xz, p); }
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uForward;
uniform float uPixelsPerRadian;
uniform vec3 uLens; // see LENS_FRAGMENT
uniform vec2 uPicture; // pixels of the picture
uniform vec4 uDrops; // diameters in meters: the least, how much thicker they are on average, and the largest, then the speed of that one
uniform vec4 uFall; // wind along x and z in m/s, seconds of one exposure, gravity
uniform float uFalling; // seconds, which start over now and then
uniform vec3 uDropLight; // what a drop shows: a wide view of the sky and the ground behind it
uniform mat4 uShelterBack; // from the map to a place, seen from the middle of the map
uniform vec3 uShelterMiddle;
uniform sampler2D uPools;
uniform vec4 uPoolArea;
uniform vec3 uWindowLight;
const vec4 GONE = vec4(0.0, 0.0, 2.0, 1.0);
/** Light of lamps in a drop. It bends most of it by less than 40 degrees, so it glints before a lamp. */
vec3 lampsIn(vec3 p, float height) {
  vec2 at = (p.xz - uPoolArea.xy) / max(uPoolArea.z, 1.0);
  if (max(abs(at.x), abs(at.y)) >= 1.0) return vec3(0.0);
  return uWindowLight * textureLod(uPools, at * 0.5 + 0.5, 0.0).rgb * exp(-max(height, 0.0) * 0.3) * 2.0 / 3.14159265;
}
/**
 * One of many places that repeat all over the world, namely the one within a box around \`middle\`.
 * Whoever moves the box takes none of them along: they come in on one side and leave on the other.
 */
vec3 tiled(vec3 place, vec3 middle, vec3 box) { return middle + mod(place - middle + 0.5 * box, box) - 0.5 * box; }
/** The same for a square of the map. The ground below the origin of the world is where it begins. */
vec2 tiledOnMap(vec2 lot, vec2 middle, float half_) {
  vec2 zero = (uShelterMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xy;
  return tiled(vec3(zero + lot * 2.0 * half_, 0.0), vec3(middle, 0.0), vec3(2.0 * half_)).xy;
}
/** See \`fallSpeed\` in rain.ts. */
float speedOf(float meters) {
  float size = 6.5 * meters / uDrops.z;
  return uDrops.w * max(1.043 * (1.0 - 1.067 * exp(-0.6 * size)), 0.02);
}
/** A circle of confusion, in pixels across, for something \`far\` meters along the view axis. */
float blurAt(float far) { return 2.0 * min(uLens.x * abs(1.0 / far - uLens.y), 60.0); }

out vec2 vAt; // pixels from the middle of the streak, across and along
flat out vec4 vSize; // half its width and half its length in pixels, how soft its rim is, and how much of the light behind it hides
flat out vec3 vLight;
flat out float vAway;
/** Spreads balls that move from one place to another during the exposure over the pixels that they cross. */
vec4 streak(vec2 corner, vec3 from, vec3 to, float meters, float many, vec3 light) {
  vec4 a = projectionMatrix * viewMatrix * vec4(from, 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(to, 1.0);
  if (min(a.w, b.w) < 0.2) return GONE;
  vec2 start = (a.xy / a.w * 0.5 + 0.5) * uPicture;
  vec2 end = (b.xy / b.w * 0.5 + 0.5) * uPicture;
  float far = 0.5 * (a.w + b.w);
  float thick = meters * uPixelsPerRadian / far;
  float blur = blurAt(far);
  float runs = length(end - start);
  vec2 along = runs > 0.01 ? (end - start) / runs : vec2(0.0, 1.0);
  // Thinner than a pixel, it would break into dots. So it gets one, and weaker by as much.
  float wide = max(thick + blur, 1.15);
  float tall = max(runs + thick + blur, wide);
  // A disk that slides along hides each spot for a part of the time only.
  float hides = many * 0.785 * thick * thick / (0.85 * wide * tall);
  // One that hardly moves meanwhile is seen as it is, and needs no more light than it has.
  hides *= mix(0.35, 1.0, smoothstep(3.0, 14.0, length(to - from) / meters));
  float soft = max(0.6, 0.45 * blur);
  vSize = vec4(0.5 * wide, 0.5 * tall, soft, min(hides, 0.95));
  vLight = light;
  vAway = far;
  vAt = corner * (vec2(wide, tall) + 2.0 * soft);
  vec2 at = 0.5 * (start + end) + along * vAt.y + vec2(along.y, -along.x) * vAt.x;
  return vec4((at / uPicture * 2.0 - 1.0) * 1.0, 0.0, 1.0);
}
`;

/**
 * How much more of its light a falling drop shows than a clear ball would. A large one wobbles, and
 * gathers the sky in bright spots. Invented, so that a still picture shows what a film shows by motion.
 */
const GLINT = 10;

/** Drops before the eye. Each keeps its place in the world, wherever the eye goes or turns. */
export const DROP_VERTEX = /* glsl */ `
precision highp float;
precision highp int;
in vec3 position;
${RAY}
${RAINED}
${FALLING}
uniform vec3 uBox; // meters along each axis of the world after which the drops repeat
uniform vec4 uReach; // the middle of what this box shows, and half of its length ahead
uniform float uLeast; // diameter of the thinnest drops in this box
uniform int uLayer;
void main() {
  vec3 lot = lotAt(ivec3(gl_InstanceID, uLayer, 5));
  vec3 more = lotAt(ivec3(gl_InstanceID, uLayer, 9));
  float meters = min(uLeast - log(max(1.0 - more.x, 1e-6)) * uDrops.y, uDrops.z);
  // Eddies between the houses change the wind from drop to drop.
  vec2 gust = uFall.xy * (0.8 + 0.4 * more.y) + vec2(-uFall.y, uFall.x) * 0.24 * (more.z - 0.5);
  vec3 speed = vec3(gust.x, -speedOf(meters), gust.y);
  vec3 p = tiled(lot * uBox + speed * uFalling, uReach.xyz, uBox);
  gl_Position = GONE;
  // Most of the box lies beside the picture.
  if (abs(dot(p - uReach.xyz, uForward)) > uReach.w) return;
  vec4 seen = projectionMatrix * viewMatrix * vec4(p, 1.0);
  if (any(greaterThan(abs(seen.xy), vec2(seen.w + 0.7)))) return;
  vec3 q = p + speed * uFall.z;
  // Rain comes along a line, so what shelters one end of a streak shelters the other.
  if (!isRainedOn(rested(p))) return;
  // Those within an arm's length pass out of focus, and would be lost without more light. Invented.
  float near = 1.0 + 0.3 * smoothstep(2.2, 0.6, dot(p - uEye, uForward));
  // Some turn toward the bright sky overhead at this moment, and others toward the dark ground. So rain is
  // seen before a wall and before the sky.
  float turned = 0.4 + 1.5 * lot.x * lot.x;
  gl_Position = streak(position.xy, p, q, meters, ${GLINT.toFixed(1)} * near, uDropLight * turned + lampsIn(p, p.y - uEye.y + 1.6));
}
`;

/**
 * Where drops land. The map says which place each of them hits first: the ground, a roof, or a crate.
 * Water jumps up there as a crown and a few droplets, for about a twentieth of a second.
 */
export const SPLASH_VERTEX = /* glsl */ `
precision highp float;
precision highp int;
in vec3 position;
${RAY}
${RAINED}
${FALLING}
uniform vec4 uField; // middle of the field in the map, half its width there, and seconds of one splash
uniform highp sampler2D uDepth;
out float vBeat;
flat out vec3 vLots;
void main() {
  vec3 own = lotAt(ivec3(gl_InstanceID, 3, 21));
  float beat = uFalling / uField.w + own.x;
  vec3 lot = lotAt(ivec3(gl_InstanceID, int(floor(beat)), 23));
  vec2 at = tiledOnMap(lot.xy, uField.xy, uField.z);
  float depth = textureLod(uShelter, at, 0.0).r;
  vec3 p = uShelterMiddle + (uShelterBack * vec4(at, depth, 1.0)).xyz;
  // Nobody sees the splashes on a roof from below it.
  float texel = 2.0 / float(textureSize(uShelter, 0).x);
  vec3 east = (uShelterBack * vec4(at + vec2(texel, 0.0), textureLod(uShelter, at + vec2(texel, 0.0), 0.0).r, 1.0)).xyz + uShelterMiddle - p;
  vec3 north = (uShelterBack * vec4(at + vec2(0.0, texel), textureLod(uShelter, at + vec2(0.0, texel), 0.0).r, 1.0)).xyz + uShelterMiddle - p;
  vec3 faces = cross(east, north);
  faces *= sign(faces.y);
  p = ridden(p.xz, p);
  vec4 clip = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vSize = vec4(0.0);
  vLots = vec3(lot.z, own.yz);
  vBeat = fract(beat);
  gl_Position = GONE;
  if (depth >= 1.0 || clip.w < 0.4 || dot(faces, uEye - p) <= 0.0) return;
  // The map knows the ground only roughly. The picture says where it is.
  vec2 spot = clip.xy / clip.w * 0.5 + 0.5;
  if (any(greaterThan(abs(spot - 0.5), vec2(0.5)))) return;
  vec3 ray = rayAt(spot);
  vec3 seen = uEye + ray * axisDistance(textureLod(uDepth, spot, 0.0).r) / dot(ray, uForward);
  // It does not know the mounds in a street at all, but whatever is out in the rain gets hit.
  if (length(seen - p) > 0.05 * clip.w + 1.2 || !isRainedOn(rested(seen) + vec3(0.0, 0.08, 0.0))) return;
  p = seen;
  float meters = min(uDrops.x - log(max(1.0 - lot.z, 1e-6)) * uDrops.y, uDrops.z);
  // The crown of a drop is about four times as wide and high as the drop, and its droplets fly higher. No
  // two are alike: one drop hits a film of water and jumps, and the next one sinks into the mud.
  float jumps = 0.35 + 0.95 * own.z * own.z;
  float high = meters * 22.0 * jumps;
  float pixel = clip.w / uPixelsPerRadian;
  float size = max(high, 1.6 * pixel);
  vec2 corner = position.xy + vec2(0.0, 0.5);
  p.y += size * corner.y;
  p += vec3(-uForward.z, 0.0, uForward.x) * size * corner.x * 1.2;
  clip = projectionMatrix * viewMatrix * vec4(p, 1.0);
  // The field has no border that one could see.
  float share = high / size * smoothstep(1.0, 0.6, length(at - uField.xy) / uField.z);
  vAt = corner;
  vSize = vec4(share * share, size / pixel, 0.0, 0.0);
  vLight = (uDropLight + lampsIn(p, 0.0)) * (0.55 + 0.65 * jumps);
  vAway = clip.w - 0.06;
  gl_Position = vec4(clip.xy / clip.w, 0.0, 1.0);
}
`;

export const SPLASH_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform highp sampler2D uDepth;
in vec2 vAt;
flat in vec4 vSize;
flat in vec3 vLight;
flat in float vAway;
in float vBeat;
flat in vec3 vLots;
layout(location = 0) out vec4 outColor;
void main() {
  if (vAway > axisDistance(texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r)) discard;
  float up = 4.0 * vBeat * (1.0 - vBeat);
  // Seen from afar, a splash is a soft spot that stands on the ground.
  vec2 to = vec2(vAt.x * 5.0, (vAt.y - 0.3 * up) / (0.12 + 0.3 * up));
  float spot = 0.2 * exp(-dot(to, to));
  // Close by, the crown opens and sinks, and droplets fly on from its rim.
  float close = smoothstep(5.0, 11.0, vSize.y);
  if (close > 0.0) {
    float wall = 0.12 + 0.3 * vBeat;
    float sum = 0.55 * smoothstep(0.1, 0.02, abs(abs(vAt.x) - wall)) * smoothstep(0.42 * up + 0.03, 0.1 * up, vAt.y);
    float round_ = max(0.05, 0.9 / vSize.y);
    for (int i = 0; i < 4; i++) {
      vec2 lot = fract(vLots.xy * (3.7 + float(i) * 5.3) + float(i) * 0.37);
      vec2 off = vAt - vec2((lot.x - 0.5) * (0.3 + 0.9 * vBeat), up * (0.45 + 0.5 * lot.y));
      sum += 0.6 * smoothstep(round_ * 1.8, round_ * 0.4, length(off));
    }
    spot = mix(spot, min(sum, 1.0) * 0.27, close);
  }
  float hides = spot * vSize.x * smoothstep(0.0, 0.12, vBeat) * smoothstep(1.0, 0.75, vBeat);
  outColor = vec4(vLight * hides, hides);
}
`;

/**
 * Where water runs off the roofs: one small picture that is drawn anew only with the map. From a place
 * on a roof, each site feels its way outward until the roof ends, so nobody has to tell where eaves
 * are. It keeps the rim, seen from the middle of the map, and how far a drop falls from there.
 */
export const EAVES_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
${RAINED}
uniform mat4 uShelterBack;
uniform vec4 uField; // middle of the field in the map, and half its width there
uniform float uFieldScale; // share of the map that a meter takes
layout(location = 0) out vec4 outRim;
vec3 landsAt(vec2 at) { return (uShelterBack * vec4(at, textureLod(uShelter, at, 0.0).r, 1.0)).xyz; }
void main() {
  outRim = vec4(0.0);
  int site = int(gl_FragCoord.y) * ${EAVES.wide} + int(gl_FragCoord.x);
  vec3 lot = lotAt(ivec3(site, 41, 7));
  // As \`tiledOnMap\`. A site keeps its place on the roof when the map moves on.
  vec2 zero = (uShelterMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xy;
  vec2 at = uField.xy + mod(zero + lot.xy * 2.0 * uField.z - uField.xy + uField.z, 2.0 * uField.z) - uField.z;
  vec3 before = landsAt(at);
  // Water runs the way that the roof falls, and a little to the side, for no roof is quite even.
  const float WIDE = 0.35;
  vec2 falls_ = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    float turn_ = float(k) * 2.0943951;
    vec2 one = vec2(cos(turn_), sin(turn_));
    falls_ -= one * (landsAt(at + one * WIDE * uFieldScale).y - before.y);
  }
  if (length(falls_) < 0.02) return;
  float angle = atan(falls_.y, falls_.x) + 0.5 * (lot.z - 0.5);
  // Steps of about 0.14 m on the ground.
  vec2 way = vec2(cos(angle), sin(angle)) * 0.14 * uFieldScale;
  float first = before.y;
  vec3 next = before;
  bool found = false;
  for (int i = 0; i < 22; i++) {
    next = landsAt(at + way);
    if (before.y - next.y > 0.4) { found = true; break; }
    if (next.y - before.y > 0.35) return;
    at += way;
    before = next;
  }
  // Water runs down to an eave and past a gable.
  if (!found || first - before.y < 0.12) return;
  for (int k = 0; k < 5; k++) {
    way *= 0.5;
    vec3 middle = landsAt(at + way);
    if (before.y - middle.y > 0.35) continue;
    at += way;
    before = middle;
  }
  // The map sees the wall below an eave that faces the wind, and the ground only a little farther out.
  float ground = next.y;
  vec2 on = at + vec2(cos(angle), sin(angle)) * 0.4 * uFieldScale;
  for (int k = 0; k < 6; k++) {
    ground = min(ground, landsAt(on).y);
    on += vec2(cos(angle), sin(angle)) * 0.4 * uFieldScale;
  }
  float falls = before.y - ground;
  if (falls < 1.2) return;
  outRim = vec4(before + normalize(vec3(next.x - before.x, 0.0, next.z - before.z) + 1e-5) * 0.03, falls);
}
`;

/** Drops fall from the eaves one after another, as fast as water comes, and jump up where they land. */
export const DRIP_VERTEX = /* glsl */ `
precision highp float;
precision highp int;
in vec3 position;
${RAY}
${RAINED}
${FALLING}
uniform highp sampler2D uEaves; // see EAVES_FRAGMENT
/** Seconds for which one sees where a large drop has landed. */
const float SPLASHES = 0.09;
uniform vec4 uDrip; // streaks in the air for each site, seconds between two drops where most water comes, diameter in meters, share of the drops that come now
void main() {
  gl_Position = GONE;
  vSize = vec4(0.0);
  int sites = ${EAVES.wide * EAVES.high};
  int site = gl_InstanceID % sites;
  int turn = gl_InstanceID / sites;
  vec4 kept = texelFetch(uEaves, ivec2(site % ${EAVES.wide}, site / ${EAVES.wide}), 0);
  float falls = kept.w;
  if (falls <= 0.0) return;
  vec3 rim = uShelterMiddle + kept.xyz;
  rim = ridden(rim.xz, rim);
  float ground = rim.y - falls;
  vec3 more = lotAt(ivec3(site, 43, 7));
  // Each valley between tiles sheds its own share, in surges.
  float lasts = sqrt(2.0 * falls / uFall.w);
  // No more drops are drawn than there are streaks for them, and no two follow each other evenly.
  float gap = max(uDrip.y * (0.4 + 2.6 * more.x * more.x * more.x), (lasts + SPLASHES) / uDrip.x);
  float whole = gap * uDrip.x;
  float beat = uFalling / whole + (float(turn) + more.y * 7.0) / uDrip.x;
  vec3 each = lotAt(ivec3(site, turn, int(floor(beat))));
  // With less water, fewer drops let go. Those that do fall as before, so nothing jumps.
  if (fract(each.y * 7.13 + each.z * 3.7) > uDrip.w) return;
  float age = fract(beat) * whole - 0.9 * gap * each.x;
  float ends = age + uFall.z;
  if (turn == 0 && age > lasts) {
    // The next one hangs at the edge and grows until it lets go. It holds the whole sky.
    rim.y -= 0.03;
    gl_Position = streak(position.xy, rim, rim, uDrip.z * (0.6 + 0.6 * each.y), 1.8, 1.5 * uDropLight + lampsIn(rim, rim.y - ground));
    return;
  }
  // The wind takes hold of a large drop slowly.
  vec3 blown = vec3(uFall.x, 0.0, uFall.y) * 0.35;
  if (age > lasts && age < lasts + SPLASHES) {
    // Where it lands, it throws up a crown and a spray of droplets.
    float since = (age - lasts) / SPLASHES;
    vec3 lands = rim + blown * lasts * lasts;
    lands.y = ground;
    float high = 14.0 * uDrip.z * since * (1.0 - since) * 4.0;
    vec3 side = vec3(-uForward.z, 0.0, uForward.x) * (each.x - 0.5) * 6.0 * uDrip.z;
    gl_Position = streak(position.xy, lands, lands + vec3(0.0, high, 0.0) + side, 9.0 * uDrip.z, 0.9 * (1.0 - since), uDropLight + lampsIn(lands, 0.0));
    return;
  }
  if (ends < 0.0 || age > lasts) return;
  age = clamp(age, 0.0, lasts);
  ends = clamp(ends, 0.0, lasts);
  vec3 p = rim + vec3(0.0, -0.5 * uFall.w * age * age - 0.03, 0.0) + blown * age * age;
  vec3 q = rim + vec3(0.0, -0.5 * uFall.w * ends * ends - 0.03, 0.0) + blown * ends * ends;
  gl_Position = streak(position.xy, p, q, uDrip.z * (0.8 + 0.4 * each.y), ${GLINT.toFixed(1)} * (0.6 + 1.4 * each.z), 1.4 * uDropLight + lampsIn(p, p.y - ground));
}
`;

export const STREAK_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform highp sampler2D uDepth;
in vec2 vAt;
flat in vec4 vSize;
flat in vec3 vLight;
flat in float vAway;
layout(location = 0) out vec4 outColor;
void main() {
  if (vAway > axisDistance(texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r)) discard;
  // A ball that moves covers a strip with round ends.
  float off = length(vec2(vAt.x, max(abs(vAt.y) - (vSize.y - vSize.x), 0.0)));
  float hides = vSize.w * smoothstep(vSize.x + vSize.z, vSize.x - vSize.z, off);
  outColor = vec4(vLight * hides, hides);
}
`;
