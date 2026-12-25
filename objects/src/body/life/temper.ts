/** What weight, years, and a hard day do to a body indoors, and how high a push lifts it. */

import type { BodySelf, BodyWorld } from '../traits.ts';
import { clamp } from './math.ts';

const EARTH = 9.81;
const ramp = (from: number, to: number, value: number): number => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

export interface Temper {
  gravity: number;
  /** Seconds of a fall or a swing, next to the same on Earth. */
  fall: number;
  /** 0 just landed, 1 at ease with the weight. */
  ease: number;
  /** What is missing of the weight that bodies are made for. 0 on Earth and above. */
  light: number;
  /** How much of the strength is used up by standing upright. 0 on Earth and below. */
  load: number;
  old: number;
  tired: number;
  /** From 0 to 1: how much the cold of the room gets to them. */
  chill: number;
  low: number;
  /** Seconds that an ordinary movement takes, next to a healthy adult. */
  slow: number;
  /** Size of gestures and of whatever is not needed. */
  size: number;
  /** Share of the time in which the hands rest. */
  rest: number;
  /** A tremor of the hands in meters. */
  tremor: number;
  /** How far a hand that is used to another weight overshoots, as a share of its way. */
  overshoot: number;
}

export function temperOf(self: BodySelf, world: BodyWorld, celsius: number): Temper {
  const ratio = world.gravity / EARTH;
  const used = self.bornHere ? 1 : 1 - Math.exp(-self.yearsHere / 2.5);
  const old = ramp(45, 82, self.ageYears);
  const tired = clamp(self.tired, 0, 1);
  // Muscles grow with their burden, but never enough to forget it.
  const load = clamp(
    Math.max(0, ratio - 1) * (1 - 0.4 * used - (self.bornHere ? 0.15 : 0)) * (1 + 0.7 * old),
    0,
    1.2,
  );
  const chill = 1 - ramp(7, 17, celsius);
  const low = 1 - ramp(0.15, 0.55, self.morale);
  const child = 1 - ramp(8, 16, self.ageYears);
  return {
    gravity: world.gravity,
    fall: clamp(Math.sqrt(EARTH / world.gravity), 0.6, 2.8),
    ease: used,
    light: clamp(1 - ratio, 0, 1),
    load,
    old,
    tired,
    chill,
    low,
    slow: (1 - 0.18 * child) * (1 + 0.5 * old) * (1 + 0.75 * tired) * (1 + 0.45 * load),
    size: (1 - 0.3 * old) * (1 - 0.45 * tired) * (1 - 0.45 * Math.min(1, load)) * (1 - 0.25 * low),
    rest: clamp(0.12 + 0.42 * tired + 0.3 * load + 0.16 * old + 0.12 * low, 0, 0.75),
    tremor: 0.0022 * old * old + 0.0012 * ramp(0.6, 1, tired),
    overshoot: 0.28 * (1 - used) * clamp(1 - ratio, 0, 1),
  };
}

/**
 * How warm it is at home, from the share of the needed power that is there. The simulation keeps no
 * temperature of the rooms; below 0.72 people put on their coats. Our own estimate.
 */
export const celsiusAtHome = (powerShare: number): number =>
  21 - 32 * clamp(0.95 - powerShare, 0, 0.8);

export interface Hop {
  /** Speed at which the feet leave the floor, in meters per second. */
  speed: number;
  height: number;
  /** Way of the push, and its time. */
  push: number;
  pushSeconds: number;
  airSeconds: number;
}

/**
 * A hop from legs of a given length. On Earth and on lighter worlds legs cannot stretch any faster,
 * so the speed is the same, and height and time grow as 1/g. On heavier worlds the same force has to
 * carry the weight first, and what is left of it lifts less and less.
 */
export function hopOf(legMeters: number, temper: Temper, strength = 1): Hop {
  const push = 0.17 * legMeters;
  /** Speed that legs can stretch at, from a hop of a child on Earth: 11 cm with legs of 64 cm. */
  const quick = Math.sqrt(2 * EARTH * 0.17 * legMeters) * strength;
  // On Earth force and speed run out together. Those who grew up here are stronger.
  const force = EARTH + quick ** 2 / (2 * push) + (temper.ease === 1 ? 0.06 * EARTH : 0);
  const left = 2 * push * Math.max(0.12, force - temper.gravity);
  const speed = Math.min(quick, Math.sqrt(left));
  return {
    speed,
    height: speed ** 2 / (2 * temper.gravity),
    push,
    pushSeconds: (2 * push) / speed,
    airSeconds: (2 * speed) / temper.gravity,
  };
}

export interface HopMoment {
  /** Height of the hips over their usual place. */
  lift: number;
  /** Height of the feet over the floor: they only leave it in the air. */
  feet: number;
  /** 1 while in the air. */
  air: number;
}

const HOP_SINK_SECONDS = 0.32;
const HOP_RISE_SECONDS = 0.38;
export const hopSeconds = (hop: Hop): number =>
  HOP_SINK_SECONDS + hop.pushSeconds * 2 + hop.airSeconds + HOP_RISE_SECONDS;

/** One hop: down, off the floor, a parabola, and down into the knees again. */
export function hopAt(hop: Hop, time: number, gravity: number): HopMoment {
  let t = time;
  const { push, pushSeconds: p, airSeconds, speed } = hop;
  const floor = { feet: 0, air: 0 };
  if (t <= 0) return { lift: 0, ...floor };
  const bend = (u: number): number => u * u * u * (u * (u * 6 - 15) + 10);
  if (t < HOP_SINK_SECONDS) return { lift: -push * bend(t / HOP_SINK_SECONDS), ...floor };
  t -= HOP_SINK_SECONDS;
  if (t < p) return { lift: -push + push * (t / p) ** 2, ...floor };
  t -= p;
  if (t < airSeconds) {
    const lift = speed * t - (gravity * t * t) / 2;
    return { lift, feet: lift, air: 1 };
  }
  t -= airSeconds;
  if (t < p) return { lift: -push * (1 - (1 - t / p) ** 2), ...floor };
  t -= p;
  return { lift: -push * (1 - bend(Math.min(1, t / HOP_RISE_SECONDS))), ...floor };
}
