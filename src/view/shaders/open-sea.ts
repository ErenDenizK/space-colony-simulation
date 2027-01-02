/**
 * Open water: programs of its own, which know nothing of the ground below it.
 *
 * The light of the day, the shade of clouds, and gusts change over hundreds of meters. So they are
 * worked out at the corners of the triangles. A pixel is left with what is small: waves, what they
 * mirror, foam, and the shadows of things. With `DEEP`, no wave of any storm feels the ground, and
 * the edge of the sea is left out as well.
 */

import { AIR, CLOUDS, LAY, LIGHT, SKY_SIDE, WEATHER } from './air.ts';
import { ICE } from './ice.ts';
import { GUSTS, STONES, SURF, SWELL, WATER } from './sea.ts';
import { GLINT } from './wet.ts';
import { SETTLED_VERTEX } from './settled.ts';
import { STANDING } from './sea-standing.ts';
import { WASH } from './wash.ts';
import { ifAnswers } from '../wet-switch.ts';

/** Puts each corner exactly where `TERRAIN_VERTEX` puts it, so the water meets the ground without a seam. */
export const OPEN_SEA_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform float uPixelsPerRadian;
in vec3 position;
in vec4 ground;
in float sea;
${AIR}
${SKY_SIDE}
${WEATHER}
${SETTLED_VERTEX}
${LAY}
${SURF}
${ICE}
${SWELL}
${GUSTS}
out vec3 vPosition; // on the still sea
out float vLift;
out float vSea;
// Beyond the edge of a triangle, light would fall below 0.
centroid out vec3 vBeam; // light of the star before a shadow falls on it
centroid out vec3 vSky;
centroid out vec3 vNight;
centroid out vec3 vWater; // share of the waves of the open sea, gusts, openness to the sky
invariant gl_Position;
void main() {
  vPosition = position;
  vSea = sea;
  vec3 at = position;
  vLift = 0.0;
  float away = length(position.xz);
  if (sea < 5.0 && away < 6000.0) {
    vLift = seaLift(position.xz, sea, max(away * uSeaScale.y, uSeaScale.z)) * smoothstep(6000.0, 4000.0, away);
    at.y += vLift;
  }
  at.y -= sunken(position.xz);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);

  vec3 fromCenter = position - uCenter;
  vec3 up = normalize(fromCenter);
  float sine = dot(up, uStarDirection);
  Weather weather = weatherAt(position, sine);
  float dome = domeOver(up, up, sine, weather.overcast);
  vBeam = uStarLight * weather.direct;
  vSky = uStarLight * weather.sky * skySide(0.6 * sine) * dome;
  findKey(position);
  vNight = nightOver(up, up, dome) * evenShare();

  vec3 toEye = cameraPosition - position;
  float far = length(toEye);
  float middle = far / uPixelsPerRadian / sqrt(max(dot(toEye, up) / far, 0.012));
  vec4 coast = coastAt(position.xz, sea);
  vWater = vec3(freeSwell(max(-coast.x, 0.0), coast), gustAt(position.xz, turned(fromCenter), middle), ground.w);
}
`;

export const OPEN_SEA_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${AIR}
${LIGHT}
uniform vec3 cameraPosition;
uniform vec3 uPlain;
uniform vec3 uSeaColor;
${SURF}
${ICE}
${SWELL}
${STONES}
${CLOUDS}
${GLINT}
${WATER}
${WASH}
${ifAnswers(STANDING)}in vec3 vPosition;
in float vLift;
in float vSea;
centroid in vec3 vBeam;
centroid in vec3 vSky;
centroid in vec3 vNight;
centroid in vec3 vWater;
layout(location = 0) out vec4 outColor;

void main() {
  vec3 fromCenter = vPosition - uCenter;
  vec3 up = normalize(fromCenter);
  vec3 toEye = cameraPosition - vPosition;
  toEye.y -= vLift;
  float away = length(toEye);
  vec3 eye = toEye / away;
  float sine = dot(up, uStarDirection);
  float open = vWater.z * standingShade(vPosition);
  Light light;
  light.level = vec3(0.0);
  light.pale = 0.0;
  findKey(vPosition);
  if (key.night <= 0.0) {
    // One pixel below zero would grow into a black spot, because the glow of the lens spreads it.
    light.beam = max(vBeam, 0.0) * starShadow(vPosition, up);
    light.star = light.beam * max(sine, 0.0);
  } else byNight(light, vPosition, up, up, open);
  light.night = max(vNight, 0.0) * mix(open, 1.0, 0.1);
  light.sky = max(vSky, 0.0) * open + light.night;
  light.colony = colonyAt(vPosition, up, 1.0);
#ifdef DEEP
  Shore shore = Shore(vSea, max(-vSea, 0.0), 0.0, 0.0, 0.0, vec2(0.0), 0.0, 0.0, 0.0, vWater.x, 0.0, 0.0);
#else
  vec4 coast = coastAt(vPosition.xz, vSea);
  Shore shore = shoreAt(vPosition.xz, vLift, coast, fallOf(vPosition.xz, coast.x), max(fwidth(coast.x), 0.02), away, eye);
#endif
  float foot = away / uPixelsPerRadian / sqrt(max(dot(eye, up), 0.03));
  float under = uAfloat.z > 0.5 ? washed(vPosition.xz, vLift, foot, shore) : 1.0;${ifAnswers(`
  float gusts = vWater.y;
  under *= aroundStanding(vPosition.xz, vLift, foot, shore, gusts);`)}
  outColor = vec4(waterAt(vPosition, up, eye, away, uPlain * 0.6, ${ifAnswers('gusts', 'vWater.y')}, light, shore) * under, 1.0 + SEA_MARK);
}
`;
