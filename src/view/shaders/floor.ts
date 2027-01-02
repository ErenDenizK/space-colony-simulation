/**
 * The skin of the ground near the eye, as a map of heights: what wind, frost, water, and people
 * have done to it. It is drawn once for a place, in three sizes, and the ground reads its slopes,
 * its little shadows, and its puddles from it.
 */

import { LAY } from './air.ts';
import { CUT } from './cut.ts';
import { MIDDLE, MIDDLE_SHADES } from './middle.ts';
import { BED, BED_RELIEF } from './sea-bed.ts';
import { SETTLED_MAP } from './settled.ts';

/** Uniforms that tell what the ground feels like. Matches `Footing` in the core. */
export const FEEL = /* glsl */ `
uniform vec4 uFeel; // loose, frozen, wet, snow
uniform vec4 uSnowFeel; // crusted, meters that a boot sinks in, how well edges stand, how long prints last
uniform vec4 uWindFeel; // how often wind lifts grains, meters between ripples, size of a grain in meters, air
uniform vec2 uWind; // direction toward which the wind blows, along x and z
`;

export const RUNNELS = /* glsl */ `
${CUT}
/**
 * Where water has run down a slope, from 0 to 1: a few long, soft streaks that point downhill. The
 * vector rises points uphill along x and z.
 */
float runnels(vec2 at, vec2 rises) {
  // The direction changes from place to place, and turning the whole plane with it would tear the
  // streaks. So they are read along two fixed directions next to it, and mixed.
  float turn = atan(rises.y, rises.x) / 6.2831853 * 16.0;
  float first = floor(turn);
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    float angle = (first + float(i)) / 16.0 * 6.2831853;
    vec2 down = vec2(cos(angle), sin(angle));
    vec2 q = vec2(dot(at, down), dot(at, vec2(-down.y, down.x)));
    // Without the finest parts of the noise, because water runs together.
    float streak = textureLod(uNoise, cutAt(vec2(q.x / 83.0, q.y / 9.0)), 2.0).g;
    sum += (i == 0 ? 1.0 - (turn - first) : turn - first) * streak;
  }
  // Most of a slope drains without a trace.
  float field = textureLod(uNoise, cutAt(at / 97.0 + 5.0), 1.0).r;
  return smoothstep(0.48, 0.85, sum) * smoothstep(0.4, 0.7, field);
}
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

const LAND = /* glsl */ `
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

/**
 * Height in meters, how much people have pressed it, what lies on it, and stones: from 0 to 1 how much
 * of the place is stone, and from 0 to -1 how much of the sky a stone beside it takes away.
 */
export const FLOOR_FRAGMENT = /* glsl */ `
precision highp float;
uniform highp sampler3D uNoise;
${SETTLED_MAP}
uniform vec3 uTile;
uniform float uTexel; // meters
${FEEL}
${LAY}
${RUNNELS}
${LAND}
${MIDDLE}
${BED}
in vec2 vAt;
layout(location = 0) out vec4 outColor;

/** Noise of this size, see \`cut.ts\`. */
vec4 cut(vec2 at, float size) {
  return texture(uNoise, cutAt(at / size));
}
vec3 hash3(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
/** 1 for what this map can show, 0 for what is finer than its texels. */
float shows(float size) { return smoothstep(2.0, 4.5, size / uTexel); }
uniform float uUnprinted; // 1 in a map whose texels are too wide for prints

vec2 withWind(vec2 at) { return vec2(dot(at, uWind), dot(at, vec2(-uWind.y, uWind.x))); }

/** A row of waves that are long on the side of the wind and steep behind. */
float wave(float phase) {
  float f = fract(phase);
  float h = f < 0.68 ? f / 0.68 : (1.0 - f) / 0.32;
  return h * h * (3.0 - 2.0 * h);
}
/** Crests lie across the wind. The number ahead is how far something holds them back, in meters. */
float ripples(vec2 at, float size, float ahead) {
  if (size <= 0.0 || shows(size) <= 0.0) return 0.0;
  vec2 way = withWind(at) + vec2(ahead, 0.0);
  // Crests wind gently. Bent more, they would close into rings, like the grain of wood.
  vec4 wide = texture(uNoise, cutAt(way / (size * vec2(150.0, 330.0))));
  vec4 bend = texture(uNoise, cutAt(way / (size * vec2(40.0, 110.0)) + 5.0));
  float phase = way.x / size + (wide.r - 0.5) * 6.0 + (bend.g - 0.5) * 0.9;
  // Two rows that hardly differ meet in forks.
  float other = way.x / (size * 1.17) + (wide.g - 0.5) * 6.5 + (bend.b - 0.5) * 0.9 + 0.4;
  float rows = mix(wave(phase), wave(other), smoothstep(0.42, 0.58, wide.a));
  return (rows - 0.5) * shows(size);
}

/**
 * Small stones, at most one in a cell, with what the wind has laid down behind them. Returns the
 * height, and how much of the place is stone, or below 0 how much of the sky it loses to one.
 * The share of the cells that hold a stone may change from place to place: toward the edge of a
 * heap, the stones become smaller before there are none.
 */
vec2 stones(vec2 at, float cell, float share, float round_, float tail) {
  if (shows(cell * 0.16) <= 0.0 || share <= 0.01) return vec2(0.0);
  vec2 home = floor(at / cell);
  float height = 0.0;
  float stone = 0.0;
  float gap = 0.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 one = home + vec2(x, y);
      vec3 h = hash3(one + cell * 17.0);
      if (h.z > share) continue;
      float luck = 1.0 - h.z / share;
      float radius = cell * mix(0.03, 0.21, luck * luck);
      vec2 to = at - (one + 0.1 + 0.8 * h.xy) * cell;
      vec2 way = withWind(to) / radius;
      // Broken rock has corners, and rolled stones have none.
      float turn = h.x * 6.28;
      vec2 own = vec2(cos(turn) * to.x + sin(turn) * to.y, (cos(turn) * to.y - sin(turn) * to.x) * (1.15 + 0.6 * h.y)) / radius;
      float ring = mix(max(max(abs(own.x), abs(own.y)) * 0.98, abs(own.x) * 0.62 + abs(own.y) * 0.8), length(own), 0.25 + 0.75 * round_);
      float clear = shows(radius * 2.0);
      if (ring < 1.0) {
        // The ground holds each of them, some by a third and some by two thirds.
        float out_ = mix(0.3, 0.75, fract(h.y * 7.3));
        float top = radius * out_ * (round_ > 0.5 ? sqrt(1.0 - ring * ring) : min(1.0, (1.0 - ring) * 2.6) * (0.85 + 0.3 * own.x));
        height = max(height, top * clear);
        stone = max(stone, smoothstep(1.0, 0.86, ring));
      }
      if (tail > 0.0) {
        float behind = smoothstep(-0.2, 1.2, way.x) * exp(-max(way.x, 0.0) / 5.5) * exp(-way.y * way.y * (0.8 + 0.05 * max(way.x, 0.0)));
        float before = smoothstep(-2.6, -1.0, way.x) * smoothstep(0.4, -0.9, way.x) * exp(-way.y * way.y * 0.5);
        height += tail * radius * clear * (0.5 * behind - 0.3 * before) * (1.0 - stone);
      }
      gap = max(gap, clear * smoothstep(1.55, 0.95, ring));
    }
  height -= 0.004 * gap * (1.0 - stone);
  return vec2(height, stone > 0.0 ? stone : -0.8 * gap);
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

${BED_RELIEF}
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
  float groups = (lumps.g - 0.5) * 0.8 * shows(0.6) + (cut(at, 0.7).a - 0.5) * 1.1 * shows(0.2);
  much = clamp(much + groups * 3.0 * much * (1.0 - much), 0.0, 1.0);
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
  float field = texture(uNoise, cutAt(way / vec2(34.0, 7.5))).r * 0.62
    + texture(uNoise, cutAt(way / vec2(11.0, 2.6) + 5.0)).g * 0.38;
  // Two sheets, one over the other. Each ends in an edge that the wind has undercut.
  float ragged = (texture(uNoise, cutAt(way / vec2(2.9, 1.3) + 11.0)).r - 0.5) * 0.035;
  float upper = smoothstep(0.6, 0.625, field + ragged);
  float lower = smoothstep(0.4, 0.43, field + ragged);
  float swell = texture(uNoise, cutAt(way / vec2(19.0, 5.0) + 17.0)).a - 0.5;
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

  // The hollows of the land, without their finest parts and the same ones for every map, or the
  // coarsest map would cut what gathers in them into steps.
  vec3 land = landAt(vAt);
  float sag = clamp(land.z, -0.2, 0.2);
  vec2 along = withWind(vAt);
  float deep = 0.5 - textureLod(uNoise, cutAt(along / vec2(71.0, 43.0) + 3.0), 0.8).r;
  float region = 0.5 - textureLod(uNoise, cutAt(vAt / 330.0 + 7.0), 0.0).g;

  // Loose sand lies in pockets, most of them in hollows. Between them the wind has swept the ground
  // hard and flat, and close to a stone it leaves only what is too heavy.
  float heap = textureLod(uNoise, cutAt(along / vec2(19.0, 12.0) + 13.0), 1.6).b - 0.5;
  // Fresh snow is loose everywhere.
  // Where gusts just move them, grains hop far under thin air and build ripples a step apart.
  float combed = smoothstep(0.28, 0.4, reach) * (1.0 - smoothstep(0.7, 1.4, reach)) * loose * (1.0 - wet) * bare;
  float scarce = mix(mix(0.16, -0.2, max(smoothstep(0.5, 1.0, loose) * smoothstep(0.25, 3.5, reach), 0.45 * combed)), -0.5, powder);
  float pocket = smoothstep(scarce, scarce + 0.24, heap + 0.6 * deep) * (1.0 - smoothstep(0.08, 0.5, shape.coarse)) * (1.0 - 0.6 * laid);

  // Ripples, and the long low waves that the same wind draws where sand or snow lies deeper. Around
  // whatever stands in their way, they bend. In sand they are nearly as low as on Earth.
  float height = 0.0;
  float ahead = 1.5 * shape.lift + min(1.2 * uWindFeel.y, 0.3) * shape.coarse;
  height += ripples(vAt, uWindFeel.y, ahead) * uWindFeel.y * mix(mix(0.065, 0.1, moved), 0.13, powder) * pocket * (1.0 - wet) * (1.0 - 0.9 * crusted) * max(smoothstep(0.25, 0.8, reach), 0.7 * combed);
  // On their backs lie others, a hand apart.
  if (combed > 0.0) height += combed * pocket * ripples(vAt + 5.0, 0.23 * uWindFeel.y, ahead) * 0.018 * uWindFeel.y;
  height += ripples(vAt, 2.6, ahead) * 0.09 * moved * pocket;
  height += (middle.r - 0.5) * mix(0.012, 0.04, pocket) * moved * shows(0.4);

  // Clods and crumbs, where damp or frost holds grains together. Flour only lies in soft lumps.
  float clods = bare * mix(0.35 * loose, 1.0, clamp(wet + 0.6 * frozen, 0.0, 1.0)) * (1.0 - 0.75 * moved) * (1.0 - 0.8 * combed * pocket);
  float lump = smoothstep(0.35, 0.95, middle.b) * 0.6 + smoothstep(0.4, 1.0, fine.b) * 0.4;
  height += clods * ((middle.a - 0.5) * 0.045 * shows(0.35) + (lump - 0.4) * 0.03 * shows(0.12) + (fine.r - 0.5) * 0.018 * shows(0.08));
  height += still * ((middle.g - 0.5) * 0.02 + (fine.r - 0.5) * 0.007 * shows(0.1));
  if (still > 0.5) height += (craters(vAt, 0.42, 0.22) + craters(vAt + 3.7, 1.25, 0.24) + craters(vAt + 9.1, 3.9, 0.3)) * (1.0 - worn) + craters(vAt + 5.0, 13.0, 0.4);

  // Snow: soft pillows as long as it is powder, tongues with sharp edges once it is hard.
  height += powder * ((wide.r - 0.5) * 0.09 + (middle.g - 0.5) * 0.022);
  height += snow * crusted * (carved(vAt) + (fine.g - 0.5) * 0.006 * shows(0.1));

  // Small stones come from somewhere, and something holds them: they lie around the rock that they
  // broke off from, where the wind digs, and where water has run. Between them the ground is clean.
  // None is wider than a hand. A larger one would look like a lid here, because this map only
  // bends the light. Such stones are bodies, see near-stones.ts.
  float round_ = smoothstep(0.15, 0.4, wet) * smoothstep(0.1, 0.3, frozen + wet);
  float tail = moved + 0.8 * crusted * snow + 0.35 * powder;
  float ran = max(smoothstep(0.02, 0.3, wet), 0.7 * smoothstep(0.05, 0.3, frozen)) * (1.0 - moved);
  float bed = 0.0;
  if (ran > 0.0) bed = ran * smoothstep(0.015, 0.04, length(land.xy)) * runnels(vAt, land.xy + 1e-5);
  float gathers = max(shape.coarse, 0.8 * bed) * (bare + 0.3 * snow * crusted) * mix(1.0, 0.75, still) * mix(1.0, 0.7, moved);
  gathers *= (1.0 - worn) * (1.0 - laid);
  // Those of a hand's width may be bodies instead.
  vec2 rock = uStanding > 0.5 ? vec2(0.0) : stones(vAt, 0.24, 0.85 * gathers, round_, tail);
  vec2 more = stones(vAt + 7.3, 0.13, 0.9 * gathers, round_, tail);
  // A dark line around each grain would make rings of them. A third of it still sets them on the ground.
  if (uStanding > 0.5 && more.y < 0.0) more.y *= 0.3;
  height += rock.x + more.x;
  float stone = max(rock.y, more.y) > 0.0 ? max(rock.y, more.y) : min(rock.y, more.y);

  // The same place seen from a hill: rock, blocks, and ridges of sand. Feet and drifts cover them.
  Middle wider = middleOf(vAt, uTexel, sag, shape.coarse, yardAt(vAt));
  float free = (1.0 - worn) * (1.0 - laid);
  if (wider.rock > 0.0) {
    // Rock is not smooth. Its thinnest layers end in low steps, and sand has pitted them.
    float t = 5.0 * (0.7 * middle.r + 0.3 * wide.a);
    float etched = 0.06 * smoothstep(0.4, 0.75, wide.b) * ((floor(t) + smoothstep(0.75, 1.0, fract(t))) / 5.0 - 0.5) * shows(0.25) + (fine.g - 0.5) * 0.012 * shows(0.1);
    height = mix(height, 0.25 * height + etched, wider.rock * free * (1.0 - powder));
  }
  height += wider.height * free;
  if (abs(wider.stone) > abs(stone)) stone = wider.stone * free;

  // Many feet wipe out whatever lay there and leave their own. The lane that they dig belongs to
  // its shape. In the middle, where most go, even the edges of prints are ground down.
  if (worn > 0.0) {
    float boot = min(max(uSnowFeel.y, 0.002) + 0.012 * smoothstep(0.001, 0.008, uSnowFeel.y), 0.06);
    vec2 tread = churned(vAt, worn);
    float ground = smoothstep(0.8, 1.0, worn);
    height = mix(height, height * 0.16, max(tread.y, 0.6 * worn)) + boot * tread.x * mix(1.0, 0.6, ground);
    worn = mix(tread.y * mix(0.75, 1.0, clamp(-1.4 * tread.x, 0.0, 1.0)), 0.95, 0.6 * ground);
  }

  // Water stands where the ground is low, and a trace of snow lies there too, out of the wind. Both
  // gather in the same few hollows, with wide bare stretches between.
  float lying = 0.0;
  if (wet > 0.0) {
    // Close by, the ripples and lumps of the ground make its outline ragged.
    float dent = 0.5 - textureLod(uNoise, cutAt(vAt / 13.0), 2.5).r;
    float full = 2.1 * deep + 0.45 * dent + 1.6 * region + 1.5 * sag + 0.92 * wet - 0.72;
    full += 0.4 * worn - 2.0 * shape.lift - 6.0 * height + (0.5 - middle.r) * 0.25 * shows(0.8);
    // Machines have filled the hollows of a lot, and it drains.
    full -= 3.0 * shape.leveled;
    float there = smoothstep(0.02, 0.3, wet);
    lying = smoothstep(0.1, 1.5, full) * there;
    // The bank begins outside of the water. On a slope nothing stands, see skinOf.
    height -= 0.06 * there * (1.0 - smoothstep(0.035, 0.08, length(land.xy))) * smoothstep(0.0, 1.1, full);
    // Water has seeped into the prints along a way, see PRINT_FRAGMENT. A map too coarse for prints
    // has their mean, or a way would turn pale where such a map takes over.
    lying = max(lying, uUnprinted * 0.55 * wet * smoothstep(0.35, 0.75, wet) * smoothstep(0.02, 0.3, shape.packed));
  } else if (snow > 0.0 && snow < 0.98) {
    // The wind has dug long hollows and leaves snow in them, up to one level. So its edge follows
    // the relief: first it fills the troughs between the ripples, and farther in it covers them.
    // A trace of snow covers the floor of a crater, but does not fill it.
    // Its tongues are read without what is finer than a step, or they would crumple the ground.
    float tongue = (textureLod(uNoise, cutAt(along / vec2(27.0, 5.5) + 19.0), 2.5).r - 0.5) * 0.9
      + (textureLod(uNoise, cutAt(along / vec2(9.0, 1.7) + 23.0), 3.5).g - 0.5) * 0.35 * shows(0.8);
    float there = smoothstep(0.0, 0.1, snow);
    float dug = 0.09 * tongue - 0.16 * deep;
    float fill = mix(-0.055, 0.12, snow) - 0.06 * (1.0 - there) + 0.09 * region + 0.4 * sag - dug - 0.85 * clamp(height, -0.1, 0.4)
      + 0.03 * laid + 0.5 * max(-shape.lift, 0.0) - 0.15 * max(worn, shape.damp);
    // Where this map is too coarse for ripples, the edge shows the share between them.
    float between = 0.12 * uWindFeel.y * (1.0 - shows(uWindFeel.y)) + 0.03 * uTexel;
    lying = smoothstep(-0.002 - between, 0.014 + between, fill + (fine.g - 0.5) * 0.006 * shows(0.2));
    // Toward its rim it grows thin, so the crests look through before it ends.
    float own = ripples(vAt + 3.0, 1.7 * uWindFeel.y, ahead) * 0.05 * uWindFeel.y + (middle.g - 0.5) * 0.012;
    height += 1.1 * dug * there + lying * (0.016 + max(fill, 0.0) + own);
  }
  float bared = bedShare(vAt);
  if (bared > 0.0) {
    // What every tide covers has nothing left of the wind, of feet, or of puddles
    // in the soil. Its own water stands where the map of the bed has it.
    vec4 bed = bedAt(vAt, vec2(uTexel, 0.0), vec2(0.0, uTexel));
    bared *= everWet(bed);
    vec2 own = bedSkin(vAt, bed);
    height = mix(height, own.x, bared);
    worn *= 1.0 - bared;
    lying *= 1.0 - bared;
    stone = mix(stone, own.y, bared);
  }
  outColor = vec4(height, worn, lying, stone);
}
`;

/** What the color of the same ground needs. It is drawn once with each map and then only read. */
export const SHADES_FRAGMENT = /* glsl */ `
precision highp float;
uniform highp sampler3D uNoise;
${SETTLED_MAP}
uniform float uTexel; // meters
${FEEL}
${LAY}
${LAND}
${MIDDLE}
${MIDDLE_SHADES}
in vec2 vAt;
layout(location = 0) out vec4 outColor;
void main() {
  Settled shape = settledAt(vAt);
  float buried = smoothstep(0.02, 0.16, shape.lift) * (1.0 - shape.packed);
  outColor = shadesAt(vAt, uTexel, clamp(landAt(vAt).z, -0.2, 0.2), shape, buried);
}
`;

/** The foot of each stone that is a body, where it lets no light in. */
export const CONTACT_VERTEX = /* glsl */ `
precision highp float;
uniform vec3 uTile;
in vec2 corner;
in vec3 stone; // x, z, and its size
out vec2 vOn;
flat out vec3 vStone;
void main() {
  vOn = corner;
  vStone = stone;
  gl_Position = vec4((stone.xy + corner * stone.z - uTile.xy) / uTile.z, 0.0, 1.0);
}
`;
export const CONTACT_FRAGMENT = /* glsl */ `
precision highp float;
${SETTLED_MAP}
uniform float uStanding; // see standing.ts
in vec2 vOn; // in sizes of the stone, which is about half as wide as this rectangle
flat in vec3 vStone;
layout(location = 0) out vec4 outColor;
void main() {
  // A small stone in the lee of a large one can lie below its drift, and then no foot shows.
  float shows = smoothstep(0.55, 0.25, settledLift(vStone.xy) / vStone.z);
  float wide = 0.85;
  if (uStanding > 0.5) {
    // It has risen with the ground, so its foot shows everywhere. Not as dark as it can be, because a stone is
    // round below, and some of the sky still shines in from the side.
    shows = 0.8;
    // A stone ends at about 0.5. Its shade goes a sixth of its width farther, or it would be a ring.
    wide = 0.66;
  }
  // The darkest value counts, so two stones side by side share one shade.
  outColor = vec4(0.0, 0.0, 0.0, -shows * smoothstep(wide, 0.42, length(vOn)));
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
out vec2 vAt; // the place on the ground, in meters
void main() {
  float reach = press.x == 0.0 ? 1.3 : 1.8;
  vec2 p = corner * spot.w * reach;
  float s = sin(spot.z);
  float c = cos(spot.z);
  vOn = p;
  vPress = press;
  vHalf = spot.w;
  vFrom = -vec2(c * uWind.x - s * uWind.y, s * uWind.x + c * uWind.y);
  vAt = spot.xy + vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
  gl_Position = vec4((vAt - uTile.xy) / uTile.z, 0.0, 1.0);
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
in vec2 vAt;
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
  // Where it is wet, water seeps into the deepest prints. A track is many short pieces, so how wet
  // it is follows from the ground: a number for each piece would show where one ends.
  float wetter = wheel ? 0.8 * (textureLod(uNoise, vec3(vAt / 19.0, 0.3), 1.0).g - 0.5) : seed - 0.5;
  float seep = uFeel.z * smoothstep(0.35, 0.75, uFeel.z + wetter * 0.5) * 0.9;
  outColor = vec4(floor_ * share + rim * depth * 0.42 * stay * fades * (0.7 + rag.x), (0.3 + 0.6 * stay) * (1.0 - 0.6 * filled) * share, seep * share, share);
}
`;

/** How the ground reads the map, and how each kind of ground answers light. */
export const ON_FLOOR = /* glsl */ `
${FEEL}
${RUNNELS}
uniform highp sampler2DArray uFloor;
uniform vec3 uFloorTiles[3]; // middle in x and z, half its width; or 0 where nothing is drawn
uniform float uFloorLeft; // how much of them an eye as high as this one still sees

/**
 * Reads the finest map that covers a place, and mixes in the next one toward its border. The maps for
 * the color lie behind the first three. The last number is the share that no map covers.
 */
vec4 mapAt(vec2 at, vec2 dx, vec2 dy, float first, out float open) {
  vec4 sum = vec4(0.0);
  open = 1.0;
  for (int i = 0; i < 3; i++) {
    float half_ = uFloorTiles[i].z;
    if (half_ <= 0.0) continue;
    vec2 q = (at - uFloorTiles[i].xy) / half_;
    float inside = uFloorLeft * (1.0 - smoothstep(0.78, 0.97, max(abs(q.x), abs(q.y))));
    if (inside <= 0.0) continue;
    float scale = 0.5 / half_;
    sum += textureGrad(uFloor, vec3(q * 0.5 + 0.5, float(i) + first), dx * scale, dy * scale) * inside * open;
    open *= 1.0 - inside;
    if (open < 0.02) break;
  }
  return sum;
}
/** Height in meters, how much people have pressed it, what lies on it, and stones. */
vec4 floorAt(vec2 at, vec2 dx, vec2 dy) {
  float open;
  return mapAt(at, dx, dy, 0.0, open);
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
