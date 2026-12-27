/** What the arms of somebody do who has something in their hands, whatever their legs do. */

import type { ArmPose, Triple } from '../../objects/src/body/skeleton.ts';
import type { Pose } from '../../objects/src/objects/person/rig.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Hands } from './works.ts';

/** How far somebody has taken hold of something. */
export interface Hold {
  hands: Hands | null;
  /** From 0 to 1. */
  share: number;
  /** When that was, in seconds. */
  at: number;
}

/** Seconds in which hands take hold of something, or let go. */
const TAKES = 0.7;

const arm = (wrist: Triple, pole: Triple, fingers: Triple, back: Triple): ArmPose => ({
  ...{ wrist, pole, fingers, back },
});

/**
 * Both arms in the space of a figure that looks along z, with its left side at +x. What somebody
 * carries is at their left side, see `Works.inHand`, and the bar of a cart is behind them.
 */
function armsOf(hands: Hands, seconds: number): Pose['arms'] {
  if (hands === 'cart') {
    const one = (side: number): ArmPose =>
      arm([side * 0.24, 0.92, -0.31], [side * 0.5, 0, -0.9], [0, -0.35, -0.95], [side, 0, 0]);
    return { L: one(1), R: one(-1) };
  }
  if (hands === 'piece')
    return {
      L: arm([0.4, 0.98, 0.06], [0.75, -0.2, -0.6], [0.1, -0.75, 0.65], [1, 0.1, 0]),
      R: arm([0.27, 1.16, 0.27], [-0.8, -0.6, 0.1], [0.85, 0.1, 0.5], [0, 0.3, 0.95]),
    };
  // They pull something tight, one hand after the other.
  const pull = (side: number): ArmPose => {
    const beat = 0.5 + 0.5 * Math.sin(seconds * 2.1 + (side > 0 ? 0 : 2.4));
    return arm(
      [side * (0.17 + 0.04 * beat), 1.16 + 0.2 * beat, 0.4 - 0.07 * beat],
      [side * 0.8, -0.6, -0.1],
      [-side * 0.15, 0.55, 0.8],
      [side * 0.4, 0.75, -0.5],
    );
  };
  return { L: pull(1), R: pull(-1) };
}

const mixed = (a: Triple, b: Triple, t: number): Triple => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** Brings the hands of somebody nearer to what they hold now, and returns their pose with that. */
export function withHands(hold: Hold, wanted: Hands | null, pose: Pose, seconds: number): Pose {
  const passed = Math.max(0, seconds - hold.at) / TAKES;
  hold.at = seconds;
  const isSame = wanted === hold.hands || hold.share === 0;
  if (isSame && wanted) hold.hands = wanted;
  hold.share = clamp(hold.share + (isSame && wanted ? passed : -passed), 0, 1);
  if (!hold.hands || hold.share === 0) return pose;
  const arms = armsOf(hold.hands, seconds);
  const share = smoothstep(0, 1, hold.share);
  const held = (side: 'L' | 'R'): ArmPose => {
    const [a, b] = [pose.arms[side], arms[side]];
    return {
      wrist: mixed(a.wrist, b.wrist, share),
      pole: mixed(a.pole, b.pole, share),
      fingers: mixed(a.fingers, b.fingers, share),
      back: mixed(a.back, b.back, share),
    };
  };
  return { ...pose, arms: { L: held('L'), R: held('R') } };
}
