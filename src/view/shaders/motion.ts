/** Moves the joints of an object. See `src/view/objects/motions.ts`. */

import { LIVE_ROWS, LIVE_TEXELS, MOTION_WIDTH } from '../objects/motions.ts';

/**
 * `moved` takes a corner and its normal from rest to where they are now. What stands still reads
 * nothing. A corner on one joint reads five texels, and one on two joints ten. While its copy goes
 * over from one motion to another, that is nine and eighteen, and for a live pose three and six.
 */
export const MOTION = /* glsl */ `
uniform highp sampler2D uMotions;
in vec4 joint; // the joint that moves this corner most, the next one, share of the first in 255ths
in vec4 pose; // moment before now, step to the next, share of the way there, share of the other motion
in vec4 other; // moment before now and share in the other motion, places of the joints at rest
vec4 motionAt(float address) {
  int i = int(address + 0.5);
  return texelFetch(uMotions, ivec2(i % ${MOTION_WIDTH}, i / ${MOTION_WIDTH}), 0);
}
/** Turn, place, and size of a joint between two moments. */
void momentAt(float address, float share, out vec4 turn, out vec4 place) {
  turn = motionAt(address);
  place = motionAt(address + 1.0);
  if (share > 0.0) {
    turn = mix(turn, motionAt(address + pose.y), share);
    place = mix(place, motionAt(address + pose.y + 1.0), share);
  }
  turn = normalize(turn);
}
vec3 spun(vec4 turn, vec3 v) {
  return v + 2.0 * cross(turn.xyz, cross(turn.xyz, v) + turn.w * v);
}
void carry(float number, inout vec3 p, inout vec3 n) {
  if (number < 0.5) return;
  float index = number - 1.0;
  vec4 turn;
  vec4 place;
  momentAt(pose.x + 2.0 * index, pose.z, turn, place);
  if (pose.w > 0.0) {
    vec4 otherTurn;
    vec4 otherPlace;
    momentAt(other.x + 2.0 * index, other.y, otherTurn, otherPlace);
    // Two numbers stand for each turn. The closer one keeps the short way.
    if (dot(turn, otherTurn) < 0.0) otherTurn = -otherTurn;
    turn = normalize(mix(turn, otherTurn, pose.w));
    place = mix(place, otherPlace, pose.w);
  }
  p = spun(turn, p - motionAt(other.z + index).xyz) * place.w + place.xyz;
  n = spun(turn, n);
}
/** Whether this is somebody who walks outside on their own feet. */
bool isAfoot() {
  return pose.x > ${LIVE_TEXELS - 1}.5 && pose.x < ${LIVE_ROWS * MOTION_WIDTH - 1}.5;
}
void moved(inout vec3 p, inout vec3 n) {
  if (pose.x < 0.5) return;
  vec3 q = p;
  vec3 m = n;
  carry(joint.x, p, n);
  if (joint.z < 254.5) {
    carry(joint.y, q, m);
    float share = joint.z / 255.0;
    p = mix(q, p, share);
    n = mix(m, n, share);
    n = dot(n, n) > 1e-8 ? normalize(n) : m;
  }
}
`;
