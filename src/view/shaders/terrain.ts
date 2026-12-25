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
uniform float uFrost; // at the settlement
uniform sampler2D uClimate; // snow and sea ice along the planet's axis
uniform sampler2D uStrata;
uniform float uStrataHeight;

vec3 onPlanet(vec3 p) {
  vec3 q = p - uCenter;
  return uTurn[0] * q.x + uTurn[1] * q.y + uTurn[2] * q.z;
}

/** Snow and sea ice at a place. Weather and hills make their borders ragged. */
vec2 climateAt(vec3 planet) {
  float along = normalize(planet).y;
  float ragged = (texture(uNoise, planet / 21000.0).r - 0.5) * 0.16 + (texture(uNoise, planet / 5200.0).g - 0.5) * 0.05;
  return texture(uClimate, vec2((along + ragged) * 0.5 + 0.5, 0.5)).rg;
}

/** Color of the ground. \`walls\` is 1 on bare rock and 0 on open ground. */
vec3 groundColor(vec3 p, vec3 planet, float altitude, float level, float walls, float soft) {
  vec3 color = mix(uPlain, uPatch, smoothstep(0.35, 0.85, soft) * 0.75);
  float warp = texture(uNoise, planet / 2300.0).g - 0.5;
  float band = (altitude + warp * 26.0) / uStrataHeight;
  vec3 rock = texture(uStrata, vec2(band, 0.5)).rgb;
  color = mix(color, rock, walls);
  float hold = smoothstep(0.52, 0.8, level + (warp * 0.2));
  return mix(color, uFrostColor, climateAt(planet).r * hold * mix(1.0, 0.86, soft));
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
uniform vec3 uIceColor;
uniform float uSea; // 1 with a sea
uniform sampler2D uWorn;
uniform vec2 uWornArea; // half width in meters, strength
uniform float uRipples;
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

  // Feet and wheels press the ground flat and uncover what lies under dust or snow.
  float worn = 0.0;
  if (uWornArea.y > 0.0 && max(abs(vPosition.x), abs(vPosition.z)) < uWornArea.x) {
    worn = texture(uWorn, vPosition.xz / uWornArea.x * 0.5 + 0.5).r * uWornArea.y;
  }

  // Fine relief near the eye, so that the ground has a scale. It fades before it can shimmer.
  float close = (1.0 - smoothstep(20.0, 150.0, away)) * (1.0 - 0.75 * worn);
  if (close > 0.0 && uCloudWorld < 0.5) {
    // Wind lays loose ground into long ripples that bend, fork, and die out in patches.
    vec2 at = vPosition.xz;
    vec4 wide = texture(uNoise, planet / 310.0);
    vec4 bend = texture(uNoise, planet / 95.0);
    vec2 wind = vec2(0.36, 0.933);
    float phase = dot(at, wind) * 2.0 + (wide.r - 0.5) * 34.0 + (bend.a - 0.5) * 7.0;
    float patches = smoothstep(0.3, 0.75, wide.g) * uRipples;
    float fine = 1.0 - smoothstep(0.7, 2.2, fwidth(phase));
    float crest = sin(phase);
    vec3 slope = vec3(wind.x, 0.0, wind.y) * cos(phase + 0.35 * crest);
    n = normalize(n - slope * 0.13 * patches * fine * close + vec3(bend.r - 0.5, 0.0, bend.g - 0.5) * 0.12 * close);
    open *= 1.0 - 0.07 * close * fine * patches * (0.5 - 0.5 * crest);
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
    // Trodden snow turns gray, and trodden dust shows the darker soil below.
    vec3 trodden = mix(uPlain * 0.66, mix(uFrostColor, uPlain, 0.3) * 0.62, uFrost);
    color = mix(color, trodden, worn * 0.62);
  }

  float wet = 0.0;
  float ice = 0.0;
  if (uSea > 0.5) {
    // The border of the ice breaks up into floes.
    float floes = texture(uNoise, planet / 7400.0).b * 0.6 + texture(uNoise, planet / 1900.0).b * 0.4;
    ice = smoothstep(0.42, 0.58, climateAt(planet).g * 1.3 - 0.15 + (floes - 0.5) * 0.5);
    float edge = max(fwidth(vSea), 0.02);
    wet = smoothstep(edge, -edge, vSea);
    // A dark, damp shore.
    color *= mix(1.0, 0.62, smoothstep(9.0, 0.0, vSea) * (1.0 - wet) * (1.0 - ice));
    float veins = texture(uNoise, planet / 5200.0).b;
    float vein = smoothstep(0.035, 0.0, abs(veins - 0.5)) * 0.5;
    // Shallow water shows a little of its bed.
    vec3 water = mix(uSeaColor, mix(uSeaColor, uPlain, 0.35), smoothstep(-26.0, 0.0, vSea));
    color = mix(color, mix(water, uIceColor * (1.0 - vein * 0.4), ice), wet);
    n = normalize(mix(n, up, wet * (1.0 - ice)));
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
    float shine = pow(max(dot(normalize(eye + uStarDirection), up), 0.0), mix(220.0, 60.0, ice));
    vec3 glint = uStarLight * starlightAt(altitude, sine) * shine * mix(9.0, 0.6, ice);
    result += wet * mix(1.0, 0.35, ice) * fresnel * (sky + glint);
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
