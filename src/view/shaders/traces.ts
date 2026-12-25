/** Presses the stamps of `src/view/traces.ts` into a map that lies on the ground. */

import { WIND } from './wind.ts';

export const TRACE_VERTEX = /* glsl */ `
precision highp float;
uniform vec4 uArea; // middle x, middle z, half width, unused
in vec2 corner;
in vec4 spot; // x, z, heading, kind
in vec4 shape; // length, width, depth, chance
out vec2 vAt; // meters across, meters along
out vec2 vCorner;
flat out vec4 vShape;
flat out int vKind;
flat out vec2 vWind; // in the space of the stamp
${WIND}
void main() {
  int kind = int(spot.w + 0.5);
  // Room for rims, drifts, and tails around the shape itself.
  float room = kind == 0 ? 0.16 + shape.z * 0.6 : kind == 1 ? 0.5 : kind == 2 ? 11.0 : kind == 3 ? 1.5 : kind == 5 ? 0.6 : 5.0 * max(shape.x, shape.y) + 1.0;
  vec2 p = corner * (0.5 * shape.yx + room);
  float s = sin(spot.z);
  float c = cos(spot.z);
  vec2 world = spot.xy + vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
  vAt = p;
  vCorner = corner;
  vShape = shape;
  vKind = kind;
  vWind = vec2(c * WIND.x - s * WIND.y, s * WIND.x + c * WIND.y);
  gl_Position = vec4((world - uArea.xy) / uArea.z, 0.0, 1.0);
}
`;

export const TRACE_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec4 uStuff; // loose, frozen, wet, crusted
uniform vec4 uGrit; // grain in meters, how well edges hold, how dust clings, ripple spacing
uniform vec4 uBoot; // snow, how deep a boot goes, how often wind lifts grains, share of steps that are fresh
uniform float uNear; // 1 for the map of the yard, 0 for that of the quarter
in vec2 vAt;
in vec2 vCorner;
flat in vec4 vShape;
flat in int vKind;
flat in vec2 vWind;
layout(location = 0) out vec4 outColor;

float oval(vec2 p, vec2 middle, vec2 radii) {
  return (length((p - middle) / radii) - 1.0) * min(radii.x, radii.y);
}
float box(vec2 p, vec2 half_) {
  vec2 q = abs(p) - half_;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
void main() {
  float holds = uGrit.y;
  float high = 0.0;
  float turned = 0.0;
  float depth = vShape.z;
  if (vKind == 0) {
    // In deep powder a leg leaves a hole, longer than the boot, because it is dragged in and out.
    float deep = smoothstep(0.05, 0.25, depth);
    vec2 p = vAt / (1.0 + vec2(0.7, 0.55) * deep);
    float d = min(oval(p, vec2(0.0, 0.055), vec2(0.054, 0.1)), oval(p, vec2(0.0, -0.095), vec2(0.044, 0.056)));
    if (deep > 0.0) d = mix(d, oval(p, vec2(0.0, -0.01), vec2(0.07, 0.17)), deep);
    // Dry sand runs back into the print. Damp soil, flour, and snow keep its edge.
    float soft = mix(0.045, 0.012, holds) + 0.05 * deep;
    float sole = smoothstep(soft, -soft, d);
    float tread = smoothstep(-0.4, 0.4, sin(p.y * 6.2832 / 0.042)) * (1.0 - deep) * smoothstep(0.35, 0.8, holds) * uNear;
    float rim = exp(-pow((d - soft) / (0.016 + 0.05 * deep), 2.0)) * 0.3;
    float fade = mix(0.45, 1.0, vShape.w);
    high = depth * fade * mix(1.0, 0.42, deep) * (rim - sole * (1.0 - 0.45 * tread));
    // Something is thrown forward with every step.
    float thrown = exp(-pow(length((p - vec2(0.0, 0.17)) / vec2(0.09, 0.12)), 2.0)) * 0.5;
    turned = fade * max(sole, max(rim * 1.5, thrown));
  } else if (vKind == 1) {
    float half_ = 0.5 * vShape.x;
    float share = clamp((half_ + 0.15 - abs(vAt.y)) / 0.3, 0.0, 1.0);
    share = smoothstep(0.0, 1.0, share);
    float off = abs(abs(vAt.x) - 0.5 * vShape.y);
    float track = smoothstep(0.17, 0.1, off);
    float cleats = smoothstep(-0.5, 0.5, sin(vAt.y * 6.2832 / 0.16)) * smoothstep(0.3, 0.8, holds);
    float rim = exp(-pow((off - 0.21) / 0.06, 2.0)) * 0.35;
    float firm = depth * 0.8 + 0.004;
    high = share * firm * (rim - track * (1.0 - 0.35 * cleats));
    turned = share * max(track, rim);
  } else if (vKind == 2) {
    // Wind presses down in front of a wall, digs there, and drops what it carries behind it.
    float d = box(vAt, 0.5 * vShape.yx);
    // Below the house nothing is known, and the way down to it must not be a step.
    float inside = smoothstep(-1.4, 0.0, d);
    if (inside <= 0.0) discard;
    vec2 to = vAt / (0.5 * vShape.yx + 0.5);
    float facing = -dot(normalize(to), vWind);
    float along = dot(vAt, vWind);
    float across = dot(vAt, vec2(-vWind.y, vWind.x));
    float carried = uBoot.z * (1.0 - uStuff.z);
    float out_ = max(d, 0.0);
    float foot = (0.05 + 0.1 * uBoot.x + 0.13 * carried) * exp(-out_ * out_ / 0.5);
    float scour = -0.16 * carried * smoothstep(0.1, 0.8, facing) * exp(-pow((out_ - 1.1) / 0.75, 2.0));
    float width = 0.5 * length(vShape.xy) * 0.7;
    float behind = max(along - 0.3 * width, 0.0);
    float tail = 0.42 * carried * smoothstep(0.0, 1.0, behind) * exp(-behind / 5.0)
      * exp(-pow(across / (width * (1.0 - 0.05 * behind)), 2.0)) * smoothstep(-0.5, 0.3, d);
    float keep = smoothstep(11.0, 7.0, d);
    high = (foot + scour + tail) * keep * inside;
  } else if (vKind == 3) {
    float d = length(vAt / (0.5 * vShape.yx + 0.7));
    turned = 0.75 * smoothstep(1.0, 0.25, d);
    high = -min(depth, 0.03) * 0.5 * smoothstep(1.0, 0.3, d);
  } else if (vKind == 5) {
    // Many legs have pushed the snow aside. Its walls lean, and what fell in lies trodden below.
    float share = clamp((0.5 * vShape.x + 0.25 - abs(vAt.y)) / 0.5, 0.0, 1.0);
    float off = abs(vAt.x) - 0.5 * vShape.y;
    share = smoothstep(0.0, 1.0, share);
    high = share * depth * (0.16 * exp(-pow((off - 0.12) / 0.12, 2.0)) - 0.62 * smoothstep(0.1, -0.12, off));
    turned = share * smoothstep(0.1, -0.05, off) * 0.7;
  } else {
    // A stone sits in a small hollow and trails a tail of what the wind has dropped behind it.
    float size = 0.5 * max(vShape.x, vShape.y);
    float r = length(vAt) / size;
    float carried = uBoot.z * (1.0 - uStuff.z);
    float along = dot(vAt, vWind) / size;
    float across = dot(vAt, vec2(-vWind.y, vWind.x)) / size;
    float tail = carried * smoothstep(0.2, 1.2, along) * exp(-max(along - 1.0, 0.0) / 2.2) * exp(-pow(across / 0.7, 2.0));
    high = size * (0.32 * tail + 0.1 * exp(-pow((r - 1.0) / 0.35, 2.0)) - 0.12 * carried * smoothstep(0.0, 1.0, -along) * exp(-pow((r - 1.3) / 0.4, 2.0)));
    high *= smoothstep(8.0, 5.0, r);
  }
  // Nothing may end at the border of its stamp, or that border would show as a step.
  vec2 rest = smoothstep(1.0, vKind == 0 ? 0.5 : 0.86, abs(vCorner));
  if (vKind == 1 || vKind == 5) rest.y = 1.0;
  high *= rest.x * rest.y;
  turned *= rest.x * rest.y;
  outColor = uNear > 0.5 ? vec4(high, 0.0, turned, 0.0) : vec4(0.0, high, 0.0, 0.0);
}
`;

/** Lays the map of worn paths into the last channel. */
export const WORN_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uPaths;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
void main() { outColor = vec4(0.0, 0.0, 0.0, texture(uPaths, vUv).r); }
`;
