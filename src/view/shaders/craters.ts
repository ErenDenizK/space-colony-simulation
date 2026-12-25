/**
 * Craters as holes: their slopes, the shadow of their own rim, and the light that their lit side
 * throws into it.
 *
 * It finds the same craters as `src/view/craters.ts` and computes them the same way. The triangles
 * carry the height of those that are large enough for them (`step_` below), and here comes the rest:
 * the line of sight is followed down into the hole, so even a small one shows its far wall and hides
 * its near one. All slopes come from here, at every size, because the normals of the ground leave
 * craters out.
 */

import {
  BEND,
  BULGE,
  LARGEST,
  LAYERS,
  MESH_GROWTH,
  MESH_LEAST,
  REACH,
  SHAPE,
  SIDES,
  TOWN_FILLS,
} from '../craters.ts';

const number = (value: number): string => {
  const text = value.toPrecision(7);
  return /[.e]/.test(text) ? text : `${text}.0`;
};

export const CRATERS = /* glsl */ `
uniform vec4 uCraters; // share of cells with a large one, with a small one, smallest radius, sand in them
uniform vec3 uCraterSeed; // two seeds, and the radius from which craters are flatter

const float SIDES[${LAYERS}] = float[${LAYERS}](${SIDES.map(number).join(', ')});

struct Craters {
  vec3 slope;    // rise of the ground per meter, along the axes of the picture
  float touched; // 1 where the triangles have the height of a crater
  float lit;     // share of the star that no rim hides
  float open;    // share of the sky that the holes leave
  float glow;    // light from the lit side, as a share of what level ground gets
  float fresh;   // bright, broken rock that a young one has thrown out
};

highp uvec3 scramble(highp uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}

/** Place on a side of the cube, from -1 to 1, for slopes from its middle. */
vec2 unbend(vec2 slope) {
  const vec2 B = vec2(${number(BEND[0])}, ${number(BEND[1])});
  vec2 w = slope * (1.27 - 0.27 * slope * slope);
  for (int i = 0; i < 3; i++) w -= (w * (B.x + B.y * w * w) - slope) / (B.x + 3.0 * B.y * w * w);
  return w;
}

vec2 bent(vec2 w) {
  return w * (${number(BEND[0])} + ${number(BEND[1])} * w * w);
}

/** Height and slope of the ground in a crater, r radii from its middle. */
vec2 craterProfile(float r, float deep, float round_) {
  float root = sqrt(r * r + 0.04);
  float cone = ${number(SHAPE.wall)} * (root - 1.0198) + ${number(SHAPE.rim)};
  float onWall = clamp(0.5 + 0.5 * (cone + deep) / 0.2, 0.0, 1.0);
  float inside = mix(-deep, cone, onWall) + 0.2 * onWall * (1.0 - onWall);
  float insideSlope = onWall * ${number(SHAPE.wall)} * r / root;
  float s = max(r, 0.3);
  float past = max(s - 1.0, 0.0) / ${number(REACH - 1)};
  float ends = max(1.0 - past * past, 0.0);
  float thin = ${number(SHAPE.rim)} / (s * s * s);
  float outside = thin * ends * ends;
  float outsideSlope = -3.0 * outside / s - thin * ends * 4.0 * past / ${number(REACH - 1)};
  float within = clamp(0.5 + 0.5 * (outside - inside) / round_, 0.0, 1.0);
  return vec2(mix(outside, inside, within) - round_ * within * (1.0 - within), mix(outsideSlope, insideSlope, within));
}

/**
 * All craters at a place on the planet, in meters from its center. The vector eye points to the eye and
 * star to the star, both along the planet's axes, and so does land, the normal of the ground without
 * craters. The number foot is the size of a pixel on the ground in meters.
 */
Craters cratersAt(vec3 place, vec3 eye, vec3 star, vec3 land, float foot) {
  Craters all = Craters(vec3(0.0), 0.0, 1.0, 1.0, 0.0, 0.0);
  if (uCraters.x <= 0.0) return all;
  vec3 up = normalize(place);
  vec3 town = uTurn[1];
  // Everything is turned so that the third axis leaves the cube through the side that the place is on.
  vec3 size = abs(up);
  int axis = size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2;
  if (axis == 0) { up = up.yzx; eye = eye.yzx; star = star.yzx; land = land.yzx; town = town.yzx; }
  if (axis == 1) { up = up.zxy; eye = eye.zxy; star = star.zxy; land = land.zxy; town = town.zxy; }
  float side_ = up.z < 0.0 ? -1.0 : 1.0;
  uint face = uint(axis + (up.z < 0.0 ? 3 : 0));
  vec3 p = up * uRadius;
  land = up - land / max(dot(land, up), 0.2); // its slope

  float step_ = max(min(length(up - town), 1.3) * uRadius * ${number(MESH_GROWTH)}, ${number(MESH_LEAST)});
  float climb = max(dot(eye, up), 0.04);
  vec3 level = eye - up * dot(eye, up);
  float high = dot(star, up);
  vec3 toStar = star - up * high;
  float flat_ = max(length(toStar), 1e-3);
  toStar /= flat_;
  float rise = high / flat_;

  vec2 w = unbend(up.xy / size[axis]) * 0.5 + 0.5;
  vec3 slope = vec3(0.0);
  float wiped = 0.0;
  for (int layer = 0; layer < ${LAYERS}; layer++) {
    float most = uRadius * ${number(LARGEST)} / SIDES[layer];
    if (most < foot * 0.8 || most < uCraters.z * 0.8) break;
    float share = mix(uCraters.y, uCraters.x, smoothstep(40.0, 400.0, most)) * smoothstep(uCraters.z * 0.8, uCraters.z * 1.6, most);
    vec2 cell = min(floor(w * SIDES[layer]), SIDES[layer] - 1.0);
    highp uvec3 h = scramble(uvec3(uvec2(cell) + uvec2(uCraterSeed.xy), face + 6u * uint(layer)));
    if (float(h.z & 65535u) / 65536.0 >= share) continue;
    float radius = most / sqrt(1.0 + float(h.y & 65535u) / 65536.0 * 1.25);

    // Where in its cell it lies: anywhere, as long as it does not reach over the border.
    vec2 middle = (cell + 0.5) / SIDES[layer] * 2.0 - 1.0;
    vec2 m = bent(middle);
    vec2 stretch = ${number(BEND[0])} + 3.0 * ${number(BEND[1])} * middle * middle;
    vec2 wide = 2.0 / SIDES[layer] * stretch * sqrt(1.0 + m.yx * m.yx) * uRadius / (1.0 + dot(m, m));
    vec2 room = max(0.5 - ${number(REACH * BULGE)} * radius / wide, 0.0);
    vec2 chance = vec2(float(h.x & 65535u), float(h.x >> 16u)) / 65536.0;
    vec3 center = normalize(vec3(bent(middle + (chance * 2.0 - 1.0) * room * 2.0 / SIDES[layer]), side_));
    vec3 v = p - center * uRadius;
    float away = length(v);
    if (away > ${number(REACH * BULGE)} * radius) continue;

    float age = float(h.y >> 16u) / 65536.0;
    // People have filled the small ones around their town.
    float clear_ = length(center - town) * uRadius - 1.3 * radius;
    float filled = 1.05 * (1.0 - smoothstep(${number(TOWN_FILLS[0])}, ${number(TOWN_FILLS[1])}, clear_));
    float kept = max(smoothstep(filled - 0.05, filled, float((h.z >> 16u) & 255u) / 256.0), smoothstep(200.0, 300.0, radius));
    float left = kept * (1.0 - smoothstep(1.0, 1.5, age * radius * wiped));
    // It fades before it gets smaller than a pixel.
    left *= smoothstep(0.8, 2.4, radius / foot);
    if (left <= 0.0) continue;

    float turn = float(h.z >> 24u) / 256.0 * 2.0 * PI;
    float deep = ${number(SHAPE.floor)} * (1.0 - uCraters.w) * min(1.0, pow(uCraterSeed.z / radius, 0.7));
    float young = 1.0 - age;
    float tall = (0.2 + 0.8 * young * sqrt(young)) * left;
    float inMesh = smoothstep(2.5, 5.0, radius / step_);

    // What the triangles leave out, the line of sight goes down into: to the wall of a bowl.
    float missing = tall * (1.0 - inMesh) * deep / radius;
    float inner = 1.0 - away * away / (radius * radius);
    if (missing * radius > 0.02 * foot && inner > 0.0) {
      float a = missing * dot(level, level);
      float b = climb - 2.0 * missing * dot(v, level);
      float c = missing * inner * radius * radius;
      float along = 2.0 * c / (b + sqrt(b * b + 4.0 * a * c));
      v -= level * along;
      p -= level * along;
      w = unbend(p.xy / abs(p.z)) * 0.5 + 0.5;
      away = length(v);
    }

    float r2 = dot(v.xy, v.xy) + 1e-6;
    float two = ((v.x * v.x - v.y * v.y) * cos(turn) + 2.0 * v.x * v.y * sin(turn)) / r2;
    float three = (v.x * (v.x * v.x - 3.0 * v.y * v.y) * sin(turn) + v.y * (3.0 * v.x * v.x - v.y * v.y) * cos(turn)) / (r2 * sqrt(r2));
    float real = radius * (1.0 + 0.035 * two + 0.03 * three);
    float r = away / real;
    float round_ = 0.03 + 0.35 * age + 0.8 * foot / radius;
    vec2 here = craterProfile(r, deep, round_) * tall;

    // The star is hidden where its ray, on the way out, runs below the rim.
    vec3 q = v / real;
    float ahead = dot(q, toStar);
    float beside = r * r - ahead * ahead;
    float crest = craterProfile(1.0, deep, round_).x * tall;
    float clears = -1.0;
    if (r < 1.0) clears = -ahead + sqrt(max(1.0 - beside, 0.0));
    else if (ahead < 0.0) {
      clears = -ahead - sqrt(max(1.0 - beside, 0.0));
      crest *= beside < 1.0 ? 1.0 : 1.0 / (beside * sqrt(beside));
    }
    if (clears > 0.0) {
      float over = here.x + clears * (rise - dot(land + slope, toStar)) - crest;
      all.lit *= smoothstep(-0.02 * clears - 0.5 * foot / radius - 0.004, 0.0, over);
    }

    // In a bowl, the lit part throws the same light on every place, and hides the same part of the sky.
    float flatness = 2.0 / max((deep + ${number(SHAPE.rim)}) * tall, 0.01);
    float held = 1.0 / (1.0 + 0.25 * flatness * flatness) * (1.0 - smoothstep(0.8, 1.05, r));
    all.open *= 1.0 - held;
    all.glow += held;
    all.touched = max(all.touched, inMesh * kept * (1.0 - smoothstep(1.45, 1.65, r)));
    vec3 out_ = v - up * dot(v, up);
    slope += out_ / max(length(out_), 1e-3) * here.y;
    float covers = kept * (1.0 - smoothstep(1.0, ${number(REACH)}, r));
    all.fresh = max(all.fresh, covers * left * smoothstep(0.25, 0.0, age));
    wiped = max(wiped, covers / max(age * radius, 1e-3));
  }
  if (axis == 0) slope = slope.zxy;
  if (axis == 1) slope = slope.yzx;
  all.slope = vec3(dot(uTurn[0], slope), dot(uTurn[1], slope), dot(uTurn[2], slope));
  return all;
}

/** What a hole does to the light that reaches a place in it, and to the color of its ground. */
void holeLight(Craters craters, float share, vec3 ground, float altitude, float sine, inout vec3 color, inout Light light) {
  light.star *= mix(1.0, craters.lit, share);
  light.sky += uStarLight * starlightAt(altitude, sine) * max(sine, 0.0) * ground * craters.glow * share;
  color *= 1.0 + 0.35 * craters.fresh * share;
}

/** Leans a normal by the slopes of the craters. */
vec3 leaned(vec3 n, vec3 up, vec3 slope) {
  return normalize(n / max(dot(n, up), 0.2) - slope);
}
`;
