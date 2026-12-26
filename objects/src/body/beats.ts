/**
 * The body from one touchdown to the next, and what keeps it possible: the center of mass is steered
 * by pushes alone, no leg is longer than it is, and no ankle bends too far.
 */
import {
  AT_MOST,
  type Contact,
  footprint,
  heelFree,
  heelNeeded,
  HIGHEST_HEEL,
  LEAVING,
  rolled,
  soleTilt,
} from './feet.ts';
import { type Gait, type Habits, legBent, type Yielding } from './gait.ts';
import {
  type Bounce,
  bounceAt,
  type Motion,
  settle,
  steer,
  steerAt,
  type Thrust,
  type Waves,
} from './push.ts';
import {
  clamp,
  DEEPEST,
  ease,
  hermite,
  kneeOf,
  lerp,
  POINTED,
  SIZE,
  type Triple,
} from './skeleton.ts';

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
  /** A near-fall: how far the trunk tips forward and to the right, in radians, before it is caught. */
  tips: number;
  topples: number;
  /** 0 to 1: hands on the thighs, arms spread for balance. */
  rest: number;
  spread: number;
  lookAside: number;
  lookDown: number;
  /** Standing on one leg, with the other hip dropped: 1 is on the left one. */
  loose: number;
  /** A hand on the strap of the pack. */
  strap: number;
  /** An arm before the visor, and how much of the body gives way to a shove of the wind. */
  guard: number;
  brace: number;
}

/** From one touchdown to the next, or a while of standing. */
export interface Beat extends Mark {
  start: number;
  seconds: number;
  /** Seconds in which the ground can steer the body, and in which the legs catch its fall. */
  window: number;
  catches: number;
  /** Push of the legs at some moments of that window, for checks. */
  strength: readonly number[];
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
  /** How far the trunk leans over the carrying leg, to spare the hip or a sore knee. */
  lurch: number;
  /** How far the trunk falls forward onto this step before the back catches it. */
  fall: number;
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
  const { window, catches, bounce } = beat;
  const [, vx, px] = steerAt(window, beat.steerX[0], beat.steerX[1], time, motion);
  const x = beat.x + beat.speedX * time + px;
  const speedX = beat.speedX + vx;
  const [, vz, pz] = steerAt(window, beat.steerZ[0], beat.steerZ[1], time, motion);
  const z = beat.z + beat.speedZ * time + pz;
  const speedZ = beat.speedZ + vz;
  const [ay, vy, py] = steerAt(catches, beat.steerY[0], beat.steerY[1], time, motion);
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

/** Bend of the standing knee at a share of a step, in degrees. */
function yielded({ meets, gives, stands, lowest, highest }: Yielding, share: number): number {
  // It gives way from the first moment on, and pushes up again slowly.
  const sunk = clamp(share / lowest, 0, 1);
  return share < lowest
    ? lerp(meets, gives, (sunk * (2 - sunk) + sunk * sunk * (3 - 2 * sunk)) / 2)
    : lerp(gives, stands, ease(lowest, highest, share));
}

const SAMPLES = 24;
/** How much is kept of each swing of the hips in a step. Without that a body would shiver. */
const KEPT = [1, 1, 0.6, 0.25] as const;
/** Cosine and sine of each swing at each sample, in the middle of its share of the step. */
const SWINGS = KEPT.map((_, i) =>
  Array.from({ length: SAMPLES }, (_unused, k): [cos: number, sin: number] => {
    const angle = (Math.PI * 2 * (i + 1) * (k + 0.5)) / SAMPLES;
    return [Math.cos(angle), Math.sin(angle)];
  }),
);

/**
 * The path of walking hips. The leg that carries says how high they are, from its touchdown until it
 * stands straight. From there they sink toward the next touchdown, while the heel behind comes up.
 */
function ridden(
  gait: Gait,
  seconds: number,
  contact: number,
  gravity: number,
  behind: number,
  lifted: number,
): { mean: number; waves: Waves } {
  const probe = footprint(gait, contact);
  const from = aheadOf(gait, gait.speed, contact) + behind;
  const aside = gait.halfWidth - SIZE.hipHalf;
  const hipsAt = (share: number): number => {
    rolled(soleTilt(probe, share * seconds), roll);
    const ahead = from + roll[0] - gait.speed * share * seconds;
    const length = legBent(yielded(gait.knee, share));
    const up = Math.sqrt(Math.max(0.04, length * length - ahead * ahead - aside * aside));
    return roll[1] + up - lifted * Math.sin(Math.PI * share) ** 2;
  };
  const { highest } = gait.knee;
  const soon = 0.01;
  const slope = (share: number): number =>
    ((hipsAt(share + soon) - hipsAt(share)) / soon) * (1 - highest);
  const [top, topSlope, low, lowSlope] = [hipsAt(highest), slope(highest), hipsAt(0), slope(0)];
  let mean = 0;
  const sums = KEPT.map((): [number, number] => [0, 0]);
  for (let k = 0; k < SAMPLES; k += 1) {
    const share = (k + 0.5) / SAMPLES;
    const up =
      share < highest
        ? hipsAt(share)
        : hermite(top, topSlope, low, lowSlope, (share - highest) / (1 - highest));
    mean += up / SAMPLES;
    for (let i = 0; i < KEPT.length; i += 1) {
      const swing = SWINGS[i]![k]!;
      const sum = sums[i]!;
      const weight = (2 * KEPT[i]! * up) / SAMPLES;
      sum[0] += weight * swing[0];
      sum[1] += weight * swing[1];
    }
  }
  // However quick the leg is, the body can only fall. Nor does a leg that gives way catch it with more
  // than about two and a half times the weight, as in running.
  const rate = (Math.PI * 2) / seconds;
  let [fastest, hardest] = [1e-9, 1e-9];
  for (let k = 0; k < SAMPLES; k += 1) {
    let down = 0;
    for (let i = 0; i < KEPT.length; i += 1) {
      const swing = SWINGS[i]![k]!;
      const sum = sums[i]!;
      down += (sum[0] * swing[0] + sum[1] * swing[1]) * (rate * (i + 1)) ** 2;
    }
    fastest = Math.max(fastest, down);
    hardest = Math.max(hardest, -down);
  }
  const kept = Math.min(1, (0.9 * gravity) / fastest, (1.5 * gravity) / hardest);
  return { mean, waves: sums.map(([c, s]) => [c * kept, s * kept]) };
}

/**
 * The pushes of a step that goes on forever, and how high the hips are at its touchdown. `behind` is
 * how far the hips are behind the weight, and `lifted` how far the tilt of the pelvis lifts one.
 */
export function cycleOf(
  gait: Gait,
  seconds: number,
  gravity: number,
  behind: number,
  lifted: number,
): { bounce: Bounce; height: number; speed: number } {
  let { contact } = gait;
  if (contact > gait.seconds) contact *= seconds / gait.seconds;
  const thrust: Thrust = {
    contact,
    impulse: gravity * seconds,
    early: gait.early,
    flat: gait.flat,
  };
  const both = contact / seconds - 1;
  const arch = clamp(both / 0.12, 0, 1);
  const { mean, waves } = arch > 0 ? ridden(gait, seconds, contact, gravity, behind, lifted) : NONE;
  const bounce = { seconds, arch, waves, own: thrust, last: thrust, lastAge: seconds };
  const speed = settle(bounce, gravity);
  const riding = waves.reduce((sum, [cos]) => sum + cos, mean);
  const height =
    arch < 1 ? lerp(hipsOver(gait, bounce, 0, speed, gravity, behind), riding, arch) : riding;
  return { bounce, height, speed };
}
const NONE = { mean: 0, waves: [] } as const;

/** How far ahead of the body a foot lands, so that the push of a whole contact neither helps nor brakes. */
export const aheadOf = (gait: Gait, speed: number, contact: number): number =>
  (speed * contact) / 2 - gait.under;

/**
 * The highest that the hips can be at the touchdown of a lope. The leg that lands says so. The one
 * that is left behind does not: its heel comes up.
 */
function hipsOver(
  gait: Gait,
  step: Bounce,
  height: number,
  speed: number,
  gravity: number,
  behind: number,
): number {
  let best = Infinity;
  const aside = Math.max(0, gait.halfWidth - SIZE.hipHalf);
  const { contact } = step.own;
  const probe = footprint(gait, contact);
  for (let k = 0; k <= 16; k += 1) {
    const time = (contact * k) / 16;
    const rounds = Math.floor(time / step.seconds);
    const after = time - rounds * step.seconds;
    bounceAt(step, gravity, after, motion);
    const now = height + speed * after + motion[2];
    let tilt = soleTilt(probe, time);
    if (tilt <= 0) tilt = Math.min(tilt, -Math.min(LEAPING_HEEL, heelFree(probe, time)));
    rolled(tilt, roll);
    const ahead = aheadOf(gait, gait.speed, contact) + roll[0] - gait.speed * time + behind;
    const length = time < 0.5 * probe.landing ? gait.reach : LEAPING;
    const room = length ** 2 - ahead * ahead - aside * aside;
    best = Math.min(best, roll[1] + Math.sqrt(Math.max(0.04, room)) - now);
  }
  return best;
}

/** How long a leg gets, and how high its heel, when it throws the body up. */
const LEAPING = legBent(24);
const LEAPING_HEEL = 0.62;
const THROWING = legBent(28);

/** The hip over a foot, seen from the ankle's place on the flat sole. */
function hipOver(
  { gravity, packLean }: Habits,
  beat: Beat,
  foot: Contact,
  time: number,
): [ahead: number, up: number, aside: number] {
  const body = bodyAt(beat, gravity, time - beat.start);
  const behind = hipsBehind(beat.pitch, packLean, beat.rest);
  const [s, c] = [Math.sin(beat.heading), Math.cos(beat.heading)];
  const x = body.x + beat.leeX - s * behind + c * foot.side * SIZE.hipHalf - foot.x;
  const z = body.z + beat.leeZ - c * behind - s * foot.side * SIZE.hipHalf - foot.z;
  const [fs, fc] = [Math.sin(foot.yaw), Math.cos(foot.yaw)];
  return [x * fs + z * fc, body.height + beat.ground - foot.ground, x * fc - z * fs];
}

/** Angle of an ankle whose sole is tilted: positive when the toes come toward the shin. */
function ankleAt(
  { gravity, packLean }: Habits,
  beat: Beat,
  foot: Contact,
  time: number,
  tilt: number,
): number {
  const body = bodyAt(beat, gravity, time - beat.start);
  const [s, c] = [Math.sin(beat.heading), Math.cos(beat.heading)];
  const [dx, dz] = [foot.x - body.x - beat.leeX, foot.z - body.z - beat.leeZ];
  rolled(tilt, roll);
  const ahead = dx * s + dz * c + hipsBehind(beat.pitch, packLean, beat.rest) + roll[0];
  const ankle: Triple = [0, foot.ground - beat.ground + roll[1], ahead];
  const knee = kneeOf([0, body.height, 0], ankle, [0, 0.15, 1]);
  return Math.atan2(knee[2] - ankle[2], knee[1] - ankle[1]) + tilt;
}

/** A foot that would be left too far behind goes earlier, as soon as the other one stands. */
export function liftInTime(habits: Habits, beats: readonly Beat[]): void {
  beats.forEach((beat, i) => {
    for (const foot of [beat.left, beat.right]) {
      const other = foot === beat.left ? beat.right : beat.left;
      const last = i + 1 === beats.length || foot.end < beats[i + 1]!.start;
      if (!last || foot.end < beat.start || !foot.next) continue;
      const flying = beat.window < beat.seconds;
      const soonest = Math.max(
        foot.start + 0.1,
        beat.start,
        flying ? foot.start + 0.6 * beat.window : other.start + 0.02,
      );
      for (let k = 0; k < 40 && foot.end > soonest; k += 1) {
        const [ahead, up, aside] = hipOver(habits, beat, foot, foot.end);
        // A body that is thrown up goes on stretching the leg while the foot comes off the ground.
        const needed = heelNeeded(ahead, up, aside, flying ? THROWING : LEAVING);
        const pointed = ankleAt(habits, beat, foot, foot.end, -Math.max(0, needed));
        if (needed < HIGHEST_HEEL && pointed > POINTED) break;
        foot.end = Math.max(soonest, foot.end - 0.01);
      }
      foot.rolling = Math.min(foot.rolling, foot.end - foot.start - foot.landing);
    }
  });
}

/** The heel of a foot that leaves is up at least as far as the leg pulls it. */
export function pullHeels(habits: Habits, beats: readonly Beat[]): void {
  beats.forEach((beat, i) => {
    const until = beats[i + 1]?.start ?? Infinity;
    for (const foot of [beat.left, beat.right]) {
      if (!foot.next || foot.end < beat.start || foot.end >= until) continue;
      const [ahead, up, aside] = hipOver(habits, beat, foot, foot.end);
      const needed = heelNeeded(ahead, up, aside, LEAVING);
      foot.pushOff = clamp(needed, foot.pushOff, HIGHEST_HEEL + 0.1);
    }
  });
}

/** Moments of a push at which it is checked that no leg pulls, and the shapes of `steerAt` there. */
const MOMENTS = 24;
const angles = Array.from({ length: MOMENTS }, (_, k) => (k / MOMENTS) * Math.PI * 2);
const TURNS = angles.map((angle) => 1 - Math.cos(angle));
const SHIFTS = angles.map((angle) => Math.sin(angle) - 0.5 * Math.sin(2 * angle));

/** How hard the legs push by themselves at those moments, before anything is steered. */
export const strengthOf = (bounce: Bounce | null, catches: number, gravity: number): number[] =>
  angles.map((_, k) =>
    bounce ? bounceAt(bounce, gravity, (catches * k) / MOMENTS, free)[0] + gravity : gravity,
  );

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
    const { seconds, catches: window, bounce } = beat;
    if (bounce) bounceAt(bounce, gravity, seconds, free);
    else free[0] = free[1] = free[2] = 0;
    const endSpeed = beat.climb + free[1];
    const endHeight = beat.height + beat.climb * seconds + free[2];
    const [change, shift] = steer(window, seconds, wish.climb - endSpeed, wish.height - endHeight);
    const { strength } = beat;
    // However late it is, the legs can do no more than let the body fall.
    let hardest = -Infinity;
    for (let k = 1; k < MOMENTS; k += 1)
      hardest = Math.max(hardest, (-0.93 * Math.max(0, strength[k]!) * window) / TURNS[k]!);
    let turn = Math.max(change, hardest);
    let kept = shift;
    for (let round = 0; round < 6; round += 1) {
      let share = 1;
      for (let k = 1; k < MOMENTS; k += 1) {
        const extra = shift * SHIFTS[k]!;
        if (extra >= 0) continue;
        const pushing = strength[k]! + (turn * TURNS[k]!) / window;
        share = Math.min(share, (0.93 * Math.max(0, pushing)) / -extra);
      }
      kept = shift * share;
      steerAt(window, turn, kept, seconds, motion);
      // Legs cannot pull the body into place. What is missing has to come from a push of another
      // strength: whoever has sunk too low throws themselves up, and comes down a little faster.
      const missing = wish.height - endHeight - motion[2];
      if (share === 1 || Math.abs(missing) < 0.004 || round === 5) break;
      // The weight takes back only so much speed in the next step. On a light world that is little,
      // so whoever is far too low takes several steps to get up, or they would be thrown too high.
      const most = Math.max(change, wish.climb - endSpeed - hardest);
      turn = Math.max(hardest, Math.min(most, turn + missing / (seconds - window / 2)));
    }
    beat.steerY = [turn, kept];
    steerAt(window, turn, kept, seconds, motion);
    if (!next) return;
    next.climb = endSpeed + motion[1];
    next.height = endHeight + motion[2];
  });
}

/** How far the heel of a leg is up that is pushed against the wind, in radians. */
const PUSHING_HEEL = 0.4;
/** Nobody walks with the hips lower than that, in meters. A foot that is out of reach comes off. */
const LOWEST = 0.6;

/** Whether some leg would be too short somewhere. Then the hips have to go lower there. */
export function lowerWhereShort(
  habits: Habits,
  beats: readonly Beat[],
  wishes: { height: number; climb: number }[],
): boolean {
  const { gravity, packLean } = habits;
  let changed = false;
  /** How much lower the hips have to be at the beginning and at the end of each beat. */
  const misses = beats.map((beat, i): [begin: number, end: number] => {
    let [begin, end] = [0, 0];
    for (let k = 0; k <= 6; k += 1) {
      const time = (beat.window * k) / 6;
      const body = bodyAt(beat, gravity, time);
      const now = beat.start + time;
      const heading = beat.heading;
      const next = beats[i + 1] ?? beat;
      const part = ease(0, 1, time / beat.seconds);
      const behind = hipsBehind(
        lerp(beat.pitch, next.pitch, part),
        packLean,
        lerp(beat.rest, next.rest, part),
      );
      body.x += lerp(beat.leeX, next.leeX, part) - Math.sin(heading) * behind;
      body.z += lerp(beat.leeZ, next.leeZ, part) - Math.cos(heading) * behind;
      for (const foot of [beat.left, beat.right]) {
        if (now > foot.end) continue;
        let tilt = soleTilt(foot, now);
        const leaps = beat.window < beat.seconds;
        // Whoever holds out against a gust pushes with the leg behind, and its heel may come up.
        const heel = Math.max(
          Math.min(leaps ? LEAPING_HEEL : HIGHEST_HEEL, heelFree(foot, now)),
          PUSHING_HEEL * Math.min(beat.brace, next.brace),
        );
        if (tilt <= 0) tilt = Math.min(tilt, -heel);
        rolled(tilt, roll);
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
        // So does standing on one leg, and a little every step.
        const tilts =
          0.6 * foot.side * (aside / (LEE * MIDDLE)) +
          0.085 * Math.abs(lerp(beat.loose, next.loose, part)) +
          beat.drop * 4 * part * (1 - part);
        const lifted = SIZE.hipHalf * Math.max(0, tilts);
        const longest = leaps ? LEAVING : AT_MOST;
        const room = Math.sqrt(Math.max(0.05, longest * longest - x * x - z * z));
        const up = roll[1] + foot.ground - lerp(beat.ground, next.ground, part);
        const miss = body.height + lifted - up - room;
        // A leap is one curve: it ends its push lower only if it also comes down lower.
        begin = Math.max(begin, leaps ? miss : miss * Math.min(1, 2 - 2 * part));
        end = Math.max(end, leaps ? miss : miss * Math.min(1, 2 * part));
      }
    }
    return [begin, end];
  });
  misses.forEach(([begin], i) => {
    const drop = Math.max(begin, misses[i - 1]?.[1] ?? 0);
    if (drop < 0.002) return;
    changed = true;
    const wish = wishes[i]!;
    wish.height = Math.min(wish.height, Math.max(LOWEST, beats[i]!.height - drop));
  });
  return changed;
}

/**
 * An ankle bends only so far. A foot that is still far behind when it leaves has its heel up higher,
 * and one that has to land behind the body, in a turn or against a storm, lands on its toes.
 */
export function spareAnkles(habits: Habits, beats: readonly Beat[]): void {
  beats.forEach((beat, i) => {
    const until = beats[i + 1]?.start ?? Infinity;
    for (const foot of [beat.left, beat.right]) {
      const lands = foot.start === beat.start;
      const leaves = foot.next !== null && foot.end >= beat.start && foot.end < until;
      for (let k = 0; k < 9; k += 1) {
        const early = lands ? ankleAt(habits, beat, foot, foot.start, foot.strike) - DEEPEST : 0;
        const leaving = leaves ? ankleAt(habits, beat, foot, foot.end, -foot.pushOff) : 0;
        const late = leaving - DEEPEST;
        const under = POINTED - leaving;
        if (under > 0.01) {
          foot.pushOff = Math.max(0, foot.pushOff - 0.8 * under);
          continue;
        }
        if (early < 0.01 && late < 0.01) break;
        if (early > 0) foot.strike = Math.max(-0.9, foot.strike - 0.8 * early);
        if (late > 0) foot.pushOff = Math.min(1.45, foot.pushOff + 0.8 * late);
      }
    }
  });
}
