/**
 * Water that a wave throws up at the side of a raft. Each burst belongs to a crest that the sea
 * shows: it begins when the crest arrives, and its height comes from that of the crest. So a quiet
 * swell only wets the side, and the larger waves of a group come over the rail one after another.
 */

import { SWELL_WAVES } from '../sea.ts';
import { AIR, LIGHT } from './air.ts';

export const RIM_SPRAY_VERTEX = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${AIR}
${LIGHT}
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform vec3 uPlain;
uniform vec2 uSeaWind;
uniform vec4 uSpray; // strength, speed of the wind in meters per second, gravity, distance from the planet's center to the still sea
uniform vec4 uWave[${SWELL_WAVES}]; // wave vector along x and z, amplitude in meters, angle at the origin
in vec2 corner;
in vec4 place; // x and z of a place at the side of a raft, and the way out from there
in vec4 chance; // share of the waves that arrives, and three numbers by lot
out vec2 vCorner;
out vec2 vPuff; // how thick it is, and which part of the noise shapes it
out vec3 vLight;
const float STEP = 0.55; // seconds between two looks at the water

/** How high the long waves stood at a place some seconds ago. */
float stoodAt(vec2 at, float ago) {
  float sum = 0.0;
  for (int i = 0; i < ${SWELL_WAVES}; i++) {
    vec4 wave = uWave[i];
    sum += wave.z * cos(dot(wave.xy, at) + wave.w + ago * sqrt(uSpray.z * length(wave.xy)));
  }
  return sum;
}

/** The last crest that arrived there: seconds since then, and its height. */
vec2 lastCrest(vec2 at) {
  float later = stoodAt(at, -STEP);
  float here = stoodAt(at, 0.0);
  for (int i = 0; i < 8; i++) {
    float before = stoodAt(at, float(i + 1) * STEP);
    if (here >= later && here > before) {
      float shift = 0.5 * (later - before) / min(later - 2.0 * here + before, -1e-5);
      return vec2((float(i) + shift) * STEP, here - 0.25 * (later - before) * shift);
    }
    later = here;
    here = before;
  }
  return vec2(1e3, 0.0);
}

void main() {
  vCorner = corner;
  vPuff = vec2(0.0, chance.w);
  vLight = vec3(0.0);
  gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
  vec2 at = place.xy;
  vec2 crest = lastCrest(at);
  // A wall throws a wave back, and the water before it rises almost twice as high.
  float tall = 1.7 * crest.y * chance.x;
  float thrown = smoothstep(0.95, 2.5, tall);
  // The first drops fly as soon as it arrives, and more follow while the water runs up the side.
  float age = crest.x - 0.9 * chance.y;
  if (thrown <= 0.01 || age <= 0.0) return;
  float weight = uSpray.z;
  // Most of the water only climbs over the edge. A little of it flies high.
  float top = tall * (0.6 + 1.6 * chance.z * chance.z * chance.z);
  float up = sqrt(2.0 * weight * top);
  float lasts = 1.75 * up / weight + 0.35;
  float share = age / lasts;
  if (share >= 1.0) return;
  // Fine drops are soon as fast as the wind, which carries them over the deck.
  float slow = 1.0 - exp(-1.1 * age);
  at += place.zw * (0.9 + 0.8 * chance.w) * slow;
  at += uSeaWind * 0.34 * uSpray.y * (age - slow / 1.1);
  float rise = up * age - 0.5 * weight * age * age * 0.86;
  float still = sqrt(max(uSpray.w * uSpray.w - dot(at, at), 0.0)) + uCenter.y;
  vec3 middle = vec3(at.x, still + 0.25 * tall + rise, at.y);
  vec3 eye = normalize(cameraPosition - middle);
  float away = length(cameraPosition - middle);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), eye));
  float size = mix(0.3, 0.75, chance.w) * (0.6 + 0.25 * tall) + age * (0.45 + 0.05 * uSpray.y);
  // While it rises, a puff is long. Then the wind makes it round.
  float drawn = 1.0 + 0.7 * exp(-2.2 * age);
  vec3 p = middle + right * corner.x * size / drawn + vec3(0.0, 1.0, 0.0) * corner.y * size * drawn;
  vPuff.x = 1.25 * thrown * smoothstep(0.0, 0.08, share) * (1.0 - share) * (1.0 - share) * smoothstep(1.5, 5.0, away);
  Light light = lightAt(middle, vec3(0.0, 1.0, 0.0), 1.0, uPlain);
  // Drops send most light onward, so spray glows in front of the star.
  float onward = max(dot(-eye, uStarDirection), 0.0);
  light.star *= 0.75 + 2.0 * onward * onward * onward * onward;
  vLight = reflected(vec3(0.8, 0.82, 0.84), light);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
