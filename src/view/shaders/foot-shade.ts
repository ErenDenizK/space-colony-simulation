/**
 * The shade between a body and the ground below it. A map of shadows cannot show it: its texels are
 * as wide as a boot, and where no star shines, it has none. But without it, people seem to float.
 */

import { RIDING } from './riding.ts';
import { SETTLED_MAP } from './settled.ts';

export const FOOT_SHADE_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
${SETTLED_MAP}
${RIDING}
in vec2 corner;
in vec4 spot; // where the body stands or the sole is, and how dark it gets there
in vec4 span; // way along the sole on x and z, half its width, and half its length, in meters
in vec4 lies; // rise of the ground per meter along x and z, and where the whole body stands on x and z
out vec2 vAt;
out float vDark;
void main() {
  vAt = corner;
  vec2 off = span.xy * corner.y * span.w + vec2(span.y, -span.x) * corner.x * span.z;
  vec3 p = vec3(spot.x + off.x, spot.y + dot(lies.xy, off), spot.z + off.y);
  p.y += settledLift(p.xz);
  p = ridden(lies.zw, p);
  vec3 toEye = cameraPosition - p;
  float away = length(toEye);
  // Ground is rough, so the shade lies a little above it, as seen from here. From far away it fades.
  p += toEye / away * min(0.05, 0.3 * away);
  vDark = spot.w * (1.0 - smoothstep(70.0, 110.0, away));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const FOOT_SHADE_FRAGMENT = /* glsl */ `
precision highp float;
in vec2 vAt;
in float vDark;
layout(location = 0) out vec4 outColor;
void main() {
  // The sole itself covers the middle, so what one sees of it has to be dark up to its edge.
  float near = 1.0 - smoothstep(0.25, 1.0, length(vAt));
  outColor = vec4(0.0, 0.0, 0.0, vDark * near);
}
`;
