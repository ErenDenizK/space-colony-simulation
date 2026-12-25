/**
 * What houses, stones, and people have done to the ground around them.
 *
 * One map holds it: how far the ground lies above or below the open plain, how firmly it is
 * pressed, how coarse and how damp it is. The graphics card draws the map from one formula for
 * everything that stands in the wind, once for the whole town and once more, far finer, for the
 * surroundings of the eye. The mesh of the ground is lifted by the map, and its light follows from
 * the slopes of the map, so what the eye sees from the hill is what it stands on later.
 */

/** Reads the map. The left half is the town, the right half lies around the eye. */
export const SETTLED_MAP = /* glsl */ `
uniform sampler2D uSettled; // height, pressed, coarse, damp
uniform vec4 uSettledTown; // middle along x and z, half its width, and 0 where nothing has settled
uniform vec4 uSettledNear; // the same around the eye
vec4 settledTile(vec4 tile, float right, vec2 at) {
  vec2 size = vec2(textureSize(uSettled, 0));
  vec2 half_ = vec2(0.5 * size.x, size.y);
  vec2 q = clamp(((at - tile.xy) / tile.z * 0.5 + 0.5) * half_, vec2(0.5), half_ - 0.5);
  return textureLod(uSettled, (q + vec2(right * half_.x, 0.0)) / size, 0.0);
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

Settled settledAt(vec2 at) {
  Settled s = Settled(0.0, 0.0, 0.0, 0.0, vec2(0.0), 1.0);
  float fine = settledShare(uSettledNear, at);
  float wide = settledShare(uSettledTown, at) * (1.0 - fine);
  vec4 here = vec4(0.0);
  if (wide > 0.0) {
    float e = 4.0 * uSettledTown.z / float(textureSize(uSettled, 0).x);
    here += wide * settledTile(uSettledTown, 0.0, at);
    s.slope += wide * vec2(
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

/** Pebbles that lie bare where the wind has taken the sand between them. */
vec3 pebbles(vec2 at, float cell, float share) {
  vec2 home = floor(at / cell);
  vec3 h = hash3(home + 7.0 * cell);
  if (h.z > share) return vec3(0.0);
  float radius = cell * mix(0.16, 0.42, h.x);
  vec2 to = at - (home + 0.5 + (h.xy - 0.5) * 0.4) * cell;
  to = mat2(0.9, 0.44, -0.44, 0.9) * to * vec2(1.0, mix(1.0, 1.6, h.y));
  float q = length(to) / radius;
  if (q >= 1.0) return vec3(0.0);
  return vec3(to / radius * q * 1.4, 0.4 + 0.6 * h.y);
}

/** Changes the ground where something has stood in the wind, or somebody has walked. */
void settle(vec3 p, Settled s, float away, inout vec3 n, inout float open, inout Cover cover, inout vec3 color) {
  cover.deep += s.lift;
  cover.coarse = max(cover.coarse, 0.5 * s.coarse);
  cover.damp = max(cover.damp, s.damp);
  cover.packed = max(cover.packed, s.packed);
  // What the wind lays down is clean and even. Where it digs, the old, darker ground lies bare.
  float laid = smoothstep(0.02, 0.22, s.lift) * (1.0 - s.packed);
  color = mix(color, mix(uPlain, uFrostColor, uFrost) * 1.05, 0.5 * laid);
  color *= 1.0 - 0.3 * smoothstep(0.0, 0.7, s.coarse) - 0.1 * smoothstep(0.02, 0.2, -s.lift);
  color *= 1.0 - 0.34 * s.damp;
  // Feet leave the ground dark, and never even.
  float steps = texture(uNoise, vec3(p.x, 0.0, p.z) / 2.6).r * 0.55 + texture(uNoise, vec3(p.z, 0.4, p.x) / 0.93).b * 0.45;
  color *= 1.0 - s.packed * (0.1 + 0.34 * smoothstep(0.35, 0.75, steps) * (1.0 - smoothstep(20.0, 60.0, away)));
  float close = s.coarse * (1.0 - smoothstep(9.0, 20.0, away));
  if (close > 0.02) {
    vec3 one = pebbles(p.xz, 0.21, 0.75 * close);
    vec3 two = pebbles(p.xz + 3.7, 0.09, 0.9 * close * (1.0 - smoothstep(8.0, 16.0, away)));
    vec3 all = one.z > 0.0 ? one : two;
    if (all.z > 0.0) {
      n = normalize(n + vec3(all.x, 0.0, all.y) * 0.7);
      color *= mix(0.72, 1.12, all.z);
    }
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
  vec2 at = uTile.xy + corner * uTile.z;
#elif defined(SWEPT)
  // Around a door, as wide as people keep it free.
  vec2 at = spot.xy + corner * size.x * 1.5;
#else
  float reach = length(size.xy);
  vec2 along = vec2(-reach - 2.4 * size.z - 1.0, reach + 9.0 * size.z + 1.0);
  if (life.z > 0.5) along.y = reach + 5.5 * reach;
  float aside = reach + 1.6 * size.z + 1.0;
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

float ragged(vec2 at, float size) { return texture(uNoise, vec3(at.x / size, vSize.w, at.y / size)).g - 0.5; }
float hump(float x) { float y = max(0.0, 1.0 - x * x); return y * y; }
/** A drift: a foot that runs out softly, and a crest that the wind keeps sharp. */
float drift(float x) { float y = max(0.0, 1.0 - abs(x)); return y * y * (2.0 - y); }

void main() {
  vec2 q = vAt - vSpot.xy;
#ifdef SWEPT
  float reach = length(q * mat2(vSpot.w, -vSpot.z, vSpot.z, vSpot.w) * vec2(1.0, 0.8)) / vSize.x;
  reach += 0.5 * ragged(vAt, 24.0);
#if SWEPT == 1
  // Whoever lives here shovels the drift away from the door.
  outColor = vec4(1.0 - vLife.x * smoothstep(1.0, 0.55, reach), 1.0, 1.0, 1.0);
#else
  float trod = smoothstep(0.85, 0.25, reach) * vLife.x;
  outColor = vec4(-0.05 * trod, 0.85 * trod, 0.0, 0.0);
#endif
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
    float long_ = wide * 6.0 * (1.0 + 0.7 * wander);
    float t = clamp(behind / long_, 0.0, 1.0);
    float ridge = drift((c + 0.9 * bent * wide * t) / (wide * mix(1.15, 0.2, t)));
    lift += grown * 0.5 * h * ridge * (1.0 - t) * smoothstep(-0.9 * wide, 0.2 * wide, s);
    float hollow = hump((d - 0.25 * wide) / (0.6 * wide)) * smoothstep(-0.1, 0.8, faces);
    lift += grown * h * (0.1 * drift((d - 1.1 * wide) / (0.8 * wide)) * smoothstep(0.0, 0.9, faces) - 0.22 * hollow);
    coarse += grown * hollow * 0.8;
    lift += 0.12 * h * exp(-d / (0.3 * wide)) * (1.0 - grown * smoothstep(-0.2, 0.5, faces));
  } else {
    // The crescent before the wall. When nobody shovels any more, it moves up to the wall.
    float crest = mix(0.62, 0.2, buried) * h * (1.0 + 0.6 * wander);
    float r = d - crest;
    float before = smoothstep(-0.35, 0.55, faces);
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
    float broad = wide * mix(0.5, 0.42, t);
    float left = drift((off + apart) / broad);
    float right = drift((off - apart) / broad);
    float wings = left + right - left * right;
    float full = 1.0 - smoothstep(0.3, 1.2, abs(off) / (wide * mix(1.0, 0.25, t)));
    float shape = max(wings, full * mix(0.3, 1.0, buried));
    float along = smoothstep(-0.9 * h, 0.8 * h, behind) * (1.0 - t) * (1.0 - t * t);
    lift += grown * h * mix(0.27, 0.68, buried) * shape * along;
    // Whatever the world is like, soil lies against the foot of a wall.
    lift += exp(-d / 0.35) * (0.8 + ragged(vAt, 14.0)) * mix(0.1, 0.3, vLife.w);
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

/** People keep the ways free as long as there are people. */
export const SETTLING_WAYS_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uWorn;
uniform vec2 uWornArea;
uniform vec4 uTile;
uniform float uTended;
in vec2 vAt;
layout(location = 0) out vec4 outColor;
void main() {
  vec2 at = vAt / uWornArea.x;
  float trod = max(abs(at.x), abs(at.y)) < 1.0 && uWornArea.y > 0.0 ? texture(uWorn, at * 0.5 + 0.5).r : 0.0;
  outColor = vec4(1.0 - 0.9 * uTended * smoothstep(0.06, 0.3, trod), 1.0, 1.0, 1.0);
}
`;
