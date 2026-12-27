/** What falling rain does to the ground and to standing water. See `rain.ts` beside it. A trial. */

/** Where rain reaches, and rings on standing water. For the ground and for what joins the picture. */
export const RAINED = /* glsl */ `
uniform vec4 uRain; // water on open ground in mm, share of the beats of a cell that a large drop fills, seconds, how much small drops roughen water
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
  for (int i = 0; i < 6; i++) {
    float turn = float(i) * 2.39996;
    vec2 off = vec2(cos(turn), sin(turn)) * sqrt((float(i) + 0.5) / 6.0) * 7.0 * texel;
    sum += step(at.z, textureLod(uShelter, at.xy + off, 0.0).r);
  }
  return sum / 6.0;
}
/**
 * Slopes that drops leave on standing water. A large drop sends out a ring of waves about 3.5 cm long,
 * which run at 0.26 m/s: the speed of such waves between weight and surface tension.
 */
vec2 ringsAt(vec2 at, float foot) {
  if (uRain.y <= 0.0) return vec2(0.0);
  const float CELL = 0.3;
  const float BEAT = 0.55;
  const float LONG = 0.035;
  float clear_ = 1.0 - smoothstep(0.35 * LONG, 1.1 * LONG, foot);
  vec2 sum = vec2(0.0);
  if (clear_ > 0.0)
    for (int k = 0; k < 4; k++) {
      float turn = float(k) * 0.9;
      vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * at / CELL + float(k) * vec2(0.37, 0.71);
      ivec2 cell = ivec2(floor(q));
      float beat = uRain.z / BEAT + lotAt(ivec3(cell, k)).x * 7.0;
      vec3 lot = lotAt(ivec3(cell + ivec2(int(floor(beat)) * 31), k + 11));
      if (lot.z > uRain.y) continue;
      float age = fract(beat) * BEAT;
      vec2 to = (fract(q) - 0.5 - (lot.xy - 0.5) * 0.45) * CELL;
      float far = max(length(to), 1e-4);
      float behind = (far - 0.26 * age) / LONG;
      float rim = min(min(fract(q.x), 1.0 - fract(q.x)), min(fract(q.y), 1.0 - fract(q.y)));
      float wave = sin(behind * 6.2832) * exp(-1.6 * behind * behind) * exp(-age / 0.22);
      vec2 out_ = to / far * wave * smoothstep(0.0, 0.06, rim) * (0.25 + 1.6 * pow(lot.z / uRain.y, 5.0));
      sum += transpose(mat2(cos(turn), -sin(turn), sin(turn), cos(turn))) * out_;
    }
  return sum * 0.5 * clear_;
}
`;
