/**
 * What houses, stones, and people have done to the ground around them.
 *
 * One map holds it: how far the ground lies above or below the open plain, how firmly it is
 * pressed, how coarse and how damp it is. The graphics card draws the map from one formula for
 * everything that stands in the wind, once for the whole town and once more, far finer, for the
 * surroundings of the eye. The mesh of the ground is lifted by the map, and its light follows from
 * the slopes of the map, so what the eye sees from the hill is what it stands on later.
 */

/**
 * Reads the map. The left half is the town, the right half lies around the eye.
 *
 * What feet have done is stored as one number, from 1 in the middle of a way to 0 where nobody
 * goes. Where ways meet, the larger number counts, so they join like real ones. The number holds
 * the whole cross section: a pressed floor, and beside it a low rim of what was pushed aside.
 */
export const SETTLED_MAP = /* glsl */ `
uniform sampler2D uSettled; // height, trodden, coarse, damp
uniform vec4 uSettledTown; // middle along x and z, half its width, and 0 where nothing has settled
uniform vec4 uSettledNear; // the same around the eye
uniform vec4 uTread; // depth of a way in meters, height of its rim, whether anybody still walks, and whether wind moves sand
vec4 settledTile(vec4 tile, float right, vec2 at) {
  vec2 size = vec2(textureSize(uSettled, 0));
  vec2 half_ = vec2(0.5 * size.x, size.y);
  vec2 q = clamp(((at - tile.xy) / tile.z * 0.5 + 0.5) * half_, vec2(0.5), half_ - 0.5);
  vec4 here = textureLod(uSettled, (q + vec2(right * half_.x, 0.0)) / size, 0.0);
  float free = uTread.z * smoothstep(0.3, 0.8, here.g);
  float rim = uTread.z * smoothstep(0.02, 0.24, here.g) * (1.0 - smoothstep(0.24, 0.5, here.g));
  // Drifts do not cross a way that is in use. Whoever clears it throws the sand to its sides.
  here.r = here.r * (1.0 - 0.92 * free) + rim * (0.7 * uTread.y + 0.22 * max(here.r, 0.0)) - free * uTread.x;
  here.g = uTread.z * smoothstep(0.24, 0.7, here.g);
  return here;
}
float settledShare(vec4 tile, vec2 at) {
  if (tile.w <= 0.0) return 0.0;
  vec2 off = abs(at - tile.xy) / tile.z;
  return 1.0 - smoothstep(0.8, 0.98, max(off.x, off.y));
}
/** How far the ground at a place is lifted, in meters. */
float settledLift(vec2 at) {
  float fine = settledShare(uSettledNear, at);
  float wide = fine < 1.0 ? settledShare(uSettledTown, at) : 0.0;
  float lift = 0.0;
  if (wide > 0.0) lift = settledTile(uSettledTown, 0.0, at).r * wide;
  if (fine > 0.0) lift = mix(lift, settledTile(uSettledNear, 1.0, at).r, fine);
  return lift;
}
`;

/** Lifts the mesh. The ground around the eye has a finer mesh of its own, so the coarse one sinks below it. */
export const SETTLED_VERTEX = /* glsl */ `
${SETTLED_MAP}
uniform vec4 uNearGround; // middle along x and z of the finer mesh, half its width, and 0 without one
float settledHeight(vec2 at) {
  float lift = settledLift(at);
#ifndef FINE
  vec2 off = abs(at - uNearGround.xy);
  if (uNearGround.w > 0.0 && max(off.x, off.y) < uNearGround.z - 2.6) lift -= 3.0;
#endif
  return lift;
}
`;

export const SETTLED = /* glsl */ `
${SETTLED_MAP}
struct Settled {
  float lift; // meters above the open plain
  float packed; // pressed by feet and wheels
  float coarse; // what the wind has left where it carried the sand away
  float damp;
  vec2 slope;
  float open; // share of the starlight that nearby drifts let through
};

Settled settledAt(vec2 at, float foot) {
  Settled s = Settled(0.0, 0.0, 0.0, 0.0, vec2(0.0), 1.0);
  float fine = settledShare(uSettledNear, at);
  float wide = settledShare(uSettledTown, at) * (1.0 - fine);
  vec4 here = vec4(0.0);
  if (wide > 0.0) {
    float e = 4.0 * uSettledTown.z / float(textureSize(uSettled, 0).x);
    here += wide * settledTile(uSettledTown, 0.0, at);
    // From far away, the map is finer than the picture and would shimmer.
    float keep = seen(8.0 * e, foot);
    here.rba *= mix(1.0, keep, wide);
    if (keep > 0.0)
    s.slope += wide * keep * vec2(
      settledTile(uSettledTown, 0.0, at + vec2(e, 0.0)).r - settledTile(uSettledTown, 0.0, at - vec2(e, 0.0)).r,
      settledTile(uSettledTown, 0.0, at + vec2(0.0, e)).r - settledTile(uSettledTown, 0.0, at - vec2(0.0, e)).r) / (2.0 * e);
  }
  if (fine > 0.0) {
    float e = 4.0 * uSettledNear.z / float(textureSize(uSettled, 0).x);
    here += fine * settledTile(uSettledNear, 1.0, at);
    s.slope += fine * vec2(
      settledTile(uSettledNear, 1.0, at + vec2(e, 0.0)).r - settledTile(uSettledNear, 1.0, at - vec2(e, 0.0)).r,
      settledTile(uSettledNear, 1.0, at + vec2(0.0, e)).r - settledTile(uSettledNear, 1.0, at - vec2(0.0, e)).r) / (2.0 * e);
  }
  s.lift = here.r;
  s.packed = clamp(here.g, 0.0, 1.0);
  s.coarse = clamp(here.b, 0.0, 1.0);
  s.damp = clamp(here.a, 0.0, 1.0);
  return s;
}

/** A drift throws a shadow of its own, finer than any map of shadows. */
float settledShade(vec2 at, float lift, float sine) {
  vec2 toward = uStarDirection.xz;
  float flat_ = length(toward);
  if (flat_ < 0.05 || sine <= 0.0 || sine > 0.75) return 1.0;
  toward /= flat_;
  float climb = sine / flat_;
  float over = 0.0;
  float far = 0.22;
  for (int i = 0; i < 6; i++) {
    float above = settledLift(at + toward * far) - lift - climb * far;
    over = max(over, above / (0.02 + 0.05 * far));
    far *= 1.75;
  }
  return 1.0 - 0.92 * smoothstep(0.0, 1.0, over);
}

/**
 * Pebbles, at most one per cell, for ground from which the wind has taken the sand. Each lies pressed
 * in, holds a little sand behind it, and throws a shadow. Returns the slope along x and z, how much
 * of the pixel is stone, and how much of the starlight is left beside it.
 */
vec4 pebbles(vec2 at, float cell, float share, float foot, out float shade) {
  shade = 0.5;
  vec4 none = vec4(0.0, 0.0, 0.0, 1.0);
  float keep = seen(cell * 0.4, foot);
  if (keep <= 0.0 || share <= 0.0) return none;
  vec2 home = floor(at / cell);
  vec3 h = hash3(home + 7.0 * cell);
  if (h.z > share) return none;
  shade = fract(h.x * 13.7);
  float radius = cell * mix(0.08, 0.2, h.x * h.x);
  vec2 to = at - (home + 0.5 - 0.18 * uWind + (h.xy - 0.5) * 0.3) * cell;
  vec2 side = vec2(-uWind.y, uWind.x);
  // Behind it, a tail of sand, three times as long as the stone is wide.
  float behind = dot(to, uWind) / (radius * 6.0);
  float beside = dot(to, side) / (radius * mix(1.0, 0.25, clamp(behind, 0.0, 1.0)));
  vec4 pebble = none;
  if (behind > 0.0 && behind < 1.0 && abs(beside) < 1.0)
    pebble.xy = side * sign(beside) * 0.5 * (1.0 - behind) * (1.0 - abs(beside)) * uTread.w;
  float low = max(uStarDirection.y, 0.12) / max(length(uStarDirection.xz), 0.05);
  vec2 from = normalize(uStarDirection.xz + 1e-4);
  float along = -dot(to, from) / (radius * (1.0 + min(0.6 / low, 1.6)));
  float across = dot(to, vec2(-from.y, from.x)) / radius;
  if (along > 0.0) pebble.w = 1.0 - 0.42 * smoothstep(1.0, 0.7, along * along + across * across);
  float turn = h.y * 6.28;
  to = vec2(cos(turn) * to.x + sin(turn) * to.y, (cos(turn) * to.y - sin(turn) * to.x) * mix(1.0, 1.5, h.x));
  float d = mix(length(to), max(abs(to.x) + 0.35 * abs(to.y), abs(to.y)), 0.65) / radius;
  float in_ = smoothstep(1.0 + foot / radius, 1.0 - foot / radius, d);
  if (in_ > 0.0) {
    to = vec2(cos(turn) * to.x - sin(turn) * to.y, sin(turn) * to.x + cos(turn) * to.y);
    // Its top is flat, and its sides go down into the ground.
    pebble.xy = mix(pebble.xy, to / radius * smoothstep(0.2, 1.0, d) * 1.3, in_);
    pebble.w = mix(pebble.w, 1.0, in_);
  }
  pebble.z = in_;
  return vec4(pebble.xyz * keep, mix(1.0, pebble.w, keep));
}

/** Changes the ground where something has stood in the wind, or somebody has walked. */
void settle(vec3 p, Settled s, float foot, vec3 even, inout vec3 n, inout float open, inout Cover cover, inout Land land, inout vec3 color) {
  // What the wind lays down is clean and even, and covers whatever lay there.
  float laid = smoothstep(0.02, 0.16, s.lift) * (1.0 - s.packed) * uTread.w;
  color = mix(color, mix(uPlain, uFrostColor, uFrost) * 1.05, 0.5 * laid);
  n = normalize(mix(n, even, max(laid, 0.8 * s.packed)));
  land.stone *= 1.0 - max(laid, 0.9 * s.packed);
  cover.coarse *= 1.0 - max(laid, 0.7 * s.packed);
  cover.deep += s.lift;
  cover.damp = max(cover.damp, s.damp);
  cover.packed = max(cover.packed, s.packed);
#ifndef SEA
  color *= 1.0 - 0.3 * s.damp;
#endif
  // Where it digs, it leaves the pebbles, and between them the older, darker ground.
  float left = s.coarse * (1.0 - laid) * (1.0 - s.packed);
  if (left > 0.01) {
    cover.coarse = max(cover.coarse, 0.36 * left);
    float dark;
    float pale;
    vec4 large = pebbles(p.xz, 0.34, 0.4 * left, foot, dark);
    vec4 small = pebbles(p.xz + 3.7, 0.16, 0.6 * left, foot, pale);
    bool first = large.z > 0.0 || length(large.xy) > 0.0;
    vec4 one = first ? large : small;
    n = normalize(n + vec3(one.x, 0.0, one.y));
    color *= large.w * small.w;
    if (one.z > land.stone) land.shade = first ? dark : pale;
    land.stone = max(land.stone, one.z);
  }
}
`;

/** One rectangle for each thing, as far as its drift can reach. */
export const SETTLING_VERTEX = /* glsl */ `
precision highp float;
uniform vec4 uTile; // middle along x and z, half the width, and 0 for the left half or 1 for the right
uniform vec2 uWind;
in vec2 corner;
in vec4 spot; // x, z, and the direction ahead
in vec4 size; // half its width, half its depth, its height, and a number that differs for each
in vec4 life; // how far its drift has grown, how far it lies buried, 1 for a stone, soil that people heap up
out vec2 vAt;
flat out vec4 vSpot;
flat out vec4 vSize;
flat out vec4 vLife;
void main() {
  vSpot = spot;
  vSize = size;
  vLife = life;
#if defined(WAYS)
  // From one end of a stretch of the way to the other, with room for its rim.
  vec2 along = normalize(spot.zw - spot.xy + 1e-4);
  float room = 2.6 * max(size.x, uTile.z / float(TILE)) + 0.8;
  vec2 at = mix(spot.xy, spot.zw, 0.5 + 0.5 * corner.x) + (along * corner.x + vec2(-along.y, along.x) * corner.y) * room;
#elif defined(SWEPT)
  // Around a door, as wide as people keep it free.
  vec2 at = spot.xy + corner * size.x * 1.6;
#else
  float reach = length(size.xy);
  // Wider than any drift, or the edge of the rectangle would cut it off.
  vec2 along = vec2(-reach - 3.0 * size.z - 1.0, reach + 10.5 * size.z + 1.0);
  if (life.z > 0.5) along.y = 9.0 * reach;
  float aside = reach + 3.0 * size.z + 1.0;
  vec2 across = vec2(-uWind.y, uWind.x);
  vec2 at = spot.xy + uWind * mix(along.x, along.y, corner.x * 0.5 + 0.5) + across * corner.y * aside;
#endif
  vAt = at;
  vec2 place = (at - uTile.xy) / uTile.z;
  // Each half of the picture is one tile, and the scissor cuts off what reaches over.
  gl_Position = vec4(place.x * 0.5 - 0.5 + uTile.w, place.y, 0.0, 1.0);
}
`;

/**
 * The formula. Lengths are shares of the height of what stands there, in meters below.
 *
 * In front of a wall, the wind turns down and digs a trench at its foot, and what it digs out and
 * what it brings along lies in a crescent one height away. Around the windward corners it runs
 * fastest and leaves only pebbles. Behind the wall it drops what it carries: first in two wings,
 * and with the years in one long tail.
 */
export const SETTLING_FRAGMENT = /* glsl */ `
precision highp float;
uniform highp sampler3D uNoise;
uniform vec2 uWind;
uniform float uRain; // how much drips from the roofs, from 0 to 1
in vec2 vAt;
flat in vec4 vSpot;
flat in vec4 vSize;
flat in vec4 vLife;
layout(location = 0) out vec4 outColor;
uniform vec4 uTile;

float ragged(vec2 at, float size) { return texture(uNoise, vec3(at.x / size, vSize.w, at.y / size)).g - 0.5; }
/** The same without its finest parts, for lines that feet have made. */
float wavy(vec2 at, float size) { return textureLod(uNoise, vec3(at.x / size, vSize.w, at.y / size), 2.0).g - 0.5; }
float hump(float x) { float y = max(0.0, 1.0 - x * x); return y * y; }
/** A drift: a foot that runs out softly, and a crest that the wind keeps sharp. */
float drift(float x) { float y = max(0.0, 1.0 - abs(x)); return y * y * (2.0 - y); }

void main() {
  vec2 q = vAt - vSpot.xy;
#if defined(WAYS)
  // The larger number counts here, so the other three have to be smaller than any that is there.
  vec2 to = vSpot.zw - vSpot.xy;
  float t = clamp(dot(q, to) / max(dot(to, to), 1e-6), 0.0, 1.0);
  float texel = uTile.z / float(TILE);
  // Nobody walks a straight line, and nobody steps on the same spot twice.
  float d = length(q - to * t) + (0.35 + 0.4 * vSize.x) * (1.5 * wavy(vAt, 53.0) + 0.7 * wavy(vAt, 19.0));
  float half_ = max(vSize.x, texel);
  outColor = vec4(-1e3, vSize.y * mix(1.0, vSize.x / half_, 0.6) * (1.0 - smoothstep(0.1, 2.5, d / half_)), -1.0, -1.0);
#elif defined(SWEPT)
  float reach = length(q * mat2(vSpot.w, -vSpot.z, vSpot.z, vSpot.w) * vec2(1.0, 0.8)) / vSize.x;
  reach += 0.6 * wavy(vAt, 31.0);
  outColor = vec4(-1e3, vLife.x * (1.0 - smoothstep(0.3, 1.25, reach)), -1.0, -1.0);
#else
  // Into the space of the thing: to its right, and ahead of it.
  vec2 at = vec2(dot(q, vec2(vSpot.w, -vSpot.z)), dot(q, vSpot.zw));
  vec2 wind = vec2(dot(uWind, vec2(vSpot.w, -vSpot.z)), dot(uWind, vSpot.zw));
  vec2 half_ = vSize.xy;
  float h = vSize.z;
  bool stone = vLife.z > 0.5;
  float grown = vLife.x;
  float buried = vLife.y;
  vec2 side = vec2(-wind.y, wind.x);
  float s = dot(at, wind);
  float c = dot(at, side);
  float wide = dot(half_, abs(side));

  // Where the line of the wind through this place leaves the thing.
  float ci = clamp(c, -0.999 * wide, 0.999 * wide);
  vec2 on = side * ci;
  vec2 slant = max(abs(wind), 1e-3);
  vec2 sense = vec2(wind.x < 0.0 ? -1.0 : 1.0, wind.y < 0.0 ? -1.0 : 1.0);
  vec2 leaves = (half_ - sense * on) / slant;
  float behind = s - min(leaves.x, leaves.y);
  vec2 near = at - clamp(at, -half_, half_);
  float d = length(near);
  if (stone) {
    d = max(length(at) - wide, 0.0);
    near = at;
    behind = s - sqrt(max(wide * wide - ci * ci, 0.0));
  }
  float faces = d > 1e-3 ? -dot(normalize(near), wind) : 0.0; // 1 before it, -1 behind it
  // Gusts bend a drift as a whole. Its face stays smooth.
  float wander = ragged(vAt, 210.0);
  float bent = ragged(vAt.yx, 90.0);

  float lift = 0.0;
  float coarse = 0.0;
  float damp = 0.0;
  if (stone) {
    // A pointed tail in the lee, a hollow before it, and soil that has closed around its foot.
    float long_ = wide * 4.6 * (1.0 + 0.9 * wander);
    float t = clamp(behind / long_, 0.0, 1.0);
    float ridge = drift((c + 1.3 * bent * wide * t) / (wide * mix(1.15, 0.2, t)));
    lift += grown * 0.46 * h * ridge * (1.0 - t) * smoothstep(-0.9 * wide, 0.2 * wide, s);
    float hollow = hump((d - 0.25 * wide) / (0.6 * wide)) * smoothstep(-0.1, 0.8, faces);
    lift += grown * h * (0.05 * drift((d - 1.1 * wide) / (0.8 * wide)) * smoothstep(0.0, 0.9, faces) - 0.15 * hollow);
    coarse += grown * hollow * 0.8;
    lift += 0.12 * h * exp(-d / (0.3 * wide)) * (1.0 - grown * smoothstep(-0.2, 0.5, faces));
  } else {
    // The crescent before the wall. When nobody shovels any more, it moves up to the wall.
    float crest = mix(0.62, 0.2, buried) * h * (1.0 + 0.6 * wander);
    // At the corners the wind slips by, so the crescent swings wide of them and thins out.
    vec2 broad = half_ + 0.35 * h;
    float round_ = (length(at / broad) - 1.0) * min(broad.x, broad.y) + 0.35 * h;
    float r = mix(d, max(round_, 0.0), 0.6 * (1.0 - buried)) - crest;
    float before = smoothstep(-0.2, 0.85, faces) * (1.0 + 1.1 * wander);
    float ridge = drift(r < 0.0 ? r / mix(0.45 * h, crest * 2.4, buried) : r / (1.5 * h));
    lift += grown * h * mix(0.13, 0.36, buried) * ridge * before * (1.0 + 0.8 * bent);
    lift -= grown * h * 0.07 * (1.0 - buried) * hump(d / (0.34 * h)) * smoothstep(0.0, 0.5, faces);
    // The windward corners.
    for (int i = -1; i <= 1; i += 2) {
      vec2 out_ = side * float(i);
      vec2 corner = half_ * vec2(out_.x < 0.0 ? -1.0 : 1.0, out_.y < 0.0 ? -1.0 : 1.0);
      vec2 rel = at - corner;
      vec2 e = vec2(dot(rel, wind) / h - 0.35, dot(rel, out_) / h - 0.15) / vec2(0.85, 0.36);
      float dug = exp(-dot(e, e));
      lift -= grown * h * 0.095 * dug * (1.0 - 0.7 * buried);
      coarse += grown * dug * (1.0 - 0.8 * buried);
    }
    // The lee: two wings that start at the sides, run together, and end in one point.
    float long_ = h * mix(5.5, 8.0, buried) * (1.0 + 0.6 * wander);
    float t = clamp(behind / long_, 0.0, 1.0);
    float off = c + 0.7 * bent * t * wide;
    float apart = wide * 0.82 * (1.0 - smoothstep(0.0, 0.85, t));
    float thick = wide * mix(0.5, 0.42, t);
    float left = drift((off + apart) / thick);
    float right = drift((off - apart) / thick);
    float wings = left + right - left * right;
    float full = 1.0 - smoothstep(0.3, 1.2, abs(off) / (wide * mix(1.0, 0.25, t)));
    float shape = max(wings, full * mix(0.3, 1.0, buried));
    float along = smoothstep(-0.9 * h, 0.8 * h, behind) * (1.0 - t) * (1.0 - t * t);
    lift += grown * h * mix(0.27, 0.68, buried) * shape * along;
    // Whatever the world is like, soil lies against the foot of a wall.
    lift += exp(-d / 0.35) * (0.8 + ragged(vAt, 14.0)) * 0.1;
    // What a blade has pushed there lies as steep as soil can, load beside load, with its hollow in front.
    float load = 0.3 * abs(sin((at.x + at.y) * 1.25 + 3.0 * wander)) + 0.5 * ragged(vAt, 9.0);
    float pushed = vLife.w * h;
    lift += pushed * 0.4 * smoothstep(0.0, 1.0, 1.0 - (d - 0.25 * load) / (0.62 * h * (0.75 + 0.25 * vLife.w)));
    lift -= pushed * 0.03 * hump((d - 0.95 * h) / (0.4 * h));
    // Rain runs off the roof and washes a line around the house.
    float drip = uRain * hump((d - 0.42) / 0.2);
    lift -= 0.035 * drip;
    coarse += 0.6 * drip;
    damp += uRain * 0.8 * hump((d - 0.3) / 0.55);
  }
  outColor = vec4(lift, 0.0, coarse, damp);
#endif
}
`;
