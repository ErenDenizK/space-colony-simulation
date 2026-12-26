/** Open water: a program of its own, which knows nothing of the ground below it. */

import { AIR, CLOUDS, LIGHT } from './air.ts';
import { ICE } from './ice.ts';
import { STONES, SURF, SWELL, WATER } from './sea.ts';
import { WASH } from './wash.ts';

/** Goes with `TERRAIN_VERTEX`, so the water meets the ground without a seam. */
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
${WATER}
${WASH}
in float vLift;
in vec3 vPosition;
centroid in vec4 vGround;
in float vSea;
layout(location = 0) out vec4 outColor;

void main() {
  vec3 fromCenter = vPosition - uCenter;
  vec3 up = normalize(fromCenter);
  vec3 toEye = cameraPosition - vPosition;
  toEye.y -= vLift;
  float away = length(toEye);
  vec3 eye = toEye / away;
  float open = vGround.a * standingShade(vPosition);
  float foot = away / uPixelsPerRadian / sqrt(max(dot(eye, up), 0.03));
  vec4 coast = coastAt(vPosition.xz, vSea);
  float edge = max(fwidth(coast.x), 0.02);
  vec2 landward = fallOf(vPosition.xz, coast.x);
  Shore shore = shoreAt(vPosition.xz, vLift, coast, landward, edge, away, eye);
  Light above = lightAt(vPosition, up, open, uPlain);
  float under = uAfloat.z > 0.5 ? washed(vPosition.xz, vLift, foot, shore) : 1.0;
  vec3 planet = uTurn[0] * fromCenter.x + uTurn[1] * fromCenter.y + uTurn[2] * fromCenter.z;
  outColor = vec4(waterAt(vPosition, up, eye, away, uPlain * 0.6, planet, above, shore) * under, 1.0);
}
`;
