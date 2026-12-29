/** What falling rain does to the ground and to standing water. See `rain.ts` beside it. */

/** Where rain reaches, and rings on standing water. For the ground and for what joins the picture. */
export const RAINED = /* glsl */ `
/**
 * Water on open ground in mm. Then two numbers in one: 100 times how strongly the wind stirs shallow
 * water, and behind the point the share of the beats of a cell that a large drop fills. Seconds, as
 * many as small waves on this liquid need for what they do on Earth in one. Again two: 100 times how
 * far the cloud of a shower has closed the sky, and behind the point how much its drops roughen water.
 */
uniform vec4 uRain;
float ringShare() { return fract(uRain.y); }
float windyShare() { return floor(uRain.y) * 0.01; }
float cloudCloses() { return floor(uRain.w) * 0.01; }
float beatenShare() { return fract(uRain.w); }
uniform mat4 uShelterMatrix;
uniform highp sampler2D uShelter; // what stands in the way of the rain, seen along its way
/** Three numbers by lot (Jarzynski and Olano 2020, pcg3d). */
vec3 lotAt(ivec3 at) {
  uvec3 v = uvec3(at) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v) / 4294967295.0;
}
/** Share of the rain that reaches a place, from 0 under a roof to 1. Gusts soften the border. */
float rainAt(vec3 p) {
  vec3 at = (uShelterMatrix * vec4(p, 1.0)).xyz;
  if (any(greaterThan(abs(at.xy - 0.5), vec2(0.49)))) return 1.0;
  float sum = 0.0;
  vec2 texel = 1.0 / vec2(textureSize(uShelter, 0));
  // The outer ones first. Where all three say the same, the others would too.
  for (int i = 5; i >= 0; i--) {
    if (i == 2 && (sum == 0.0 || sum == 3.0)) return sum / 3.0;
    float turn = float(i) * 2.39996;
    vec2 off = vec2(cos(turn), sin(turn)) * sqrt((float(i) + 0.5) / 6.0) * 7.0 * texel;
    sum += step(at.z, textureLod(uShelter, at.xy + off, 0.0).r);
  }
  return sum / 6.0;
}
/** The same without a soft border, for a single drop. */
bool isRainedOn(vec3 p) {
  vec3 at = (uShelterMatrix * vec4(p, 1.0)).xyz;
  return any(greaterThan(abs(at.xy - 0.5), vec2(0.49))) || at.z <= textureLod(uShelter, at.xy, 0.0).r;
}
/**
 * Slopes that drops leave on standing water. A large drop sends out a ring of waves about 4 cm long,
 * which run at 0.26 m/s on Earth. Elsewhere, the seconds of \`uRain\` pass as weight and surface tension
 * have it. The vector eye points to the eye, and foot is how wide a pixel is there, in meters.
 */
vec2 ringsAt(vec2 at, vec3 eye, float foot) {
  float share = ringShare();
  // From farther away, no ring is wider than a pixel is long.
  if (share <= 0.0 || foot >= 1.2 * 0.04) return vec2(0.0);
  const float CELL = 0.3;
  const float BEAT = 0.55;
  const float LONG = 0.04;
  // A pixel is far longer than wide where one looks along the ground.
  vec2 ahead = normalize(eye.xz + 1e-5);
  float long_ = foot / max(eye.y, 0.02);
  vec2 sum = vec2(0.0);
  for (int k = 0; k < 4; k++) {
      float turn = float(k) * 0.9;
      vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * at / CELL + float(k) * vec2(0.37, 0.71);
      ivec2 cell = ivec2(floor(q));
      float beat = uRain.z / BEAT + lotAt(ivec3(cell, k)).x * 7.0;
      vec3 lot = lotAt(ivec3(cell + ivec2(int(floor(beat)) * 31), k + 11));
      if (lot.z > share) continue;
      float age = fract(beat) * BEAT;
      vec2 to = (fract(q) - 0.5 - (lot.xy - 0.5) * 0.45) * CELL;
      float far = max(length(to), 1e-4);
      vec2 out_ = transpose(mat2(cos(turn), -sin(turn), sin(turn), cos(turn))) * (to / far);
      float across = dot(out_, ahead);
      // A wave shorter than two pixels gets as wide as they are, and flatter.
      float seen = length(vec2(across * long_, (1.0 - across * across) * foot));
      float wide = max(LONG, 2.2 * seen);
      float behind = (far - 0.26 * age) / wide;
      float rim = min(min(fract(q.x), 1.0 - fract(q.x)), min(fract(q.y), 1.0 - fract(q.y)));
      float wave = sin(behind * 6.2832) * exp(-1.6 * behind * behind) * exp(-age / 0.22);
      sum += out_ * wave * smoothstep(0.0, 0.06, rim) * (0.25 + 1.2 * pow(lot.z / share, 5.0)) * sqrt(LONG / wide) * smoothstep(0.16, 0.08, wide);
    }
  return sum * 0.4;
}
`;
