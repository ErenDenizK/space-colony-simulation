/**
 * The land between 10 and 400 meters, as `forms.ts` tells it: the same numbers, for light and color.
 * A sketch. See `docs/look/depth-and-distance.md`.
 */

import { GULLY, GULLY_SIZES, SWALE, SWALE_SIZES } from '../forms.ts';

export const FORMS = /* glsl */ `
uniform vec4 uForms; // how deep slopes are cut, relief of open ground, how long its forms are drawn, ledges of rock
uniform vec4 uTrial; // light of the forms, color by their bend, meters by which that color is moved away, the old way of steepening

struct Forms { float height; vec2 rises; float hollow; };

vec3 formLot(ivec2 cell, int salt) {
  uvec3 v = uvec3(ivec3(cell, salt)) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v >> 8u) / 16777216.0;
}
float formShown(float size, float spacing) { return smoothstep(2.2, 5.0, size / max(spacing, 0.01)); }

vec3 formNoise(vec2 p, int salt) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  ivec2 c = ivec2(i);
  vec2 ga = formLot(c, salt).xy * 2.0 - 1.0;
  vec2 gb = formLot(c + ivec2(1, 0), salt).xy * 2.0 - 1.0;
  vec2 gc = formLot(c + ivec2(0, 1), salt).xy * 2.0 - 1.0;
  vec2 gd = formLot(c + ivec2(1, 1), salt).xy * 2.0 - 1.0;
  float a = dot(ga, f);
  float b = dot(gb, f - vec2(1.0, 0.0));
  float d = dot(gc, f - vec2(0.0, 1.0));
  float e = dot(gd, f - vec2(1.0));
  float twist = a - b - d + e;
  float value = mix(mix(a, b, u.x), mix(d, e, u.x), u.y);
  vec2 slope = mix(mix(ga, gb, u.x), mix(gc, gd, u.x), u.y) + du * vec2(b - a + u.y * twist, d - a + u.x * twist);
  return vec3(value, slope) * 1.6;
}

/** The forms at a place around the town, whose land rises by the vector slope without them. */
Forms formsAt(vec2 at, vec2 slope, float spacing) {
  Forms o = Forms(0.0, vec2(0.0), 0.0);
  vec2 g = slope;
  float steep = length(g);
  float cutting = uForms.x * smoothstep(0.05, 0.3, steep);
  float weight = 0.0;
  if (cutting > 0.001) {
    float size = ${GULLY.toFixed(1)};
    float tall = 0.055 * cutting;
    for (int i = 0; i < ${GULLY_SIZES}; i++) {
      float keep = formShown(size, spacing);
      if (keep <= 0.0) break;
      vec2 side = vec2(-g.y, g.x) / max(length(g), 1e-4);
      vec2 p = at / size;
      vec2 home = floor(p);
      vec3 sum = vec3(0.0);
      vec2 sumBy = vec2(0.0);
      vec2 allBy = vec2(0.0);
      for (int b = -1; b <= 1; b++)
        for (int a = -1; a <= 1; a++) {
          vec3 lot = formLot(ivec2(home) + ivec2(a, b), 71 + i);
          vec2 d = p - home - vec2(a, b) - 0.1 - 0.8 * lot.xy;
          float near = max(0.0, 1.0 - dot(d, d) / 1.9);
          float w = near * near * near;
          float often = 6.2831853 * (0.55 + 0.8 * lot.z);
          float phase = dot(d, side) * often + lot.x * 1.6;
          sum += w * vec3(cos(phase), -sin(phase) * often, 1.0);
          vec2 by = -6.0 / 1.9 * near * near * d;
          sumBy += by * cos(phase);
          allBy += by;
        }
      float wave = sum.x / sum.z;
      vec2 rise = tall * (side * sum.y + sumBy - wave * allBy) / sum.z;
      o.height += wave * size * tall * keep;
      o.rises += rise * keep;
      float count = i == 0 ? 0.5 : 1.0;
      o.hollow -= wave * keep * smoothstep(0.0, 0.4, cutting) * count;
      weight += count;
      g += rise * 0.8;
      size *= 0.5;
      tall *= 0.9;
    }
  }
  float open = uForms.y * (1.0 - 0.8 * smoothstep(0.1, 0.35, steep));
  if (open > 0.001) {
    float along = dot(at, uWind);
    float across = at.y * uWind.x - at.x * uWind.y;
    vec3 bend = formNoise(vec2(along / 900.0, across / 700.0), 5);
    float swept = smoothstep(-0.25, 0.35, bend.y * 0.35 + formNoise(vec2(along / 620.0, across / 380.0), 6).x);
    float h = 0.0;
    vec2 d = vec2(0.0);
    float size = ${SWALE.toFixed(1)};
    for (int i = 0; i < ${SWALE_SIZES}; i++) {
      float keep = formShown(size, spacing);
      if (keep <= 0.0) break;
      float k = float(i);
      float stretch = mix(uForms.z, 1.1, k / ${SWALE_SIZES.toFixed(1)}) * size;
      vec3 n = formNoise(vec2(along / stretch + 3.7 * k, (across + bend.x * 160.0) / size - 1.3 * k), 101 + i);
      float tall = 2.6 * pow(size / ${SWALE.toFixed(1)}, 0.72) * (i < 1 ? 1.0 : mix(0.35, 1.25, swept)) * keep;
      float root = sqrt(n.x * n.x + 0.03);
      h += (n.x * 0.62 - root * 0.9 + 0.3) * tall;
      d += (0.62 - n.x / root * 0.9) * tall * n.yz / vec2(stretch, size);
      o.hollow -= clamp(n.x * 1.2 - root * 1.6 + 0.6, -1.0, 1.0) * keep * open * mix(0.5, 1.0, swept);
      weight += 1.0;
      size *= 0.5;
    }
    float ledges = swept * uForms.w * formShown(26.0, spacing);
    if (ledges > 0.001) {
      const float STEP = 1.3;
      float t = h / STEP;
      float f = fract(t);
      float rise = clamp((f - 0.7) / 0.3, 0.0, 1.0);
      h = mix(h, (floor(t) + 0.16 * f + 0.84 * rise * rise * (3.0 - 2.0 * rise)) * STEP, ledges);
      d *= mix(1.0, 0.16 + 0.84 * 6.0 * rise * (1.0 - rise) / 0.3, ledges);
      o.hollow += ledges * (smoothstep(0.42, 0.7, f) * smoothstep(0.84, 0.72, f) * 1.4 - 0.9 * smoothstep(0.86, 1.0, f) - 0.9 * smoothstep(0.14, 0.0, f));
    }
    o.height += h * open;
    o.rises += open * (d.x * uWind + d.y * vec2(-uWind.y, uWind.x));
  }
  o.hollow = clamp(1.7 * o.hollow / max(weight, 1.0), -1.0, 1.0);
  return o;
}

/** Turns a vector with the ground, so that up is the second axis, and back. */
vec3 formLeveled(vec3 v, vec3 up) {
  vec3 both = up + vec3(0.0, 1.0, 0.0);
  return v - both * dot(both, v) / max(1.0 + up.y, 1e-4) + vec3(0.0, 2.0 * dot(up, v), 0.0);
}
vec3 formRaised(vec2 rises, vec3 up) {
  vec3 v = vec3(rises.x, 0.0, rises.y);
  vec3 both = up + vec3(0.0, 1.0, 0.0);
  return v - both * dot(both, v) / max(1.0 + up.y, 1e-4);
}
vec2 formPlace(vec3 p, vec3 up) {
  return p.xz * mix(1.0, sqrt(2.0 / max(1.0 + up.y, 1e-6)), smoothstep(0.004, 0.04, 1.0 - up.y));
}

/** Around the town people have leveled the ground, and waves smooth what they reach. */
float formShare(vec2 at, float aboveSea) {
  return smoothstep(${'230.0'}, ${'520.0'}, length(at)) * smoothstep(1.0, 8.0, aboveSea);
}
`;
