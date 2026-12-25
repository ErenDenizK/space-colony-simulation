/** Everything that people built, with one shader for outside and inside. */

import { AIR, LIGHT } from './air.ts';
import { GROUND } from './terrain.ts';

export const OBJECT_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 modelMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in vec3 normal;
in vec4 paint;
in vec4 trait;
in mat4 instanceMatrix;
in vec4 state; // row of the light table, ruin, dust, tone
out vec3 vPosition;
out vec3 vNormal;
out vec3 vLocal;
flat out mat4 vPlace;
out vec3 vColor;
flat out vec2 vKind; // finish, window slot
out vec2 vTrait; // gloss, height up to which soil clings
flat out vec4 vState;
void main() {
  vec4 world = instanceMatrix * vec4(position, 1.0);
  vPosition = world.xyz;
  vNormal = mat3(instanceMatrix) * normal;
  vLocal = position;
  vPlace = instanceMatrix;
  vColor = paint.rgb;
  vKind = vec2(paint.a, trait.y);
  vTrait = vec2(trait.x, trait.z);
  vState = state;
  gl_Position = projectionMatrix * modelViewMatrix * world;
  if (int(paint.a + 0.5) == 2) {
    // Walls of a room that are seen almost from their edge get an inexact depth and could
    // shine through the front of the house. Everything inside counts as a little farther away.
    float away = gl_Position.w + 1.5;
    gl_Position.z = (projectionMatrix[3][2] - projectionMatrix[2][2] * away) * gl_Position.w / away;
  }
}
`;

export const OBJECT_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${AIR}
${LIGHT}
${GROUND}
uniform vec3 cameraPosition;
uniform sampler2D uLit;
uniform vec3 uLamps[8];
in vec3 vPosition;
in vec3 vNormal;
in vec3 vLocal;
flat in mat4 vPlace;
in vec3 vColor;
flat in vec2 vKind;
in vec2 vTrait;
flat in vec4 vState;
layout(location = 0) out vec4 outColor;

void main() {
  int finish = int(vKind.x + 0.5);
  int slot = int(vKind.y + 0.5);
  vec3 n = normalize(vNormal);
  vec3 toEye = cameraPosition - vPosition;
  float away = length(toEye);
  vec3 eye = toEye / away;
  float lit = texelFetch(uLit, ivec2(slot, int(vState.x + 0.5)), 0).r;

  if (finish == 2) {
    // Rooms are open boxes, so only sides that face the eye are drawn.
    vec3 lamp = (vPlace * vec4(uLamps[slot], 1.0)).xyz;
    vec3 to = lamp - vPosition;
    float d2 = dot(to, to);
    float direct = max(dot(n, to) / sqrt(d2), 0.0) * 3.0 / (d2 + 0.9);
    vec3 around = vec3(1.0, 0.86, 0.68) * 0.42;
    // A little of the outside light finds its way in through the glass.
    vec3 outside = (uNight * PI + uStarLight * skyAt(0.0, uStarDirection.y)) * 0.16;
    vec3 result = vColor * (uWindowLight * lit * (direct + around) + outside);
    outColor = vec4(result, 1.0);
    return;
  }

  vec3 up = normalize(vPosition - uCenter);
  float level = dot(n, up);
  float gloss = vTrait.x;
  vec3 color = vColor;
  float base = vLocal.y;

  if (finish == 1) {
    vec3 planet = onPlanet(vPosition);
    color = uCloudWorld > 0.5 ? vec3(0.3, 0.25, 0.2)
      : groundColor(vPosition, planet, length(vPosition - uCenter) - uRadius, level, 0.0, 0.5);
  } else if (finish == 5) {
    // Loose rock comes from the walls around, each piece from its own layer.
    vec3 planet = onPlanet(vPosition);
    float layer = vState.z * 900.0 + base * 6.0;
    color = groundColor(vPosition, planet, layer, level, 0.8, 0.5) * mix(0.8, 1.0, smoothstep(0.0, 0.5, base));
  } else if (uCloudWorld < 0.5) {
    // Soil gathers low on walls and on level surfaces. That ties an object to its ground.
    vec3 dust = mix(uPlain, uFrostColor, uFrost * smoothstep(0.3, 0.8, level));
    float speck = texture(uNoise, vPosition / 7.0).g;
    float low = vTrait.y > 0.0 ? 1.0 - smoothstep(0.0, vTrait.y, base + (speck - 0.5) * 0.9) : 0.0;
    float lying = smoothstep(0.35, 0.95, level) * (0.25 + 0.35 * vState.z + 0.3 * uFrost);
    float covered = clamp(low * 0.75 + lying * (0.6 + 0.8 * speck), 0.0, 0.92);
    if (finish == 0) {
      color = mix(color * vState.w, dust, covered);
      gloss *= 1.0 - covered;
    }
  }
  color = mix(color, color * vec3(0.32, 0.3, 0.29), vState.y);

  float open = standingShade(vPosition);
  // Close to the ground, half of the view is taken by the thing itself.
  if (base > 0.0 && finish != 1) open = mix(open * 0.62, 1.0, smoothstep(0.0, 1.6, base));
  Light light = lightAt(vPosition, n, open, uPlain);
  vec3 result = color / PI * (light.star + light.sky + light.colony);

  // Smooth paint and glass mirror the sky and the star.
  if (gloss > 0.0) {
    vec3 mirrored = reflect(-eye, n);
    float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, eye), 0.0), 5.0);
    float height = length(vPosition - uCenter) - uRadius;
    float sine = dot(up, uStarDirection);
    vec3 sky = uStarLight * skyAt(height, sine) / PI + uNight;
    sky *= smoothstep(-0.25, 0.25, dot(mirrored, up));
    float power = exp2(3.0 + gloss * 7.0);
    float shine = pow(max(dot(normalize(eye + uStarDirection), n), 0.0), power) * (power + 8.0) / 25.0;
    float facing = max(dot(n, uStarDirection), 0.0);
    vec3 star = facing > 0.0 ? light.star / max(facing, 0.05) * 0.04 * shine : vec3(0.0);
    result += gloss * (fresnel * sky * open + star);
  }

  if (finish == 3) {
    result += uWindowLight * vColor * lit * 1.25;
  } else if (finish == 4) {
    // Lamps and leaves behind a milky skin.
    float h = smoothstep(0.4, 2.8, base);
    vec3 inside = mix(vec3(0.12, 0.5, 0.1), vec3(0.9, 1.0, 0.62), h);
    float across = 0.55 + 0.45 * max(dot(n, eye), 0.0);
    result += uWindowLight * inside * lit * across;
    // Starlight falls through from behind.
    result += color * light.star * 0.05;
  }
  outColor = vec4(result, 1.0);
}
`;

export const OBJECT_DEPTH_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in mat4 instanceMatrix;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

/** Points of light for windows that are too small to draw. */
export const SPARK_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform float uPixelsPerRadian;
uniform float uPixelRatio;
in vec3 position;
in vec4 facing; // direction the window looks, area in square meters
in vec3 tint;
out vec3 vTint;
void main() {
  vec3 toEye = cameraPosition - position;
  float away = length(toEye);
  float side = sqrt(facing.w) * uPixelsPerRadian / away; // width of the window in pixels
  // The drawn window takes over where it is large enough to see.
  float need = 1.0 - smoothstep(3.0, 9.0, side / uPixelRatio);
  float ahead = dot(facing.xyz, toEye / away);
  float seen = mix(smoothstep(-0.25, 0.5, ahead), 1.0, smoothstep(600.0, 9000.0, away) * 0.85);
  float size = 2.6 * uPixelRatio;
  // Far away, light spreads over a fixed spot and dims, but slowly, so that it can be found.
  float level = pow(min(side * side / (size * size), 1.0), 0.17);
  vTint = tint * level * need * seen;
  gl_PointSize = size * 1.6;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  if (dot(vTint, vec3(1.0)) <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
export const SPARK_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 uWindowLight;
in vec3 vTint;
layout(location = 0) out vec4 outColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d2 = dot(p, p);
  float spot = exp(-d2 * 3.2) * (1.0 - smoothstep(0.7, 1.0, d2));
  outColor = vec4(uWindowLight * vTint * spot * 1.15, 0.0);
}
`;

export const STAR_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 uRotation;
uniform float uPixelRatio;
in vec3 position;
in vec4 tint;
out vec3 vTint;
void main() {
  vTint = tint.rgb;
  gl_PointSize = tint.a * uPixelRatio;
  vec4 p = uRotation * vec4(position, 0.0);
  gl_Position = p.xyww;
}
`;
export const STAR_FRAGMENT = /* glsl */ `
precision highp float;
uniform float uStars;
in vec3 vTint;
layout(location = 0) out vec4 outColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  outColor = vec4(vTint * uStars * exp(-dot(p, p) * 3.0), 0.0);
}
`;

/** Paints pools of window light and the shade of standing things, seen from above. */
export const POOL_VERTEX = /* glsl */ `
precision highp float;
uniform vec4 uPoolArea;
in vec2 corner;
in vec4 spot; // x, z, heading, reach
in vec4 light; // color, height of the window above ground; or width, depth, 0, -1 for shade
out vec2 vAt;
flat out vec4 vLight;
flat out float vReach;
void main() {
  float s = sin(spot.z);
  float c = cos(spot.z);
  vec2 p = corner * spot.w;
  // Across the window is x, and away from it is z.
  vec2 world = spot.xy + vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
  vAt = p;
  vLight = light;
  vReach = spot.w;
  gl_Position = vec4((world - uPoolArea.xy) / uPoolArea.z, 0.0, 1.0);
}
`;
export const POOL_FRAGMENT = /* glsl */ `
precision highp float;
in vec2 vAt;
flat in vec4 vLight;
flat in float vReach;
layout(location = 0) out vec4 outColor;
void main() {
  if (vLight.a < 0.0) {
    vec2 q = abs(vAt) - vLight.xy * 0.5;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    outColor = vec4(0.0, 0.0, 0.0, 0.6 * smoothstep(4.0, -1.5, d));
    return;
  }
  // A lit rectangle at height h lights the ground at distance v in proportion to h v / d^4.
  float h = vLight.a;
  float v = max(vAt.y, 0.0);
  float d2 = dot(vAt, vAt) + h * h;
  float edge = 1.0 - smoothstep(0.7, 1.0, length(vAt) / vReach);
  outColor = vec4(vLight.rgb * h * v / (d2 * d2) * edge, 0.0);
}
`;
