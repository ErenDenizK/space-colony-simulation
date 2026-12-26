/** One foot: how a boot rolls on the ground from heel to toe, and how it swings to the next place. */
import { type Gait, legBent } from './gait.ts';
import { clamp, ease, hermite, lerp, SIZE, type Triple } from './skeleton.ts';

/** An ankle seen from the center of mass: where it is and how fast it moves, along x, y, and z. */
export interface Seen {
  place: Triple;
  speed: Triple;
}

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
  /** The last moment on the ground and the first one of the next contact, known once it is planned. */
  leaves: Seen | null;
  arrives: Seen | null;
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
  if (since < 1) return contact.strike * (1 - since) ** 2 * (1 + since);
  const left = 1 - (contact.end - time) / contact.rolling;
  return left > 0 ? -contact.pushOff * left * left * (2 - left) : 0;
}

const FROM_BALL = Math.hypot(SIZE.ball, SIZE.ankle);
const FLAT = Math.atan2(SIZE.ankle, -SIZE.ball);
/** How long a leg gets while its foot is left behind, before the heel comes up; and at most. */
export const TRAILING = legBent(11);
export const AT_MOST = legBent(7);
/** A foot is off the ground before its leg is stretched out, or the knee would snap. */
export const LEAVING = legBent(24);
/** The farthest that a heel rises to spare the leg. */
export const HIGHEST_HEEL = 1.1;

/**
 * How far the heel has to be up, so that a leg of some length reaches from the hip to a foot that
 * was left behind. The leg pulls it up, instead of the body sinking down to it. The hip is seen from
 * the ankle's place on the flat sole.
 */
export function heelNeeded(ahead: number, up: number, aside: number, length: number): number {
  const [x, y] = [ahead - SIZE.ball, up];
  const far = Math.hypot(x, y);
  const near = (far * far + aside * aside + FROM_BALL * FROM_BALL - length * length) / 2;
  // A leg that is too short even on tiptoe pulls no harder, and gets there without a jerk.
  const share = near / (FROM_BALL * far);
  const soft = share < 0.9 ? Math.max(-1, share) : 0.9 + 0.1 * Math.tanh((share - 0.9) / 0.1);
  return FLAT - Math.atan2(y, x) - Math.acos(soft);
}

/** How high the heel may be up by now. A foot that carries stays flat for its first half. */
export function heelFree(contact: Contact, time: number): number {
  const whole = Math.min(contact.end - contact.start, 0.9);
  return HIGHEST_HEEL * ease(0.62, 0.08, (contact.end - time) / whole);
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
    landing: gait.landing * contact,
    rolling: gait.rolling * contact,
    pushOff: gait.pushOff,
    lift: gait.clearance,
    next: null,
    leaves: null,
    arrives: null,
  };
}

/** A foot in the air: where the ankle is, and how the boot is tilted. */
export interface Flight {
  /** Share of the way from one contact to the next, in time. */
  share: number;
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

/** Seconds in which a foot loses the speed of the push, and in which it draws back to the ground. */
const FOLLOWS = 0.45;
const DRAWS_BACK = 0.36;
/** The same up and down, which is short: the leg pulls its foot up, and drops it at the last moment. */
const FOLLOWS_UP = 0.13;
const DRAWS_UP = 0.13;

/**
 * Shares of its way that a foot makes in the first half of a long flight, until it hangs under the
 * body, and then while the other one pushes. Estimates.
 */
const GATHERED = 0.56;
const PASSES = 0.26;
/** Meters that a foot is drawn up in the middle of its way when it has long to go. An estimate. */
const GATHERS = 0.15;

/**
 * The foot on its way, seen from the center of mass at `body`. It swings all the time: in a lope it
 * trails behind the body, is gathered, passes under it while the other leg pushes, and then reaches
 * out in front. Before the ground it draws back, so that it meets the ground at rest.
 */
export function flightAt(
  from: Contact,
  to: Contact,
  time: number,
  body: Triple,
  out: Flight,
): void {
  const seconds = to.start - from.end;
  const share = clamp((time - from.end) / seconds, 0, 1);
  out.share = share;
  const early = 0.58;
  const rate = (-from.pushOff / from.rolling) * seconds;
  const level = 0.06 * Math.max(0, to.strike);
  // The boot swings back to level early, and the toes come up at the end. They are on their way down
  // again when the heel meets the ground.
  const slap = (-to.strike / to.landing) * seconds * (1 - early);
  out.pitch =
    share < early
      ? hermite(-from.pushOff, rate * early, level, 0, share / early)
      : hermite(level, 0, to.strike, slap, (share - early) / (1 - early));
  out.toe =
    share < early
      ? hermite(from.pushOff, -rate * early, 0, 0, share / early)
      : Math.max(0, -to.strike) * ease(early, 1, share);

  const { place: a, speed: u } = from.leaves!;
  const { place: b, speed: v } = from.arrives!;
  const width = clamp((0.12 + 0.82 * seconds) / seconds, 0.4, 1) / 2;
  // Whoever has long to fly does not keep the legs apart: the one behind is drawn under the body at
  // once, passes slowly with a bent knee while the other one lands and pushes, and then reaches out.
  const across = lerp(
    ease(0.5 - width, 0.5 + width, share),
    GATHERED * ease(0.08, 0.32, share) +
      PASSES * ease(0.36, 0.64, share) +
      (1 - GATHERED - PASSES) * ease(0.7, 0.97, share),
    ease(1, 1.8, seconds),
  );
  const since = time - from.end;
  const left = to.start - time;
  const [follows, draws] = [Math.min(seconds, FOLLOWS), Math.min(seconds, DRAWS_BACK)];
  const after = since < follows ? since * (1 - since / follows) ** 2 : 0;
  const lifts = since < FOLLOWS_UP ? since * (1 - since / FOLLOWS_UP) ** 2 : 0;
  const before = left < draws ? -left * (1 - left / draws) ** 2 : 0;
  const rises = left < DRAWS_UP ? -left * (1 - left / DRAWS_UP) ** 2 : 0;
  out.x = body[0] + lerp(a[0], b[0], across) + u[0] * after + v[0] * before;
  out.z = body[2] + lerp(a[2], b[2], across) + u[2] * after + v[2] * before;
  // In a long flight nothing weighs the legs down. They are gathered while they come forward, and let
  // down again to meet the ground, so they never hang still.
  // Knees that were deeply bent already have little left to draw up.
  const room = ease(-0.65, -0.82, Math.max(a[1], b[1]));
  const gathers = GATHERS * room * ease(0.8, 1.7, seconds) * 16 * (share * (1 - share)) ** 2;
  const hanging = body[1] + lerp(a[1], b[1], across) + u[1] * lifts + v[1] * rises + gathers;
  // The ankle is carried just high enough for heel, ball, and toes to pass, and a little more.
  const [cos, sin] = [Math.cos(out.pitch), Math.sin(out.pitch)];
  const middle = (share * (1 - share)) ** 2;
  const soft = 1e-6 + 0.32 * middle;
  const tip = SIZE.ball * sin + (SIZE.toe - SIZE.ball) * Math.sin(out.pitch + out.toe);
  const lowest = larger(larger(-SIZE.ball * sin, -tip, soft), -SIZE.heel * sin, soft);
  const clear =
    lerp(from.ground, to.ground, ease(0, 1, share)) +
    SIZE.ankle * cos +
    lowest +
    to.lift * 20 * share * share * (1 - share) ** 2.4;
  out.y = larger(clear, hanging, 1e-6 + 0.6 * middle);
  // High over the ground the boot tilts with the shin that is drawn up.
  out.pitch -= 0.8 * gathers;
}
