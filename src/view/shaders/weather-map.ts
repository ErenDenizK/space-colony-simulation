/** Draws the weather of a whole planet once, in every size down to 150 m. Goes with `SCREEN_VERTEX`. */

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
  /** Meters from the town at which the small sizes begin, and where they are whole. */
  gap: { from: 900, to: 5200 },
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
   * side at one size: in a sky that is nearly closed, and where a storm has drawn the weather out.
   */
  swells: [
    { meters: 6500, depth: 0.75 },
    { meters: 3100, depth: 0.55 },
  ],
  /**
   * Storms squeeze weather together and draw it out the other way, up to eight times. Over the
   * squeeze `along`, all small weather comes to lie along the large one: heaps that rose anew would
   * cross those that were carried along, and both together look like a basket. Over `strands`, heaps
   * end, because drawn out further they look like corduroy. It takes long, or arms that are wound
   * only a little would look like wax. `depth` is how much of the swells such a storm has.
   */
  drawn: { along: [1.2, 1.65], strands: [1.8, 3.4], depth: 0.67 },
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
const swell = (turn: string, { meters, depth }: { meters: number; depth: number }): string =>
  `${depth} * wave(${turn}, at, ${(meters * MAPPED.period).toFixed(1)}, grain)`;
/** Spread of all swells together. */
const SWELL_SPREAD = Math.hypot(...MAPPED.swells.map(({ depth }) => depth));
const list = (values: readonly number[]): string =>
  `vec4(${values.map((value) => value.toFixed(4)).join(', ')})`;

export const WEATHER_MAP_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uSource; // rank and origin of the large weather. See \`CloudMap\`.
uniform sampler2D uEven; // see \`evenness\`
uniform highp sampler3D uNoise;
uniform float uRadius;
uniform vec3 uTownOnMap; // direction of the town, along the axes of the map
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
  return sign(x) * sqrt(2.0 * (sqrt(t * t - l / ${MAPPED.winitzki}) - t));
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
vec4 source(vec2 uv) {
  ivec2 size = textureSize(uSource, 0);
  vec2 at = uv * vec2(size) - 0.5;
  ivec2 first = ivec2(floor(at)) - 1;
  vec4 beside = curve(fract(at.x));
  vec4 below = curve(fract(at.y));
  vec4 sum = vec4(0.0);
  for (int y = 0; y < 4; y++)
    for (int x = 0; x < 4; x++)
      sum += beside[x] * below[y]
        * texelFetch(uSource, ivec2((first.x + x + size.x) % size.x, clamp(first.y + y, 0, size.y - 1)), 0);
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

/** All sizes of the weather at a place. */
vec4 wavesAt(vec3 at) {
  float grain = max(length(dFdx(at)), length(dFdy(at)));
  // Bent slowly, no size repeats in rows.
  at += (textureLod(uNoise, at / 13700.0, 3.5).rgb - 0.5) * 2600.0;
  return vec4(
    wave(TURN_A, at, PERIODS.x, grain), wave(TURN_B, at, PERIODS.y, grain),
    wave(TURN_C, at, PERIODS.z, grain), wave(TURN_D, at, PERIODS.w, grain)
  );
}

void main() {
  float longitude = (vUv.x - 0.5) * 2.0 * PI;
  float latitude = (vUv.y - 0.5) * PI;
  vec3 way = vec3(cos(latitude) * cos(longitude), sin(latitude), cos(latitude) * sin(longitude));
  // Over the town, the source has promised a gap.
  float free = smoothstep(${MAPPED.gap.from}.0, ${MAPPED.gap.to}.0, distance(way, uTownOnMap) * uRadius);
  vec4 from = source(vUv);
  // Small weather lies along the large one: along the arms of a storm, and finer where it is wound tight.
  // How much the weather is squeezed there, whichever way that goes, is the larger singular value.
  vec3 at = from.yzw * uRadius;
  vec3 here = way.zxy * uRadius;
  vec3 across = dFdx(at) / max(length(dFdx(here)), 1e-3);
  vec3 up = dFdy(at) / length(dFdy(here));
  vec2 differ = vec2(dot(across, across) - dot(up, up), 2.0 * dot(across, up));
  float squeezed = sqrt(0.5 * (dot(across, across) + dot(up, up) + length(differ)));
  vec4 carried = mix(CARRIED, vec4(1.0), smoothstep(${range(MAPPED.drawn.along)}, squeezed));
  float drawn = smoothstep(${range(MAPPED.drawn.strands)}, squeezed);
  // Two independent patterns keep their spread of 1 like this.
  vec4 waves = sqrt(carried) * wavesAt(at) + sqrt(1.0 - carried) * wavesAt(here);
  float broken = textureLod(uNoise, TURN_B * at / 31000.0, 1.0).g;
  float rank = clamp(from.x, 0.0, 1.0);
  float large = normalOf(rank);
  float beside = (large - uEdge) / mix(${MAPPED.border.width}, ${MAPPED.deck.width}, uDeck);
  vec4 share = STRENGTHS * mix(vec4(1.0), DECK_TORN, uDeck) * free
    * mix(${MAPPED.broken.from}, ${MAPPED.broken.to}, broken)
    * mix(${MAPPED.border.beyond}, 1.0, exp(-0.5 * beside * beside));
  // The small sizes move ranks about, and more of them near the edge. \`uEven\` knows what rank the
  // sum has among all sums, so a threshold is still a share of the sky.
  float normal = large + dot(share, waves);
  float even = rankOf(normal) + texture(uEven, vec2(normal / ${2 * EVEN_REACH}.0 + 0.5, 0.5)).r;
  float patches = ${MAPPED.deck.patches.back} * smoothstep(${range([MAPPED.deck.patches.from, MAPPED.deck.patches.to])}, textureLod(uNoise, TURN_A * at / ${MAPPED.deck.patches.period}.0, 1.0).g);
  vec4 heaps = DEPTHS * mix(vec4(1.0), DECK_HEAPS, uDeck * (1.0 - patches));
  float deep = (1.0 - drawn) * mix(0.5, 1.5, broken) * dot(heaps, waves);
  // Swells take the place of the heaps that are missing, so the spread stays 1.
  // Over the town there are none: a thick one is as wide as the gap and would close it.
  float missing = sqrt(max(1.0 - dot(heaps, heaps) / dot(DEPTHS, DEPTHS), 0.0));
  float swells = free * max(${(1 / SWELL_SPREAD).toFixed(3)} * missing, ${MAPPED.drawn.depth} * sqrt(drawn));
  float grain = max(length(dFdx(at)), length(dFdy(at)));
  if (swells > 0.01) deep += swells * (${swell('TURN_C', MAPPED.swells[0])} + ${swell('TURN_D', MAPPED.swells[1])});
  outColor = vec4(mix(rank, even, free), deep, 0.0, 1.0);
}
`;
