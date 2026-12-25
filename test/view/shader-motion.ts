/** The arithmetic of `src/view/shaders/motion.ts`, for tests without a graphics card. */

import { MOTION_WIDTH, POSE } from '../../src/view/objects/motions.ts';

export type Triple = [number, number, number];
type Four = [number, number, number, number];

const mix = <T extends number[]>(a: T, b: T, share: number): T =>
  a.map((value, i) => value + (b[i]! - value) * share) as T;
const cross = (a: number[], b: number[]): Triple => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];
const normalized = (v: Four): Four => v.map((value) => value / Math.hypot(...v)) as Four;

/**
 * Where a corner goes. `texture` holds the motions, `joint` is the attribute of the corner, and
 * `pose` holds the numbers of the copy.
 */
export function movedCorner(
  texture: Float32Array,
  joint: ArrayLike<number>,
  pose: ArrayLike<number>,
  corner: Triple,
): { at: Triple; reads: number } {
  if (pose.length !== POSE) throw new Error('This is not a pose.');
  let reads = 0;
  const motionAt = (address: number): Four => {
    reads += 1;
    const i = Math.floor(address + 0.5);
    const at = (Math.floor(i / MOTION_WIDTH) * MOTION_WIDTH + (i % MOTION_WIDTH)) * 4;
    return Array.from(texture.subarray(at, at + 4)) as Four;
  };
  const momentAt = (address: number, share: number): [Four, Four] => {
    let [turn, place] = [motionAt(address), motionAt(address + 1)];
    if (share > 0) {
      turn = mix(turn, motionAt(address + pose[1]!), share);
      place = mix(place, motionAt(address + pose[1]! + 1), share);
    }
    return [normalized(turn), place];
  };
  const carried = (number: number): Triple => {
    if (number < 0.5) return corner;
    const index = number - 1;
    let [turn, place] = momentAt(pose[0]! + 2 * index, pose[2]!);
    if (pose[3]! > 0) {
      let [otherTurn, otherPlace] = momentAt(pose[4]! + 2 * index, pose[5]!);
      if (turn.reduce((sum, value, i) => sum + value * otherTurn[i]!, 0) < 0)
        otherTurn = otherTurn.map((value) => -value) as Four;
      turn = normalized(mix(turn, otherTurn, pose[3]!));
      place = mix(place, otherPlace, pose[3]!);
    }
    const rest = motionAt(pose[6]! + index);
    const p = corner.map((value, i) => value - rest[i]!) as Triple;
    const inner = cross(turn, p).map((value, i) => value + turn[3] * p[i]!);
    const spun = cross(turn, inner).map((value, i) => p[i]! + 2 * value);
    return spun.map((value, i) => value * place[3] + place[i]!) as Triple;
  };
  if (pose[0]! < 0.5) return { at: corner, reads };
  const first = carried(joint[0]!);
  if (joint[2]! > 254.5) return { at: first, reads };
  const second = carried(joint[1]!);
  return { at: mix(second, first, joint[2]! / 255), reads };
}
