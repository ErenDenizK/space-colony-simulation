/**
 * The same scene for an eye that sees fields and rays instead of light.
 *
 * What was lit has gone dark, and three things shine: lines of the magnetic field, auroras where
 * those lines open, and rays from between the stars, where air or ground stops them. All of them
 * share one family of colors, violet where there is little and pale green where there is much.
 */

import { AURORA_SHELLS, DOSE_STEPS, TRACKS } from '../unseen.ts';
import { LAY } from './air.ts';
import { RAY } from './passes.ts';

export const UNSEEN_FRAGMENT = /* glsl */ `
precision highp float;
#define DOSE_STEPS ${DOSE_STEPS}
#define AURORA_SHELLS ${AURORA_SHELLS}
#define TRACKS ${TRACKS}
#define FIELD_STEPS 150
#define AIR_STEPS 64
${RAY}
${LAY}
uniform sampler2D uImage;
uniform sampler2D uDepth;
uniform highp sampler3D uNoise;
uniform vec3 uForward;
uniform vec3 uCenter;
uniform float uRadius;
uniform float uAirTop;
uniform vec3 uStarDirection;
uniform float uExposure;
uniform float uPixelsPerRadian;
uniform vec4 uGaze; // x and z of what the picture is about
uniform vec4 uField; // direction of the magnetic axis, radii to the edge of the field, 0 without one
uniform vec3 uAurora; // latitude of its ring in radians, brightness, push of the star's wind
uniform float uStopped[DOSE_STEPS]; // rays that end in each layer of the air, from the ground up
uniform float uShell; // how much of their light the eye sees
uniform float uFalling; // rays that reach the ground, against open space
in vec2 vUv;
layout(location = 0) out vec4 outColor;

const float PI = 3.14159265;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec3 hash3(float n) {
  return fract(sin(vec3(n, n + 1.7, n + 3.1) * 12.9898) * vec3(43758.5453, 22578.1459, 19642.3490));
}

/** Steps of neighbors differ, so the card could not guess how fine a texture to read. */
vec4 noiseAt(vec3 p) { return textureLod(uNoise, p, 0.0); }

/** One color for each strength. */
vec3 tone(float strength) {
  return strength * mix(vec3(0.42, 0.34, 1.0), vec3(0.62, 1.0, 0.84), smoothstep(0.03, 0.4, strength));
}

/** Direction around the magnetic axis, as a point on a circle. */
vec2 around(vec3 p) {
  vec3 first = normalize(cross(uField.xyz, abs(uField.y) > 0.8 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  vec3 second = cross(uField.xyz, first);
  vec2 q = vec2(dot(p, first), dot(p, second));
  return q / max(length(q), 1e-4);
}

/**
 * Glow of the field at a place, in radii from the planet's middle. Brightness is the same along
 * each line of the field, so the lines show without being drawn.
 */
float fieldAt(vec3 p) {
  float r = length(p);
  float sunward = dot(p, uStarDirection) / r;
  // The wind of the star squeezes the field on its side and draws it out behind (Shue, 1998).
  float edge = uField.w * pow(2.0 / (1.08 + sunward), 0.58);
  float inside = r / edge;
  if (inside >= 1.0 || r < 1.0) return 0.0;
  float along = dot(p, uField.xyz) / r;
  float line = inside * uField.w / max(1.0 - along * along, 1e-3);
  vec2 turn = around(p);
  float deep = log(line);
  float wide = noiseAt(vec3(turn * 0.21, deep * 0.23)).g;
  float thin = noiseAt(vec3(turn * 1.15, deep * 0.5 + 0.3)).r;
  // A wide field has as many sheets as a narrow one, only larger.
  float share = deep / log(1.0 + uField.w);
  // Folded sheets with darkness between them. Each follows the lines from pole to pole.
  float sheet = max(1.0 - abs(noiseAt(vec3(turn * 0.46, share * 0.95 + 0.7)).r - 0.5) / 0.07, 0.0);
  float strands = smoothstep(0.35, 0.6, wide) * sheet * sheet * (0.35 + 1.3 * smoothstep(0.35, 0.7, thin));
  // Lines that reach the edge carry what falls down as auroras.
  float last = exp(-pow((line / uField.w - 0.94) / 0.13, 2.0)) * (0.35 + 0.9 * smoothstep(0.35, 0.75, thin));
  float closed = smoothstep(1.06, 1.9, line) * (1.0 - smoothstep(0.98, 1.25, line / uField.w));
  // Where the wind runs into the field, it piles up in a thin bow.
  float bow = uAurora.z * smoothstep(0.86, 0.985, inside) * smoothstep(1.0, 0.985, inside) * pow(max(0.5 + 0.5 * sunward, 0.0), 3.0);
  float fall = pow(r, -0.9);
  return (strands * closed * 1.5 + last * uAurora.y * 0.5 * smoothstep(0.4, 0.7, thin)) * fall * smoothstep(1.0, 0.94, inside) + bow * 0.5 * (0.5 + thin);
}

/** Curtains over the ring where the lines of the field open. They hang from the top of the air. */
float auroraAt(vec3 n, float high) {
  float latitude = asin(clamp(abs(dot(n, uField.xyz)), 0.0, 1.0));
  vec2 turn = around(n);
  float sway = (noiseAt(vec3(turn * 0.33, 0.27)).r - 0.5) * 0.2 + (noiseAt(vec3(turn * 1.3, 0.61)).g - 0.5) * 0.05;
  float off = latitude - uAurora.x + sway;
  float folds = 0.25 + 1.3 * smoothstep(0.35, 0.75, noiseAt(vec3(turn * 4.3, 0.83)).r);
  float ring = exp(-pow(off / 0.013, 2.0)) + 0.4 * exp(-pow((off - 0.055) / 0.01, 2.0));
  float night = 0.55 - 0.45 * dot(n, uStarDirection);
  return ring * folds * night * pow(1.0 - high, 1.6) * smoothstep(0.0, 0.1, high);
}

/** Rays that end at a height, as a share of the air's, on a curve through the layers. */
float stoppedAt(float high) {
  float at = clamp(high, 0.0, 1.0) * float(DOSE_STEPS) - 0.5;
  int low = int(floor(at));
  float f = smoothstep(0.0, 1.0, at - floor(at));
  float a = low < 0 ? uStopped[0] : uStopped[min(low, DOSE_STEPS - 1)];
  float b = low + 1 < DOSE_STEPS ? uStopped[low + 1] : 0.0;
  return mix(a, b, f);
}

vec2 sphere(vec3 from, vec3 ray, float radius) {
  float b = dot(from, ray);
  vec3 nearest = from - ray * b;
  float inside = radius * radius - dot(nearest, nearest);
  if (inside < 0.0) return vec2(-1.0);
  return vec2(-b - sqrt(inside), -b + sqrt(inside));
}

/** Rays that come down to the ground, each a straight line from between the stars. */
float tracksAt(vec3 ray, float reach, bool orbit) {
  float sum = 0.0;
  for (int i = 0; i < TRACKS; i++) {
    vec3 h = hash3(float(i) + 0.5);
    vec3 k = hash3(float(i) + 71.5);
    vec3 foot;
    vec3 up = vec3(0.0, 1.0, 0.0);
    if (orbit) {
      float high = 2.0 * h.x - 1.0;
      up = vec3(sqrt(1.0 - high * high) * vec2(cos(h.y * 2.0 * PI), sin(h.y * 2.0 * PI)), high);
      foot = uCenter + up * uRadius;
    } else {
      // Most fall where the picture looks, because only there can the eye tell where they end.
      vec2 at = uGaze.xy + (h.xy - 0.5) * mix(90.0, 420.0, h.z * h.z);
      foot = vec3(at.x, layAt(at, 0.0), at.y);
    }
    vec3 way = normalize(up * (0.6 + k.x) + (k - 0.5) * 1.7);
    if (dot(way, up) < 0.25) continue;
    vec3 from = uEye - foot;
    float b = dot(ray, way);
    float along = (dot(way, from) - b * dot(ray, from)) / max(1.0 - b * b, 1e-4);
    float size = orbit ? uRadius : 60.0;
    along = max(along, 0.0);
    vec3 at = foot + way * along;
    float t = dot(at - uEye, ray);
    if (t <= 0.0 || t > reach * 1.002 + 0.2) continue;
    float pixels = length(uEye + ray * t - at) / t * uPixelsPerRadian;
    float bright = 0.16 + 0.84 * k.z * k.z * k.z;
    float line = exp(-pixels * pixels / 0.5) * exp(-along / size * 2.2);
    float past = along / t * uPixelsPerRadian;
    float end = exp(-(pixels * pixels + past * past) / 7.0);
    sum += bright * (0.3 * line + 0.8 * end);
  }
  return sum;
}

void main() {
  vec3 scene = texture(uImage, vUv).rgb;
  vec3 ray = rayAt(vUv);
  float depth = texture(uDepth, vUv).r;
  float reach = depth >= 1.0 ? 1e9 : axisDistance(depth) / dot(ray, uForward);
  vec3 from = uEye - uCenter;
  float height = length(from) - uRadius;
  bool orbit = height > uAirTop;
  // Its triangles would give the dark globe corners.
  if (orbit) {
    float ground = sphere(from, ray, uRadius).x;
    float round_ = ground > 0.0 ? ground : 1e9;
    reach = uFalling > 0.0 ? min(reach, round_) : round_;
  }
  float rise = dot(ray, from) / length(from);
  float strength = 0.0;
  float jitter = hash(gl_FragCoord.xy);

  // Hulls and soil on roofs hold the rays back, so houses stand dark on ground that shines.
  if (!orbit && depth < 1.0 && uFalling > 0.0) {
    vec3 p = uEye + ray * reach;
    float above = p.y - layAt(p.xz, p.y);
    float lamp = smoothstep(1.2, 2.0, scene.r / max(scene.b, 1e-9));
    scene *= mix(1.0, 0.08, smoothstep(0.2, 0.6, above) * (1.0 - lamp));
  }

  if (uField.w > 1.0) {
    vec3 at = from / uRadius;
    float far = min(reach / uRadius, length(at) + (orbit ? min(1.4 * uField.w, 5.5) : 1.4 * uField.w));
    float before = 0.0;
    float sum = 0.0;
    for (int i = 0; i < FIELD_STEPS; i++) {
      float after = far * pow(float(i + 1) / float(FIELD_STEPS), orbit ? 1.35 : 2.0);
      sum += fieldAt(at + ray * mix(before, after, jitter)) * (after - before);
      before = after;
    }
    strength += (orbit ? 0.6 : 0.42) * sum;

    float glow = 0.0;
    for (int i = 0; i < AURORA_SHELLS; i++) {
      float high = (float(i) + jitter) / float(AURORA_SHELLS);
      vec2 hits = sphere(from, ray, uRadius + uAirTop * mix(0.45, 2.1, high));
      for (int k = 0; k < 2; k++) {
        float t = k == 0 ? hits.x : hits.y;
        if (t <= 0.0 || t > reach) continue;
        vec3 n = normalize(from + ray * t);
        glow += auroraAt(n, high) / max(abs(dot(n, ray)), 0.22);
      }
    }
    strength += glow / float(AURORA_SHELLS) * uAurora.y * 2.6;
  }

  // The air stops rays layer by layer. Most end in one shell, and below it lies shelter.
  vec2 air = sphere(from, ray, uRadius + uAirTop);
  if (uShell > 0.0 && air.y > 0.0) {
    float t0 = max(air.x, 0.0);
    float dt = (min(air.y, reach) - t0) / float(AIR_STEPS);
    float sum = 0.0;
    for (int i = 0; i < AIR_STEPS; i++) {
      float high = length(from + ray * (t0 + dt * (float(i) + jitter))) - uRadius;
      sum += stoppedAt(high / uAirTop);
    }
    float shell = sum * max(dt, 0.0) / uAirTop * uShell;
    // Seen edge-on it is a ring of light, and looked through it is almost nothing.
    shell *= shell / (shell + 0.7);
    // From below, the deeper the way through the air, the less of that glow is left.
    strength += shell * (orbit ? 1.0 : smoothstep(0.02, 0.3, rise) * 2.4);
  }

  if (uFalling > 0.0) strength += uFalling * tracksAt(ray, reach, orbit);

  outColor = vec4(scene + tone(strength) / uExposure, 1.0);
}
`;
