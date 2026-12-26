/**
 * Which step somebody takes. Nothing here is a style: speed, step, ground contact, and bend of the
 * knee follow from weight, legs, load, age, and practice.
 *
 * Sources of the shape of the curves:
 * - Alexander and Jayes 1983: animals of any size move alike at the same Froude number, v^2/(gL).
 * - Kram, Domingo, and Ferris 1997: people change from walking to running near a Froude number of
 *   0.5, also in simulated weak gravity (somewhat later when it is very weak).
 * - Farley and McMahon 1992: in weak gravity running becomes cheap much faster than walking.
 * - Apollo surface films: trunk tipped forward, a lope with flat landings, long skids to a stop.
 * - Donelan and Kram 1997: in simulated weak gravity walkers keep nearly the steps of Earth.
 * - Studies of load carrying: shorter steps, longer double support, trunk forward, slower.
 * All numbers without a source next to them are our own estimates, tuned by eye against those.
 */
import { clamp, ease, lerp, lot, SIZE } from './skeleton.ts';
import { heightOf, outlineOf } from './stature.ts';
import type { BodySelf, BodyWorld } from './traits.ts';

export const EARTH_GRAVITY = 9.81;
/** From the hip joint to the ground, standing straight. */
export const LEG = SIZE.thigh + SIZE.shin + SIZE.ankle;

/** From hip to ankle when the knee is bent by some degrees. */
export function legBent(degrees: number): number {
  const { thigh, shin } = SIZE;
  const cos = Math.cos((degrees * Math.PI) / 180);
  return Math.sqrt(thigh * thigh + shin * shin + 2 * thigh * shin * cos);
}

/** Body weights of Earth that somebody carries there with a pack. Postures are tuned at that load. */
export const CARRIED = 1.25;

/** What a person brings to every step. */
export interface Habits {
  key: number;
  /**
   * Size of the legs, and of all other bones, compared with the figure of 1.75 m. The motion is
   * planned for that figure and scaled.
   */
  scale: number;
  /** Size of the helmet next to those bones. That of a child is large. */
  helmet: number;
  /** Gravity as the figure of 1.75 m has to feel it, so that a scaled one falls like a real one. */
  gravity: number;
  kilograms: number;
  /** Weight here with everything that is carried, compared with the bare body on Earth. */
  load: number;
  /** 0 up to the weight of somebody on Earth with a pack, 1 where every step is hard work. */
  heavy: number;
  /** 0 on Earth, close to 1 where weight is almost gone. */
  lightness: number;
  /** 0 to 1: years that have gone into the joints, childhood, spring in the step, wear by work. */
  old: number;
  child: number;
  bounce: number;
  tired: number;
  /**
   * What age and tiredness make of the posture under this load, from 0. Knees and backs that have lost
   * strength give way to weight, so somebody old stands straighter on Mars than on a heavy world.
   */
  bowed: number;
  weary: number;
  /** 1 on the first day under this weight, gone after some years. */
  habit: number;
  /** What the body has learned to make of this weight. 1 for whoever has never known another. */
  skill: number;
  /** Damage that years under too much weight have done to one knee, and the side of that knee. */
  wear: number;
  sore: 1 | -1;
  /** How stiffly an arm is held against its own weight, in newton meters for a radian. */
  tone: number;
  /** Angle by which the pack behind the back tips the trunk forward. */
  packLean: number;
  /** Speed on a free way, in meters per second for the figure of 1.75 m. */
  speed: number;
  /** Turning and braking need friction. */
  grip: number;
}

export function habitsOf(self: BodySelf, world: BodyWorld): Habits {
  const { key, ageYears, bornHere, yearsHere, female } = self;
  const { scale, stature } = outlineOf(self, world.gravity);
  const tall = heightOf(self, world.gravity);
  const child = 1 - ease(5, 17, ageYears);
  const old = ease(48, 84, ageYears);
  const tired = clamp(self.tired * 0.85 + (1 - self.health) * 0.35, 0, 1);
  const bodyKilograms = (female ? 62 : 74) * tall ** 2.3 * (0.94 + 0.16 * lot(key, 2)) * 1.06;
  const kilograms = bodyKilograms + self.suitKilograms;
  const g = world.gravity;
  const load = (kilograms * g) / (bodyKilograms * EARTH_GRAVITY);
  const bears = clamp(load / CARRIED, 0.3, 1.2);
  const heavy = clamp((load - 1.5) / 1.3, 0, 1);
  const lightness = clamp(1 - g / EARTH_GRAVITY, 0, 1);
  // Walking under a new weight is learned within months. To make something of it takes decades.
  const habit = bornHere ? 0 : Math.exp(-yearsHere / 1.4);
  const skill = bornHere ? 1 : 0.8 * (1 - Math.exp(-yearsHere / 9));
  // Joints wear with the weight on them times the years, and less in those who grew up with it.
  // The scale is an estimate from how much more often heavy workers have worn knees.
  const underLoad = bornHere ? 0.35 * Math.max(0, ageYears - 12) : yearsHere;
  const wear = 1 - Math.exp((-Math.max(0, load - 1.15) * underLoad) / 32);
  const youth = 1 - ease(16, 42, ageYears);
  const bounce = clamp(
    0.55 * youth + 0.35 * (self.morale - 0.5) + 0.25 * skill - 0.8 * tired - 0.5 * old,
    0,
    1,
  );

  // People keep to 1.3 m/s where they can. Less weight takes the push out of a walk, but it lets
  // whoever knows how to use it lope faster than anybody on Earth cares to walk.
  let speed = 1.3 * (g / EARTH_GRAVITY) ** 0.22 * Math.sqrt(scale);
  speed *= 1 + skill * lightness * (1 - 0.6 * old);
  speed /= 1 + 0.55 * Math.max(0, load - 1.25);
  // Legs that have carried it for years are strong. They pay for the way with it, not with a stoop.
  speed *= 1 + 0.5 * skill * heavy * (1 - 0.7 * old);
  speed *= 1 - 0.41 * old;
  speed *= 1 - 0.34 * tired;
  speed *= 1 - 0.22 * wear * (1 - 0.5 * old);
  speed *= 1 - 0.14 * habit;
  speed *= 0.94 + 0.12 * lot(key, 3);
  const packShare = self.suitKilograms / kilograms;
  return {
    key,
    scale,
    helmet: stature.helmet / stature.joints,
    gravity: g / scale,
    kilograms,
    load,
    heavy,
    lightness,
    old,
    child,
    bounce,
    tired,
    bowed: old * bears,
    weary: tired * bears,
    habit,
    skill,
    wear,
    sore: lot(key, 4) > 0.5 ? 1 : -1,
    // Half a guess: loose shoulders give way at about 1 N m. Practice loosens them, and age stiffens
    // them. Whoever is worn out holds nothing up any more, so their arms dangle.
    tone: (1 - 0.35 * skill) * (1 + 0.8 * old) * (1 - 0.75 * tired) * (1 + 0.3 * child),
    packLean: 0.22 * packShare,
    speed: speed / scale,
    grip: world.footing === 'ice' ? 0.35 : 1,
  };
}

/**
 * The knee of a leg that takes over the weight, in degrees: how it meets the ground, how far it gives
 * way, and how straight it gets again before the next foot lands. `lowest` and `highest` are shares of
 * the step.
 */
export interface Yielding {
  meets: number;
  gives: number;
  stands: number;
  lowest: number;
  highest: number;
}

/** One step at a speed, in the measures of the figure of 1.75 m. */
export interface Gait {
  speed: number;
  /** Distance and seconds from one touchdown to the next. */
  step: number;
  seconds: number;
  /** Seconds that a foot stays on the ground. Longer than a step in walking, shorter in a lope. */
  contact: number;
  /** What the standing knee does under the weight, in walking. */
  knee: Yielding;
  /** How much of a lope's push comes early, and how flat it is. See `Thrust`. */
  early: number;
  flat: number;
  halfWidth: number;
  /** Toe up at touchdown, and heel up at the end of the push, in radians. */
  strike: number;
  pushOff: number;
  /** Shares of the contact in which the sole comes down, and in which the heel leaves the ground. */
  landing: number;
  rolling: number;
  /** How high the foot is carried over the ground. */
  clearance: number;
  /** Longest leg at a touchdown. */
  reach: number;
  /** How far in front of the ankle the ground carries the body, on average over a contact. */
  under: number;
  /** 0 is a walk, 1 a lope with flight. */
  flight: number;
}

/** Seconds that a leg needs to swing through by its own weight: half a period of a pendulum. */
export const swingSeconds = (gravity: number): number =>
  Math.PI * Math.sqrt((0.62 * LEG) / gravity);

/**
 * A body leaves the ground a few centimeters higher than it came down, because the leg that pushes is
 * on its toes. In meters, times the 4 to 5 that belong to the shape of a push. See `thrustAt`.
 */
const LEAVES_HIGHER = 0.14;

/**
 * Whoever is heavy, old, or tired walks slowly, but each in a way of their own. Weight makes steps
 * short, quick, wide, and flat. Age makes them short and careful at nearly the old rhythm. Tiredness
 * leaves the length and takes the rhythm: long, slow, dragging steps. None of the three takes the
 * weight away or adds to it: what is thrown up on Mars hangs there as long as anything else.
 *
 * Whoever `holdsOn`, against wind or to stand still, takes care not to be thrown up.
 */
export function gaitAt(habits: Habits, wanted: number, holdsOn = false): Gait {
  const { gravity, load, heavy, old, tired, habit, skill, child, bounce, bowed, weary } = habits;
  const speed = Math.max(0.12, wanted);
  const pace = speed / Math.sqrt(gravity * LEG);

  // A walk. 0.7 m at 1.3 m/s on Earth. In weak gravity people walk with nearly the steps of Earth,
  // a little longer and slower (Donelan and Kram 1997), not with those of a slow pendulum. In strong
  // gravity the leg swings through faster by itself, and the body falls faster onto the next one, so
  // the rhythm comes close to that of a pendulum: 1 / sqrt(g).
  let stride =
    0.7 *
    Math.sqrt(speed / 1.3) *
    (EARTH_GRAVITY / gravity) ** (gravity > EARTH_GRAVITY ? 0.5 : 0.1);
  stride *= (1 - 0.26 * old) * (1 - 0.13 * heavy) * (1 - 0.04 * tired) * (1 - 0.08 * habit);
  stride = Math.min(stride, 1.05 * LEG);
  const walking = stride / speed;
  let duty = 0.5 + 0.3 * clamp(0.82 - pace, 0, 0.6);
  duty = Math.min(0.75, duty + 0.045 * old + 0.035 * tired + 0.005 * heavy + 0.02 * habit);

  // A lope. The legs throw the body up at much the same speed everywhere, and gravity decides how
  // long it stays there. With practice people wait for the ground instead of reaching for it. It
  // begins with the rhythm of the walk, so nobody has to hurry in order to fly.
  const effort = Math.min(1, 0.6 + (0.4 * speed) / habits.speed);
  const usual =
    (0.34 + 0.18 * skill + 0.05 * bounce) * (1 - 0.42 * old) * (1 - 0.14 * tired) * effort;
  // Where an ordinary push lasts for almost a fifth of a second in the air, nobody keeps both feet
  // from leaving the ground, however weak they are. On Earth it lasts less than a tenth.
  const hangs = holdsOn ? 0 : ease(0.178, 0.185, (2 * (0.34 + 0.18 * skill)) / gravity);
  const flight = Math.max(hangs, ease(0.66, 0.78, pace + 0.07 * skill - 0.12 * old - 0.1 * tired));
  // Weak legs take longer to push the weight up, and throw it less far. Old ones do it with a short
  // even push on stiff knees. Worn-out ones give in first, and it takes them long to come up again.
  const frail = Math.min(1, old + 0.8 * tired);
  const contactLoping = clamp((0.4 + 0.04 * skill) / speed, 0.18, 0.36 + 0.1 * old + 0.26 * tired);
  const least = 0.5 * gravity * Math.max(0, walking - contactLoping);
  const thrown = clamp(least, usual, 1.15 * usual) + 0.12 * skill * (1 - frail);
  const loping = contactLoping + Math.min((2 * thrown) / gravity, 0.85);

  const seconds = lerp(walking, loping, flight);
  const contact = lerp(2 * duty * walking, contactLoping, flight);
  const step = speed * seconds;
  // Measured knees meet the ground at 5 to 10 degrees, give way to about 18, and are nearly straight
  // when the body passes (Perry 1992). The path of the hips follows from that. A leg is a spring:
  // more weight presses it deeper, and it takes longer to push the weight up again. Old legs stay
  // bent and let nothing fall on them. Tired ones give way late, and hardly come up again.
  const fast = clamp(pace / 0.45, 0.3, 1);
  const pressed = clamp((load - 0.75) / 1.6, 0, 1.4);
  const knee: Yielding = {
    meets: 9 + 5 * heavy + 9 * bowed + 2 * weary,
    gives:
      9 +
      5 * heavy +
      9 * bowed +
      2 * weary +
      (7 * fast + 19.5 * pressed * (1 - 0.25 * skill) + 9 * weary) * (1 - 0.8 * old),
    stands: 8 + 4 * heavy + 20 * bowed + 5 * weary,
    lowest: 0.2 + 0.05 * tired + 0.08 * heavy,
    highest: 0.68 + 0.12 * heavy + 0.1 * tired,
  };
  const bent = 12.5 + 2 * heavy + 6 * bowed + 4 * weary;
  return {
    speed,
    step,
    seconds,
    contact,
    knee,
    early: Math.min(0.42, LEAVES_HIGHER / (gravity * seconds * contact)),
    // A slow push is nearly even, or the body would sink into its knees. A quick one is a kick.
    flat:
      lerp(0.45, 0.62, clamp((contactLoping - 0.34) / 0.12, 0, 1)) +
      0.26 * old * (1 - tired) +
      0.06 * tired,
    halfWidth: 0.056 + 0.03 * old + 0.016 * tired + 0.052 * heavy + 0.026 * habit + 0.022 * child,
    strike:
      lerp(0.36, 0.1, flight) *
      clamp(stride / 0.7, 0.2, 1) *
      (1 - 0.7 * old) *
      (1 - 0.35 * tired) *
      // Small feet come down nearly flat. The roll from heel to toe is learned.
      (1 - 0.35 * child) *
      (1 - 0.6 * heavy),
    pushOff:
      lerp(clamp(0.78 * (stride / 0.7) ** 0.8, 0.12, 0.9), clamp(step, 0.3, 0.7), flight) *
      (1 - 0.5 * old) *
      (1 - 0.2 * tired) *
      (1 - 0.35 * heavy),
    landing: 0.16 * (1 - 0.45 * heavy) * (1 - 0.3 * tired),
    rolling: lerp(0.42 * (1 - 0.25 * heavy), 0.62, flight),
    clearance:
      0.065 * (1 - 0.88 * tired) * (1 - 0.5 * old) * (1 - 0.45 * heavy) +
      0.02 * bounce +
      0.02 * flight,
    reach: legBent(lerp(bent, 18 + 0.4 * bent - 6 * old * (1 - tired), flight)),
    under: lerp(0.075, 0.09, flight),
    flight,
  };
}
