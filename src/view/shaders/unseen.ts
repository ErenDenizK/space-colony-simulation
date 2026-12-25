/**
 * The same place for an eye that sees fields and rays instead of light.
 *
 * What such an eye sees is a photograph on another film: the scene stays, quiet and in one other
 * hue, and the light comes from what the numbers of `src/core/planet/unseen.ts` describe. Rays
 * glow where the air stops them, so a sheltered place is dark. Where no air stops them, the
 * ground itself glows, by day and by night. Field lines glow by how strong the field is, and end
 * where the wind of the star holds against them.
 */

import { AIR, LAY } from './air.ts';
import { RAY } from './passes.ts';

export const UNSEEN_FRAGMENT = /* glsl */ `
precision highp float;
${AIR}
${LAY}
${RAY}
#define DOSES 16
#define FIELD_STEPS 110
#define AIR_STEPS 44
uniform sampler2D uImage;
uniform sampler2D uDepth;
uniform vec3 uForward;
uniform float uExposure;
uniform sampler2D uPools;
uniform vec4 uPoolArea;
uniform vec3 uFilm; // hue of the quiet scene
uniform vec3 uRays; // hue of what the rays light up
uniform vec3 uEdge; // hue of the wind that meets the field
uniform vec3 uAxis; // of the magnetic field
uniform vec4 uField; // strength, distance of its edge, latitude of the auroras, push of the wind
uniform float uDose[DOSES]; // dose at even steps of height, as a share of that in space
uniform float uDoseTop; // height of the last one, in meters
uniform float uColumn; // how much air dims the glow, per height over which it thins
uniform float uFlares; // how hard flares strike, as a share
uniform float uFromOrbit;
in vec2 vUv;
layout(location = 0) out vec4 outColor;

vec2 ball(vec3 from, vec3 ray, float radius) {
  float b = dot(from, ray);
  vec3 nearest = from - ray * b;
  float inside = radius * radius - dot(nearest, nearest);
  if (inside < 0.0) return vec2(1.0, -1.0);
  float root = sqrt(inside);
  return vec2(-b - root, -b + root);
}

float doseAt(float height) {
  float place = clamp(height / uDoseTop, 0.0, 1.0) * float(DOSES - 1);
  int i = min(int(place), DOSES - 2);
  return mix(uDose[i], uDose[i + 1], place - float(i));
}

/** Place of a pixel some steps aside, or of the middle one where another thing begins. */
vec3 placeAt(ivec2 aside, float own) {
  ivec2 size = textureSize(uDepth, 0);
  ivec2 at = clamp(ivec2(gl_FragCoord.xy) + aside, ivec2(0), size - 1);
  vec3 ray = rayAt((vec2(at) + 0.5) / vec2(size));
  float away = axisDistance(texelFetch(uDepth, at, 0).r) / dot(ray, uForward);
  return uEye + ray * (abs(away - own) < own * 0.12 ? away : own);
}

/** Two directions square to the axis, the first one toward the star. */
void around(out vec3 toward, out vec3 aside) {
  vec3 t = uStarDirection - uAxis * dot(uStarDirection, uAxis);
  if (dot(t, t) < 1e-3) t = cross(uAxis, vec3(0.31, 0.2, 0.93));
  toward = normalize(t);
  aside = cross(uAxis, toward);
}

/** Smooth noise around the axis without a seam. */
float ringNoise(float turn, float size, float layer) {
  return texture(uNoise, vec3(vec2(cos(turn), sin(turn)) * size, layer)).r;
}

/** Glow of the field at a place, in radii of the planet from its middle. */
vec3 fieldGlow(vec3 p, vec3 toward, vec3 aside) {
  float r = length(p);
  vec3 d = p / r;
  // The wind presses the field flat toward the star and draws it out behind.
  float ahead = dot(d, uStarDirection);
  float edge = uField.y * pow(2.0 / max(1.0 + ahead, 0.12), 0.58);
  float inside = smoothstep(1.0, 0.86, r / edge);
  float mu = dot(d, uAxis);
  float shell = r / max(1.0 - mu * mu, 1e-3);
  float foot = acos(clamp(sqrt(1.0 / max(shell, 1.0)), 0.0, 1.0)); // latitude where this line meets the ground
  float turn = atan(dot(d, aside), dot(d, toward));
  // Lines gather in soft strands. Their spread is even in latitude, as on the ground below.
  float strand = 0.5 + 0.5 * cos(foot * 44.0 + 2.6 * (ringNoise(turn, 0.21, 0.4) - 0.5));
  strand = pow(strand, 9.0);
  float bundle = smoothstep(0.4, 0.95, ringNoise(turn, 0.62, 0.17 + foot * 0.12));
  float weak = pow(r, -1.35);
  vec3 glow = uRays * weak * inside * (0.03 + 2.6 * strand * (0.12 + 0.88 * bundle));
  float sheet = exp(-pow((r / edge - 1.0) / 0.045, 2.0)) * smoothstep(-0.55, 0.6, ahead);
  float ripples = 0.55 + 0.9 * texture(uNoise, d * 0.55 + 0.2).r;
  return glow * (0.35 + 0.65 * uField.x) + uEdge * sheet * ripples * uField.w * 0.55;
}

/** Field lines where they cross a sphere: few, soft, and as curved as the field is there. */
float linesOn(vec3 d, float radius, vec3 toward, vec3 aside) {
  float mu = dot(d, uAxis);
  float turn = atan(dot(d, aside), dot(d, toward));
  float shell = radius / max(1.0 - mu * mu, 1e-3);
  // Lines that reach beyond the edge are open, and the wind has emptied them.
  float closed = smoothstep(uField.y * 1.5, uField.y * 0.6, shell);
  float place = ringNoise(turn, 0.9, 0.12 + radius * 0.31);
  float width = max(fwidth(place) * 1.2, mix(0.012, 0.026, uFromOrbit));
  float line = 0.0;
  for (int k = 0; k < (uFromOrbit > 0.5 ? 1 : 2); k++) {
    float off = abs(place - 0.36 - 0.26 * float(k));
    line += exp(-pow(off / width, 2.0) * 0.4) * min(mix(0.012, 0.02, uFromOrbit) / width, 1.0) + 0.3 * exp(-pow(off / 0.075, 2.0));
  }
  float alive = smoothstep(0.2, 0.9, texture(uNoise, vec3(d.xz * 0.35, radius * 0.4 + d.y * 0.35)).g);
  return line * (0.1 + 0.9 * alive) * mix(0.3, 1.0, closed) * smoothstep(0.02, 0.3, 1.0 - mu * mu);
}

void main() {
  vec3 seen = texture(uImage, vUv).rgb;
  vec3 ray = rayAt(vUv);
  float depth = texture(uDepth, vUv).r;
  bool open = depth >= 1.0;
  float reach = open ? 1e9 : axisDistance(depth) / dot(ray, uForward);
  vec3 from = uEye - uCenter;

  // The scene, as another film would keep it: one hue, and darker where the first picture was light.
  float light = dot(seen, vec3(0.25, 0.6, 0.15)) * uExposure;
  float kept = light / (1.0 + light * 2.2);
  vec3 film = uFilm * (mix(0.006, 0.003, uFromOrbit) + mix(0.55, 0.2, uFromOrbit) * kept);
  // Rooms with people in them keep their own light. Nothing else here is warm.
  float home = smoothstep(0.3, 1.1, light) * smoothstep(0.35, 0.7, (seen.r - seen.b) / max(seen.r, 1e-6)) * (1.0 - uFromOrbit);
  vec3 color = mix(film, seen * uExposure * 0.62, home);

  // Rays that reach the ground wake it up. It glows evenly, whatever the hour is.
  float ground = uDose[0];
  if (!open && ground > 0.02) {
    vec3 p = uEye + ray * reach;
    vec3 out_ = p - uCenter;
    vec3 up = normalize(out_);
    vec3 n = normalize(cross(placeAt(ivec2(3, 0), reach) - placeAt(ivec2(-3, 0), reach), placeAt(ivec2(0, 3), reach) - placeAt(ivec2(0, -3), reach)));
    if (dot(n, ray) > 0.0) n = -n;
    float level = max(dot(n, up), 0.0);
    vec2 at = (p.xz - uPoolArea.xy) / uPoolArea.z;
    float above = 0.0;
    float hidden = 0.0;
    if (uFromOrbit < 0.5) {
      above = uLayHalf > 0.0 ? p.y - layAt(p.xz, p.y) : 0.0;
      if (max(abs(at.x), abs(at.y)) < 1.0) hidden = texture(uPools, at * 0.5 + 0.5).a;
    }
    // Walls stop them. What stands on the ground is a dark shape, and dark is safe here.
    float bare = 1.0 - smoothstep(0.25, 0.8, above);
    float slant = 1.0 - max(dot(up, -ray), 0.0);
    vec4 soil = texture(uNoise, vec3(p.xz, 7.0) / 47.0);
    float grain = mix(0.82 + 0.36 * soil.r, 1.0, max(uFromOrbit, smoothstep(60.0, 240.0, reach)));
    // Fast rays graze along the surface and leave it again at the rim, so the rim is brightest.
    float glow = mix(0.085 + 0.1 * pow(slant, 2.0), 0.1 + 0.62 * pow(slant, 2.8), uFromOrbit);
    float shape = mix(1.0, 1.15 * pow(level, mix(7.0, 9.0, uFromOrbit)), 0.95);
    color += uRays * ground * glow * shape * grain * bare * (1.0 - 0.8 * clamp(hidden, 0.0, 1.0));
    color *= mix(1.0, 0.75, 1.0 - bare);
  }

  // Air glows where it stops them. The glow hangs in veils, because rays come in showers.
  vec3 fromAbove = vec3(0.0);
  vec2 air = ball(from, ray, uRadius + uDoseTop);
  float a0 = max(air.x, 0.0);
  float a1 = min(air.y, reach);
  if (a1 > a0 && ground < 0.98) {
    float sum = 0.0;
    float last = 0.0;
    float dimmed = 0.0;
    for (int i = 0; i < AIR_STEPS; i++) {
      float next = pow((float(i) + 1.0) / float(AIR_STEPS), mix(1.7, 1.0, uFromOrbit));
      float t = a0 + (a1 - a0) * 0.5 * (last + next);
      float dt = (a1 - a0) * (next - last);
      last = next;
      float height = length(from + ray * t) - uRadius;
      float e = uDoseTop / float(DOSES - 1);
      float stopped = max(doseAt(height + e * 0.5) - doseAt(height - e * 0.5), 0.0) / e;
      dimmed += exp(-max(height, 0.0) * 9.0 / uDoseTop) * dt * 9.0 / uDoseTop * uColumn;
      sum += stopped * dt * exp(-dimmed);
    }
    // Seen from below, showers hang over the town like curtains that lead up to one point.
    vec3 up = normalize(from);
    vec3 flat_ = ray - up * dot(ray, up);
    vec2 way = normalize(flat_.xz + 1e-4);
    float curtain = texture(uNoise, vec3(way * 0.45, 0.35)).r * 0.6 + texture(uNoise, vec3(way * 1.2, 0.75)).g * 0.4;
    curtain = mix(1.0, 0.45 + 1.2 * pow(smoothstep(0.2, 0.95, curtain), 1.5), (1.0 - uFromOrbit) * smoothstep(0.98, 0.7, dot(ray, up)));
    // Straight down, all air together glows only faintly. At the rim a ray stays in the glow for long.
    float shining = mix(sum * curtain * (uField.x > 0.0 ? 0.011 : 0.3), pow(sum * (uField.x > 0.0 ? 0.034 : 0.085), 1.9), uFromOrbit);
    float share = 1.0 - exp(-shining);
    fromAbove = uRays * share * mix(0.4, 0.62, uFromOrbit) * (1.0 + 0.4 * uFlares);
  }
  color += fromAbove;

  if (uField.x > 0.0 && uField.y > 0.0) {
    vec3 toward;
    vec3 aside;
    around(toward, aside);
    vec3 eye = from / uRadius;
    float far = min(reach / uRadius, length(eye) + uField.y * 1.7);
    float solid = ball(eye, ray, 0.998).x;
    vec3 sum = vec3(0.0);
    float last = 0.0;
    for (int i = 0; i < FIELD_STEPS; i++) {
      float next = pow((float(i) + 1.0) / float(FIELD_STEPS), 1.6);
      float t = far * mix(last, next, 0.5);
      sum += fieldGlow(eye + ray * t, toward, aside) * far * (next - last);
      last = next;
    }
    color += sum * mix(0.05, 0.034, uFromOrbit);

    float lines = 0.0;
    for (int i = 0; i < 2; i++) {
      float shell = i == 0 ? 1.4 : 2.1;
      vec2 hit = ball(eye, ray, shell);
      if (hit.x > hit.y) continue;
      for (int k = 0; k < 2; k++) {
        float t = k == 0 ? hit.x : hit.y;
        if (t <= 0.0 || t * uRadius > reach || (uFromOrbit > 0.5 && (k > 0 || i > 0))) continue;
        vec3 at = eye + ray * t;
        lines += linesOn(normalize(at), shell, toward, aside) / (shell * shell) * smoothstep(0.0, 0.4, t);
      }
    }
    color += uRays * lines * (0.45 + 0.55 * uField.x) * mix(0.42, 0.24, uFromOrbit);

    // Where lines stop closing, the wind gets in. Curtains stand there in a ring around each pole.
    vec3 ring = vec3(0.0);
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    for (int i = 0; i < 40; i++) {
      float share = (float(i) + grain) / 40.0;
      float shell = 1.0 + 0.012 + 0.15 * share;
      vec2 hit = ball(eye, ray, shell);
      if (hit.x > hit.y) continue;
      for (int k = 0; k < 2; k++) {
        float t = k == 0 ? hit.x : hit.y;
        if (t <= 0.0 || t * uRadius > reach) continue;
        vec3 d = normalize(eye + ray * t);
        float turn = atan(dot(d, aside), dot(d, toward));
        float latitude = asin(clamp(abs(dot(d, uAxis)), 0.0, 1.0));
        float sway = (ringNoise(turn, 0.45, 0.81) - 0.5) * 0.12 + (ringNoise(turn, 1.7, 0.27) - 0.5) * 0.035;
        float off = (latitude - uField.z - sway) / 0.02;
        float folds = 0.35 + 0.9 * ringNoise(turn, 5.0, 0.6);
        float slant = 1.0 / max(abs(dot(d, ray)), mix(0.16, 0.34, uFromOrbit));
        ring += mix(uRays, uEdge, smoothstep(0.2, 1.0, share)) * exp(-off * off) * folds * slant * exp(-share * 2.6) * smoothstep(0.0, 0.1, share);
      }
    }
    color += ring / 40.0 * mix(1.3, 0.9, uFromOrbit) * (0.45 + 0.55 * uField.x + 0.5 * uField.w);
  }
  outColor = vec4(color / uExposure, 1.0);
}
`;
