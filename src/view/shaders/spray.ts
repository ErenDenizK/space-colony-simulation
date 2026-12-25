/** Water in the air above breaking waves: spray that the wind takes from their crests. */

import { AIR, LIGHT } from './air.ts';
import { SURF } from './sea.ts';

export const SPRAY_VERTEX = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${AIR}
${LIGHT}
${SURF}
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform vec3 uPlain;
uniform vec2 uSeaWind;
uniform vec4 uSpray; // strength, speed of the wind in meters per second, gravity, distance from the planet's center to the still sea
in vec2 corner;
in vec4 place; // x, z, height above the still sea, when waves arrive
in vec4 chance; // share of the waves that arrives, and three numbers by lot
out vec2 vCorner;
out vec2 vPuff; // how thick it is, and which part of the noise shapes it
out vec3 vLight;
void main() {
  vCorner = corner;
  vPuff = vec2(0.0, chance.w);
  vLight = vec3(0.0);
  gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
  float depth = max(-place.z, 0.0);
  float pushed = pushedUp(depth, chance.x);
  Roll roll = rollAt(place.xy, depth + pushed, place.w, chance.x, 0.0);
  // It flies up where a wave has just begun to break, and tall waves throw more of it.
  float lasts = mix(0.9, 2.4, chance.z) * (0.6 + 0.2 * roll.tall);
  float age = (roll.past - roll.front) * uPlane.z + 0.25 * chance.y;
  float share = age / lasts;
  float thrown = uSpray.x * smoothstep(0.5, 2.6, roll.tall) * roll.broken;
  if (share <= 0.0 || share >= 1.0 || thrown <= 0.004) return;
  float rise = roll.tall * (0.55 + 0.75 * chance.y) + (2.2 * age - 0.5 * uSpray.z * age * age * 0.25) * chance.z;
  float size = roll.tall * mix(0.7, 1.3, chance.w) + age * (0.6 + 0.14 * uSpray.y);
  vec2 at = place.xy + uSeaWind * (0.42 * uSpray.y * age);
  float still = sqrt(max(uSpray.w * uSpray.w - dot(at, at), 0.0)) + uCenter.y;
  vec3 middle = vec3(at.x, still + pushed + max(rise, 0.2), at.y);
  vec3 eye = normalize(cameraPosition - middle);
  float away = length(cameraPosition - middle);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), eye));
  // The wind draws it out.
  float along = abs(dot(right.xz, uSeaWind));
  vec3 p = middle + right * corner.x * size * (1.0 + along) + vec3(0.0, 1.0, 0.0) * corner.y * size * 0.8;
  vPuff.x = thrown * smoothstep(0.0, 0.12, share) * (1.0 - share) * (1.0 - share) * smoothstep(1.5, 6.0, away);
  Light light = lightAt(middle, vec3(0.0, 1.0, 0.0), 1.0, uPlain);
  // Drops send most light onward, so spray glows in front of the star.
  float onward = max(dot(-eye, uStarDirection), 0.0);
  light.star *= 0.75 + 2.0 * onward * onward * onward * onward;
  vLight = reflected(vec3(0.8, 0.82, 0.84), light);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const SPRAY_FRAGMENT = /* glsl */ `
precision highp float;
uniform highp sampler3D uNoise;
in vec2 vCorner;
in vec2 vPuff;
in vec3 vLight;
layout(location = 0) out vec4 outColor;
void main() {
  float r = length(vCorner);
  if (r >= 1.0 || vPuff.x <= 0.0) discard;
  float wide = texture(uNoise, vec3(vCorner * 0.13 + vPuff.y * 7.0, vPuff.y)).r;
  float fine = texture(uNoise, vec3(vCorner * 0.41 - vPuff.y * 3.0, vPuff.y + 0.5)).a;
  float body = smoothstep(0.35, 0.95, wide * 0.6 + fine * 0.5 + 0.35 * (1.0 - r)) * (1.0 - r * r);
  // Where a puff touches the water, it has no edge.
  body *= smoothstep(-1.0, -0.35, vCorner.y);
  float thick = clamp(vPuff.x * body, 0.0, 0.8);
  outColor = vec4(vLight * thick, thick);
}
`;
