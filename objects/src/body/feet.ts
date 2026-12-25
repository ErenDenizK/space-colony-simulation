/** One foot: how a boot rolls on the ground from heel to toe, and how it swings to the next place. */
import { type Gait } from './gait.ts';
import { ease, hermite, lerp, SIZE } from './skeleton.ts';

const roll: [number, number] = [0, 0];

/** One stay of a foot on the ground, and how it gets there. */
export interface Contact {
  /** 1 is the left foot. */
  side: 1 | -1;
  start: number;
  end: number;
  /** The ankle when the sole is flat. */
  x: number;
  z: number;
  ground: number;
  yaw: number;
  strike: number;
  /** Seconds after touchdown until the sole is flat, and before the end when the heel rises. */
  landing: number;
  rolling: number;
  pushOff: number;
  /** How high the sole is carried on the way to this contact. */
  lift: number;
  next: Contact | null;
}

/** The ankle seen from its place on the flat sole while the boot rolls: ahead, and up. */
export function rolled(pitch: number, out: [ahead: number, up: number]): void {
  const pivot = pitch > 0 ? SIZE.heel : SIZE.ball;
  const [c, s] = [Math.cos(pitch), Math.sin(pitch)];
  out[0] = pivot - pivot * c - SIZE.ankle * s;
  out[1] = SIZE.ankle * c - pivot * s;
}

/** Tilt of a sole on the ground. Positive when the toes are up, negative when the heel is. */
export function soleTilt(contact: Contact, time: number): number {
  const since = (time - contact.start) / contact.landing;
  if (since < 1) return contact.strike * (1 - ease(0, 1, since));
  const left = 1 - (contact.end - time) / contact.rolling;
  return left > 0 ? -contact.pushOff * left * left * (2 - left) : 0;
}

export function footprint(gait: Gait, contact: number): Contact {
  return {
    side: 1,
    start: 0,
    end: contact,
    x: 0,
    z: 0,
    ground: 0,
    yaw: 0,
    strike: gait.strike,
    landing: 0.17 * contact,
    rolling: gait.rolling * contact,
    pushOff: gait.pushOff,
    lift: gait.clearance,
    next: null,
  };
}

/** A foot in the air: where the ankle is, and how the boot is tilted. */
export interface Flight {
  /** Share of the way from one contact to the next, in place. */
  ahead: number;
  x: number;
  y: number;
  z: number;
  pitch: number;
  toe: number;
}

/** The larger of two values, without a corner where they cross. */
const larger = (a: number, b: number, soft: number): number => {
  const near = Math.max(0, 1 - Math.abs(a - b) / soft);
  return Math.max(a, b) + (near * near * soft) / 4;
};

export function flightAt(from: Contact, to: Contact, share: number, out: Flight): Flight {
  const seconds = to.start - from.end;
  const tilt = -from.pushOff;
  const rate = (-from.pushOff / from.rolling) * seconds;
  rolled(tilt, roll);
  const [ahead] = roll;
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  // Speed of the ankle at the last moment of the push, over the ball of the foot.
  const forward = (SIZE.ball * s - SIZE.ankle * c) * rate;
  const [fx, fz] = [Math.sin(from.yaw), Math.cos(from.yaw)];
  rolled(to.strike, roll);
  const [toX, toZ] = [to.x + Math.sin(to.yaw) * roll[0], to.z + Math.cos(to.yaw) * roll[0]];
  out.ahead = share;
  out.x = hermite(from.x + fx * ahead, fx * forward, toX, 0, share);
  out.z = hermite(from.z + fz * ahead, fz * forward, toZ, 0, share);
  // The boot swings back to level early, and the toes come up at the end.
  const early = 0.58;
  const level = 0.06 * Math.max(0, to.strike);
  out.pitch =
    share < early
      ? hermite(tilt, rate * early, level, 0, share / early)
      : lerp(level, to.strike, ease(early, 1, share));
  out.toe =
    share < early
      ? hermite(-tilt, -rate * early, 0, 0, share / early)
      : Math.max(0, -to.strike) * ease(early, 1, share);
  // The ankle is carried just high enough for heel, ball, and toes to pass, and a little more.
  const [cos, sin] = [Math.cos(out.pitch), Math.sin(out.pitch)];
  const soft = 1e-6 + 0.32 * (share * (1 - share)) ** 2;
  const tip = SIZE.ball * sin + (SIZE.toe - SIZE.ball) * Math.sin(out.pitch + out.toe);
  const lowest = larger(larger(-SIZE.ball * sin, -tip, soft), -SIZE.heel * sin, soft);
  out.y =
    lerp(from.ground, to.ground, ease(0, 1, share)) +
    SIZE.ankle * cos +
    lowest +
    to.lift * 20 * share * share * (1 - share) ** 2.4;
  return out;
}

/** A foot carries the body a little ahead of the ankle, on average over a step. */
export const UNDER_ANKLE = 0.045;
