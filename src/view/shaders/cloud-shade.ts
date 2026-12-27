/** Draws the map that `LIGHT` reads the shade of the clouds from. Goes with `SCREEN_VERTEX`. */

import { AIR, CLOUDS, SHADE_MAP } from './air.ts';

export const CLOUD_SHADE_FRAGMENT = /* glsl */ `
precision highp float;
${AIR}
${CLOUDS}
${SHADE_MAP}
in vec2 vUv;
layout(location = 0) out vec4 outColor;
/**
 * The star is a disk, so the edge of a shade is some tens of meters wide on the ground. As sharp as
 * the clouds themselves, it would cross a texel and light up a whole street within two pictures.
 */
const float SOFT = 45.0;
const int TAPS = 6;
void main() {
  vec3 way = fromShade(vUv);
  vec3 east = normalize(cross(way, vec3(0.0, 0.0, 1.0)));
  vec3 south = cross(east, way);
  vec2 field = vec2(0.0);
  for (int i = 0; i < TAPS; i++) {
    float far = sqrt((float(i) + 0.5) / float(TAPS)) * SOFT;
    float turn = float(i) * 2.39996;
    field += cloudField(way * uRadius + (east * cos(turn) + south * sin(turn)) * far) / float(TAPS);
  }
  outColor = vec4(field.x, field.x * field.y, veilAt(way), 1.0);
}
`;
