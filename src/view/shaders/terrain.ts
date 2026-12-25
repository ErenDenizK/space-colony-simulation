/** The ground: quiet open plains, layered rock walls, frost, and water. */

import { AIR, LIGHT } from './air.ts';

export const TERRAIN_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in vec3 normal;
in vec4 ground;
in float sea;
out vec3 vPosition;
out vec3 vNormal;
out vec4 vGround;
out float vSea;
void main() {
  vPosition = position;
  vNormal = normal;
  vGround = ground;
  vSea = sea;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** Colors of open ground and rock. Objects banked with soil use the same function. */
export const GROUND = /* glsl */ `
uniform vec3 uPlain;
uniform vec3 uPatch;
uniform vec3 uFrostColor;
uniform float uFrost;
uniform sampler2D uStrata;
uniform float uStrataHeight;
uniform vec3 uTurn[3]; // the planet's own axes, so that patterns stay with the planet

vec3 onPlanet(vec3 p) {
  vec3 q = p - uCenter;
  return uTurn[0] * q.x + uTurn[1] * q.y + uTurn[2] * q.z;
}

/** Color of the ground. \`walls\` is 1 on bare rock and 0 on open ground. */
vec3 groundColor(vec3 p, vec3 planet, float altitude, float level, float walls, float soft) {
  vec3 color = mix(uPlain, uPatch, smoothstep(0.35, 0.85, soft) * 0.75);
  float warp = texture(uNoise, planet / 2300.0).g - 0.5;
  float band = (altitude + warp * 26.0) / uStrataHeight;
  vec3 rock = texture(uStrata, vec2(band, 0.5)).rgb;
  color = mix(color, rock, walls);
  float hold = smoothstep(0.52, 0.8, level + (warp * 0.2));
  return mix(color, uFrostColor, uFrost * hold * mix(1.0, 0.86, soft));
}
`;

export const TERRAIN_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${AIR}
${LIGHT}
${GROUND}
uniform vec3 cameraPosition;
uniform vec3 uSeaColor;
uniform float uSeaKind; // 0 none, 1 liquid, 2 ice
in vec3 vPosition;
in vec3 vNormal;
in vec4 vGround;
in float vSea;
layout(location = 0) out vec4 outColor;

void main() {
  vec3 fromCenter = vPosition - uCenter;
  float r = length(fromCenter);
  vec3 up = fromCenter / r;
  float altitude = r - uRadius;
  vec3 planet = onPlanet(vPosition);
  vec3 n = normalize(vNormal);
  vec3 toEye = cameraPosition - vPosition;
  float away = length(toEye);
  vec3 eye = toEye / away;
  float open = vGround.a * standingShade(vPosition);
  float level = dot(n, up);

  // Fine relief near the eye, so that the ground has a scale. It fades before it can shimmer.
  float close = 1.0 - smoothstep(25.0, 170.0, away);
  if (close > 0.0 && uCloudWorld < 0.5) {
    vec3 q = planet / 9.0;
    float a = texture(uNoise, q).g;
    float b = texture(uNoise, q * 5.3).g;
    vec3 along = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
    vec3 across = cross(up, along);
    float e = 0.12;
    float ax = texture(uNoise, (planet + (uTurn[0] * along.x + uTurn[1] * along.y + uTurn[2] * along.z) * e * 3.0) / 9.0).g;
    float az = texture(uNoise, (planet + (uTurn[0] * across.x + uTurn[1] * across.y + uTurn[2] * across.z) * e * 3.0) / 9.0).g;
    vec3 tilt = along * (a - ax) + across * (a - az);
    n = normalize(n + tilt * 0.42 * close);
    open *= 1.0 - 0.12 * close * smoothstep(0.35, 0.65, b);
  }

  vec3 color;
  float walls = 0.0;
  float gloss = 0.0;
  if (uCloudWorld > 0.5) {
    color = mix(uPatch, uPlain, vGround.g);
  } else {
    walls = max(smoothstep(0.9, 0.66, level), vGround.r * smoothstep(0.985, 0.86, level));
    color = groundColor(vPosition, planet, altitude, level, walls, vGround.b);
    color *= 1.0 - 0.1 * vGround.g * (1.0 - uFrost);
  }

  float wet = 0.0;
  if (uSeaKind > 0.5) {
    float edge = max(fwidth(vSea), 0.02);
    wet = smoothstep(edge, -edge, vSea);
    if (uSeaKind < 1.5) {
      // A dark, damp shore.
      color *= mix(1.0, 0.62, smoothstep(9.0, 0.0, vSea) * (1.0 - wet));
      color = mix(color, uSeaColor, wet);
      n = normalize(mix(n, up, wet));
    } else {
      float veins = texture(uNoise, planet / 5200.0).b;
      float vein = smoothstep(0.035, 0.0, abs(veins - 0.5)) * 0.5;
      color = mix(color, uSeaColor * (1.0 - vein * 0.4), wet);
    }
  }

  Light light = lightAt(vPosition, n, open, uPlain);
  vec3 result = color / PI * (light.star + light.sky + light.colony);

  if (uCloudWorld > 0.5) {
    // Cloud lets light in and scatters it on, so shaded sides glow and edges facing the star burn.
    float sine = dot(up, uStarDirection);
    vec3 arriving = uStarLight * starlightAt(altitude, sine);
    float wrap = max(0.0, (dot(n, uStarDirection) + 0.7) / 1.7);
    float thin = pow(1.0 - max(dot(n, eye), 0.0), 3.0);
    float forward = pow(max(dot(-eye, uStarDirection), 0.0), 6.0);
    result += color / PI * arriving * wrap * 0.5;
    result += arriving * color * thin * forward * 0.35;
  } else if (wet > 0.0) {
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(up, eye), 0.0), 5.0);
    vec3 mirrored = reflect(-eye, up);
    float sine = dot(up, uStarDirection);
    vec3 sky = uStarLight * skyAt(altitude, sine) / PI * (1.0 + 1.5 * pow(max(dot(mirrored, uStarDirection), 0.0), 4.0)) + uNight;
    float shine = pow(max(dot(normalize(eye + uStarDirection), up), 0.0), uSeaKind < 1.5 ? 220.0 : 60.0);
    vec3 glint = uStarLight * starlightAt(altitude, sine) * shine * (uSeaKind < 1.5 ? 9.0 : 0.6);
    result += wet * (uSeaKind < 1.5 ? 1.0 : 0.35) * fresnel * (sky + glint);
  }
  outColor = vec4(result, 1.0);
}
`;

/** Depth only, for shadow maps. */
export const TERRAIN_DEPTH_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
export const DEPTH_FRAGMENT = /* glsl */ `
precision highp float;
layout(location = 0) out vec4 outColor;
void main() { outColor = vec4(1.0); }
`;
