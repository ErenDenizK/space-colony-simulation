/** What weight, years, and a hard day do to a body indoors, and how high a push lifts it. */

import type { BodySelf, BodyWorld } from '../traits.ts';
import { clamp } from './math.ts';
import { ease } from './time.ts';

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
  /**
   * How far a hand that is used to another weight misses, as a share of its way. Above 0 it goes too
   * far, on a light world; below 0 it is held back at first, on a heavy one.
   */
  miss: number;
  /**
   * How far a trunk gives way, from 0 to 1. It follows evenly from work, hunger, health, and
   * courage. A light world lets even the weary sit up.
   */
  sink: number;
  /**
   * Bend that is left in an arm that hangs, next to the same on Earth. A resting muscle still pulls
   * a little, and the less an arm weighs, the farther it gets.
   */
  float: number;
  /**
   * Time to raise an arm or a body, next to the same on Earth. Muscles have to carry the weight
   * first, and only what is left of their force speeds anything up.
   */
  lift: number;
  /** Time between two things that are done. The heavier the body, the more a movement has to be worth. */
  pause: number;
  /**
   * How far somebody has grown into this weight, from 0 to 1. Those who were born here never learned
   * another one. Settlers get about halfway in a life.
   */
  native: number;
  /** How often a movement still is one for the weight of Earth. It fades for years, but never ends. */
  reflex: number;
  /** How much somebody looks for a place to put a hand before they move. */
  brace: number;
  /** Bend of a back that stands, in radians: what weariness and years do to it all day long. */
  stoop: number;
}

/** What an arm or a leg can carry at a calm pace, in the weight of one that is raised on Earth. */
const CALM_FORCE = 2.2;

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
  const light = clamp(1 - ratio, 0, 1);
  const spent = 0.85 * tired + 0.25 * low + 0.25 * (1 - clamp(self.health, 0, 1));
  const sink = clamp(spent, 0, 1) * (1 - 0.45 * light) * (1 + 0.35 * Math.min(1, load));
  const native = self.bornHere ? 1 : 0.55 * (1 - Math.exp(-self.yearsHere / 16));
  const force = CALM_FORCE + 0.2 * native * clamp(ratio - 1, 0, 1);
  const strange = Math.min(1, Math.abs(1 - ratio) / 0.4);
  const reflex = self.bornHere ? 0 : strange * (0.12 + 0.88 * Math.exp(-self.yearsHere / 9));
  return {
    gravity: world.gravity,
    fall: clamp(Math.sqrt(EARTH / world.gravity), 0.6, 2.8),
    ease: used,
    light,
    load,
    old,
    tired,
    chill,
    low,
    slow: (1 - 0.18 * child) * (1 + 0.5 * old) * (1 + 0.75 * tired) * (1 + 0.1 * load),
    size: (1 - 0.3 * old) * (1 - 0.45 * tired) * (1 - 0.45 * Math.min(1, load)) * (1 - 0.25 * low),
    rest: clamp(0.12 + 0.42 * tired + 0.3 * load + 0.16 * old + 0.12 * low, 0, 0.75),
    tremor: 0.0022 * old * old + 0.0012 * ramp(0.6, 1, tired),
    miss: (1 - used + 0.35 * reflex) * (0.42 * light - 0.3 * clamp(ratio - 1, 0, 1)),
    sink: Math.min(1, sink),
    float: clamp(1 / Math.max(0.1, ratio) - 1, 0, 6),
    lift: clamp(Math.sqrt((CALM_FORCE - 1) / Math.max(0.27, force - ratio)), 0.8, 2.1),
    pause: 1 + 0.75 * load + 0.25 * tired,
    native,
    reflex,
    brace: clamp((load + 0.8 * old + 0.3 * tired) * (1 - 0.5 * native) * (1 - 0.6 * light), 0, 1),
    stoop: 0.5 * Math.min(1, sink) + 0.24 * old,
  };
}

/**
 * How warm it is at home, from the share of the needed power that is there. The simulation keeps no
 * temperature of the rooms; below 0.72 people put on their coats. Our own estimate.
 */
export const celsiusAtHome = (powerShare: number): number =>
  21 - 32 * clamp(0.95 - powerShare, 0, 0.8);

/** The way of a movement from 0 to 1, as it is made by this body. */
export function arrive(share: number, { miss, old }: Pick<Temper, 'miss' | 'old'>): number {
  if (share <= 0 || share >= 1) return share <= 0 ? 0 : 1;
  // The old go most of the way, look, and then go the rest of it.
  const stages = 0.74 * ease(share / 0.58) + 0.26 * ease((share - 0.52) / 0.48);
  const way = ease(share) + (stages - ease(share)) * old;
  // Too much force carries a hand beyond its goal, and too little lets it lag at the start.
  return miss >= 0
    ? way + miss * 29 * share ** 3 * (1 - share) ** 2
    : way + miss * 29 * share ** 2 * (1 - share) ** 3;
}

/** Like `during`, but the way there is that of a body with its age and its habits. */
export function doing(
  temper: Temper,
  time: number,
  from: number,
  to: number,
  rise: number,
  fall: number,
): number {
  if (time <= from || time >= to) return 0;
  const hurry = Math.min(1, (to - from) / (rise + fall));
  return (
    arrive((time - from) / (rise * hurry), temper) -
    ease((time - to + fall * hurry) / (fall * hurry))
  );
}

export interface Hop {
  /** Speed at which the feet leave the floor, in meters per second. */
  speed: number;
  height: number;
  /** How far the hips sink before the push, and the time of the push. */
  push: number;
  /** How high the heels are at the end of it, over toes that still touch the floor. */
  heel: number;
  pushSeconds: number;
  airSeconds: number;
  /** Time in which the hips sink before the push. */
  sinkSeconds: number;
  /** Way in which the knees catch the body, its time, and the time to stand up again. */
  give: number;
  giveSeconds: number;
  riseSeconds: number;
}

/** Greatest downward pull at the hips while the soles stay on the floor, as a share of the weight. */
const SAG_SHARE = 0.6;
/** `ease` over a way of 1 in a time of 1 is 5.77 at its hardest. */
const HARDEST = 5.7735;
/** Nothing pulls a body down but its weight, so on a light world even bending the knees takes time. */
const sagSeconds = (way: number, gravity: number): number =>
  Math.sqrt((HARDEST * way) / (SAG_SHARE * gravity));

/**
 * A hop from legs of a given length. On Earth and on lighter worlds legs cannot stretch any faster,
 * so the speed is the same, and height and time grow as 1/g. On heavier worlds the same force has to
 * carry the weight first, and what is left of it lifts less and less.
 */
export function hopOf(legMeters: number, temper: Temper, strength = 1): Hop {
  const { gravity } = temper;
  const push = 0.17 * legMeters;
  /** Speed that legs can stretch at, from a hop of a child on Earth: 11 cm with legs of 64 cm. */
  const quick = Math.sqrt(2 * EARTH * 0.17 * legMeters) * strength;
  // On Earth force and speed run out together. Those who grew up here are stronger.
  const force = EARTH + quick ** 2 / (2 * push) + (temper.ease === 1 ? 0.06 * EARTH : 0);
  const spare = Math.max(0.12, force - gravity);
  const speed = Math.min(quick, Math.sqrt(2 * push * spare));
  const heel = HEEL_SHARE * legMeters;
  const over = heel - SHORT_METERS;
  // The same legs catch the body with what they have left beyond its weight.
  const give = clamp(speed ** 2 / (2 * spare), 0.4 * push, 1.3 * push) * (1 + 0.25 * temper.load);
  return {
    speed,
    height: speed ** 2 / (2 * gravity),
    push,
    heel,
    pushSeconds: (2 * (push + over)) / speed,
    airSeconds: (2 * speed) / gravity,
    sinkSeconds: sagSeconds(push, gravity),
    give,
    giveSeconds: (2 * (give + over)) / speed,
    riseSeconds: Math.max(0.3, sagSeconds(give, gravity)),
  };
}

/** Rise of the heels at the end of a push, as a share of the legs. */
const HEEL_SHARE = 0.036;
/** What a leg still lacks of its full length as the toes leave the floor. */
const SHORT_METERS = 0.01;
/** Share of the speed of the hips that comes from the heels at the end. The knees do the rest. */
const HEEL_PACE = 0.65;

export interface HopMoment {
  /** Height of the hips over their usual place. */
  lift: number;
  /** Height of the toes over the floor: they only leave it in the air. */
  feet: number;
  /** Height of the heels over the toes. */
  heel: number;
  /** Share of the flight that is over: 0 before it, 1 after it. */
  flown: number;
  /** Share of the push that is over, or 0 while nobody pushes. */
  pushed: number;
  /** How far the hips have sunk, as a share of the push. */
  bent: number;
  /** Seconds since the feet are down again, or -1. */
  landed: number;
  /** Swing of a free arm: 1 far back at the end of the crouch, and 1 thrown up by the push. */
  wound: number;
  thrown: number;
}

export const hopSeconds = (hop: Hop): number =>
  hop.sinkSeconds + hop.pushSeconds + hop.airSeconds + hop.giveSeconds + hop.riseSeconds;

/** Seconds by which the free arm is ahead of the legs in a hop. */
const ARM_LEADS = 0.13;

/**
 * One hop: down, off the floor, a parabola, and down into the knees again. The hips go up in a single
 * even push. First the knees make it, and at its end the heels, so that nothing stops before the toes
 * leave the floor.
 */
export function hopAt(hop: Hop, time: number, gravity: number): HopMoment {
  const { push, heel, pushSeconds, airSeconds, speed, sinkSeconds, give, giveSeconds } = hop;
  const over = heel - SHORT_METERS;
  const moment = (values: Partial<HopMoment> & { lift: number }): HopMoment => ({
    feet: 0,
    heel: 0,
    flown: 0,
    pushed: 0,
    bent: Math.max(0, -values.lift / push),
    landed: -1,
    wound: 0,
    thrown: 0,
    ...values,
  });
  // The arm starts before the legs, and swings on after the feet have left. A sleeve is no whip.
  const armed = time - sinkSeconds;
  const wound = 1 - ease((armed + ARM_LEADS) / (0.85 * pushSeconds + ARM_LEADS));
  const swung = ease((armed - 0.1 * pushSeconds) / (0.9 * pushSeconds + ARM_LEADS));
  let t = time;
  if (t <= 0) return moment({ lift: 0 });
  if (t < sinkSeconds) {
    const sunk = ease(t / sinkSeconds);
    return moment({ lift: -push * sunk, wound: sunk * wound });
  }
  t -= sinkSeconds;
  if (t < pushSeconds) {
    const pushed = t / pushSeconds;
    const share = Math.min(1, heel / (HEEL_PACE * (push + over)));
    return moment({
      lift: -push + (push + over) * pushed ** 2,
      heel: heel * clamp((pushed - 1 + share) / share, 0, 1) ** 2,
      pushed,
      wound,
      thrown: swung,
    });
  }
  t -= pushSeconds;
  // Knees are stretched out in the air, and are bent a little again to meet the floor.
  const stretch = Math.min((3 * SHORT_METERS) / ((1 - HEEL_PACE) * speed), airSeconds / 2);
  if (t < airSeconds) {
    const lift = over + speed * t - (gravity * t * t) / 2;
    const near = Math.max(1 - t / stretch, 1 - (airSeconds - t) / stretch, 0);
    const feet = lift - heel + SHORT_METERS * near ** 3;
    return moment({ lift, feet: Math.max(0, feet), heel, flown: t / airSeconds, thrown: swung });
  }
  t -= airSeconds;
  const down = {
    flown: 1,
    landed: t,
    heel: heel * clamp(1 - (t * HEEL_PACE * speed) / (2 * heel), 0, 1) ** 2,
    thrown: swung * (1 - ease(t / (giveSeconds + 0.4 * hop.riseSeconds))),
  };
  if (t < giveSeconds)
    return moment({ lift: over - (give + over) * (1 - (1 - t / giveSeconds) ** 2), ...down });
  return moment({ lift: -give * (1 - ease((t - giveSeconds) / hop.riseSeconds)), ...down });
}
