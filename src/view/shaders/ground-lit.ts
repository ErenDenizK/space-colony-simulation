/** Draws the map that `GROUND_LIT` reads: how much of the ground of a town the star reaches. Goes with `SCREEN_VERTEX`. */

import { AIR, LIGHT } from './air.ts';

export const GROUND_LIT_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
#define GROUND_LIT
${AIR}
${LIGHT}
in vec2 vUv;
layout(location = 0) out vec4 outColor;
void main() {
  float sum = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 at = (vUv * 2.0 - 1.0) * uGroundLitArea.x + (vec2(i & 1, i >> 1) - 0.5) * 0.5 * uGroundLitArea.y;
    // Above the snow and sand that lie there.
    float ground = max(layAt(at, 0.0), uDecks.x - uDecks.y * dot(at, at)) + 0.2;
    // The finest map moves with the eye, and the answer must not.
    sum += starReaches(vec3(at.x, ground, at.y), uShadowTexel[1] * 0.99);
  }
  outColor = vec4(sum / 4.0);
}
`;
