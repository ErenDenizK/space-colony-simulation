/**
 * Draws the weather of a whole planet on one day, in every size down to 150 m, out of the small map that
 * `shaders/weather-field.ts` works out. Goes with `SCREEN_VERTEX`.
 */

/**
 * What the map adds to the one that it begins with. `strength` moves the borders of the clouds, and
 * `depth` is the share of each size in how deep clouds are from place to place, where all sizes
 * together have a spread of 1. Both fall faster than the cube root of the size, which real turbulence
 * follows: with that, thin clouds around a white one had no room and it ended like torn paper.
 * `carried` is the share that storms and wind have drawn out along the large weather. Small heaps
 * rise anew wherever they are.
 */
export const SIZES = [
  { meters: 1500, strength: 0.32, depth: 0.72, carried: 0.7 },
  { meters: 700, strength: 0.22, depth: 0.52, carried: 0.5 },
  { meters: 330, strength: 0.14, depth: 0.37, carried: 0.3 },
  { meters: 150, strength: 0.08, depth: 0.27, carried: 0.2 },
] as const;

export const MAPPED = {
  /** The noise repeats after so many times the size of what it shows. */
  period: 13,
  /** Some weather is smooth and some is broken into heaps: `strength` counts between so many times. */
  broken: { from: 0.15, to: 1.85 },
  /**
   * The small sizes tear the borders of the large weather, over so many normal values to each side.
   * Beyond, this share of them is left. Otherwise they would drill holes into the arms of a storm and
   * strew flakes over the open sea, and nothing but crumbs of one size would be left from afar.
   */
  border: { width: 0.4, beyond: 0.12 },
  /**
   * Broad waves in how deep clouds are. They take the place of heaps where those would stand side by
   * side at one size: in a sky that is nearly closed.
   */
  swells: [
    { meters: 6500, depth: 0.75 },
    { meters: 3100, depth: 0.55 },
  ],
  /**
   * Storms squeeze weather together and draw it out the other way, up to eight times. Over the
   * squeeze `along`, all small weather comes to lie along the large one: heaps that rose anew would
   * cross those that were carried along, and both together look like a basket. But a squeeze of 3 also
   * draws a heap out to 9 times its width, and what is wound that far has no beginning and no end: it
   * looks like corduroy, and like poured wax once it is weak. So over `strands`, streaks take over.
   */
  drawn: { along: [1.2, 1.65], strands: [1.5, 2.4] },
  /**
   * Streaks along the arms of a storm. They rise anew, so however tight it is wound, each has an end.
   * One is the mean of so many `reads` of the noise along the arm, `apart` of its width from each
   * other. As far apart as it is wide, they meet the noise in step and show as the rungs of a ladder.
   * `spread` is what such a mean leaves of the spread of the noise. `width` is that of a streak, next
   * to a heap of the same size.
   *
   * `share` of the small weather there is streaks, and the rest is still what the storm drew out.
   * `depth` is how much both count in how deep clouds are. `beyond` stands for that of `border`, so
   * gaps open between them. `patches` are broad waves, so an arm is not equally bright all along.
   */
  streaks: {
    reads: 11,
    apart: 0.55,
    spread: 0.43,
    width: 0.63,
    share: 0.6,
    depth: 0.68,
    beyond: 0.22,
    patches: [
      { meters: 6000, depth: 0.63 },
      { meters: 2700, depth: 0.38 },
    ],
  },
  /**
   * A sky that is nearly closed is a deck: large soft bodies with gaps between them. The heaps of a
   * broken sky would stand on all of it, like curdled milk. The nearer the edge of the clouds comes
   * to the second of these normal values, the more of a deck a sky is. `heaps` is what is left of
   * each small size in how deep clouds are, and `torn` in how far they move borders. Those are torn
   * over fewer normal values, so that small bits lie mostly around gaps.
   */
  deck: {
    edge: { from: -0.08, to: -0.38 },
    heaps: [0.4, 0.4, 0.5, 0.7],
    torn: [0.5, 0.7, 0.9, 1],
    width: 0.32,
    /**
     * In patches, a deck keeps most of its heaps. Smooth everywhere, it looks like soft wax. The noise
     * for the patches repeats after `period` meters, and they lie where it is above `from` and
     * `to`. `back` is the share of the missing heaps that they get back.
     */
    patches: { period: 90000, from: 0.38, to: 0.54, back: 0.8 },
  },
  /** Constant of the approximation of the error function in `normalOf` and `rankOf`. */
  winitzki: 0.147,
} as const;

/**
 * The map keeps each number in one byte, or it would take twice the memory of the card. Depths go from
 * minus this to this. Each texel is rounded up or down by chance, always in the same way, so that a smooth
 * sky shows no steps.
 */
export const DEEP_REACH = 5;

/** Each layer lies so many meters further in the noise, for each unit of its shift. */
const LAYER_METERS = 97;

/** \`uEven\` holds normal values from minus this to this. */
export const EVEN_REACH = 5;

/**
 * How far the values of the noise spread, once it is read at a level of detail and its ranks have
 * become normal values. Measured, for every half level from 0 on. Mixing neighbors takes away from
 * the full spread of 1.
 */
export const SPREAD = [0.905, 0.769, 0.673, 0.495, 0.376, 0.234] as const;
/** Between these levels, a size gets too small for the map and ends. */
export const ENDING = { from: 1.5, to: 2.5 } as const;

const range = (values: readonly number[]): string =>
  values.map((value) => value.toFixed(2)).join(', ');
const swell = (
  turn: string,
  at: string,
  { meters, depth }: { meters: number; depth: number },
): string => `${depth} * wave(${turn}, ${at}, ${(meters * MAPPED.period).toFixed(1)}, grain)`;
/** Spread of all swells together. */
const SWELL_SPREAD = Math.hypot(...MAPPED.swells.map(({ depth }) => depth));
const list = (values: readonly number[]): string =>
  `vec4(${values.map((value) => value.toFixed(4)).join(', ')})`;

export const WEATHER_MAP_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uFirst; // where the first layer of the large weather comes from, and its normal value
uniform sampler2D uSecond; // where the second layer comes from
uniform vec2 uWeights; // of both layers. Their squares add up to 1.
uniform vec3 uShifts[2]; // where in the noise each layer lies
uniform float uOffset; // see \`WEATHER_FIELD_FRAGMENT\`
uniform sampler2D uEven; // see \`evenness\`
uniform highp sampler3D uNoise;
uniform float uRadius;
uniform float uEdge; // normal value at which clouds begin
uniform float uDeck; // see \`deckOf\`
in vec2 vUv;
layout(location = 0) out vec4 outColor;

const float PI = 3.14159265;
const vec4 PERIODS = ${list(SIZES.map(({ meters }) => meters * MAPPED.period))};
const vec4 STRENGTHS = ${list(SIZES.map(({ strength }) => strength))};
const vec4 CARRIED = ${list(SIZES.map(({ carried }) => carried))};
const vec4 DEPTHS = ${list(SIZES.map(({ depth }) => depth))};
const vec4 DECK_HEAPS = ${list(MAPPED.deck.heaps)};
const vec4 DECK_TORN = ${list(MAPPED.deck.torn)};
const float SPREAD[${SPREAD.length}] = float[](${SPREAD.join(', ')});

/**
 * A normal value with the same rank, and the rank of a normal value. Both rest on one approximation
 * of the error function (S. Winitzki), so one takes back exactly what the other did.
 */
float normalOf(float rank) {
  float x = clamp(2.0 * rank - 1.0, -0.9995, 0.9995);
  float l = log(1.0 - x * x);
  float t = ${(2 / (Math.PI * MAPPED.winitzki)).toFixed(5)} + 0.5 * l;
  return sign(x) * sqrt(2.0 * max(sqrt(max(t * t - l / ${MAPPED.winitzki}, 0.0)) - t, 0.0));
}
float rankOf(float normal) {
  float x = 0.5 * normal * normal;
  float a = ${MAPPED.winitzki} * x;
  return 0.5 + 0.5 * sign(normal) * sqrt(1.0 - exp(-x * (4.0 / PI + a) / (1.0 + a)));
}

/**
 * The map that this one begins with, on a smooth curve through its texels (Catmull and Rom). Straight
 * lines between them would show as a grid of facets, now that each is several texels wide.
 */
vec4 curve(float f) {
  return vec4(
    f * (-0.5 + f * (1.0 - 0.5 * f)), 1.0 + f * f * (-2.5 + 1.5 * f),
    f * (0.5 + f * (2.0 - 1.5 * f)), f * f * (-0.5 + 0.5 * f)
  );
}
vec4 source(sampler2D from, vec2 uv) {
  ivec2 size = textureSize(from, 0);
  vec2 at = uv * vec2(size) - 0.5;
  ivec2 first = ivec2(floor(at)) - 1;
  vec4 beside = curve(fract(at.x));
  vec4 below = curve(fract(at.y));
  vec4 sum = vec4(0.0);
  for (int y = 0; y < 4; y++)
    for (int x = 0; x < 4; x++)
      sum += beside[x] * below[y]
        * texelFetch(from, ivec2((first.x + x + size.x) % size.x, clamp(first.y + y, 0, size.y - 1)), 0);
  return sum;
}

/**
 * One size of the weather as a normal value. \`grain\` is how many meters of it lie between two
 * texels of the map. A size that is too small for them ends.
 */
float wave(mat3 turn, vec3 at, float period, float grain) {
  float level = max(log2(grain * float(textureSize(uNoise, 0).x) / period), 0.0);
  float left = 1.0 - smoothstep(${ENDING.from.toFixed(1)}, ${ENDING.to.toFixed(1)}, level);
  if (left <= 0.0) return 0.0;
  float place = min(level * 2.0, ${SPREAD.length - 1}.0 - 1e-3);
  float spread = mix(SPREAD[int(place)], SPREAD[int(place) + 1], fract(place));
  return left * normalOf(textureLod(uNoise, turn * at / period, level).a) / spread;
}

// Each size lies turned in its own way, so that no two of them repeat together.
const mat3 TURN_A = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
const mat3 TURN_B = mat3(0.6, 0.0, 0.8, 0.64, 0.6, -0.48, -0.48, 0.8, 0.36);
const mat3 TURN_C = mat3(0.8, 0.6, 0.0, -0.36, 0.48, 0.8, 0.48, -0.64, 0.6);
const mat3 TURN_D = mat3(0.0, 0.6, 0.8, 0.8, 0.48, -0.36, -0.6, 0.64, -0.48);

/** Bent slowly, no size repeats in rows. */
vec3 bent(vec3 at) { return at + (textureLod(uNoise, at / 13700.0, 3.5).rgb - 0.5) * 2600.0; }

/** All sizes of the weather at a place. */
vec4 wavesAt(vec3 at) {
  float grain = max(length(dFdx(at)), length(dFdy(at)));
  at = bent(at);
  return vec4(
    wave(TURN_A, at, PERIODS.x, grain), wave(TURN_B, at, PERIODS.y, grain),
    wave(TURN_C, at, PERIODS.z, grain), wave(TURN_D, at, PERIODS.w, grain)
  );
}

/** The same as streaks that lie \`along\` a way. See \`MAPPED.streaks\`. */
vec4 streaksAt(vec3 at, vec3 along, float grain) {
  const vec4 LONG = PERIODS * ${MAPPED.streaks.width.toFixed(2)};
  at = bent(at);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < ${MAPPED.streaks.reads}; i++) {
    vec4 by = LONG * (float(i) - ${((MAPPED.streaks.reads - 1) / 2).toFixed(1)}) * ${(MAPPED.streaks.apart / MAPPED.period).toFixed(5)};
    sum += vec4(
      wave(TURN_B, at + along * by.x, LONG.x, grain), wave(TURN_C, at + along * by.y, LONG.y, grain),
      wave(TURN_D, at + along * by.z, LONG.z, grain), wave(TURN_A, at + along * by.w, LONG.w, grain)
    );
  }
  return sum * ${(1 / (MAPPED.streaks.reads * MAPPED.streaks.spread)).toFixed(5)};
}

/** What the lows and belts have done to a layer at a place. */
struct Drawn {
  vec3 at; // where it comes from, in meters
  vec3 along; // the way in which it is drawn out
  float carried; // how much of the small weather lies along the large one
  float strands; // how much of it streaks take over
};
Drawn drawnBy(vec3 origin, vec3 shift, vec3 here, vec2 texel) {
  Drawn drawn;
  drawn.at = origin * uRadius;
  // How much the weather is squeezed there, whichever way that goes, is the larger singular value.
  vec3 across = dFdx(drawn.at) / texel.x;
  vec3 up = dFdy(drawn.at) / texel.y;
  vec2 differ = vec2(dot(across, across) - dot(up, up), 2.0 * dot(across, up));
  float squeezed = sqrt(0.5 * (dot(across, across) + dot(up, up) + length(differ)));
  drawn.carried = smoothstep(${range(MAPPED.drawn.along)}, squeezed);
  drawn.strands = smoothstep(${range(MAPPED.drawn.strands)}, squeezed);
  // An arm runs at a right angle to the way that is squeezed most.
  float tight = 0.5 * atan(differ.y, differ.x);
  drawn.along = cos(tight) * dFdy(here) / texel.y - sin(tight) * dFdx(here) / texel.x;
  drawn.at += shift * ${LAYER_METERS.toFixed(1)};
  return drawn;
}

/** A number from 0 to 1 for each texel. (D. Hoskins, hash without sine) */
float chance(vec2 texel) {
  vec3 p = fract(texel.xyx * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  float longitude = (vUv.x - 0.5) * 2.0 * PI - uOffset;
  float latitude = (vUv.y - 0.5) * PI;
  vec3 way = vec3(cos(latitude) * cos(longitude), sin(latitude), cos(latitude) * sin(longitude));
  vec4 from = source(uFirst, vUv);
  // Small weather lies along the large one: along the arms of a low, and finer where it is wound tight.
  vec3 here = way.zxy * uRadius;
  vec2 texel = vec2(max(length(dFdx(here)), 1e-3), length(dFdy(here)));
  Drawn one = drawnBy(from.xyz, uShifts[0], here, texel);
  Drawn two = drawnBy(source(uSecond, vUv).xyz, uShifts[1], here, texel);
  // Independent patterns keep their spread of 1 like this.
  vec2 share_ = uWeights * uWeights;
  vec4 a = share_.x * mix(CARRIED, vec4(1.0), one.carried);
  vec4 b = share_.y * mix(CARRIED, vec4(1.0), two.carried);
  vec4 waves = sqrt(max(1.0 - a - b, 0.0)) * wavesAt(here);
  if (share_.x > 0.001) waves += sqrt(a) * wavesAt(one.at);
  if (share_.y > 0.001) waves += sqrt(b) * wavesAt(two.at);
  vec2 strands = share_ * vec2(one.strands, two.strands);
  float drawn = strands.x + strands.y;
  if (drawn > 0.001) {
    vec2 streaked = ${MAPPED.streaks.share} * strands;
    float wide = max(texel.x, texel.y);
    waves *= sqrt(1.0 - streaked.x - streaked.y);
    if (streaked.x > 0.0005) waves += sqrt(streaked.x) * streaksAt(here, one.along, wide);
    if (streaked.y > 0.0005) waves += sqrt(streaked.y) * streaksAt(here + 5300.0, two.along, wide);
  }
  vec2 slow = vec2(
    textureLod(uNoise, TURN_B * one.at / 31000.0, 1.0).g, textureLod(uNoise, TURN_A * one.at / ${MAPPED.deck.patches.period}.0, 1.0).g
  ) - 0.5;
  vec2 slower = vec2(
    textureLod(uNoise, TURN_B * two.at / 31000.0, 1.0).g, textureLod(uNoise, TURN_A * two.at / ${MAPPED.deck.patches.period}.0, 1.0).g
  ) - 0.5;
  slow = clamp(0.5 + uWeights.x * slow + uWeights.y * slower, 0.0, 1.0);
  float broken = slow.x;
  float large = from.w;
  float beside = (large - uEdge) / mix(${MAPPED.border.width}, ${MAPPED.deck.width}, uDeck);
  vec4 share = STRENGTHS * mix(vec4(1.0), DECK_TORN, uDeck * (1.0 - drawn))
    * mix(${MAPPED.broken.from}, ${MAPPED.broken.to}, broken)
    * mix(mix(${MAPPED.border.beyond}, ${MAPPED.streaks.beyond}, drawn), 1.0, exp(-0.5 * beside * beside));
  // The small sizes move ranks about, and more of them near the edge. \`uEven\` knows what rank the
  // sum has among all sums, so a threshold is still a share of the sky.
  float normal = large + dot(share, waves);
  float even = rankOf(normal) + texture(uEven, vec2(normal / ${2 * EVEN_REACH}.0 + 0.5, 0.5)).r;
  float patches = ${MAPPED.deck.patches.back} * smoothstep(${range([MAPPED.deck.patches.from, MAPPED.deck.patches.to])}, slow.y);
  vec4 heaps = DEPTHS * mix(vec4(1.0), DECK_HEAPS, uDeck * (1.0 - patches));
  // Swells take the place of the heaps that are missing, so the spread stays 1.
  float missing = sqrt(max(1.0 - dot(heaps, heaps) / dot(DEPTHS, DEPTHS), 0.0));
  float swells = ${(1 / SWELL_SPREAD).toFixed(3)} * missing * (1.0 - drawn);
  float deep = mix(0.5, 1.5, broken) * dot(mix(heaps, ${MAPPED.streaks.depth} * DEPTHS, drawn), waves);
  float grain = max(texel.x, texel.y);
  if (swells > 0.01) deep += swells * (
    uWeights.x * (${swell('TURN_C', 'one.at', MAPPED.swells[0])} + ${swell('TURN_D', 'one.at', MAPPED.swells[1])})
    + uWeights.y * (${swell('TURN_C', 'two.at', MAPPED.swells[0])} + ${swell('TURN_D', 'two.at', MAPPED.swells[1])}));
  if (drawn > 0.0) deep += drawn * (${swell('TURN_A', 'here', MAPPED.streaks.patches[0])} + ${swell('TURN_B', 'here', MAPPED.streaks.patches[1])});
  // Each half of the map holds a moment, and only one of them is open.
  vec2 kept = vec2(even, 0.5 + deep / ${2 * DEEP_REACH}.0);
  kept += (vec2(chance(gl_FragCoord.xy), chance(gl_FragCoord.yx + 71.0)) - 0.5) / 255.0;
  outColor = kept.xyxy;
}
`;
