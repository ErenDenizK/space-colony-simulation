/**
 * The skin of the ground near the eye, as a map of heights: what wind, frost, water, and people
 * have done to it. It is drawn once for a place, in three sizes, and the ground reads its slopes,
 * its little shadows, and its puddles from it.
 */

import { LAY } from './air.ts';
import { SETTLED_MAP } from './settled.ts';

/** Uniforms that tell what the ground feels like. Matches `Footing` in the core. */
export const FEEL = /* glsl */ `
uniform vec4 uFeel; // loose, frozen, wet, snow
uniform vec4 uSnowFeel; // crusted, meters that a boot sinks in, how well edges stand, how long prints last
uniform vec4 uWindFeel; // how often wind lifts grains, meters between ripples, size of a grain in meters, air
uniform vec2 uWind; // direction toward which the wind blows, along x and z
`;

/** The outline of a boot, for everything that draws prints. */
const SOLE = /* glsl */ `
/** Distance to the edge of a sole of 30 cm, in meters, below 0 inside. Its outer side is at +x. */
float sole(vec2 p) {
  // A wide front, a narrower heel, and a waist that leans inward.
  vec2 front = p - vec2(-0.006, 0.052);
  vec2 heel = p - vec2(0.004, -0.09);
  float a = length(front * vec2(1.0, 0.72)) - 0.058;
  float b = length(heel * vec2(1.0, 0.92)) - 0.045;
  float w = clamp(0.5 + 0.5 * (b - a) / 0.09, 0.0, 1.0);
  return mix(b, a, w) - 0.08 * w * (1.0 - w);
}
`;

export const FLOOR_VERTEX = /* glsl */ `
precision highp float;
uniform vec3 uTile; // middle of the map in x and z, half its width
in vec3 position;
out vec2 vAt;
void main() {
  vAt = uTile.xy + position.xy * uTile.z;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Height in meters, how much people have pressed it, what lies on it, and stones. */
export const FLOOR_FRAGMENT = /* glsl */ `
precision highp float;
uniform highp sampler3D uNoise;
${SETTLED_MAP}
uniform vec3 uTile;
uniform float uTexel; // meters
${FEEL}
${LAY}
in vec2 vAt;
layout(location = 0) out vec4 outColor;

/** Cuts through the block at a slant, so that its pattern never repeats along a line. */
vec4 cut(vec2 at, float size) {
  return texture(uNoise, vec3(at, dot(at, vec2(0.618, 0.414))) / size);
}
vec3 hash3(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
/** 1 for what this map can show, 0 for what is finer than its texels. */
float shows(float size) { return smoothstep(2.0, 4.5, size / uTexel); }

vec2 withWind(vec2 at) { return vec2(dot(at, uWind), dot(at, vec2(-uWind.y, uWind.x))); }

/** A row of waves that are long on the side of the wind and steep behind. */
float wave(float phase) {
  float f = fract(phase);
  float h = f < 0.68 ? f / 0.68 : (1.0 - f) / 0.32;
  return h * h * (3.0 - 2.0 * h);
}
float ripples(vec2 at, float size) {
  if (size <= 0.0 || shows(size) <= 0.0) return 0.0;
  vec2 way = withWind(at);
  // Crests wind gently. Bent more, they would close into rings, like the grain of wood.
  vec4 wide = texture(uNoise, vec3(way / (size * vec2(150.0, 330.0)), 0.37));
  vec4 bend = texture(uNoise, vec3(way / (size * vec2(34.0, 60.0)), 0.71));
  float phase = way.x / size + (wide.r - 0.5) * 6.0 + (bend.g - 0.5) * 1.1;
  // Two rows that hardly differ meet in forks.
  float other = way.x / (size * 1.17) + (wide.g - 0.5) * 6.5 + (bend.b - 0.5) * 1.1 + 0.4;
  float rows = mix(wave(phase), wave(other), smoothstep(0.42, 0.58, wide.a));
  return (rows - 0.5) * smoothstep(0.12, 0.55, bend.a * 0.5 + wide.b * 0.6) * shows(size);
}

/**
 * Stones, at most one in a cell, with what the wind has laid down behind them. Returns the
 * height and how much of the place is stone.
 */
vec2 stones(vec2 at, float cell, float share, float round_, float tail) {
  if (shows(cell * 0.16) <= 0.0 || share <= 0.0) return vec2(0.0);
  vec2 home = floor(at / cell);
  float height = 0.0;
  float stone = 0.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 one = home + vec2(x, y);
      vec3 h = hash3(one + cell * 17.0);
      if (h.z > share) continue;
      float luck = h.z / share;
      float radius = cell * mix(0.05, 0.2, luck * luck);
      vec2 to = at - (one + 0.1 + 0.8 * h.xy) * cell;
      vec2 way = withWind(to) / radius;
      // Broken rock has corners, and rolled stones have none.
      float turn = h.x * 6.28;
      vec2 own = vec2(cos(turn) * to.x + sin(turn) * to.y, (cos(turn) * to.y - sin(turn) * to.x) * (1.15 + 0.6 * h.y)) / radius;
      float ring = mix(max(max(abs(own.x), abs(own.y)) * 0.98, abs(own.x) * 0.62 + abs(own.y) * 0.8), length(own), 0.25 + 0.75 * round_);
      if (ring < 1.0) {
        float top = radius * mix(0.8, 0.62, round_) * (round_ > 0.5 ? sqrt(1.0 - ring * ring) : min(1.0, (1.0 - ring) * 2.6) * (0.75 + 0.3 * own.x));
        height = max(height, top * shows(radius * 2.0));
        stone = max(stone, smoothstep(1.0, 0.86, ring));
      }
      if (tail > 0.0) {
        float behind = smoothstep(-0.2, 1.2, way.x) * exp(-max(way.x, 0.0) / 5.5) * exp(-way.y * way.y * (0.8 + 0.05 * max(way.x, 0.0)));
        float before = smoothstep(-2.6, -1.0, way.x) * smoothstep(0.4, -0.9, way.x) * exp(-way.y * way.y * 0.5);
        height += tail * radius * shows(radius * 2.0) * (0.5 * behind - 0.3 * before) * (1.0 - stone);
      }
      // Loose ground leaves a dark gap around whatever stands in it.
      height -= radius * 0.12 * smoothstep(1.5, 1.05, ring) * step(1.0, ring);
    }
  return vec2(height, stone);
}

/**
 * How steeply the land rises along x and z, and how far a place lies below the land around it, both
 * in meters. Without a map of the land, 0.
 */
vec3 landAt(vec2 at) {
  if (uLayHalf <= 0.0 || max(abs(at.x), abs(at.y)) > uLayHalf - 30.0) return vec3(0.0);
  float here = layAt(at, 0.0);
  vec2 e = vec2(4.0, 0.0);
  vec2 rises = vec2(layAt(at + e.xy, 0.0) - layAt(at - e.xy, 0.0), layAt(at + e.yx, 0.0) - layAt(at - e.yx, 0.0)) / (2.0 * e.x);
  float around = 0.0;
  for (int i = 0; i < 6; i++) around += layAt(at + 22.0 * vec2(sin(float(i) * 1.0472), cos(float(i) * 1.0472)), 0.0) / 6.0;
  return vec3(rises, around - here);
}

/** Small craters, where no air stops small stones. */
float craters(vec2 at, float cell, float share) {
  if (shows(cell * 0.3) <= 0.0) return 0.0;
  vec2 home = floor(at / cell);
  float sum = 0.0;
  for (int y = 0; y <= 1; y++)
    for (int x = 0; x <= 1; x++) {
      vec2 one = home + vec2(x, y) - step(fract(at / cell), vec2(0.5));
      vec3 h = hash3(one + cell * 31.0);
      if (h.z > share) continue;
      float radius = cell * mix(0.08, 0.34, h.z / share * h.x);
      float q = length(at - (one + 0.36 + 0.28 * h.xy) * cell) / radius;
      if (q > 1.7) continue;
      float old = mix(0.25, 1.0, fract(h.y * 7.7));
      // Rounded, because dust has been creeping down their walls ever since.
      float bowl = q < 1.0 ? mix(-0.24, 0.07, smoothstep(0.1, 1.0, q)) : 0.07 * exp(-(q - 1.0) * (q - 1.0) * 9.0);
      sum += radius * bowl * old;
    }
  return sum;
}

${SOLE}
/**
 * Ground on which many have walked: soles over soles, in every direction, until no print is whole
 * any more. Each foot came at another time, so where only few go, only a few of them are there.
 * Returns how deep the last foot went, from 0 to about -1, and the share of the ground that feet
 * have reached.
 */
vec2 churned(vec2 at, float much) {
  float keep = shows(0.3);
  vec4 lumps = cut(at, 1.9);
  // Toward the side of a way, prints lie in groups with open ground between them, down to single
  // ones. So nothing there ends in a line, also where a print is too small for this map.
  float groups = (lumps.g - 0.5) * 1.5 * shows(0.6) + (cut(at, 0.7).a - 0.5) * 1.1 * shows(0.2);
  much = clamp(much + groups * 4.0 * much * (1.0 - much), 0.0, 1.0);
  vec2 all = vec2(-0.5 * much, much);
  if (keep <= 0.0) return all;
  // Dry sand runs back in from all sides, and what sticks together keeps its edges.
  float soft = max(mix(0.045, 0.024, uSnowFeel.z), 0.8 * uTexel);
  vec2 sum = vec2(0.0);
  for (int layer = 0; layer < 4; layer++) {
    float cell = 0.24 + 0.03 * float(layer);
    float turn = 0.6 + 1.9 * float(layer);
    vec2 q = vec2(cos(turn) * at.x + sin(turn) * at.y, cos(turn) * at.y - sin(turn) * at.x) / cell;
    vec2 home = floor(q);
    for (int y = -1; y <= 1; y++)
      for (int x = -1; x <= 1; x++) {
        vec2 one = home + vec2(x, y);
        vec3 h = hash3(one + 53.0 * float(layer + 1));
        vec3 luck = fract(h * vec3(17.3, 9.1, 23.7));
        float there = smoothstep(0.0, 0.1, much - 0.9 * fract(h.y * 43.7));
        if (there <= 0.0) continue;
        vec2 to = (q - one - 0.1 - 0.8 * h.xy) * cell;
        float angle = h.z * 6.28;
        vec2 own = vec2(cos(angle) * to.x + sin(angle) * to.y, cos(angle) * to.y - sin(angle) * to.x);
        float d = sole(vec2(luck.z > 0.5 ? own.x : -own.x, own.y)) + (lumps.r - 0.5) * 0.04;
        float inside = there * (1.0 - smoothstep(-soft, soft, d));
        // No foot comes down level.
        float deep = -0.15 - 0.85 * luck.x + 3.5 * own.y * (luck.y - 0.5) + 5.0 * own.x * (luck.z - 0.5);
        sum += vec2(min(deep, sum.x + 0.25) - sum.x, 1.0 - sum.y) * inside * vec2(0.85, 1.0);
      }
  }
  sum.x += (lumps.g - 0.5) * 0.7 * sum.y;
  return mix(all, sum, keep);
}

/** Old hard snow, cut by the wind into tongues with steps along their sides. */
float carved(vec2 at) {
  vec2 way = withWind(at + (cut(at, 23.0).rg - 0.5) * 2.4);
  float field = texture(uNoise, vec3(way.x / 34.0, way.y / 7.5, 0.31)).r * 0.62
    + texture(uNoise, vec3(way.x / 11.0, way.y / 2.6, 0.67)).g * 0.38;
  // Two sheets, one over the other. Each ends in an edge that the wind has undercut.
  float ragged = (texture(uNoise, vec3(way.x / 2.9, way.y / 1.3, 0.2)).r - 0.5) * 0.035;
  float upper = smoothstep(0.6, 0.625, field + ragged);
  float lower = smoothstep(0.4, 0.43, field + ragged);
  float swell = texture(uNoise, vec3(way.x / 19.0, way.y / 5.0, 0.83)).a - 0.5;
  return lower * 0.045 + upper * 0.05 + (field - 0.5) * 0.12 + swell * 0.05;
}

void main() {
  float loose = uFeel.x;
  float frozen = uFeel.y;
  float wet = uFeel.z;
  float snow = uFeel.w;
  float crusted = uSnowFeel.x;
  float powder = snow * (1.0 - crusted);
  float reach = uWindFeel.x;
  float bare = 1.0 - snow;
  float still = 1.0 - uWindFeel.w; // no air at all
  // The shape of the ground comes first. What the wind lays down there is clean and fine, and
  // where it digs, only what is too heavy stays.
  Settled shape = settledAt(vAt);
  float worn = shape.packed;
  float laid = smoothstep(0.02, 0.16, shape.lift) * (1.0 - worn);

  vec4 wide = cut(vAt, 13.0);
  vec4 middle = cut(vAt, 3.1);
  vec4 fine = cut(vAt, 0.83);
  float moved = smoothstep(0.7, 2.2, reach) * loose * (1.0 - wet) * (1.0 - crusted);

  // Ripples, and the long low waves that the same wind draws where sand or snow lies deeper.
  float height = 0.0;
  height += ripples(vAt, uWindFeel.y) * uWindFeel.y * mix(0.13, 0.2, moved) * (1.0 - wet) * (1.0 - 0.9 * crusted) * smoothstep(0.25, 0.8, reach);
  height += ripples(vAt, 2.6) * 0.14 * moved;
  height += (middle.r - 0.5) * 0.05 * moved * shows(0.4);

  // Clods and crumbs, where damp or frost holds grains together. Flour only lies in soft lumps.
  float clods = bare * mix(0.35 * loose, 1.0, clamp(wet + 0.6 * frozen, 0.0, 1.0)) * (1.0 - 0.75 * moved);
  float lump = smoothstep(0.35, 0.95, middle.b) * 0.6 + smoothstep(0.4, 1.0, fine.b) * 0.4;
  height += clods * ((middle.a - 0.5) * 0.045 * shows(0.35) + (lump - 0.4) * 0.03 * shows(0.12) + (fine.r - 0.5) * 0.018 * shows(0.08));
  height += still * ((middle.g - 0.5) * 0.02 + (fine.r - 0.5) * 0.007 * shows(0.1));
  if (still > 0.5) height += (craters(vAt, 0.42, 0.22) + craters(vAt + 3.7, 1.25, 0.24) + craters(vAt + 9.1, 3.9, 0.3)) * (1.0 - worn) + craters(vAt + 5.0, 13.0, 0.4);

  // Snow: soft pillows as long as it is powder, tongues with sharp edges once it is hard.
  height += powder * ((wide.r - 0.5) * 0.09 + (middle.g - 0.5) * 0.022);
  height += snow * crusted * (carved(vAt) + (fine.g - 0.5) * 0.006 * shows(0.1));

  float show = bare + 0.16 * snow * crusted;
  float round_ = smoothstep(0.15, 0.4, wet) * smoothstep(0.1, 0.3, frozen + wet);
  float tail = moved + 0.8 * crusted * snow + 0.35 * powder;
  float many = mix(0.35, 0.62, max(wet, frozen)) * mix(1.0, 0.55, still) * mix(1.0, 0.4, moved);
  many = mix(many, 0.9, 0.8 * shape.coarse);
  // Only what is no wider than a hand. A larger stone would look like a lid here, because this map
  // only bends the light. Such stones are bodies, see near-stones.ts.
  vec2 rock = stones(vAt, 0.24, many * 0.8 * show, round_, tail);
  vec2 more = stones(vAt + 7.3, 0.3, many * 0.4 * show, round_, tail);
  // Stones lie in fields, with open ground between.
  float field = smoothstep(0.3, 0.75, wide.g);
  field = max(field, shape.coarse);
  float clear = (1.0 - worn) * (1.0 - laid);
  height += (rock.x * field + more.x * mix(0.3, 1.0, field)) * clear;
  float stone = clamp(rock.y * field + more.y * mix(0.3, 1.0, field), 0.0, 1.0) * clear;
  stone *= smoothstep(-0.01, 0.012, height);

  // Many feet wipe out whatever lay there and leave their own. The lane that they dig belongs to
  // its shape. In the middle, where most go, even the edges of prints are ground down.
  if (worn > 0.0) {
    float boot = min(max(uSnowFeel.y, 0.002) + 0.012 * smoothstep(0.001, 0.008, uSnowFeel.y), 0.06);
    vec2 tread = churned(vAt, worn);
    float ground = smoothstep(0.8, 1.0, worn);
    height = mix(height, height * 0.16, max(tread.y, 0.6 * worn)) + boot * tread.x * mix(1.0, 0.6, ground);
    worn = mix(tread.y * mix(0.75, 1.0, clamp(-1.4 * tread.x, 0.0, 1.0)), 0.95, 0.6 * ground);
  }

  // Water stands where the ground is low. A trace of snow lies there too, out of the wind.
  float lying = 0.0;
  if (wet > 0.0) {
    // Water runs together. So it stands in few hollows, most of them in the lower parts of the land,
    // and along the ways. The hollows are read without their finest parts, the same ones for every
    // map, or the coarsest map would cut their outlines into steps. Closer by, the ripples and lumps
    // of the ground make them ragged. The slice through the noise is slanted, so it never repeats.
    vec3 land = landAt(vAt);
    vec2 way = withWind(vAt);
    float deep = 0.5 - textureLod(uNoise, vec3(way / vec2(71.0, 43.0), 0.45 + (way.x + 0.6 * way.y) / 290.0), 0.8).r;
    float dent = 0.5 - textureLod(uNoise, vec3(vAt, dot(vAt, vec2(0.618, 0.414))) / 13.0, 2.5).r;
    float region = 0.5 - textureLod(uNoise, vec3(vAt / 330.0, 0.8), 0.0).g;
    float full = 2.1 * deep + 0.45 * dent + 1.6 * region + 1.5 * clamp(land.z, -0.2, 0.2) + 0.92 * wet - 0.72;
    full += 0.4 * worn - 2.0 * shape.lift - 6.0 * height + (0.5 - middle.r) * 0.25 * shows(0.8);
    float there = smoothstep(0.02, 0.3, wet);
    lying = smoothstep(0.1, 1.5, full) * there;
    // The bank begins outside of the water. On a slope nothing stands, see skinOf.
    height -= 0.06 * there * (1.0 - smoothstep(0.035, 0.08, length(land.xy))) * smoothstep(0.0, 1.1, full);
  } else if (snow < 0.98) {
    // Wind sweeps open ground bare and leaves snow in long tongues, most of it in the same few hollows.
    vec2 way = withWind(vAt + (middle.rg - 0.5) * 1.6);
    float tongue = texture(uNoise, vec3(way / vec2(27.0, 5.5), 0.13)).r * 0.65 + texture(uNoise, vec3(way / vec2(9.0, 1.7), 0.57)).g * 0.35;
    float hollow = texture(uNoise, vec3(withWind(vAt) / vec2(71.0, 43.0), 0.45)).r;
    float gathered = (0.5 - hollow) * 2.6 + (tongue - 0.5) * 1.7 - height * 7.0 + snow * 0.75 + 0.7 * laid;
    lying = smoothstep(0.42, 0.8, gathered + (fine.g - 0.5) * 0.35) * smoothstep(0.0, 0.1, snow) * (1.0 - worn);
  }
  outColor = vec4(height, worn, lying, stone);
}
`;

/** Prints of boots and wheels, pressed into the map one after the other. */
export const PRINT_VERTEX = /* glsl */ `
precision highp float;
uniform vec3 uTile;
uniform vec2 uWind;
in vec2 corner;
in vec4 spot; // x, z, heading, half its length
in vec4 press; // 1 or more for a left boot, -1 or less for a right one, 0 for a wheel; depth; age; place along the track
out vec2 vOn;
flat out vec4 vPress;
flat out float vHalf;
flat out vec2 vFrom; // where the wind comes from, in the space of the print
void main() {
  float reach = press.x == 0.0 ? 1.3 : 1.8;
  vec2 p = corner * spot.w * reach;
  float s = sin(spot.z);
  float c = cos(spot.z);
  vOn = p;
  vPress = press;
  vHalf = spot.w;
  vFrom = -vec2(c * uWind.x - s * uWind.y, s * uWind.x + c * uWind.y);
  vec2 world = spot.xy + vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
  gl_Position = vec4((world - uTile.xy) / uTile.z, 0.0, 1.0);
}
`;
export const PRINT_FRAGMENT = /* glsl */ `
precision highp float;
uniform highp sampler3D uNoise;
uniform float uTexel;
${FEEL}
in vec2 vOn;
flat in vec4 vPress;
flat in float vHalf;
flat in vec2 vFrom;
layout(location = 0) out vec4 outColor;

${SOLE}
void main() {
  bool wheel = vPress.x == 0.0;
  float depth = vPress.y;
  float age = vPress.z;
  float hold = uSnowFeel.z;
  float d; // distance to the edge in meters, negative inside
  float tread;
  float lean = 0.0; // how much deeper it is here than in the middle, as a share
  float seed = fract(vPress.w * 7.31);
  vec2 rag = texture(uNoise, vec3(vOn * 2.4, seed)).rg - 0.5;
  vec2 p = vOn + rag * mix(0.05, 0.016, hold) * (1.0 + 2.0 * min(depth, 0.2) / 0.1);
  if (wheel) {
    d = abs(p.x) - 0.17;
    float along = vPress.w + p.y;
    // Cleats in the shape of an arrow.
    tread = smoothstep(0.35, 0.65, abs(fract((along + abs(p.x) * 0.9) / 0.19) - 0.5) * 2.0) * smoothstep(1.6, 3.2, 0.19 / uTexel);
  } else {
    float size = vHalf / 0.15;
    p /= size;
    p.x *= sign(vPress.x);
    float slur = abs(vPress.x) - 1.0;
    d = sole(p);
    if (slur > 0.0) {
      // The foot turned on its ball while it was down, and swept the ground aside with its heel.
      vec2 ball = vec2(-0.006, 0.052);
      for (int i = 1; i <= 3; i++) {
        float turn = slur * 0.42 * float(i) * (seed > 0.5 ? 1.0 : -0.8);
        vec2 q = p - ball;
        d = min(d, sole(ball + vec2(cos(turn) * q.x - sin(turn) * q.y, sin(turn) * q.x + cos(turn) * q.y)) + 0.004 * float(i));
      }
    }
    d *= size;
    // The heel comes down hard, the waist hardly touches, and the toes push off. No two feet press alike.
    float heel = smoothstep(-0.02, -0.09, p.y);
    float toe = smoothstep(0.03, 0.12, p.y);
    float shallow = 1.0 - smoothstep(0.015, 0.05, depth);
    lean = mix(-0.15, 0.25, fract(seed * 5.3)) * heel + mix(-0.1, 0.4, fract(seed * 3.7)) * toe
      - 0.5 * shallow * (1.0 - heel) * smoothstep(0.03, -0.01, p.y)
      + (fract(seed * 11.9) - 0.5) * p.x * 7.0;
    // What the toes pushed back lies in a small heap behind them.
    lean -= 0.45 * exp(-pow((p.y - 0.035) / 0.022, 2.0)) * fract(seed * 7.1) * (1.0 - shallow);
    tread = smoothstep(0.3, 0.7, abs(fract(p.y / 0.048) - 0.5) * 2.0) * smoothstep(1.8, 3.0, 0.048 / uTexel) * (1.0 - min(slur, 1.0));
  }
  // Dry sand runs in from the sides at once. Time does the same to everything else.
  float soft = max(uTexel * 0.9, mix(0.045, 0.007, hold * (1.0 - age)) + min(depth, 0.25) * 0.12);
  float inside = 1.0 - smoothstep(-soft, soft * 0.6, d);
  float fades = wheel ? 1.0 - smoothstep(0.8, 1.25, abs(vOn.y) / vHalf) : 1.0;
  float stay = 1.0 - age;
  // Wind drops what it carries where the edge shelters the ground, so that side fills up first.
  float filled = uWindFeel.w * smoothstep(0.25, 0.8, uWindFeel.x) * smoothstep(0.1, 0.6, age) * smoothstep(-0.05, 0.11, dot(vOn, vFrom));
  // Grains that were pushed aside stand around it, more of them on one side.
  float rim = exp(-pow(max(d, 0.0) / (0.016 + depth * 0.4), 2.0)) * (1.0 - inside) * (0.35 + 0.65 * uFeel.x);
  rim *= wheel ? 1.0 : 1.0 + 1.1 * dot(normalize(vOn + 1e-4), vec2(cos(seed * 40.0), sin(seed * 40.0)));
  float share = inside * fades * smoothstep(0.0, 0.3, stay);
  float floor_ = -depth * stay * max(1.0 + lean, 0.15) * (1.0 - 0.22 * tread * hold) * (1.0 - 0.75 * filled);
  // Where it is wet, water seeps into the deepest prints.
  float seep = uFeel.z * smoothstep(0.35, 0.75, uFeel.z + (seed - 0.5) * 0.5) * 0.9;
  outColor = vec4(floor_ * share + rim * depth * 0.42 * stay * fades * (0.7 + rag.x), (0.3 + 0.6 * stay) * (1.0 - 0.6 * filled) * share, seep * share, share);
}
`;

/** How the ground reads the map, and how each kind of ground answers light. */
export const ON_FLOOR = /* glsl */ `
${FEEL}
uniform highp sampler2DArray uFloor;
uniform vec3 uFloorTiles[3]; // middle in x and z, half its width; or 0 where nothing is drawn

/** Reads the finest map that covers a place, and mixes in the next one toward its border. */
vec4 floorAt(vec2 at, vec2 dx, vec2 dy) {
  vec4 sum = vec4(0.0);
  float open = 1.0;
  for (int i = 0; i < 3; i++) {
    float half_ = uFloorTiles[i].z;
    if (half_ <= 0.0) continue;
    vec2 q = (at - uFloorTiles[i].xy) / half_;
    float inside = 1.0 - smoothstep(0.78, 0.97, max(abs(q.x), abs(q.y)));
    if (inside <= 0.0) continue;
    float scale = 0.5 / half_;
    sum += textureGrad(uFloor, vec3(q * 0.5 + 0.5, float(i)), dx * scale, dy * scale) * inside * open;
    open *= 1.0 - inside;
    if (open < 0.02) break;
  }
  return sum;
}
float floorTexel(vec2 at) {
  for (int i = 0; i < 3; i++) {
    float half_ = uFloorTiles[i].z;
    if (half_ > 0.0 && max(abs(at.x - uFloorTiles[i].x), abs(at.y - uFloorTiles[i].y)) < half_ * 0.88)
      return 2.0 * half_ / float(textureSize(uFloor, 0).x);
  }
  return 10.0;
}

/** Share of light that passes over the ridges and stones toward a light in direction \`to\`. */
float grazed(vec2 at, float height, vec3 to, float reach, vec2 dx, vec2 dy) {
  float flat_ = length(to.xz);
  if (flat_ < 1e-3 || to.y <= 0.0) return 1.0;
  vec2 way = to.xz / flat_;
  float climb = to.y / flat_;
  float lit = 1.0;
  // Between two texels the map is flat, and must not shade itself.
  float spare = floorTexel(at) * 0.12;
  for (int i = 0; i < 9; i++) {
    float along = reach * pow((float(i) + 0.7) / 9.0, 1.8);
    float over = floorAt(at + way * along, dx, dy).x - height - along * climb - spare;
    // The light has a size, so shade softens on its way.
    lit = min(lit, 1.0 - smoothstep(-0.15, 0.85, over / (0.0035 + along * 0.06)));
  }
  return lit;
}
`;
