/**
 * What rafts do to the water between and beside them. Belongs into the program of the ground, behind
 * the shaders of the sea.
 */

import { PITCH, RAFT_HALF } from '../honeycomb.ts';
import { DECK_HEIGHT } from '../objects/rafts.ts';
import { RIDE_RINGS, RIDE_SIDE } from '../riding.ts';
import { CELLS } from './riding.ts';

export const WASH = /* glsl */ `
${CELLS}
uniform uvec4 uRafts; // one bit for each cell in which a raft lies
uniform vec3 uSinking; // x and z of a raft that goes down, and how much air rises from it
/** Whether a raft lies in a cell. */
bool isRaft(vec2 steps) {
  if (max(abs(steps.x), abs(steps.y)) > ${(RIDE_RINGS + 0.5).toFixed(1)}) return false;
  int at = int((steps.x + ${RIDE_RINGS.toFixed(1)}) * ${RIDE_SIDE.toFixed(1)} + steps.y + ${(RIDE_RINGS + 0.5).toFixed(1)});
  return ((uRafts[at >> 5] >> (at & 31)) & 1u) == 1u;
}
/** The way out from the edge of a raft, given a place around its middle. It turns slowly at corners. */
vec3 edgeOf(vec2 way) {
  vec2 ahead = sideOf(way).xy;
  float off = dot(way, ahead) - ${RAFT_HALF.toFixed(1)};
  vec2 along = vec2(ahead.y, -ahead.x);
  float past = dot(way, along);
  past = sign(past) * max(abs(past) - ${(RAFT_HALF / Math.sqrt(3)).toFixed(4)}, 0.0);
  if (off < 0.0 || past == 0.0) return vec3(ahead, off);
  float far = length(vec2(off, past));
  return vec3((ahead * off + along * past) / max(far, 1e-4), far);
}
/** Way to the side of the nearest raft, and how far that is in meters. Below 0, a raft lies above. */
vec3 nearestSide(vec2 at) {
  vec4 cell = cellAt(at);
  vec2 way = at - cell.zw;
  vec3 best = vec3(0.0, 1.0, 1e3);
  if (isRaft(cell.xy)) {
    best = edgeOf(way);
    if (best.z < 0.0) return best;
  }
  for (int i = 0; i < 6; i++) {
    vec2 steps = i % 3 == 0 ? vec2(1.0, 0.0) : i % 3 == 1 ? vec2(0.0, 1.0) : vec2(-1.0, 1.0);
    if (i > 2) steps = -steps;
    if (!isRaft(cell.xy + steps)) continue;
    vec2 middle = vec2(steps.y * 0.8660254, steps.x + 0.5 * steps.y) * ${PITCH.toFixed(1)};
    vec2 there = way - vec2(middle.x * uAfloat.y + middle.y * uAfloat.x, middle.y * uAfloat.y - middle.x * uAfloat.x);
    vec3 edge = edgeOf(there);
    if (edge.z < best.z) best = edge;
  }
  return best;
}
/**
 * Foam along the sides of the rafts: a broad, torn band where the waves arrive, which grows with each
 * crest, and only a thin seam of bubbles behind the town. Returns the share of the light that finds
 * its way down between them.
 */
float washed(vec2 at, float lift, float foot, inout Shore shore) {
  float sunk = length(at - uSinking.xy);
  if (uSinking.z > 0.0 && sunk < 44.0) {
    // The air of its floats boils up in patches, which join where the raft has gone.
    float boils = noiseAt(vec3(at.x / 13.0, uCaps.w * 6.0, at.y / 13.0), foot / 13.0).g;
    float air = uSinking.z * smoothstep(36.0, 13.0, sunk + 20.0 * (boils - 0.5));
    shore.foam = max(shore.foam, 0.9 * netOf(at, air * mix(0.45, 1.0, smoothstep(0.35, 0.65, boils)), 1.1, 0.71, foot));
  }
  vec3 side = nearestSide(at);
  float off = side.z + 0.25;
  if (off > 24.0) return 1.0;
  float meets = smoothstep(-0.25, 0.9, -dot(side.xy, uSeaWind));
  float tall = uTrain.y * shore.free;
  float beats = smoothstep(-0.45, 0.6, lift / max(tall, 0.05) + 0.25 * (noiseAt(vec3(at.x / 11.0, uCaps.w * 8.0, at.y / 11.0), foot / 11.0).r - 0.5));
  float wide = 0.45 + 2.6 * tall * meets * (0.4 + 0.9 * beats);
  float power = smoothstep(0.1, 1.5, tall) * meets * (0.35 + 0.65 * beats);
  float share = max(0.42 * exp(-max(off, 0.0) / 0.22), 0.95 * power * exp(-max(off, 0.0) / wide));
  // What the waves have torn off drifts away in patches.
  float drift = noiseAt(vec3(at.x / 17.0, uCaps.w * 2.0, at.y / 17.0), foot / 17.0).g;
  share = max(share, 0.6 * smoothstep(0.3, 1.8, tall) * meets * smoothstep(0.5, 0.75, drift) * exp(-max(off, 0.0) / (3.0 * wide)));
  shore.foam = max(shore.foam, 0.9 * netOf(at, share, 0.8, 0.33, foot) * smoothstep(-0.9, 0.0, off));
  // Under a deck it is dark, and between two of them half of the sky is hidden.
  return mix(0.1, 1.0, smoothstep(-${DECK_HEIGHT.toFixed(1)}, 0.1, off)) * mix(0.62, 1.0, smoothstep(0.0, 4.5, off));
}
`;
