/** Water in the air above breaking waves: spray that the wind takes from their crests. */

import { AIR, LIGHT } from './air.ts';
import { STONES, SURF } from './sea.ts';

export const SPRAY_VERTEX = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${AIR}
${LIGHT}
${SURF}
${STONES}
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform vec3 uPlain;
uniform float uPixelsPerRadian;
uniform vec2 uSeaWind;
uniform vec4 uSpray; // strength, speed of the wind in meters per second, gravity, distance from the planet's center to the still sea
in vec2 corner;
in vec4 place; // x, z, height above the still sea, when waves arrive; or the number of a stone
in vec4 chance; // share of the waves that arrives, or -1 at a stone, and three numbers by lot
out vec2 vCorner;
out vec2 vPuff; // how thick it is, and which part of the noise shapes it
out vec3 vLight;
void main() {
  vCorner = corner;
  vPuff = vec2(0.0, chance.w);
  vLight = vec3(0.0);
  gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
  vec4 from = place;
  float reach = chance.x;
  bool atStone = reach < 0.0;
  vec4 stone = vec4(0.0);
  if (atStone) {
    if (int(place.x) >= uStones) return;
    stone = uStone[int(place.x)];
    vec4 coast = coastAt(stone.xy, -1.0);
    from = vec4(stone.xy, coast.x, coast.y);
    reach = coast.z;
  }
  float depth = max(-from.z, 0.0);
  float pushed = pushedUp(depth, reach);
  Roll roll = rollAt(from.xy, depth + pushed, from.w, reach, 0.0);
  float age = (roll.past - roll.front) * uPlane.z + 0.25 * chance.y;
  float lasts;
  float thrown;
  float rise;
  float size;
  vec2 at = from.xy;
  if (atStone) {
    // Water that hits a stone goes up, as high as its speed carries it, and falls back.
    float weight = uPlane.w * uPlane.w;
    float up = sqrt(2.0 * weight * roll.tall * mix(0.4, 2.2, chance.z));
    lasts = 1.7 * up / weight + 0.15;
    thrown = 0.85 * stone.w * smoothstep(0.12, 0.8, roll.tall) * step(0.1, depth + pushed);
    rise = 0.25 * stone.z + up * age - 0.5 * weight * age * age;
    size = 0.1 + 0.22 * stone.z + 0.5 * age * (0.4 + chance.w);
    float turn = 6.28 * chance.w;
    at += vec2(cos(turn), sin(turn)) * stone.z * (0.55 + 1.1 * age) - normalize(uPlane.xy + 1e-6) * 0.5 * stone.z;
    at += uSeaWind * 0.2 * uSpray.y * age * age;
  } else {
    // It flies up where a wave has just begun to break, and tall waves throw more of it.
    // A strong wind holds it up for longer and carries it far inland.
    lasts = mix(0.9, 2.4, chance.z) * (0.6 + 0.2 * roll.tall) * (1.0 + 0.07 * uSpray.y);
    thrown = uSpray.x * smoothstep(0.4, 2.0, roll.tall) * roll.broken;
    rise = roll.tall * (0.55 + 0.75 * chance.y) + (2.2 * age - 0.5 * uSpray.z * age * age * 0.25) * chance.z;
    size = roll.tall * mix(0.7, 1.3, chance.w) + age * (0.6 + 0.14 * uSpray.y);
    at += uSeaWind * (0.42 * uSpray.y * age);
  }
  float share = age / lasts;
  if (share <= 0.0 || share >= 1.0 || thrown <= 0.004) return;
  float still = sqrt(max(uSpray.w * uSpray.w - dot(at, at), 0.0)) + uCenter.y;
  vec3 middle = vec3(at.x, still + pushed + max(rise, 0.2), at.y);
  vec3 eye = normalize(cameraPosition - middle);
  float away = length(cameraPosition - middle);
  // Straight from above, any side will do.
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), eye) + vec3(1e-4, 0.0, 0.0));
  vec3 upward = cross(eye, right);
  // The wind draws it out.
  float along = abs(dot(right.xz, uSeaWind));
  vec3 p = middle + right * corner.x * size * (1.0 + along) + upward * corner.y * size * 0.8;
  vPuff.x = thrown * smoothstep(0.0, 0.12, share) * (1.0 - share) * (1.0 - share) * smoothstep(1.5, 6.0, away);
  // Drops smaller than a pixel would only flicker.
  vPuff.x *= smoothstep(1.0, 3.0, size * uPixelsPerRadian / away);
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
