/** Draws the map that `LIGHT` reads the shade of the clouds from. Goes with `SCREEN_VERTEX`. */

import { AIR, CLOUDS, SHADE_MAP } from './air.ts';

export const CLOUD_SHADE_FRAGMENT = /* glsl */ `
precision highp float;
${AIR}
${CLOUDS}
${SHADE_MAP}
in vec2 vUv;
layout(location = 0) out vec4 outColor;
void main() {
  vec3 way = fromShade(vUv);
  // Far from the town, a texel is hundreds of meters wide.
  vec2 field = cloudField(way * uRadius, max(length(dFdx(way)), length(dFdy(way))) * uRadius);
  outColor = vec4(field.x, field.x * field.y, veilAt(way), 1.0);
}
`;
