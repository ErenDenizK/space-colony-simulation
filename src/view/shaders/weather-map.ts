/** Draws the weather of a whole planet once, in every size down to 150 m. Goes with `SCREEN_VERTEX`. */

/**
 * What the map adds to the one that it begins with. Strengths follow the cube root of the size, as
 * the swirls of real turbulence do.
 */
export const SIZES = [
  { meters: 1500, strength: 0.26 },
  { meters: 700, strength: 0.2 },
  { meters: 330, strength: 0.155 },
  { meters: 150, strength: 0.12 },
] as const;

export const MAPPED = {
  /** The noise repeats after so many times the size of what it shows. */
  period: 13,
  /** Meters from the town at which the small sizes begin, and where they are whole. */
  gap: { from: 900, to: 5200 },
  /** All but the largest size are the mean of five places along the wind, at most so many sizes apart. */
  pace: 0.7,
  /** Constant of the approximation of the error function in `normalOf` and `rankOf`. */
  winitzki: 0.147,
} as const;

const list = (values: readonly number[]): string =>
  `vec4(${values.map((value) => value.toFixed(4)).join(', ')})`;

export const WEATHER_MAP_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uSource; // see \`buildCloudMap\`
uniform highp sampler3D uNoise;
uniform float uRadius;
uniform vec3 uTownOnMap; // direction of the town, along the axes of the map
uniform float uBelted; // how much fast rotation draws clouds out along their latitude, from 0 to 1
uniform vec4 uLevels; // level of the noise for each size
uniform vec4 uShares; // what makes each size count as much as it should
in vec2 vUv;
layout(location = 0) out vec4 outColor;

const float PI = 3.14159265;
const vec4 PERIODS = ${list(SIZES.map(({ meters }) => meters * MAPPED.period))};
const vec4 STRENGTHS = ${list(SIZES.map(({ strength }) => strength))};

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

vec2 placeOf(vec3 way) {
  return vec2(atan(way.z, way.x) / (2.0 * PI) + 0.5, asin(clamp(way.y, -1.0, 1.0)) / PI + 0.5);
}
float sourceAt(vec3 way, float level) { return textureLod(uSource, placeOf(way), level).r; }

float read(float x, float y) { return textureLod(uSource, vec2(x, y), 0.0).r; }
/**
 * The map that this one begins with, on a smooth curve through its texels (Catmull and Rom). Straight
 * lines between them would show as a grid of facets, now that each is several texels wide.
 */
float source(vec2 uv) {
  vec2 size = vec2(textureSize(uSource, 0));
  vec2 at = uv * size;
  vec2 middle = floor(at - 0.5) + 0.5;
  vec2 f = at - middle;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 inner = w1 + w2;
  vec2 a = (middle - 1.0) / size;
  vec2 b = (middle + w2 / inner) / size;
  vec2 c = (middle + 2.0) / size;
  return w0.y * (w0.x * read(a.x, a.y) + inner.x * read(b.x, a.y) + w3.x * read(c.x, a.y))
    + inner.y * (w0.x * read(a.x, b.y) + inner.x * read(b.x, b.y) + w3.x * read(c.x, b.y))
    + w3.y * (w0.x * read(a.x, c.y) + inner.x * read(b.x, c.y) + w3.x * read(c.x, c.y));
}

/**
 * The line along which the wind draws clouds out: around the large weather, not across it, and along
 * the latitude where the planet turns fast. A line has no front and no back, so angles count twice
 * while they are mixed. The line is 1 long at most, and short where the weather shows no way.
 */
vec3 windAt(vec3 way) {
  vec3 east = normalize(vec3(-way.z, 0.0, way.x) + vec3(1e-6, 0.0, 0.0));
  vec3 north = cross(east, way);
  const float STEP = 0.05;
  vec2 rise = vec2(
    sourceAt(normalize(way + east * STEP), 4.0) - sourceAt(normalize(way - east * STEP), 4.0),
    sourceAt(normalize(way + north * STEP), 4.0) - sourceAt(normalize(way - north * STEP), 4.0)
  );
  // Across the rise.
  vec2 along = vec2(-rise.y, rise.x);
  float steep = dot(rise, rise);
  vec2 twice = vec2(along.x * along.x - along.y * along.y, 2.0 * along.x * along.y) / (steep + 0.02)
    + vec2(0.4 * uBelted, 0.0);
  float angle = 0.5 * atan(twice.y, twice.x + 1e-7);
  return (east * cos(angle) + north * sin(angle)) * smoothstep(0.1, 0.8, length(twice));
}

float wave(mat3 turn, vec3 at, int i) {
  return normalOf(textureLod(uNoise, turn * at / PERIODS[i], uLevels[i]).a);
}
/** The same, drawn out along the wind. The noise stays as it is: stretched, it would tear. */
float drawn(mat3 turn, vec3 at, vec3 wind, int i) {
  vec3 pace = wind * ${MAPPED.pace} * PERIODS[i] / ${MAPPED.period}.0;
  float sum = 0.0;
  for (int k = -2; k <= 2; k++) sum += wave(turn, at + pace * float(k), i);
  // The mean of several places spreads less than one of them. Measured, and fitted within 2 %.
  float apart = length(wind) * ${MAPPED.pace};
  return sum / 5.0 * (1.0 + 6.5 * apart * apart / (1.0 + 4.57 * apart));
}

// Each size lies turned in its own way, so that no two of them repeat together.
const mat3 TURN_A = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
const mat3 TURN_B = mat3(0.6, 0.0, 0.8, 0.64, 0.6, -0.48, -0.48, 0.8, 0.36);
const mat3 TURN_C = mat3(0.8, 0.6, 0.0, -0.36, 0.48, 0.8, 0.48, -0.64, 0.6);
const mat3 TURN_D = mat3(0.0, 0.6, 0.8, 0.8, 0.48, -0.36, -0.6, 0.64, -0.48);

void main() {
  float longitude = (vUv.x - 0.5) * 2.0 * PI;
  float latitude = (vUv.y - 0.5) * PI;
  vec3 way = vec3(cos(latitude) * cos(longitude), sin(latitude), cos(latitude) * sin(longitude));
  vec3 at = way * uRadius;
  // Over the town, the source has promised a gap.
  float free = smoothstep(${MAPPED.gap.from}.0, ${MAPPED.gap.to}.0, distance(at, uTownOnMap * uRadius));
  vec3 wind = windAt(way);
  at += (textureLod(uNoise, at / 13700.0, 3.5).rgb - 0.5) * 2600.0;
  vec4 waves = vec4(
    wave(TURN_A, at, 0), drawn(TURN_B, at, wind, 1), drawn(TURN_C, at, wind, 2), drawn(TURN_D, at, wind, 3)
  );
  // Some weather is smooth and some is broken into heaps.
  float broken = textureLod(uNoise, TURN_B * at / 31000.0, 1.0).g;
  vec4 share = STRENGTHS * free * mix(0.4, 1.6, broken);
  // A sum of normal values is normal again, whatever their shares are. So the ranks stay evenly
  // spread, and a threshold is still a share of the sky.
  float normal = (normalOf(source(vUv)) + dot(share, waves * uShares)) / sqrt(1.0 + dot(share, share));
  outColor = vec4(rankOf(normal), 0.0, 0.0, 1.0);
}
`;
