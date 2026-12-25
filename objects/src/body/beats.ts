/**
 * The body from one touchdown to the next, and what keeps it possible: the center of mass is steered
 * by pushes alone, no leg is longer than it is, and no ankle bends too far.
 */
import { type Draft } from './draft.ts';
import { type Contact, rolled, soleTilt, footprint, UNDER_ANKLE } from './feet.ts';
import { type Gait, type Habits } from './gait.ts';
import { type Bounce, bounceAt, steer, steerAt, type Thrust, type Motion } from './push.ts';
import { clamp, DEEPEST, ease, kneeOf, lerp, SIZE, type Triple } from './skeleton.ts';

const roll: [number, number] = [0, 0];
const motion: Motion = [0, 0, 0];
const free: Motion = [0, 0, 0];

/** Height of the center of mass over the ground, for moments of force. */
export const MIDDLE = 1.02;
/** The hips hang so much lower than the center of mass, as a share of its height. */
export const LEE = 0.17;

/** What is known about the body at the beginning of a beat. In between it eases to the next one. */
export interface Mark {
  heading: number;
  /** Distance along the way, and speed. */
  distance: number;
  speed: number;
  ground: number;
  /** Tilt of the trunk forward, without wind. */
  pitch: number;
  /** Turn of the pelvis and swing of the arms: positive when the left foot is in front. */
  twist: number;
  swing: number;
  /** 0 to 1: hands on the thighs, arms spread for balance, a trunk that falls forward. */
  rest: number;
  spread: number;
  lookAside: number;
  lookDown: number;
}

/** From one touchdown to the next, or a while of standing. */
export interface Beat extends Mark {
  start: number;
  seconds: number;
  /** Seconds in which the ground can steer the body. */
  window: number;
  bounce: Bounce | null;
  /** Place, speed, and the two steering pushes of each axis. */
  x: number;
  z: number;
  height: number;
  speedX: number;
  speedZ: number;
  climb: number;
  steerX: readonly [number, number];
  steerZ: readonly [number, number];
  steerY: readonly [number, number];
  /** How far the wind has the hips lag behind the center of mass, along x and z. */
  leeX: number;
  leeZ: number;
  /** Side of the leg that carries, and by how much the other hip drops. */
  carrier: 1 | -1 | 0;
  drop: number;
  left: Contact;
  right: Contact;
}

/** The weight stays over the feet, so a trunk that leans forward pushes the hips back. */
export const hipsBehind = (pitch: number, packLean: number, rest: number): number =>
  0.2 * Math.sin(pitch - packLean) + 0.13 * rest;

export interface Body {
  x: number;
  z: number;
  height: number;
  speedX: number;
  speedZ: number;
  climb: number;
  /** Vertical acceleration. */
  pull: number;
}

/** The center of mass some seconds into a beat. */
export function bodyAt(beat: Beat, gravity: number, time: number): Body {
  const { window, bounce } = beat;
  const [, vx, px] = steerAt(window, beat.steerX[0], beat.steerX[1], time, motion);
  const x = beat.x + beat.speedX * time + px;
  const speedX = beat.speedX + vx;
  const [, vz, pz] = steerAt(window, beat.steerZ[0], beat.steerZ[1], time, motion);
  const z = beat.z + beat.speedZ * time + pz;
  const speedZ = beat.speedZ + vz;
  const [ay, vy, py] = steerAt(window, beat.steerY[0], beat.steerY[1], time, motion);
  let pull = ay;
  let climb = beat.climb + vy;
  let height = beat.height + beat.climb * time + py;
  if (bounce) {
    bounceAt(bounce, gravity, time, free);
    pull += free[0];
    climb += free[1];
    height += free[2];
  }
  return { x, z, height, speedX, speedZ, climb, pull };
}

/** Pushes that repeat, for one step or for the two of a skip. */
export function cycleOf(
  gait: Gait,
  seconds: readonly number[],
  leap: number,
  gravity: number,
): Bounce[] {
  const whole = seconds.reduce((a, b) => a + b, 0);
  const mean = whole / seconds.length;
  const thrusts = seconds.map((own, i): Thrust => {
    // In a skip the first foot hands the body on to the second one, which throws it.
    let contact = gait.contact;
    if (seconds.length > 1) contact = Math.min(contact, i === 0 ? own * 1.04 : own * 0.8);
    else if (contact > gait.seconds) contact *= own / gait.seconds / (1 + leap);
    return { contact, impulse: gravity * mean };
  });
  return seconds.map((own, i) => {
    const before = (i + seconds.length - 1) % seconds.length;
    const { contact } = thrusts[i]!;
    const both = contact / own - 1;
    return {
      seconds: own,
      arch: seconds.length > 1 ? 0 : clamp(both / 0.12, 0, 1),
      rise: gait.rise,
      peak: (Math.max(0, both) * own) / 2,
      own: thrusts[i]!,
      last: thrusts[before]!,
      lastAge: seconds[before]!,
    };
  });
}

/** How far ahead of the body a foot lands, so that the push of a whole contact neither helps nor brakes. */
export const aheadOf = (speed: number, contact: number): number =>
  (speed * contact) / 2 - UNDER_ANKLE;

/** The highest that the hips can be at a touchdown, so that both legs reach the ground all the time. */
export function hipsOver(
  gait: Gait,
  speed: number,
  cycle: readonly Bounce[],
  heights: readonly number[],
  speeds: readonly number[],
): number {
  let best = Infinity;
  const aside = Math.max(0, gait.halfWidth - SIZE.hipHalf);
  cycle.forEach((step, i) => {
    const { contact } = step.own;
    const probe = footprint(gait, contact);
    for (let k = 0; k <= 12; k += 1) {
      const time = (contact * k) / 12;
      let index = i;
      let after = time;
      if (time > step.seconds) {
        index = (i + 1) % cycle.length;
        after = time - step.seconds;
      }
      bounceAt(cycle[index]!, step.own.impulse / meanSeconds(cycle), after, motion);
      const height = heights[index]! + speeds[index]! * after + motion[2];
      rolled(soleTilt(probe, time), roll);
      const ahead = aheadOf(speed, contact) + roll[0] - speed * time;
      const room = gait.reach ** 2 - ahead * ahead - aside * aside;
      best = Math.min(best, roll[1] + Math.sqrt(Math.max(0.04, room)) - height);
    }
  });
  return best;
}

const meanSeconds = (cycle: readonly Bounce[]): number =>
  cycle.reduce((sum, step) => sum + step.seconds, 0) / cycle.length;

/** A foot that would be left too far behind goes earlier, as soon as the other one stands. */
export function liftInTime(habits: Habits, beats: readonly Beat[]): void {
  const { gravity, packLean } = habits;
  const longest = 0.978 * (SIZE.thigh + SIZE.shin);
  beats.forEach((beat, i) => {
    for (const foot of [beat.left, beat.right]) {
      const other = foot === beat.left ? beat.right : beat.left;
      const last = i + 1 === beats.length || foot.end < beats[i + 1]!.start;
      if (!last || foot.end < beat.start || !foot.next) continue;
      const flying = beat.window < beat.seconds;
      const soonest = Math.max(
        foot.start + 0.1,
        beat.start,
        flying ? foot.start + 0.7 * beat.window : other.start + 0.02,
      );
      const behind = hipsBehind(beat.pitch, packLean, beat.rest);
      for (let k = 0; k < 20 && foot.end > soonest; k += 1) {
        const body = bodyAt(beat, gravity, foot.end - beat.start);
        rolled(-foot.pushOff, roll);
        const [s, c] = [Math.sin(beat.heading), Math.cos(beat.heading)];
        const hipX = body.x + beat.leeX - s * behind + c * foot.side * SIZE.hipHalf;
        const hipZ = body.z + beat.leeZ - c * behind - s * foot.side * SIZE.hipHalf;
        const x = foot.x + Math.sin(foot.yaw) * roll[0] - hipX;
        const z = foot.z + Math.cos(foot.yaw) * roll[0] - hipZ;
        if (Math.hypot(x, body.height - roll[1], z) < longest) break;
        foot.end = Math.max(soonest, foot.end - 0.02);
      }
      foot.rolling = Math.min(foot.rolling, foot.end - foot.start - foot.landing);
    }
  });
}

export function steerFlat(beats: readonly Beat[]): void {
  beats.forEach((beat, i) => {
    const next = beats[i + 1];
    if (!next) return;
    const { seconds, window } = beat;
    beat.steerX = steer(
      window,
      seconds,
      next.speedX - beat.speedX,
      next.x - beat.x - beat.speedX * seconds,
    );
    beat.steerZ = steer(
      window,
      seconds,
      next.speedZ - beat.speedZ,
      next.z - beat.z - beat.speedZ * seconds,
    );
  });
}

/** Solves the vertical from beat to beat. Where the legs would have to pull, they stop at zero. */
export function steerUp(
  beats: readonly Beat[],
  wishes: readonly { height: number; climb: number }[],
  gravity: number,
  loops: boolean,
): void {
  beats.forEach((beat, i) => {
    const next = beats[i + 1];
    if (i === 0) Object.assign(beat, wishes[0]);
    if (!next && !loops) return;
    const wish = wishes[i + 1] ?? wishes[0]!;
    const { seconds, window, bounce } = beat;
    if (bounce) bounceAt(bounce, gravity, seconds, free);
    else free[0] = free[1] = free[2] = 0;
    const endSpeed = beat.climb + free[1];
    const endHeight = beat.height + beat.climb * seconds + free[2];
    const [change, shift] = steer(window, seconds, wish.climb - endSpeed, wish.height - endHeight);
    const hardest = -0.45 * gravity * window;
    let turn = Math.max(change, hardest);
    let kept = shift;
    for (let round = 0; round < 3; round += 1) {
      let share = 1;
      for (let k = 1; k < 12; k += 1) {
        const time = (window * k) / 12;
        let pushing = bounce ? bounceAt(bounce, gravity, time, free)[0] + gravity : gravity;
        pushing += steerAt(window, turn, 0, time, motion)[0];
        const extra = steerAt(window, 0, shift, time, motion)[0];
        if (extra < 0) share = Math.min(share, (0.97 * Math.max(0, pushing)) / -extra);
      }
      kept = shift * share;
      steerAt(window, turn, kept, seconds, motion);
      // Legs cannot pull the body into place. What is missing has to come from a push of another
      // strength: whoever has sunk too low throws themselves up, and comes down a little faster.
      const missing = wish.height - endHeight - motion[2];
      if (share === 1 || Math.abs(missing) < 0.004) break;
      turn = Math.max(hardest, turn + missing / (seconds - window / 2));
    }
    beat.steerY = [turn, kept];
    steerAt(window, turn, kept, seconds, motion);
    if (!next) return;
    next.climb = endSpeed + motion[1];
    next.height = endHeight + motion[2];
  });
}

/** Whether some leg would be too short somewhere. Then the hips have to go lower there. */
export function lowerWhereShort(
  habits: Habits,
  beats: readonly Beat[],
  wishes: { height: number; climb: number }[],
  drafts: readonly Draft[],
): boolean {
  const { gravity, packLean } = habits;
  let changed = false;
  const misses = beats.map((beat, i) => {
    let most = 0;
    for (let k = 0; k <= 6; k += 1) {
      const time = (beat.seconds * k) / 6;
      const body = bodyAt(beat, gravity, time);
      const now = beat.start + time;
      const heading = beat.heading;
      const next = beats[i + 1] ?? beat;
      const part = ease(0, 1, k / 6);
      const behind = hipsBehind(
        lerp(beat.pitch, next.pitch, part),
        packLean,
        lerp(beat.rest, next.rest, part),
      );
      body.x += lerp(beat.leeX, next.leeX, part) - Math.sin(heading) * behind;
      body.z += lerp(beat.leeZ, next.leeZ, part) - Math.cos(heading) * behind;
      for (const foot of [beat.left, beat.right]) {
        if (now > foot.end) continue;
        rolled(soleTilt(foot, now), roll);
        const x =
          foot.x +
          Math.sin(foot.yaw) * roll[0] -
          body.x -
          foot.side * SIZE.hipHalf * Math.cos(heading);
        const z =
          foot.z +
          Math.cos(foot.yaw) * roll[0] -
          body.z +
          foot.side * SIZE.hipHalf * Math.sin(heading);
        // Against wind from the side the pelvis tilts, and lifts one hip.
        const aside = beat.leeX * Math.cos(heading) - beat.leeZ * Math.sin(heading);
        const lifted = Math.max(0, 0.6 * foot.side * SIZE.hipHalf * (aside / (LEE * MIDDLE)));
        const { reach } = drafts[i]!.gait;
        const room = Math.sqrt(Math.max(0.05, reach * reach - x * x - z * z));
        most = Math.max(most, body.height + lifted - roll[1] - room);
      }
    }
    return most;
  });
  misses.forEach((miss, i) => {
    const before = misses[i - 1] ?? 0;
    const drop = Math.max(miss, before);
    if (drop < 0.002) return;
    changed = true;
    const wish = wishes[i]!;
    wish.height = Math.min(wish.height, beats[i]!.height - drop);
  });
  return changed;
}

/**
 * An ankle bends only so far. A foot that is still far behind when it leaves has its heel up higher,
 * and one that has to land behind the body, in a turn or against a storm, lands on its toes.
 */
export function spareAnkles({ gravity, packLean }: Habits, beats: readonly Beat[]): void {
  /** How much farther than possible the ankle would be bent. */
  const overAt = (beat: Beat, foot: Contact, time: number, tilt: number): number => {
    const body = bodyAt(beat, gravity, time - beat.start);
    const [s, c] = [Math.sin(beat.heading), Math.cos(beat.heading)];
    const [dx, dz] = [foot.x - body.x - beat.leeX, foot.z - body.z - beat.leeZ];
    rolled(tilt, roll);
    const ahead = dx * s + dz * c + hipsBehind(beat.pitch, packLean, beat.rest) + roll[0];
    const ankle: Triple = [0, foot.ground + roll[1], ahead];
    const knee = kneeOf([0, body.height, 0], ankle, [0, 0.15, 1]);
    return Math.atan2(knee[2] - ankle[2], knee[1] - ankle[1]) + tilt - DEEPEST;
  };
  beats.forEach((beat, i) => {
    const until = beats[i + 1]?.start ?? Infinity;
    for (const foot of [beat.left, beat.right]) {
      const lands = foot.start === beat.start;
      const leaves = foot.next !== null && foot.end >= beat.start && foot.end < until;
      for (let k = 0; k < 9; k += 1) {
        const early = lands ? overAt(beat, foot, foot.start, foot.strike) : 0;
        const late = leaves ? overAt(beat, foot, foot.end, -foot.pushOff) : 0;
        if (early < 0.01 && late < 0.01) break;
        if (early > 0) foot.strike = Math.max(-0.9, foot.strike - 0.8 * early);
        if (late > 0) foot.pushOff = Math.min(1.45, foot.pushOff + 0.8 * late);
      }
    }
  });
}
