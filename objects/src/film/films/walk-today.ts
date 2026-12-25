import { type Figure, definition } from '../../objects/person/index';
import type { ArmPose, LegPose, Pose, Triple } from '../../objects/person/rig';
import { SIZE } from '../../objects/person/rig';
import type { Film } from '../main';

const WALK_METERS_PER_SECOND = 1.05;
const STEP_SECONDS = 1.18;
const STANCE_SHARE = 0.62;

/** The one walk that every world had until people walked by their weight. */
function oldWalk(time: number): Pose {
  const ground = SIZE.ankle;
  const reach = WALK_METERS_PER_SECOND * STEP_SECONDS * STANCE_SHARE;
  const legAt = (share: number, sign: number): LegPose => {
    const s = share - Math.floor(share);
    const x = sign * 0.082;
    const pole: Triple = [sign * 0.1, 0, 1];
    if (s < STANCE_SHARE) {
      const t = s / STANCE_SHARE;
      const z = reach * (0.5 - t);
      // Heel first, flat in the middle, and off over the toe.
      const heel = Math.max(0, 1 - t / 0.16);
      const toe = Math.max(0, (t - 0.66) / 0.34) ** 1.5;
      return {
        ankle: [x, ground + heel * 0.018 + toe * 0.085, z + toe * 0.045],
        pole,
        yaw: sign * 0.1,
        pitch: heel * 0.3 - toe * 0.62,
      };
    }
    const t = (s - STANCE_SHARE) / (1 - STANCE_SHARE);
    const ease = t * t * (3 - 2 * t);
    const lift = Math.sin(Math.PI * t);
    return {
      ankle: [
        x - sign * 0.012 * lift,
        ground + (1 - t) ** 2 * 0.085 + t * t * 0.018 + lift * 0.075,
        -reach / 2 + 0.045 * (1 - ease) + reach * ease,
      ],
      pole,
      yaw: sign * 0.1,
      pitch: -0.62 * (1 - t) ** 1.6 + 0.3 * t ** 2,
    };
  };
  const armAt = (swing: number, sign: number): ArmPose => {
    const forward = Math.max(0, swing);
    return {
      wrist: [sign * (0.288 - 0.04 * forward), 0.86 + 0.05 * forward, 0.07 + swing * 0.21],
      pole: [sign * 0.35, 0, -1],
      fingers: [-sign * 0.1, -1, 0.3 + swing * 0.45],
      back: [sign, 0, 0.25],
    };
  };
  const at = (time: number): Pose => {
    const share = time / STEP_SECONDS;
    const turn = Math.cos(share * Math.PI * 2);
    const bob = Math.cos(share * Math.PI * 4);
    const over = Math.sin((share + 0.02) * Math.PI * 2);
    return {
      pelvis: [over * 0.022, 0.884 - bob * 0.014, 0],
      pelvisTurn: [0.03, turn * -0.1, over * -0.035],
      chestTurn: [0.085, turn * 0.09, over * 0.02],
      headTurn: [0.03, turn * 0.02, 0],
      breath: 0,
      legs: { L: legAt(share, 1), R: legAt(share + 0.5, -1) },
      arms: { L: armAt(-turn, 1), R: armAt(turn, -1) },
    };
  };
  return at(time);
}

/** The walk that every world had: the yardstick for a better one. */
export const film: Film = {
  seconds: 5,
  build: async (studio) => {
    const person = (await studio.place(definition, { pose: 1 }, { seed: 3 })) as Figure;
    person.root.rotation.y = Math.PI / 2;
    studio.look([0, 1.25, 7], [0, 0.95, 0], 32, 4);
    return (time) => {
      person.root.position.x = (time - 2.5) * WALK_METERS_PER_SECOND;
      person.show(oldWalk(time));
    };
  },
};
