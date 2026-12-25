/**
 * The same scene for an eye that sees fields and rays.
 *
 * Violet comes from outside and does harm. Teal holds it off: a magnetic field, or the depth of
 * air at which the rays have died out. The lines themselves stand in `strands.ts`. Here is what
 * fills space: glowing air, curtains of aurora, and ground that is struck.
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
const vec3 HOLDING = vec3(0.06, 0.8, 0.62);
const vec3 COMING = vec3(0.42, 0.2, 1.0);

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
  // From very far away the curtains melt into one ring of light.
  float melted = smoothstep(2.0, 4.0, length(from) - 1.0);
  width = mix(width, 0.09, melted);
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
        float rays = mix(0.3 + 1.5 * threads(last.w + bend * share, fine, 0.7 + float(k)), 0.35, melted);
        sum += min(path, 1.0) * dt * rays * smoothstep(-0.12, 0.08, high) * exp(-max(high, 0.0) * 1.15) * pow(0.62, float(k));
      }
      last = next;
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
  float above = smoothstep(0.2, 0.6, length(from) - 1.0);
  float end = min(reach / uRadius, 1e6);
  float light = dot(image, vec3(0.25, 0.6, 0.15));

  // The place stays what it is, in its own colors, a little darker, as if the eye were shaded.
  vec3 color = mix(vec3(light), image, 0.9) * mix(vec3(1.2), vec3(0.66), above);
  vec3 seen = vec3(0.0);

  if (uField.x > 0.0 && uField.y > 1.0) {
    float curtains = curtainsAlong(from, ray, end) * uField.z;
    // From very far away the ring is thin. Drawn at full strength across the globe, its inner edge
    // looks like a cut through the planet.
    float beside = smoothstep(0.8, 1.02, length(from - ray * dot(from, ray)));
    curtains *= mix(1.0, mix(0.12, 1.0, beside), smoothstep(2.0, 4.0, length(from) - 1.0));
    seen += mix(HOLDING, vec3(0.75, 1.0, 0.9), 0.3) * (1.0 - exp(-curtains * mix(26.0, 34.0, above) * mix(1.0, 0.16, smoothstep(2.0, 4.0, length(from) - 1.0))));
    // Whatever stands below the glowing sky takes a little of its color.
    if (depth < 1.0) color += min(light, 0.08) * HOLDING * 0.75 * (1.0 - above);
  }

  // Air stops rays little by little and glows where it does: violet where most are left, teal
  // where the last ones die. Below that it is dark and safe.
  float top = uDoseStep * 15.0 / uRadius;
  vec2 shell = sphere(from, ray, 1.0 + top);
  float a = max(shell.x, 0.0);
  // Only as far as the ray comes closest to the ground, or the rim would cut the glow in two.
  float b = min(shell.y, min(end, max(-dot(from, ray), above > 0.5 ? 0.0 : 1e6)));
  if (b > a && uDoses[0] < 0.9) {
    vec3 stopped = vec3(0.0);
    float last = a;
    for (int i = 1; i <= 40; i++) {
      float t = a + (b - a) * pow(float(i) / 40.0, mix(1.8, 1.0, above));
      vec3 p = from + ray * 0.5 * (t + last);
      float height = (length(p) - 1.0) * uRadius;
      float loss = (doseAt(height + uDoseStep * 0.5) - doseAt(height - uDoseStep * 0.5)) * uRadius / uDoseStep;
      float cloth = 0.55 + 0.9 * smoothstep(0.25, 0.8, texture(uNoise, p * vec3(1.7, 5.0, 1.7)).g * 0.6 + texture(uNoise, p * 6.1).r * 0.4);
      stopped += max(loss, 0.0) * cloth * (t - last) * mix(HOLDING, COMING, smoothstep(0.05, 0.6, doseAt(height)));
      last = t;
    }
    // The rim of the planet tells it best. In front of the globe it would only hide the place.
    float rim = smoothstep(0.9, 1.04, length(from - ray * dot(from, ray)));
    stopped *= mix(1.0, mix(0.05, 0.42, rim), above);
    seen += (1.0 - exp(-stopped * mix(0.012, 0.12, above))) * uField.w;
  }

  // Where nothing stops them, rays end in the ground, which then glows a little. Walls banked with
  // soil hold them off, so a house is a dark shape with a warm light inside.
  float bare = doseAt(max((length(from + ray * end) - 1.0) * uRadius, 0.0)) * uField.w;
  if (depth < 1.0 && bare > 0.02) {
    vec3 p = uEye + ray * reach;
    float ground = above > 0.5 ? 1.0 : 1.0 - smoothstep(0.25, 0.7, p.y - layAt(p.xz, p.y));
    float low = pow(1.0 - abs(dot(ray, normalize(p - uCenter))), 2.0);
    float grain = 0.5 + texture(uNoise, p / mix(47.0, uRadius * 0.31, above)).g;
    float glow = mix(0.004 + 0.008 * low, 0.008 + 0.04 * low, above) * grain;
    float lamp = 1.0 - smoothstep(0.1, 0.5, light) * (1.0 - above);
    seen += mix(HOLDING * 0.012, COMING * glow, ground) * bare * lamp;
  }

  color = color * (1.0 - 0.6 * clamp(max(seen.g, seen.b), 0.0, 1.0)) + seen;
  outColor = vec4(color / uExposure, 1.0);
}
`;

/** Turns a ribbon to the eye. \`form\` is the place across it, its own number, and its width in radians. */
export const STRAND_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
in vec3 way;
in vec4 form;
in vec3 light;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform vec3 uEye;
uniform float uPixelsPerRadian;
uniform float uNearest;
uniform float uSink; // 1 lets lines fade toward the horizon
uniform float uFront; // 1 leaves out what is beyond the planet
uniform float uThick; // 1 if air stops all of them
uniform vec3 uCenter;
uniform float uRadius;
out vec3 vLight;
out vec2 vForm;
out vec2 vKind;
out vec2 vThread;
out vec3 vPlace;
out float vSize;
void main() {
  vec3 toward = position - uEye;
  float away = length(toward);
  // A line never gets thinner than the picture can show. It gets fainter instead.
  float wanted = form.w * away;
  float width = max(wanted, 2.3 * away / uPixelsPerRadian);
  vec3 aside = cross(way, toward / away);
  float turned = length(aside);
  bool ribbon = form.w > 0.0;
  vec3 place = position + (ribbon ? aside / max(turned, 1e-4) * form.x * width : vec3(0.0));
  vLight = light * (ribbon ? wanted / width : 1.0)
    * smoothstep(uNearest * 0.6, uNearest * 1.6 + 1e-3, away);
  if (form.z < 0.0) {
    vec3 u = normalize(cross(toward, vec3(0.3, 0.9, 0.1)));
    place = position - form.z * (form.x * u + form.y * cross(u, toward / away));
  }
  vLight *= mix(1.0, smoothstep(0.1, 0.22, toward.y / away), uSink);
  float beyond = dot(place - uCenter, normalize(uCenter - uEye)) / uRadius;
  vLight *= 1.0 - uFront * smoothstep(-0.35, 0.15, beyond);
  // In front of the globe, nobody could tell that air stops them high above the ground.
  vec3 ray = normalize(place - uEye);
  float beside = length(uCenter - uEye - ray * dot(uCenter - uEye, ray)) / uRadius;
  vLight *= mix(1.0, mix(0.14, 1.0, smoothstep(0.75, 1.0, beside)), uThick);
  vForm = form.xy;
  // Wide ribbons are veils, woven of threads that run along them.
  vKind = vec2(ribbon ? 1.0 : 0.0, smoothstep(0.005, 0.02, form.w));
  vSize = max(-form.z, 0.0);
  vThread = vec2(form.x * 0.35 + fract(form.z * 0.618), form.y * 0.8);
  vPlace = place;
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
  // Nothing is lost behind the far end of what the camera draws.
  gl_Position.z = 0.0;
}
`;

export const STRAND_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler3D;
${RAY}
uniform sampler2D uDepth;
uniform vec3 uForward;
uniform float uExposure;
uniform float uShare;
uniform sampler3D uNoise;
in vec3 vLight;
in vec2 vForm;
in vec2 vKind;
in vec2 vThread;
in vec3 vPlace;
in float vSize;
layout(location = 0) out vec4 outColor;
void main() {
  float depth = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r;
  float at = dot(vPlace - uEye, uForward);
  // Spots lie on the ground, which the picture draws a little coarser than it is.
  float open = depth >= 1.0 ? 1.0 : clamp((axisDistance(depth) * 1.01 + 0.05 - at) / max(vSize, 1e-3) + 1.0, 0.0, 1.0);
  float off = vForm.x * vForm.x + (vKind.x > 0.5 ? 0.0 : vForm.y * vForm.y);
  float soft = max(exp(-4.5 * off) - 0.011, 0.0);
  if (vKind.y > 0.0) {
    float cloth = texture(uNoise, vec3(vThread.x * 1.3, vThread.y * 0.25, 0.3)).g * 0.6
      + texture(uNoise, vec3(vThread.x * 5.0, vThread.y * 0.4, 0.7)).r * 0.4;
    soft *= mix(1.0, 2.2 * smoothstep(0.3, 0.9, cloth), vKind.y);
  }
  outColor = vec4(vLight * soft * open * uShare / uExposure, 1.0);
}
`;
