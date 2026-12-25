/**
 * What somebody intends, step by step, before it is known whether legs and ground allow it: when to set
 * off, how fast to go, where to slow down, and where to stop.
 */
import { type Gait, gaitAt, type Habits, LEG, legBent, swingSeconds } from './gait.ts';
import { type Wind } from './gusts.ts';
import { chance, clamp, ease, lerp, lot } from './skeleton.ts';
import { MIDDLE } from './beats.ts';
import { type Way } from './way.ts';

/** The farthest that anybody turns from one foot to the other, in radians. */
const TURN_PER_STEP = 0.62;

/** Speed upward, in meters per second, that a push meant for the weight of Earth gives at most. */
const TOO_HARD = 0.5;

/** Share of the weight that a gust may press with before people stop to wait. An estimate. */
const GIVES_UP = 0.225;
/** They do not wait long: after such a while they fight for a step, or lose one. */
const BRACED_SECONDS = 0.6;
/** Whoever has fought for that many steps stops choosing the moment, and goes on bent low. */
const MOST_FIGHTS = 36;
/** Pushed by that share of the weight, somebody who tries a step ends up behind where they were. */
const LOSES_GROUND = 0.27;
/** Share of the weight, and pressure in pascals, from which on an arm goes up before the visor. */
const GUARDS_AT = 0.13;
const HURTS_AT = 130;

/** Meters that the body gets ahead while the first foot is on its way. */
const FIRST_STEP = 0.4;

/** What a step or a while of standing should be. The solver turns a list of them into beats. */
export interface Draft {
  seconds: number;
  gait: Gait;
  /** False for a while in which the weight is carried evenly, as in standing. */
  bounces: boolean;
  distance: number;
  speed: number;
  side: 1 | -1;
  /** A foot comes down at the beginning. */
  lands: boolean;
  /** This foot comes down beside the other one, to stand. */
  stands: boolean;
  /** Both feet stay where they are, one far behind the other, until a gust is over. */
  braces: boolean;
  /** Where the weight is at the beginning: 1 is over the left foot. */
  over: number;
  /** Nobody steps beyond the place where they stop. */
  until: number;
  rest: number;
  spread: number;
  lookAside: number;
  lookDown: number;
  loose: number;
  strap: number;
  widen: number;
  /** An arm before the visor, and how much of the body gives way to each shove of the wind. */
  guard: number;
  brace: number;
  /** This foot is dragged along the ground instead of being lifted. */
  scuffs: boolean;
  /** How far the trunk falls before it is caught, besides what every step does. */
  trips: number;
  /** How far too hard the push of this step is for the weight, from 0 to 1. */
  leap: number;
}

export interface PlanOptions {
  way: Way;
  /** Places where the walker comes to a stand, with the seconds and the reason. */
  stops: readonly Stop[];
  wind: Wind;
  height: (x: number, z: number) => number;
  /** No chance, no pauses: the same step again and again. */
  even: boolean;
  /** The end is the beginning again, so both have to be the same moment. */
  loops: boolean;
}

export interface Stop {
  at: number;
  seconds: number;
  rest: boolean;
}

/** Speed at which the air costs as much strength as the way itself. An estimate. */
export function speedInWind(speed: number, along: number): number {
  return along < 0
    ? speed / (1 + 2.4 * -along)
    : speed * (1 + 0.25 * Math.min(1, along * 3)) - speed * Math.min(0.4, along * along * 2);
}

/**
 * Share of the speed that is left on a slope: 0.1 rises a meter in ten. Hiking function of Tobler
 * 1993, with the plain as 1.
 */
const speedOnSlope = (slope: number): number =>
  Math.exp(-3.5 * (Math.abs(clamp(slope, -0.6, 0.6) + 0.05) - 0.05));

export function draftWalk(
  habits: Habits,
  { way, stops, wind, height, even }: PlanOptions,
): Draft[] {
  const { key, gravity, tired, habit, lightness, skill, old, grip, wear } = habits;
  const chanceOf = (place: number): number => (even ? 0 : chance(key, place));
  const cruise = gaitAt(habits, habits.speed);
  // Whoever leans can speed up and slow down by that share of gravity, and no more. Whoever flies has
  // less time for it, because only the ground can be pushed against.
  const pushes = Math.min(1, (1.8 * cruise.contact) / cruise.seconds);
  const start = Math.min(1.1, gravity * grip * lerp(0.17, 0.27, skill)) * (1 - 0.4 * old) * pushes;
  const brake = Math.min(1.2, gravity * grip * lerp(0.19, 0.26, skill)) * (1 - 0.35 * old) * pushes;
  const drafts: Draft[] = [];
  const firstSide: 1 | -1 = lot(key, 20) > 0.5 ? 1 : -1;
  const unit = Math.sqrt(LEG / gravity);
  /** Where little weight pulls a body down again, everything that it does in a storm takes longer. */
  const heavily = clamp(Math.sqrt(8 / gravity), 0.85, 2);
  const standing = gaitAt(habits, 0.3 * habits.speed, true);
  let clock = 0;
  let count = 0;
  let until = 0;
  const add = (draft: Partial<Draft> & Pick<Draft, 'seconds' | 'distance' | 'speed'>): void => {
    drafts.push({
      gait: standing,
      bounces: false,
      side: firstSide,
      lands: false,
      stands: false,
      braces: false,
      over: 0,
      until,
      rest: 0,
      spread: 0,
      lookAside: 0,
      lookDown: 0,
      loose: 0,
      strap: 0,
      widen: 0,
      guard: 0,
      brace: 0,
      scuffs: false,
      trips: 0,
      leap: 0,
      ...draft,
    });
    clock += draft.seconds;
  };
  /**
   * A while on both feet: the weight on one leg and then on the other, a look around, a hand on the
   * strap; or bent over to catch breath.
   */
  const stand = (stop: Stop, distance: number): void => {
    const parts = Math.max(1, Math.round(stop.seconds / (stop.rest ? 1.6 : 1.15)));
    let leg = lot(key, 3000 + drafts.length) > 0.5 ? 1 : -1;
    let hand = 0;
    for (let i = 0; i < parts; i += 1) {
      const place = 3100 + 10 * drafts.length;
      const settled = !stop.rest && i > 0;
      // People change legs every few seconds, sooner when these hurt.
      if (i > 1 && lot(key, place) < 0.3 + 0.3 * tired + 0.3 * wear) leg = -leg;
      if (i > 1 && lot(key, place + 1) < 0.5) hand = lot(key, place + 2) < 0.5 ? 1 : 0;
      const firm = 0.75 + 0.25 * lot(key, place + 3);
      add({
        seconds: stop.seconds / parts,
        distance,
        speed: 0,
        over: settled ? 0.62 * firm * leg : stop.rest && i > 0 ? 0.15 * leg : 0,
        loose: settled ? firm * leg : 0,
        strap: settled && i + 1 < parts ? hand : 0,
        rest: stop.rest && i > 0 ? 1 : 0,
        lookAside: settled ? 0.75 * chance(key, place + 7) : 0,
        lookDown: stop.rest && i > 0 ? 0.25 : settled ? 0.12 * chance(key, place + 8) : 0,
      });
    }
  };

  stops.forEach((stop, stopIndex) => {
    until = stop.at;
    stand(stop, stop.at);
    const goal = stops[stopIndex + 1];
    until = goal?.at ?? stop.at;
    if (!goal) return;
    const mood = 1 + 0.05 * chanceOf(40 + stopIndex);
    /** How fast it may be at a place: the way ahead bends, ends, or blows against the chest. */
    const limit = (distance: number): number => {
      const { x, z, heading, curve } = way.at(distance);
      const [aheadX, aheadZ] = [x + 0.8 * Math.sin(heading), z + 0.8 * Math.cos(heading)];
      const slope = (height(aheadX, aheadZ) - height(x, z)) / 0.8;
      const push =
        wind.answer(clock) *
        (Math.sin(heading) * wind.toward[0] + Math.cos(heading) * wind.toward[1]);
      let speed = speedInWind(habits.speed, push) * speedOnSlope(slope) * mood;
      speed *= 1 - Math.min(0.5, 0.9 * wind.answer(clock) * (Math.abs(curve) > 0 ? 1.4 : 1));
      // Whoever is worn out falls back, notices it, and pulls themselves together again.
      const ebb = Math.sin((clock / (9 + 4 * lot(key, 42)) + lot(key, 43)) * Math.PI * 2);
      speed *= 1 - 0.24 * tired * tired * (1 + ebb) ** 1.5;
      for (const { from, to, radius } of way.bends) {
        if (distance > to || from - distance > 9) continue;
        const slow = Math.min(
          Math.sqrt(0.2 * gravity * grip * radius),
          (TURN_PER_STEP * radius) / cruise.seconds,
        );
        const free = Math.max(0, from - distance);
        speed = Math.min(speed, Math.sqrt(slow * slow + 2 * brake * free));
      }
      // Nobody goes faster than they can stop within a few steps, on ice least of all.
      speed = Math.min(speed, Math.sqrt((2 * brake * 3.2) / pushes));
      const left = Math.max(0, goal.at - distance);
      return Math.min(speed, Math.sqrt(2 * brake * left + 0.01));
    };
    /** Share of the weight that the wind presses with against the chest. */
    const againstAt = (distance: number): number => {
      const { heading } = way.at(distance);
      const along = Math.sin(heading) * wind.toward[0] + Math.cos(heading) * wind.toward[1];
      return along < -0.4 ? wind.answer(clock) : 0;
    };
    let distance = stop.at;
    let side = firstSide;
    // The weight goes over one foot before the other can leave the ground.
    const shift = clamp(1.7 * unit, 0.3, 0.95) * (1 + 0.4 * old + 0.25 * tired);
    add({ seconds: shift, distance, speed: 0 });
    const lift = Math.min(1.15 * swingSeconds(gravity), 1.2 * cruise.seconds);
    const first = Math.min(limit(distance), start * (lift + shift * 0.4), 0.5 * habits.speed);
    let speed = 0.3 * first;
    distance += 0.35 * speed * shift;
    // The leg that stays behind can span only so much.
    const setsOff = Math.min(lift, FIRST_STEP / ((speed + first) / 2));
    add({ seconds: setsOff, distance, speed, over: -side * 0.72 });
    distance += ((speed + first) / 2) * setsOff;
    speed = first;

    let startle = 0;
    let braced = GIVES_UP;
    let patience = 1;
    let guarded = 0;
    let fights = 0;
    let gaveGround = false;
    let stumbles = false;
    for (let tries = 0; tries < 4000; tries += 1) {
      const left = goal.at - distance;
      if (left < 0.4 && (left < 0.16 || left < 0.6 * speed * lift + 0.1)) break;
      const place = 100 + count;
      // Nobody gains ground against the peak of a storm. They wait, one foot far behind, until it
      // lets go of them for a moment or they lose their patience.
      const against = againstAt(distance);
      const waits = against > braced && fights < MOST_FIGHTS;
      if (against > GUARDS_AT && wind.felt(clock) > HURTS_AT) guarded = 4;
      const guard = guarded > 0 ? 1 : 0;
      if (count > 1 && left > 1 && waits && patience > 0 && speed < 0.42 * habits.speed) {
        // The wind takes the last of the speed, so the foot in front stays under the body.
        const before = drafts.at(-1)!;
        if (before.brace < 1) distance = lerp(before.distance, distance, 0.25);
        patience -= 1;
        // The weight goes back and forth between the feet.
        const sways = 0.05 * chance(key, place + 6000 + patience);
        const seconds = BRACED_SECONDS * heavily * (0.85 + 0.3 * lot(key, place + 6100 + patience));
        add({ seconds, distance: distance + sways, speed: 0, side, braces: true, guard, brace: 1 });
        speed = 0.12 * habits.speed;
        braced = GIVES_UP - 0.07;
        continue;
      }
      guarded -= 1;
      if (patience === 0 && waits && count > 1 && left > 1) {
        // A long low step with the foot from behind. In the worst gusts the front one, on which little
        // weight rests, has to catch the body behind the other instead.
        const lost: boolean =
          !gaveGround &&
          drafts.at(-1)!.braces &&
          against > LOSES_GROUND &&
          distance - stop.at > 1 &&
          lot(key, place + 6400) < 0.6;
        gaveGround = lost;
        fights += 1;
        const own = 0.8 + 0.4 * lot(key, place + 6200);
        const gains = lost ? -0.2 * own : 0.36 * own * clamp(1.9 - 3.6 * against, 0.4, 1);
        const gait = gaitAt(habits, 0.4 * habits.speed, true);
        const seconds = Math.min(gait.seconds, (lost ? 0.55 : 0.75) * heavily);
        if (lost) side = side === 1 ? -1 : 1;
        const meets = { lands: true, bounces: true, side, guard, brace: 1, widen: 0.03 };
        // The body goes ahead while the foot is on its way, so it never hangs back behind its feet.
        const ahead = drafts.at(-1)!.braces ? 0.45 * gains : 0;
        distance += ahead;
        add({ ...meets, gait, seconds, distance, speed: (0.5 * gains) / seconds });
        distance += gains - ahead;
        speed = 0.12 * habits.speed;
        side = lost ? side : side === 1 ? -1 : 1;
        count += 1;
        patience = lost || lot(key, place + 6300) < 0.75 ? 1 : 0;
        continue;
      }
      patience = 1;
      if (!waits) braced = GIVES_UP;
      let goalSpeed = Math.min(limit(distance), limit(distance + speed * cruise.seconds));
      if (waits) goalSpeed = Math.min(goalSpeed, 0.3 * habits.speed);
      const bend = Math.abs(way.at(distance).curve);
      const least = Math.min(bend > 0 || waits ? goalSpeed : 0.25 * habits.speed, habits.speed);
      const after = (seconds: number): number =>
        Math.max(
          least,
          clamp(
            goalSpeed,
            speed - brake * seconds,
            speed + Math.min(start * seconds, 0.3 * habits.speed),
          ),
        );
      let target = after(cruise.seconds);
      let gait = gaitAt(habits, (speed + target) / 2, waits);
      // Turning on the spot takes many short steps, at the pace of long ones.
      const longest = (gait.step * bend > TURN_PER_STEP ? 1 : 1.12) * cruise.seconds;
      if (gait.seconds > longest) gait = shortened(gait, longest);
      // Whoever speeds up or brakes hangs out before the feet or behind them. Where little weight
      // helps, that takes most of what the legs can span, and leaves short steps.
      const hangsOut = (MIDDLE * Math.abs(target - speed)) / (cruise.seconds * gravity);
      const spans = Math.max(0.3, 2 * (0.45 - hangsOut));
      if (gait.flight < 0.5 && gait.step > spans) {
        gait = shortened(gait, (gait.seconds * spans) / gait.step);
        target = after(gait.seconds);
      }
      // A gust that has not been answered yet, and one push too hard, are both met by a quick step.
      const shove = Math.abs(wind.push(clock) - wind.answer(clock));
      const wide = clamp((shove - 0.05) * 6, 0, 1);
      // Old legs do not push too hard, and nobody does at a crawl.
      const eager = habit * lightness * (1 - 0.8 * old) * ease(0.2, 0.6, speed / habits.speed);
      const leap = eager * clamp(0.35 + 0.9 * chanceOf(place + 5000), 0, 1);
      // Two steps are never the same. In a lope the chance is in the push, and weak gravity makes
      // more of it: a tenth more speed upward is a tenth more time in the air.
      let stretch = 1 + (0.03 + 0.03 * old + 0.045 * gait.flight) * chanceOf(place);
      stretch += tired * 0.09 * chanceOf(place + 1000);
      stretch *= 1 + unevenOf(habits, side);
      // Into a gust the steps get shorter, at the speed that is left.
      if (against > 0) stretch *= 1 - 0.2 * ease(10, 130, wind.felt(clock));
      // A worn-out foot stays on the ground too long now and then, and the next one has to catch that.
      const scuffs: boolean =
        !stumbles && !even && lot(key, place + 6400) < 0.3 * ease(0.45, 0.9, tired);
      const catching = startle > 0.55 || wide > 0.45 || stumbles;
      if (catching) {
        stretch *= 0.74;
        startle = 0;
      } else {
        startle = leap;
        if (leap > 0.15) gait = hopped(gait, gravity, leap);
      }
      const seconds = gait.seconds * stretch;
      add({
        gait,
        seconds,
        distance,
        speed,
        side,
        leap: catching ? 0 : leap,
        bounces: true,
        lands: true,
        // Tired feet do not keep to a line.
        widen:
          0.045 * wide +
          (catching ? 0.035 : 0) +
          (0.012 + 0.028 * tired + 0.012 * old) * chanceOf(place + 2000),
        spread: clamp(Math.max(wide, habit * (0.25 + 0.75 * leap) * (0.4 + lightness)), 0, 1),
        lookDown: 0.12 * habit,
        guard,
        brace: waits ? 0.6 : 0,
        scuffs,
        trips: stumbles ? 0.09 : 0,
      });
      stumbles = scuffs;
      // Only the ground can change the speed. In the air the body goes on with what it has.
      const grounded = Math.min(gait.contact, gait.seconds) * stretch;
      distance += ((speed + target) / 2) * grounded + target * (seconds - grounded);
      speed = target;
      side = side === 1 ? -1 : 1;
      count += 1;
    }
    // The last foot lands where the walk ends, and the other one joins it.
    const left = goal.at - distance;
    const last = lift * 0.9;
    add({ seconds: last, distance, speed, side, lands: true, stands: true, over: -side * 0.2 });
    side = side === 1 ? -1 : 1;
    const close = clamp(2.2 * unit, 0.4, 1.2);
    add({
      seconds: close,
      distance: distance + 0.72 * left,
      speed: Math.min(0.5 * speed, (0.45 * left) / close),
      side,
      lands: true,
      stands: true,
      over: -side * 0.35,
    });
  });
  return drafts;
}

/** Whoever has a sore knee takes the weight off it early, so the step that follows it is short. */
export const unevenOf = ({ wear, sore, tired }: Habits, side: 1 | -1): number =>
  -0.26 * wear * side * sore + 0.035 * tired * side;

/** Whoever still pushes as on Earth is thrown up by it, and hangs in the air until gravity is done. */
function hopped(gait: Gait, gravity: number, leap: number): Gait {
  const contact = 0.34;
  const seconds = contact + (2 * TOO_HARD * leap) / gravity;
  return {
    ...gait,
    contact,
    seconds,
    step: gait.speed * seconds,
    reach: legBent(26),
    pushOff: 0.5 + 0.45 * Math.min(1, gait.speed),
    under: 0.09,
    flight: 1,
  };
}

/** The same speed with shorter and quicker steps, as when somebody sets off or turns around. */
function shortened(gait: Gait, seconds: number): Gait {
  const share = seconds / gait.seconds;
  const { step, contact, strike, pushOff, knee } = gait;
  return {
    ...gait,
    seconds,
    step: step * share,
    contact: contact * share,
    strike: strike * share,
    pushOff: pushOff * Math.sqrt(share),
    // A short step falls less far.
    knee: { ...knee, gives: lerp(knee.meets, knee.gives, share) },
  };
}

/** Eight equal steps, and as many before and after them that nobody sees. */
export const EVEN_STEPS = 8;

export function evenSteps(habits: Habits, { wind }: PlanOptions): Draft[] {
  const speed = speedInWind(habits.speed, wind.steady * wind.toward[1]);
  const gait = gaitAt(habits, speed);
  let distance = 0;
  return Array.from({ length: EVEN_STEPS * 3 }, (_, i) => {
    const side = i % 2 === 1 ? -1 : 1;
    const seconds = gait.seconds * (1 + unevenOf(habits, side));
    const draft: Draft = {
      seconds,
      gait,
      bounces: true,
      distance,
      speed,
      side,
      lands: true,
      stands: false,
      braces: false,
      over: 0,
      until: Infinity,
      rest: 0,
      spread: habits.habit * (0.3 + 0.4 * habits.lightness),
      lookAside: 0,
      lookDown: 0.12 * habits.habit,
      loose: 0,
      strap: 0,
      widen: 0,
      guard: wind.steady * -wind.toward[1] > GUARDS_AT ? 1 : 0,
      brace: 0,
      scuffs: false,
      trips: 0,
      leap: 0,
    };
    distance += speed * seconds;
    return draft;
  });
}
