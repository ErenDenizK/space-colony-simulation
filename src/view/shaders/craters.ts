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
  CROWDS,
  FINER,
  LARGEST,
  LAYERS,
  MESH_ALL,
  MESH_FROM,
  MESH_GROWTH,
  MESH_LEAST,
  MOSTLY_OLD,
  MOST_AROUND,
  RAYS,
  REACH,
  ROCK_ALL,
  ROCK_FROM,
  SHAPE,
  SMALL_TO_LARGE,
  TOWN_FILLS,
  WALKED,
  WORN_LEAST,
} from '../craters.ts';

const number = (value: number): string => {
  const text = value.toPrecision(7);
  return /[.e]/.test(text) ? text : `${text}.0`;
};

export const CRATER_PROFILE = /* glsl */ `
/** Height and slope of the ground in a crater. See the function profile in craters.ts. */
vec2 craterProfile(float r, float deep, float round_, float wide, float lump) {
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
  vec2 at = vec2(mix(outside, inside, within) - round_ * within * (1.0 - within), mix(outsideSlope, insideSlope, within));
  if (wide > 0.0) {
    float q = r * lump / 0.2;
    float peak = 0.45 * deep * wide * exp(-q * q);
    float steps = 0.01 * wide * smoothstep(0.9, 1.18, lump) * smoothstep(0.58, 0.72, r) * smoothstep(1.0, 0.92, r);
    float turn = 30.0 * r * lump;
    at += vec2(peak + steps * sin(turn), -2.0 * q * lump / 0.2 * peak + steps * 30.0 * lump * cos(turn));
  }
  return at;
}
`;

export const CRATERS = /* glsl */ `
uniform vec4 uCraters; // share of cells with a large one, with a small one, smallest radius, sand in them
uniform vec3 uCraterSeed; // two seeds, and the radius from which craters are flatter, below 0 where nobody has filled any

struct Craters {
  vec3 slope;    // rise of the ground per meter, along the axes of the picture
  float touched; // 1 where the triangles have the height of a crater
  float lit;     // share of the star that no rim hides
  float open;    // share of the sky that the holes leave
  float glow;    // light from the lit side, as a share of what level ground gets
  float fresh;   // bright, broken rock that a young one has thrown out
  float rocky;   // rock that stands out of the wall below a young rim
  float coarse;  // stones that lie around it
  float runs;    // light and dark tongues of what has slid down, around 0
};
const Craters NO_CRATERS = Craters(vec3(0.0), 0.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0);

/** Sine of half the width of what lights them. A star is so small that only its rims soften a shadow. */
float starWide = 0.0;

#ifdef CRATERS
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

${CRATER_PROFILE}

/** 0 for a crater that wears away in a short time, 1 for one that outlasts small impacts. */
float largeness(float radius) { return smoothstep(${number(SMALL_TO_LARGE[0])}, ${number(SMALL_TO_LARGE[1])}, radius); }

/** How much more or less likely a crater is in this part of the ground. See crowdAt in craters.ts. */
float crowdAt(vec2 cell, uint z, uint lots) {
  vec2 moved = vec2(float((lots >> 16u) & 255u), float(lots >> 24u)) / 256.0;
  float crowd = 1.0;
${CROWDS.map(
  (
    { cells, least, most },
    i,
  ) => `  crowd *= mix(${number(least)}, ${number(most)}, float(scramble(uvec3(uvec2(
    floor((cell + moved * ${number(cells)}) / ${number(cells)})) + uvec2(uCraterSeed.xy), z + ${1024 * (i + 1)}u)).x & 65535u) / 65536.0);`,
).join('\n')}
  return crowd;
}

/**
 * All craters at a place on the planet, in meters from its center. The vector eye points to the eye and
 * star to the star, both along the planet's axes, and so does land, the normal of the ground without
 * craters. A pixel is near meters wide there, and afar says how much of the land is drawn as from orbit.
 */
Craters cratersAt(vec3 place, vec3 eye, vec3 star, vec3 land, float near, float afar) {
  Craters all = NO_CRATERS;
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
  vec3 level = eye - up * dot(eye, up);
  // Seen at a low angle, a pixel on the ground is far longer than it is wide.
  float climb = max(dot(eye, up) - dot(land, level), 0.04);
  float foot = near / climb;
  float high = dot(star, up);
  vec3 toStar = star - up * high;
  float flat_ = max(length(toStar), 1e-3);
  toStar /= flat_;
  float rise = high / flat_;

  vec2 w = unbend(up.xy / size[axis]) * 0.5 + 0.5;
  vec3 slope = vec3(0.0);
  vec3 lean = vec3(0.0); // the same, for the way to the rim of a crater in a crater
  // The larger craters that reach here: how much they cover, and the time since they fell.
  // Not in a list: a card that looks things up in one by number keeps it outside of its registers.
  vec4 covers = vec4(0.0);
  vec4 covers2 = vec4(0.0);
  vec4 since = vec4(1.0);
  vec4 since2 = vec4(1.0);
  int around = 0;
  // How far the ray to the star passes above the rims, in meters, and how wide its half shadow is.
  float margin = 1e5;
  float reach = 1e5; // meters to the rim that hides the star
  float blur = 0.0;
  float edge = 0.6 * near * (0.3 + abs(rise));
  // Begins with a whole number, or a rounded one would give a layer other cells than craters.ts has.
  float finer = 2.0;
  for (int layer = 0; layer < ${LAYERS}; layer++) {
    if (layer > 0) finer *= ${number(FINER)};
    float cells = floor(finer + 0.5); // along a side of the cube
    float most = uRadius * ${number(LARGEST)} / cells;
    if (most < foot * 1.2 || most < uCraters.z * 0.8) break;
    float share = mix(uCraters.y, uCraters.x, smoothstep(40.0, 400.0, most)) * smoothstep(uCraters.z * 0.8, uCraters.z * 1.6, most);
    vec2 cell = min(floor(w * cells), cells - 1.0);
    uint sheet = face + 6u * uint(layer);
    highp uvec3 h = scramble(uvec3(uvec2(cell) + uvec2(uCraterSeed.xy), sheet));
    float lot = float(h.z & 65535u) / 65536.0;
    float large = largeness(most);
    if (large < 1.0) share *= mix(crowdAt(cell, sheet, h.z), 1.0, large);
    if (lot >= share) continue;
    float radius = most / sqrt(1.0 + float(h.y & 65535u) / 65536.0 * 1.25);

    // Where in its cell it lies: anywhere, as long as it does not reach over the border.
    vec2 middle = (cell + 0.5) / cells * 2.0 - 1.0;
    vec2 m = bent(middle);
    vec2 stretch = ${number(BEND[0])} + 3.0 * ${number(BEND[1])} * middle * middle;
    vec2 wide = 2.0 / cells * stretch * uRadius / sqrt((1.0 + m * m) * (1.0 + dot(m, m)));
    vec2 room = max(0.5 - ${number(REACH * BULGE)} * radius / wide, 0.0);
    vec2 chance = vec2(float(h.x & 65535u), float(h.x >> 16u)) / 65536.0;
    vec3 center = normalize(vec3(bent(middle + (chance * 2.0 - 1.0) * room * 2.0 / cells), side_));
    vec3 v = p - center * uRadius;
    float away = length(v);
    if (away > ${number(REACH * BULGE)} * radius) continue;

    large = largeness(radius);
    float age = pow(float(h.y >> 16u) / 65536.0, mix(${number(MOSTLY_OLD)}, 1.0, large));
    // People have filled the small ones around their town.
    float clear_ = length(center - town) * uRadius - 1.3 * radius;
    float filled = step(0.0, uCraterSeed.z) * 1.05 * (1.0 - smoothstep(${number(TOWN_FILLS[0])}, ${number(TOWN_FILLS[1])}, clear_));
    float kept = max(smoothstep(filled - 0.05, filled, float((h.z >> 16u) & 255u) / 256.0), smoothstep(200.0, 300.0, radius));
    // Where people walk and build, the ground is as they see it. Nothing is left to the line of sight.
    float walked = max(length(center - town) * uRadius * ${number(MESH_GROWTH)}, ${number(MESH_LEAST)});
    kept *= max(smoothstep(${number(WALKED[0])}, ${number(WALKED[1])}, clear_), smoothstep(${number(MESH_ALL * 0.8)}, ${number(MESH_ALL)}, radius / walked));
    // A large one wipes out what is older, all of it inside, and less and less farther out.
    float fell = age * radius;
    float left = kept;
    vec4 older = 1.0 - covers * smoothstep(1.0, 1.5, fell / since);
    vec4 older2 = 1.0 - covers2 * smoothstep(1.0, 1.5, fell / since2);
    left *= older.x * older.y * older.z * older.w * older2.x * older2.y * older2.z * older2.w;
    // It fades before it gets smaller than a pixel.
    left *= smoothstep(1.2, 3.6, radius / foot);
    if (left <= 0.0) continue;

    float turn = float(h.z >> 24u) / 256.0 * 2.0 * PI;
    float deep = ${number(SHAPE.floor)} * (1.0 - uCraters.w) * min(1.0, pow(abs(uCraterSeed.z) / radius, 0.7));
    float young = 1.0 - age;
    float tall = mix(mix(${number(WORN_LEAST[0])}, ${number(WORN_LEAST[1])}, large), 1.0, young * sqrt(young)) * left;
    float inMesh = smoothstep(${number(MESH_FROM)}, ${number(MESH_ALL)}, radius / step_);

    // What the triangles leave out, the line of sight goes down into: to the wall of a bowl.
    float missing = tall * (1.0 - inMesh) * deep / radius;
    float inner = 1.0 - away * away / (radius * radius);
    if (missing * radius > 0.02 * foot && inner > 0.0) {
      float a = missing * dot(level, level);
      float b = climb - 2.0 * missing * dot(v, level);
      float c = missing * inner * radius * radius;
      float root = sqrt(b * b + 4.0 * a * c);
      // The same root of the parabola, written so that nothing is divided by zero at a near rim.
      float along = b > 0.0 ? 2.0 * c / (b + root) : (root - b) / (2.0 * a);
      v -= level * along;
      p -= level * along;
      w = unbend(p.xy / abs(p.z)) * 0.5 + 0.5;
      away = length(v);
    }

    float r2 = dot(v.xy, v.xy) + 1e-6;
    float two = ((v.x * v.x - v.y * v.y) * cos(turn) + 2.0 * v.x * v.y * sin(turn)) / r2;
    float three = (v.x * (v.x * v.x - 3.0 * v.y * v.y) * sin(turn) + v.y * (3.0 * v.x * v.x - v.y * v.y) * cos(turn)) / (r2 * sqrt(r2));
    float bulge = 0.035 * two + 0.03 * three;
    float real = radius * (1.0 + bulge);
    float r = away / real;
    float round_ = 0.03 + 0.35 * age + 0.8 * foot / radius;
    float wide_ = smoothstep(1.1, 2.4, radius / abs(uCraterSeed.z)) * young;
    // From orbit, whole steps of a wall would look as if somebody had drawn the rim two or three times.
    vec2 here = craterProfile(r, deep, round_, wide_, mix(1.0 + 4.0 * bulge, min(1.0 + 4.0 * bulge, 0.92), afar)) * tall;

    // The star is hidden where its ray, on the way out, runs below the rim.
    vec3 q = v / real;
    float ahead = dot(q, toStar);
    float beside = r * r - ahead * ahead;
    float clears = -1.0;
    float past = 1.0;
    if (r < 1.0) clears = -ahead + sqrt(max(1.0 - beside, 0.0));
    else if (ahead < 0.0) {
      // From outside, it meets the rim, or passes beside it over ground that is lower.
      clears = -ahead - sqrt(max(1.0 - beside, 0.0));
      past = sqrt(max(beside, 1.0));
    }
    float crest = craterProfile(past, deep, round_, 0.0, 1.0).x * tall;
    // Whatever stands higher here gets out of the shadows of the larger ones, and a hole deeper into
    // them. But where the hole has taken away the very rim that casts the shadow, it brings no more.
    float exit_ = max(clears, 0.0) * radius;
    margin += here.x * radius * (here.x < 0.0 ? smoothstep(0.7, 1.5, reach / max(exit_, 1e-2)) : 1.0);
    float sunlit = smoothstep(-0.1 * radius, 0.0, margin);
    if (clears > 0.0) {
      float over = (here.x + clears * (rise - dot(land + lean, toStar)) - crest) * radius;
      // No shadow ends at the border of a cell.
      over += radius * smoothstep(1.35, 1.65, r);
      if (over < margin) {
        margin = over;
        reach = exit_;
        // The rim of an old or small one is uneven, so its shadow has no sharp edge.
        blur = exit_ * (0.015 + 0.08 * age + 0.04 * smoothstep(60.0, 10.0, radius) + starWide);
      }
    }

    // In a bowl, the lit part throws the same light on every place, and hides the same part of the sky.
    float flatness = 2.0 / max((deep + ${number(SHAPE.rim)}) * tall, 0.01);
    float held = 1.0 / (1.0 + 0.25 * flatness * flatness) * (1.0 - smoothstep(0.8, 1.05, r));
    all.open *= 1.0 - held;
    all.glow += held * sunlit;
    all.touched = max(all.touched, inMesh * kept * (1.0 - smoothstep(1.45, 1.65, r)));
    vec3 out_ = v - up * dot(v, up);
    out_ /= max(length(out_), 1e-3);
    slope += out_ * here.y;
    // The smaller ones lie on this slope, and it turns them toward the eye or away from it.
    vec3 all_ = land + slope;
    climb = max(dot(eye, up) - dot(all_, level), 0.04);
    foot = near * sqrt(1.0 + dot(all_, all_)) / climb;
    // Near its rim, the wall of the larger one ends before that of the smaller one does.
    lean += out_ * here.y * mix(1.0, 0.2, smoothstep(0.65, 0.95, r));
    float covered = kept * (1.0 - smoothstep(1.0, ${number(REACH)}, r));
    float new_ = left * young * young;
    all.fresh = max(all.fresh, covered * left * smoothstep(0.25, 0.0, age));
    // A small one only stirs dust. A larger one reaches rock and breaks it into blocks.
    float reached = new_ * smoothstep(${number(ROCK_FROM)}, ${number(ROCK_ALL)}, radius);
    // Loose ground slides where it lies steeper than about 20 degrees, on walls that are high enough. The
    // tongues are some 25 meters wide. On a small wall, they would look like the petals of a flower.
    float wall = smoothstep(0.2, 0.45, here.y) * smoothstep(40.0, 120.0, radius) * smoothstep(14.0, 6.0, foot);
    if (wall > 0.0 || reached > 0.0) {
      // On a high wall they are wider, or they would be hairs from the rim to the floor.
      float fine = max(radius / (100.0 * max(1.0, sqrt(radius / 300.0))), 0.8);
      float coarser = log2(max(64.0 * fine * near / max(away, 0.1 * radius), 2.5));
      float streams = textureLod(uNoise, vec3(out_.xy * fine, turn + 0.2 * r * fine), coarser).r - 0.5;
      // Few of them reach the floor, and there are parts of a wall without any. Each lies alone on
      // it, for tongues side by side all around would look like the folds of a skirt.
      float tongue = smoothstep(-0.05, 0.5, streams) - 0.3;
      all.runs = mix(all.runs, 0.9 * tongue, wall * smoothstep(-0.05, 0.04, bulge) * smoothstep(0.3, 0.8, r + 0.8 * streams));
      // Only a deep one cuts through the dust into solid rock. In others it would be patches without
      // a reason. Its edges follow the relief of the ground, as those of any rock do. Seen from farther
      // away, rock and stones are only dust in the eye.
      all.rocky = max(all.rocky, smoothstep(9.0, 3.0, foot) * new_ * smoothstep(120.0, 300.0, radius) * smoothstep(0.7, 0.86, r) * smoothstep(1.03, 0.97, r) * 0.8);
      float thrown = smoothstep(0.92, 1.04, r) * smoothstep(1.6, 1.0, r);
      all.coarse = max(all.coarse, reached * thrown * 0.45 * smoothstep(1.0, 0.25, near) * smoothstep(6.0, 2.0, foot));
    }
    if (around < ${MOST_AROUND}) {
      vec4 now = vec4(equal(ivec4(around & 3), ivec4(0, 1, 2, 3)));
      if (around < 4) {
        covers = mix(covers, vec4(covered), now);
        since = mix(since, vec4(max(fell, 1e-3)), now);
      } else {
        covers2 = mix(covers2, vec4(covered), now);
        since2 = mix(since2, vec4(max(fell, 1e-3)), now);
      }
      around++;
    }
  }
  // The edge of a shadow is as soft as the star is wide, and never sharper than a pixel.
  all.lit = smoothstep(-2.0 * edge - blur, 0.5 * blur, margin);
  if (axis == 0) slope = slope.zxy;
  if (axis == 1) slope = slope.yzx;
  all.slope = vec3(dot(uTurn[0], slope), dot(uTurn[1], slope), dot(uTurn[2], slope));
  return all;
}

/**
 * How much bright dust a young, large crater has thrown over a place: a sheet around it, and streaks that run
 * straight away from it for many times its width.
 */
float raysAt(vec3 place) {
  float bright = 0.0;
  for (int i = 0; i < ${RAYS}; i++) {
    float radius = uRays[i].w;
    if (radius <= 0.0) break;
    vec3 v = place - uRays[i].xyz * uRadius;
    float r = length(v) / radius;
    if (r > 16.0) continue;
    vec3 up = uRays[i].xyz;
    vec3 level = v - up * dot(v, up);
    vec3 out_ = level / max(length(level), 1e-3);
    float ray = textureLod(uNoise, out_ * 0.9 + float(i) * 0.37, 0.0).r;
    float fine = textureLod(uNoise, out_ * 2.7 + float(i) * 0.19, 0.0).g;
    float torn = texture(uNoise, place / (radius * 6.0)).a;
    float far = mix(3.0, 16.0, ray * ray);
    float streak = smoothstep(0.5, 0.75, ray * 0.55 + fine * 0.45 + (torn - 0.5) * 0.25) * smoothstep(far, 0.2 * far, r);
    bright = max(bright, max(streak, 0.8 * smoothstep(3.2, 1.0, r + torn)));
  }
  return bright;
}
#endif

/** What a hole does to the light that reaches a place in it, and to the color of its ground. */
void holeLight(Craters craters, float share, vec3 ground, float altitude, float sine, inout vec3 color, inout Light light) {
  light.star *= mix(1.0, craters.lit, share);
  light.sky += uStarLight * starlightAt(altitude, sine) * max(sine, 0.0) * ground * craters.glow * share;
  vec3 back = light.level * ground * craters.glow * share;
  light.sky += back;
  light.night += back;
  color *= 1.0 + (0.18 * craters.fresh + 0.24 * craters.runs) * share;
}

/** Leans a normal by the slopes of the craters. */
vec3 leaned(vec3 n, vec3 up, vec3 slope) {
  return normalize(n / max(dot(n, up), 0.2) - slope);
}
`;
