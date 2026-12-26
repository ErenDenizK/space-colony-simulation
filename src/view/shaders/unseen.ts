/**
 * The same scene for an eye that sees fields and rays.
 *
 * Everything stands in space around the planet and the town, so that it is seen through, behind,
 * and in front of other parts of itself. Teal is the magnetic field, which guides what moves.
 * Violet is radiation, and wherever violet ends, something has stopped it.
 */

import { LAY } from './air.ts';
import { RAY } from './passes.ts';

export const UNSEEN_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler3D;
${RAY}
uniform sampler2D uImage;
uniform sampler2D uDepth;
uniform sampler3D uNoise;
uniform vec3 uForward;
uniform vec3 uCenter;
uniform float uRadius;
uniform float uExposure;
uniform float uPixelsPerRadian;
uniform vec3 uStarDirection;
uniform vec3 uAxis; // magnetic north
uniform vec4 uField; // strength, distance of its edge in radii, brightness of auroras, push of the wind
uniform vec2 uCurtain; // lower edge and height of auroras, in radii
uniform float uDoses[16]; // share of the rays that get down to a height
uniform float uDoseStep; // meters between two of them
${LAY}
in vec2 vUv;
layout(location = 0) out vec4 outColor;

const float PI = 3.14159265;
const vec3 GUIDED = vec3(0.2, 0.95, 0.82);
const vec3 HARMFUL = vec3(0.55, 0.3, 1.0);
const int SHELLS = 5;

float hash1(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec2 sphere(vec3 from, vec3 ray, float radius) {
  float b = dot(from, ray);
  vec3 nearest = from - ray * b;
  float inside = radius * radius - dot(nearest, nearest);
  if (inside < 0.0) return vec2(1.0, -1.0);
  float root = sqrt(inside);
  return vec2(-b - root, -b + root);
}

/** Share of the rays between the stars that arrive at a height. */
float doseAt(float height) {
  float at = clamp(height / uDoseStep, 0.0, 14.999);
  int i = int(at);
  return mix(uDoses[i], uDoses[i + 1], at - float(i));
}

/** Distance of the field's edge in some direction (after Shue et al., 1997). It opens into a tail. */
float edgeAt(float cosine) { return uField.y * pow(2.0 / (1.05 + cosine), 0.58); }

/**
 * Which field line runs through a place: how far out it crosses the equator, in radii, and the
 * angle around the axis. The wind presses the field flat on one side and draws it out on the other.
 */
vec2 lineAt(vec3 p) {
  float s = dot(p, uStarDirection);
  float far = smoothstep(1.2, 3.0, length(p));
  float changed = s > 0.0 ? s * 1.18 : s / (1.0 + 0.9 * abs(s) / max(uField.y, 1.0));
  p += uStarDirection * (changed - s) * far;
  float r = length(p);
  float along = dot(p, uAxis) / r;
  vec3 east = normalize(cross(uAxis, vec3(0.231, 0.143, 0.962)));
  vec3 flat_ = p - uAxis * dot(p, uAxis);
  return vec2(r / max(1.0 - along * along, 1e-4), atan(dot(flat_, cross(uAxis, east)), dot(flat_, east)));
}

/** Threads side by side around the axis, uneven as in cloth. Seamless where the angle starts over. */
float threads(float turn, float fine, float shift) {
  vec2 ring = vec2(cos(turn), sin(turn));
  float a = texture(uNoise, vec3(ring * 0.9 * fine, shift)).r;
  float b = texture(uNoise, vec3(ring * 2.7 * fine, shift + 0.4)).g;
  return pow(smoothstep(0.32, 0.95, a * 0.5 + b * 0.5), 1.7);
}

/** The angle around the axis where a ray crosses a shell between two samples, if it does. */
float turnAt(vec3 from, vec3 ray, float before, float dt, float g, float g2, float level, float otherwise) {
  if (abs(g2 - g) < 1e-5) return otherwise;
  float share = (level - g) / (g2 - g);
  if (share < -0.6 || share > 1.6) return otherwise;
  share = clamp(share, 0.0, 1.0);
  vec2 there = lineAt(from + ray * (before + dt * share));
  // One step of the secant method. Without it, threads would show the length of the samples.
  float g3 = log(there.x);
  if (abs(g3 - level) > 1e-4) {
    float low = (level - g) * (g3 - level) > 0.0 ? 0.0 : 1.0;
    float gEnd = low < 0.5 ? g : g2;
    if (abs(g3 - gEnd) > 1e-5) share = mix(share, low, clamp((g3 - level) / (g3 - gEnd), 0.0, 1.0));
    there = lineAt(from + ray * (before + dt * share));
  }
  return there.y;
}

/** Soft step whose slope is a bell, so that a thin sheet can be summed exactly between two samples. */
float crossed(float x) { return x / sqrt(1.0 + x * x); }

/** How far a place lies outside each of three curtains, as a share of its distance, and its angle. */
vec4 foldsAt(vec3 p) {
  vec2 line = lineAt(p);
  // The wind drags the ring toward the night side, where it reaches farther from the poles.
  vec3 outward = p - uAxis * dot(p, uAxis);
  float night = smoothstep(-0.9, 0.5, -dot(outward, uStarDirection) / max(length(outward), 1e-3));
  float ring = log(uField.y) * (1.0 - 0.33 * night);
  vec2 round_ = vec2(cos(line.y), sin(line.y));
  vec3 fold = (texture(uNoise, vec3(round_ * 0.42, 0.2)).rgb - 0.5) * 0.2;
  return vec4(vec3(log(line.x) - ring) + vec3(0.0, 0.17, 0.34) + fold, line.y);
}

/**
 * The outermost closed line ends in the air as curtains of light, one behind the other, the
 * brightest one farthest out. A ray meets the layer where they hang once or twice.
 */
float curtainsAlong(vec3 from, vec3 ray, float end) {
  const int STEPS = 32;
  vec2 outer = sphere(from, ray, 1.0 + uCurtain.x + 3.2 * uCurtain.y);
  if (outer.y <= max(outer.x, 0.0)) return 0.0;
  vec2 inner = sphere(from, ray, 1.0 + uCurtain.x - 0.16 * uCurtain.y);
  if (inner.x >= inner.y) inner = vec2(0.5 * (outer.x + outer.y));
  float far = smoothstep(0.2, 0.6, length(from) - 1.0);
  float width = mix(0.03, 0.016, far);
  // Rays look coarser from below, where they are near.
  float fine = mix(1.3, 5.0, far);
  float sum = 0.0;
  for (int side = 0; side < 2; side++) {
    float a = max(side == 0 ? outer.x : inner.y, 0.0);
    float b = min(side == 0 ? inner.x : outer.y, end);
    if (b <= a) continue;
    float dt = (b - a) / float(STEPS);
    vec4 last = foldsAt(from + ray * a);
    for (int i = 1; i <= STEPS; i++) {
      float t = a + dt * float(i);
      vec4 next = foldsAt(from + ray * t);
      float bend = next.w - last.w;
      bend -= 2.0 * PI * floor(bend / (2.0 * PI) + 0.5);
      for (int k = 0; k < 3; k++) {
        float slope = next[k] - last[k];
        float path = abs(slope) > 1e-4
          ? (crossed(next[k] / width) - crossed(last[k] / width)) * width / slope
          : pow(1.0 + last[k] * last[k] / (width * width), -1.5);
        if (path < 0.004) continue;
        // Neighboring samples have to agree on where the ray crosses, or threads would show them.
        float share = abs(slope) > 1e-4 ? clamp(-last[k] / slope, -2.0, 3.0) : 0.5;
        float high = (length(from + ray * (t - dt * (1.0 - clamp(share, 0.0, 1.0)))) - 1.0 - uCurtain.x) / uCurtain.y;
        float rays = 0.3 + 1.5 * threads(last.w + bend * share, fine, 0.7 + float(k));
        sum += min(path, 1.0) * dt * rays * smoothstep(-0.12, 0.08, high) * exp(-max(high, 0.0) * 1.15) * pow(0.62, float(k));
      }
      last = next;
    }
  }
  return sum;
}

/** Straight tracks of single particles, as fine as a pixel, that come from everywhere. */
float tracks(vec3 ray, float reach, float cell) {
  float sum = 0.0;
  for (int d = 0; d < 6; d++) {
    float a = float(d) * 2.3999632 + 0.7;
    float y = 0.94 - 0.13 * float(d);
    vec3 way = vec3(cos(a) * sqrt(1.0 - y * y), y, sin(a) * sqrt(1.0 - y * y));
    vec3 u = normalize(cross(way, vec3(0.3, 0.1, 0.95)));
    vec3 v = cross(way, u);
    vec2 o = vec2(dot(uEye, u), dot(uEye, v));
    vec2 r = vec2(dot(ray, u), dot(ray, v));
    float across = dot(r, r);
    if (across < 1e-4) continue;
    for (int k = 0; k < 3; k++) {
      float size = cell * pow(3.6, float(k)) * (1.0 + 0.09 * float(d));
      vec2 stepTo = 1.0 / max(abs(r), vec2(1e-6));
      vec2 at = floor(o / size);
      vec2 side = (mix(1.0 - fract(o / size), fract(o / size), step(r, vec2(0.0)))) * stepTo;
      for (int i = 0; i < 13; i++) {
        float seed = hash1(at + float(d) * 17.0 + float(k) * 31.0);
        if (seed < 0.16) {
          vec2 spot = (at + 0.2 + 0.6 * vec2(fract(seed * 91.7), fract(seed * 437.3))) * size;
          float t = dot(spot - o, r) / across;
          if (t > size * 0.8 && t < reach) {
            float apart = length(o + r * t - spot);
            float pixel = t / uPixelsPerRadian;
            float width = max(pixel * 0.7, size * 0.0005);
            vec3 p = uEye + ray * t;
            float height = length(p - uCenter) - uRadius;
            float long_ = size * mix(7.0, 16.0, fract(seed * 53.1));
            float phase = fract(dot(p, way) / long_ + seed * 7.0);
            float lit = smoothstep(0.0, 0.03, phase) * pow(1.0 - phase, 2.2);
            sum += lit * exp(-apart * apart / (width * width)) * min(1.0, size * 0.0016 / width) * (0.25 + 0.75 * fract(seed * 211.3)) * doseAt(height);
          }
        }
        if (side.x < side.y) { side.x += stepTo.x; at.x += sign(r.x); }
        else { side.y += stepTo.y; at.y += sign(r.y); }
      }
    }
  }
  return sum;
}

void main() {
  vec3 image = texture(uImage, vUv).rgb * uExposure;
  vec3 ray = rayAt(vUv);
  float depth = texture(uDepth, vUv).r;
  float reach = depth >= 1.0 ? 1e9 : axisDistance(depth) / dot(ray, uForward);
  vec3 from = (uEye - uCenter) / uRadius;
  float away = length(from);
  float above = smoothstep(0.2, 0.6, away - 1.0);

  // The world that everybody sees steps back. Lamps keep their warmth, because they mark a home.
  float light = dot(image, vec3(0.25, 0.6, 0.15));
  float lamp = smoothstep(0.03, 0.25, light) * smoothstep(1.15, 1.9, image.r / max(image.b, 1e-4)) * (1.0 - above);
  vec3 dim = mix(vec3(light), image, 0.35) * mix(0.8, 0.34, above) * vec3(0.82, 0.95, 1.12);
  vec3 color = mix(dim, image * 0.85, lamp);

  float end = min(reach / uRadius, 1e6);
  vec3 seen = vec3(0.0);

  bool guarded = uField.x > 0.0 && uField.y > 1.0;
  vec2 bounds = sphere(from, ray, 11.0);
  float t0 = max(bounds.x, 0.0);
  float t1 = min(bounds.y, end);
  if (guarded && t1 > t0) {
    const int STEPS = 110;
    vec3 p = from + ray * t0;
    float lines = 0.0;
    float borders = 0.0;
    vec2 line = lineAt(p);
    float r = length(p);
    float g = log(line.x);
    float m = r / edgeAt(dot(p, uStarDirection) / r);
    float before = t0;
    float crowd = mix(2.3, 1.25, above);
    float closest = log(uField.y);
    // Most happens close to the planet, so half of the steps go there.
    vec2 close = sphere(from, ray, 1.0 + uCurtain.x + 2.6 * uCurtain.y);
    if (close.x >= close.y) close = vec2(t0 + (t1 - t0) * 0.5);
    close = clamp(close, t0, t1);
    // Threads look coarser from below, where they are near.
    float finer = mix(2.6, 1.0, above);
    for (int i = 1; i <= STEPS; i++) {
      float share = float(i) / float(STEPS);
      float t = t0 + (t1 - t0) * pow(share, crowd);
      if (above > 0.5) t = share < 0.22 ? mix(t0, close.x, share / 0.22)
        : share < 0.78 ? mix(close.x, close.y, (share - 0.22) / 0.56) : mix(close.y, t1, (share - 0.78) / 0.22);
      float dt = t - before;
      p = from + ray * t;
      float r2 = length(p);
      vec2 next = lineAt(p);
      float g2 = log(next.x);
      float m2 = r2 / edgeAt(dot(p, uStarDirection) / r2);
      float rm = 0.5 * (r + r2);
      float inside = 1.0 - smoothstep(0.97, 1.03, 0.5 * (m + m2));
      float bend = next.y - line.y;
      bend -= 2.0 * PI * floor(bend / (2.0 * PI) + 0.5);
      float slope = g2 - g;
      float steep = abs(slope) > 1e-5 ? 1.0 / slope : 0.0;
      // Closed lines lie in shells, one around the other, and grow faint with the field.
      for (int k = 0; k < SHELLS; k++) {
        float level = closest * (float(k) + 0.55) / float(SHELLS);
        float width = 0.014 + 0.006 * float(k);
        float part = (crossed((g2 - level) / width) - crossed((g - level) / width)) * width;
        // Threads are read right where the ray meets the shell.
        float turn = turnAt(from, ray, before, dt, g, g2, level, line.y + bend * 0.5);
        float path = abs(slope) > 1e-4 ? part / slope * dt : exp(-pow((g - level) / width, 2.0)) * dt;
        path = min(abs(path), dt);
        float cloth = 0.07 + 2.4 * threads(turn, (1.0 + 0.4 * float(k)) * finer, float(k) * 0.23);
        lines += path * cloth * inside * exp(-0.55 * level) * smoothstep(1.0, 1.06, rm);
      }
      // Where the wind of the star is turned aside: a skin, thickest where it is hit head on.
      float skin = (crossed((m2 - 1.0) / 0.035) - crossed((m - 1.0) / 0.035)) * 0.035;
      float across = m2 - m;
      float facing = dot(p, uStarDirection) / r2;
      if (abs(across) > 1e-4) borders += min(abs(skin / across * dt), dt) * (0.25 + 1.2 * smoothstep(-0.4, 1.0, facing));
      line = next; g = g2; m = m2; r = r2; before = t;
    }
    float strength = clamp(0.55 + 0.5 * uField.x, 0.0, 1.0);
    seen += GUIDED * (1.0 - exp(-lines * mix(min(0.9 / uField.y, 0.3) * 0.6, 1.0, above) * strength)) * 0.6;
    seen += mix(GUIDED, vec3(0.75, 1.0, 0.9), 0.4) * (1.0 - exp(-curtainsAlong(from, ray, end) * uField.z * mix(26.0, 60.0, above))) * 0.95;
    seen += mix(GUIDED, HARMFUL, 0.55) * (1.0 - exp(-borders * 0.4)) * 0.22;
  }

  // The wind of the star, where no field holds it off, and the empty wake behind the planet.
  {
    float s = dot(from, uStarDirection);
    float sum = 0.0;
    float far = min(end, 7.0);
    vec3 u = normalize(cross(uStarDirection, vec3(0.2, 0.9, 0.3)));
    vec3 v = cross(uStarDirection, u);
    if (above > 0.0) for (int i = 0; i < 40; i++) {
      float t = (float(i) + 0.5) / 40.0 * far;
      vec3 p = from + ray * t;
      float along = dot(p, uStarDirection);
      vec2 aside = vec2(dot(p, u), dot(p, v));
      float wide = length(aside);
      float r = length(p);
      // It streams around the edge of the field, so its threads bend with it.
      float hole = guarded ? edgeAt(along / r) * sqrt(max(1.0 - along * along / (r * r), 0.0)) : 0.0;
      float free = guarded ? smoothstep(0.98, 1.15, r / edgeAt(along / r)) : 1.0;
      float wake = along < 0.0 ? smoothstep(0.93, 1.06, wide) : 1.0;
      float stream = sqrt(max(wide * wide - hole * hole * 0.9, 0.0));
      vec2 q = aside / max(wide, 1e-3) * stream;
      float thread = texture(uNoise, vec3(q * 0.9, along * 0.008)).r * 0.75 + texture(uNoise, vec3(q * 2.9, along * 0.014)).g * 0.25;
      sum += free * wake * pow(smoothstep(0.4, 0.95, thread), 1.6);
    }
    float push = clamp(0.5 + 0.22 * log(max(uField.w, 1e-4)) / log(10.0), 0.06, 1.0);
    seen += mix(HARMFUL, vec3(0.8, 0.75, 1.0), 0.25) * (1.0 - exp(-sum * far / 40.0 * 0.9)) * push * 0.24 * above;
  }

  // Air stops rays little by little and glows where it does. Below that layer it is dark and safe.
  float top = uDoseStep * 15.0 / uRadius;
  vec2 shell = sphere(from, ray, 1.0 + top);
  float a = max(shell.x, 0.0);
  float b = min(shell.y, end);
  if (b > a && uDoses[0] < 0.9) {
    float stopped = 0.0;
    float last = a;
    for (int i = 1; i <= 26; i++) {
      float t = a + (b - a) * pow(float(i) / 26.0, mix(1.8, 1.0, above));
      vec3 p = from + ray * 0.5 * (t + last);
      float height = (length(p) - 1.0) * uRadius;
      float loss = (doseAt(height + uDoseStep * 0.5) - doseAt(height - uDoseStep * 0.5)) * uRadius / uDoseStep;
      float cloth = 0.25 + 1.5 * smoothstep(0.25, 0.8, texture(uNoise, p * vec3(1.7, 5.0, 1.7)).g * 0.6 + texture(uNoise, p * 6.1).r * 0.4);
      stopped += max(loss, 0.0) * cloth * (t - last);
      last = t;
    }
    seen += HARMFUL * (1.0 - exp(-stopped * mix(mix(0.014, 0.05, smoothstep(0.3, 0.08, uDoses[5])), 0.035, above))) * 0.55;
  }

  float altitude = (away - 1.0) * uRadius;
  // From far off, single tracks are too many to tell apart.
  if (above < 1.0 && uDoses[0] > 0.01)
    seen += mix(HARMFUL, vec3(1.0), 0.35) * min(tracks(ray, reach, max(4.5, altitude * 0.06)), 1.3) * 0.5 * (1.0 - above);

  // Where nothing stops them, rays end in the ground, which then glows a little. Walls banked with
  // soil hold them off, so a house is a dark shape with a warm light inside.
  float bare = doseAt(max((length(from + ray * end) - 1.0) * uRadius, 0.0));
  if (depth < 1.0 && bare > 0.02) {
    vec3 p = uEye + ray * reach;
    float ground = above > 0.5 ? 1.0 : 1.0 - smoothstep(0.25, 0.7, p.y - layAt(p.xz, p.y));
    float low = pow(max(1.0 - abs(dot(ray, normalize(p - uCenter))), 0.0), 2.0);
    float glow = mix(0.018 + 0.03 * low, 0.035 + 0.1 * low, above);
    // Each track ends in a small shower of light.
    if (above < 0.5) for (int k = 0; k < 2; k++) {
      float cell = k == 0 ? 5.0 : 21.0;
      vec2 at = floor(p.xz / cell);
      float seed = hash1(at + float(k) * 9.0);
      vec2 spot = (at + 0.35 + 0.3 * vec2(fract(seed * 71.3), fract(seed * 313.7))) * cell;
      float size = cell * (0.1 + 0.1 * fract(seed * 17.0));
      glow += 0.3 * step(0.5, seed) * fract(seed * 5.3) * exp(-dot(p.xz - spot, p.xz - spot) / (size * size)) * smoothstep(900.0, 200.0, reach);
    }
    seen += HARMFUL * bare * ground * glow * (1.0 - smoothstep(0.1, 0.5, light) * (1.0 - above));
  }

  color = color * (1.0 - 0.45 * clamp(max(seen.g, seen.b), 0.0, 1.0)) + seen;
  outColor = vec4(color / uExposure, 1.0);
}
`;
