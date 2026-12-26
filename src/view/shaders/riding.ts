/** Lets what stands on a raft ride with it. See `src/view/riding.ts`. */

import { GAP, PITCH, RAFT_HALF } from '../honeycomb.ts';
import { RIDE_CELLS, RIDE_RINGS, RIDE_SIDE } from '../riding.ts';
import { SWELL_WAVES } from '../sea.ts';

/** Things that stand no farther than this from the middle of a raft ride with it, in meters. */
const ABOARD = RAFT_HALF + 0.05;
/** Up to here lie boats that are tied to it, in meters. */
const MOORED = RAFT_HALF + 1.5;
/**
 * Boats lie beside the gates, at least this far along a side from its middle, in meters. What begins
 * in front of a gate, such as the gangway to the watch, is no boat.
 */
const BESIDE_GATE = 2.5;
/** Heights between which the lines of a boat go over from the water to the raft, in meters. */
const LINES = { low: 0.9, high: 2.25 };

/** The honeycomb: which cell a place lies in, and which of its sides is near. */
export const CELLS = /* glsl */ `
uniform vec3 uAfloat; // sine and cosine of the direction of the first neighbor, 1 at sea
/** The cell around a place: its two steps, and its middle in meters. */
vec4 cellAt(vec2 at) {
  vec2 place = vec2(at.x * uAfloat.y - at.y * uAfloat.x, dot(at, uAfloat.xy)) / ${PITCH.toFixed(1)};
  float r = place.x / 0.8660254;
  vec3 steps = vec3(place.y - 0.5 * r, r, 0.0);
  steps.z = -steps.x - steps.y;
  vec3 whole = floor(steps + 0.5);
  vec3 off = abs(whole - steps);
  if (off.x > off.y && off.x > off.z) whole.x = -whole.y - whole.z;
  else if (off.y > off.z) whole.y = -whole.x - whole.z;
  vec2 middle = vec2(whole.y * 0.8660254, whole.x + 0.5 * whole.y) * ${PITCH.toFixed(1)};
  return vec4(whole.xy, middle.x * uAfloat.y + middle.y * uAfloat.x, middle.y * uAfloat.y - middle.x * uAfloat.x);
}
/**
 * The side of its cell that a place lies nearest to: the way there, and the steps to the cell beyond.
 */
vec4 sideOf(vec2 way) {
  vec2 ahead = uAfloat.xy;
  vec2 right = vec2(uAfloat.y, -uAfloat.x) * 0.8660254;
  vec4 best = vec4(ahead, 1.0, 0.0);
  vec4 second = vec4(right + 0.5 * ahead, 0.0, 1.0);
  vec4 third = vec4(right - 0.5 * ahead, -1.0, 1.0);
  if (abs(dot(way, second.xy)) > abs(dot(way, best.xy))) best = second;
  if (abs(dot(way, third.xy)) > abs(dot(way, best.xy))) best = third;
  return dot(way, best.xy) < 0.0 ? -best : best;
}
`;

/**
 * `ridden` takes a place at rest to where it is now. `origin` is where the whole thing stands: on a
 * deck, all of it moves as one. Over the water between two rafts, each corner goes over from the
 * plane of one to that of the other. On land, `uAfloat` is 0 and nothing happens.
 */
export const RIDING = /* glsl */ `
${CELLS}
uniform vec4 uRide[${RIDE_CELLS}]; // for each cell: lift in meters, rise per meter along x and z, 1 where a raft is and up to 1 more for the waves that reach it, below 0 for a thing that holds back none
vec4 planeAt(vec2 steps) {
  vec2 inside = clamp(steps, ${(-RIDE_RINGS).toFixed(1)}, ${RIDE_RINGS.toFixed(1)}) + ${RIDE_RINGS.toFixed(1)};
  return uRide[int(inside.x * ${RIDE_SIDE.toFixed(1)} + inside.y + 0.5)];
}
/** How much of the waves of the open sea arrives at the raft that carries a place, from 0 to 1. */
float exposureAt(vec2 at) { return max(abs(planeAt(cellAt(at).xy).w) - 1.0, 0.0); }
vec3 onPlane(vec4 plane, vec2 middle, vec3 p) {
  return p + vec3(-plane.y * p.y, plane.x + dot(plane.yz, p.xz - middle), -plane.z * p.y);
}
uniform vec4 uWave[${SWELL_WAVES}]; // as in \`SWELL\`
#ifndef LAID
uniform highp sampler2D uLay; // as in \`LAY\`
uniform float uLayHalf;
#endif
/**
 * Something small on the long waves: it lies on the water where it is, as \`seaLift\` draws that. \`uLay\`
 * says how much of the waves the town lets through.
 */
vec3 onWater(vec2 origin, vec3 p) {
  float free = uLayHalf > 0.0 ? textureLod(uLay, origin / uLayHalf * 0.5 + 0.5, 0.0).a : 0.0;
  vec4 plane = vec4(0.0);
  for (int i = 0; i < ${SWELL_WAVES}; i++) {
    vec4 one = uWave[i];
    float angle = dot(one.xy, origin) + one.w;
    float steep = one.z * length(one.xy);
    plane.x += free * one.z * (cos(angle) + 0.5 * steep * cos(2.0 * angle));
    plane.yz -= free * one.z * one.xy * (sin(angle) + steep * sin(2.0 * angle));
  }
  return onPlane(plane, origin, p);
}
vec3 ridden(vec2 origin, vec3 p) {
  if (uAfloat.z < 0.5) return p;
  vec4 cell = cellAt(origin);
  vec3 moved = onPlane(planeAt(cell.xy), cell.zw, p);
  vec4 side = sideOf(origin - cell.zw);
  if (dot(origin - cell.zw, side.xy) < ${ABOARD.toFixed(2)}) return moved;
  // The lines of a boat stretch between the water and the raft.
  if (dot(origin - cell.zw, side.xy) < ${MOORED.toFixed(2)}
    && abs(dot(origin - cell.zw, vec2(-side.y, side.x))) > ${BESIDE_GATE.toFixed(1)})
    return mix(onWater(origin, p), moved, smoothstep(${LINES.low.toFixed(2)}, ${LINES.high.toFixed(2)}, p.y));
  float share = clamp((dot(p.xz - cell.zw, side.xy) - ${RAFT_HALF.toFixed(1)}) / ${GAP.toFixed(1)}, 0.0, 1.0);
  return mix(moved, onPlane(planeAt(cell.xy + side.zw), cell.zw + side.xy * ${PITCH.toFixed(1)}, p), share);
}
/** Where the eye would stand if the thing at \`origin\` were at rest. */
vec3 seenFrom(vec2 origin, vec3 eye) {
  if (uAfloat.z < 0.5) return eye;
  vec4 cell = cellAt(origin);
  vec4 plane = planeAt(cell.xy);
  vec2 middle = cell.zw;
  vec4 side = sideOf(origin - middle);
  if (dot(origin - middle, side.xy) > ${ABOARD.toFixed(2)}) {
    // Seen from halfway between two rafts, the plane is that between theirs.
    vec4 other = planeAt(cell.xy + side.zw);
    vec2 beyond = middle + side.xy * ${PITCH.toFixed(1)};
    plane.x = 0.5 * (plane.x + dot(plane.yz, origin - middle) + other.x + dot(other.yz, origin - beyond));
    plane.yz = 0.5 * (plane.yz + other.yz);
    middle = origin;
  }
  return vec3(eye.x + plane.y * eye.y, eye.y - plane.x - dot(plane.yz, eye.xz - middle), eye.z + plane.z * eye.y);
}
`;
