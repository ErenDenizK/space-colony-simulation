/**
 * Which step somebody takes. Nothing here is a style: speed, step, ground contact, and bend of the
 * knee follow from weight, legs, load, age, and practice.
 *
 * Sources of the shape of the curves:
 * - Alexander and Jayes 1983: animals of any size move alike at the same Froude number, v^2/(gL).
 * - Kram, Domingo, and Ferris 1997: people change from walking to running near a Froude number of
 *   0.5, also in simulated weak gravity (somewhat later when it is very weak).
 * - Farley and McMahon 1992: in weak gravity running becomes cheap much faster than walking.
 * - Minetti 1998: skipping, useless on Earth, is the natural fast gait on the Moon.
 * - Apollo surface films: trunk tipped forward, a lope with flat landings, long skids to a stop.
 * - Studies of load carrying: shorter steps, longer double support, trunk forward, slower.
 * All numbers without a source next to them are our own estimates, tuned by eye against those.
 */
import { clamp, ease, lerp, lot, SIZE } from './skeleton.ts';
import type { BodySelf, BodyWorld } from './traits.ts';

export const EARTH_GRAVITY = 9.81;
/** From the hip joint to the ground, standing straight. */
export const LEG = SIZE.thigh + SIZE.shin + SIZE.ankle;
/** Longest leg from hip to ankle. A suited knee never locks. */
const STRAIGHT = 0.988 * (SIZE.thigh + SIZE.shin);

/** What a person brings to every step. */
export interface Habits {
  key: number;
  /** Size compared with the figure of 1.75 m. The motion is planned for that figure and scaled. */
  scale: number;
  /** Gravity as the figure of 1.75 m has to feel it, so that a scaled one falls like a real one. */
  gravity: number;
  kilograms: number;
  /** Weight here with everything that is carried, compared with the bare body on Earth. */
  load: number;
  /** 0 on Earth, close to 1 where weight is almost gone. */
  lightness: number;
  /** 0 to 1: years that have gone into the joints, childhood, spring in the step, wear by work. */
  old: number;
  child: number;
  bounce: number;
  tired: number;
  /** 1 on the first day under this weight, gone after some years. */
  habit: number;
  /** 1 for whoever has never known another weight. */
  native: number;
  /** Angle by which the pack behind the back tips the trunk forward. */
  packLean: number;
  /** Speed on a free way, in meters per second for the figure of 1.75 m. */
  speed: number;
  /** Turning and braking need friction. */
  grip: number;
}

/** Height of a person compared with the figure of 1.75 m. Rounded growth curve of both sexes. */
export function statureOf({ key, female, ageYears }: BodySelf): number {
  const grown = (female ? 0.945 : 1.005) * (0.965 + 0.07 * lot(key, 1));
  const child = 0.42 + 0.58 * clamp((ageYears + 0.6) / 17.5, 0, 1) ** 0.82;
  const shrunk = 1 - 0.025 * ease(60, 90, ageYears);
  return grown * child * shrunk;
}

export function habitsOf(self: BodySelf, world: BodyWorld): Habits {
  const { key, ageYears, bornHere, yearsHere, female } = self;
  const scale = statureOf(self);
  const child = 1 - ease(5, 17, ageYears);
  const old = ease(50, 86, ageYears);
  const tired = clamp(self.tired * 0.85 + (1 - self.health) * 0.35, 0, 1);
  const bodyKilograms = (female ? 62 : 74) * scale ** 2.3 * (0.94 + 0.16 * lot(key, 2)) * 1.06;
  const kilograms = bodyKilograms + self.suitKilograms;
  const g = world.gravity;
  const load = (kilograms * g) / (bodyKilograms * EARTH_GRAVITY);
  const lightness = clamp(1 - g / EARTH_GRAVITY, 0, 1);
  // Walking under a new weight is learned within weeks, but falls back when attention does.
  const habit = bornHere ? 0 : Math.exp(-yearsHere / 1.4);
  const native = bornHere ? 1 : 0.45 * (1 - Math.exp(-yearsHere / 9));
  const youth = 1 - ease(16, 42, ageYears);
  const bounce = clamp(
    0.55 * youth + 0.35 * (self.morale - 0.5) + 0.25 * native - 0.8 * tired - 0.5 * old,
    0,
    1,
  );

  const legSpeed = Math.sqrt(g * LEG * scale);
  /** Alike at the same Froude number: a stroll of 0.25 on every world. */
  const alike = 0.5 * legSpeed;
  /** But there is work to do, and light bodies can afford to hurry. */
  const wish = 1.25 * Math.sqrt(scale);
  let speed = alike + (wish - alike) * (0.45 + 0.5 * lightness ** 2);
  speed /= 1 + 0.75 * Math.max(0, load - 1);
  speed *= 1 + 0.3 * native * lightness;
  speed *= 1 - 0.36 * old;
  speed *= 1 - 0.32 * tired;
  speed *= 1 - 0.16 * habit * (1 - 0.7 * lightness);
  speed *= 0.94 + 0.12 * lot(key, 3);
  const packShare = self.suitKilograms / kilograms;
  return {
    key,
    scale,
    gravity: g / scale,
    kilograms,
    load,
    lightness,
    old,
    child,
    bounce,
    tired,
    habit,
    native,
    packLean: 0.22 * packShare,
    speed: speed / scale,
    grip: world.footing === 'ice' ? 0.35 : 1,
  };
}

/** One step at a speed, in the measures of the figure of 1.75 m. */
export interface Gait {
  speed: number;
  /** Distance and seconds from one touchdown to the next. */
  step: number;
  seconds: number;
  /** Seconds that a foot stays on the ground. Longer than a step in walking, shorter in a lope. */
  contact: number;
  /** How much higher the body is over the standing leg than between two legs, in walking. */
  rise: number;
  /** 0 when all steps are equal. Otherwise steps come in pairs, a short and a long one. */
  skip: number;
  halfWidth: number;
  /** Toe up at touchdown, and heel up at the end of the push, in radians. */
  strike: number;
  pushOff: number;
  /** Share of the contact in which the heel is already leaving the ground. */
  rolling: number;
  /** How high the foot is carried over the ground. */
  clearance: number;
  /** Longest leg, which says how far the knees stay bent. */
  reach: number;
  /** 0 is a walk, 1 a lope with flight. */
  flight: number;
}

/** Seconds that a leg needs to swing through by its own weight: half a period of a pendulum. */
export const swingSeconds = (gravity: number): number =>
  Math.PI * Math.sqrt((0.62 * LEG) / gravity);

export function gaitAt(habits: Habits, wanted: number): Gait {
  const { gravity, load, old, tired, habit, native, child, bounce, lightness } = habits;
  const speed = Math.max(0.12, wanted);
  const unit = Math.sqrt(gravity * LEG);
  const pace = speed / unit;
  const heavy = clamp((load - 1.2) / 1.6, 0, 1);
  // On Earth: 0.7 m at 1.33 m/s, and steps grow with a little more than the root of the speed.
  let step = LEG * 0.78 * (pace / 0.447) ** 0.56;
  step *= (1 - 0.17 * old) * (1 - 0.12 * tired) * (1 - 0.1 * heavy);
  step *= 1 + 0.08 * native * lightness - 0.1 * habit;
  step = Math.min(step, 1.42 * LEG);
  const flight = ease(0.72, 0.98, pace + 0.05 * native);
  // Whoever grew up here lets two quick steps share one leap. One bounce then has to last for both,
  // so the steps are quicker, or the body would sink too far between two leaps.
  const skip = flight > 0.5 && native > 0.6 ? 0.2 * flight : 0;
  if (skip > 0) step *= 1 - 0.27 * flight;
  const seconds = step / speed;
  let share = pace < 0.8 ? 0.5 + 0.4 * (0.8 - pace) : 0.5;
  share += 0.045 * old + 0.03 * tired + 0.03 * heavy;
  // The less a body weighs, the longer one push carries it.
  share = lerp(Math.min(share, 0.74), lerp(0.36, 0.23, lightness), flight);
  const contact = 2 * share * seconds;
  // Over a straight leg the body rises like an upside-down pendulum. Knees and ankles take away a
  // fifth. Measured walkers rise about 4 cm at 1.3 m/s.
  const arch = (0.8 * step * step) / (8 * LEG);
  const rise = arch * (1 + 0.35 * bounce - 0.5 * tired - 0.4 * old - 0.3 * heavy);
  return {
    speed,
    step,
    seconds,
    contact,
    rise,
    skip,
    halfWidth: 0.058 + 0.028 * old + 0.022 * tired + 0.05 * heavy + 0.028 * habit + 0.014 * child,
    strike:
      lerp(0.36, 0.1, flight) * clamp(step / 0.7, 0.2, 1) * (1 - 0.62 * old) * (1 - 0.45 * tired),
    pushOff:
      clamp(0.86 * (step / 0.7) ** 0.8, 0.12, 1.02) *
      (1 - 0.42 * old) *
      (1 - 0.3 * tired) *
      (1 - 0.25 * heavy),
    rolling: lerp(0.46, 0.6, flight),
    clearance:
      0.055 * (1 - 0.72 * tired) * (1 - 0.55 * old) * (1 - 0.35 * heavy) +
      0.03 * bounce +
      0.06 * flight,
    reach: STRAIGHT * (1 - 0.055 * heavy - 0.01 * old - 0.022 * tired - 0.015 * flight),
    flight,
  };
}
