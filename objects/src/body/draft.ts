/**
 * What somebody intends, step by step, before it is known whether legs and ground allow it: when to set
 * off, how fast to go, where to slow down, and where to stop.
 */
import { type Gait, gaitAt, type Habits, LEG, swingSeconds } from './gait.ts';
import { type Wind } from './gusts.ts';
import { chance, clamp, lerp, lot } from './skeleton.ts';
import { type Way } from './way.ts';

/** The farthest that anybody turns from one foot to the other, in radians. */
const TURN_PER_STEP = 0.62;

/** How much longer a step lasts at most when somebody pushes as hard as on Earth. An estimate. */
const LEAP = 0.42;

/** What a step or a while of standing should be. The solver turns a list of them into beats. */
export interface Draft {
  seconds: number;
  gait: Gait;
  /** False for a while in which the weight is carried evenly, as in standing. */
  bounces: boolean;
  /** Steps of a skip come in pairs: this one follows or leads another. */
  pair: 0 | 1 | 2;
  distance: number;
  speed: number;
  side: 1 | -1;
  /** A foot comes down at the beginning. */
  lands: boolean;
  /** This foot comes down beside the other one, to stand. */
  stands: boolean;
  /** Where the weight is at the beginning: 1 is over the left foot. */
  over: number;
  /** Nobody steps beyond the place where they stop. */
  until: number;
  rest: number;
  spread: number;
  lookAside: number;
  lookDown: number;
  widen: number;
  /** How much longer this step is in the air than its push was meant for. 0 for a good step. */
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

export function draftWalk(habits: Habits, { way, stops, wind, even }: PlanOptions): Draft[] {
  const { key, gravity, tired, habit, lightness, native, old, grip } = habits;
  const chanceOf = (place: number): number => (even ? 0 : chance(key, place));
  // Whoever leans can speed up and slow down by that share of gravity, and no more.
  const start = Math.min(1.1, gravity * grip * lerp(0.17, 0.27, native)) * (1 - 0.4 * old);
  const brake = Math.min(1.2, gravity * grip * lerp(0.19, 0.26, native)) * (1 - 0.35 * old);
  const drafts: Draft[] = [];
  const firstSide: 1 | -1 = lot(key, 20) > 0.5 ? 1 : -1;
  const unit = Math.sqrt(LEG / gravity);
  const standing = gaitAt(habits, 0.3 * habits.speed);
  const cruise = gaitAt(habits, habits.speed);
  let clock = 0;
  let count = 0;
  let until = 0;
  const add = (draft: Partial<Draft> & Pick<Draft, 'seconds' | 'distance' | 'speed'>): void => {
    drafts.push({
      gait: standing,
      bounces: false,
      pair: 0,
      side: firstSide,
      lands: false,
      stands: false,
      over: 0,
      until,
      rest: 0,
      spread: 0,
      lookAside: 0,
      lookDown: 0,
      widen: 0,
      leap: 0,
      ...draft,
    });
    clock += draft.seconds;
  };
  /** A while on both feet: looking around, or bent over to catch breath. */
  const stand = (stop: Stop, distance: number): void => {
    const parts = Math.max(1, Math.round(stop.seconds / (stop.rest ? 1.6 : 1.5)));
    for (let i = 0; i < parts; i += 1) {
      const place = 3000 + drafts.length;
      add({
        seconds: stop.seconds / parts,
        distance,
        speed: 0,
        over: i === 0 ? 0 : 0.5 * chance(key, place),
        rest: stop.rest && i > 0 ? 1 : 0,
        lookAside: stop.rest || i === 0 ? 0 : 0.75 * chance(key, place + 7),
        lookDown: stop.rest && i > 0 ? 0.25 : 0,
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
      const { heading, curve } = way.at(distance);
      const push =
        wind.answer(clock) *
        (Math.sin(heading) * wind.toward[0] + Math.cos(heading) * wind.toward[1]);
      let speed = speedInWind(habits.speed, push) * mood;
      speed *= 1 - Math.min(0.5, 0.9 * wind.answer(clock) * (Math.abs(curve) > 0 ? 1.4 : 1));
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
      speed = Math.min(speed, Math.sqrt(2 * brake * 3.2));
      const left = Math.max(0, goal.at - distance);
      return Math.min(speed, Math.sqrt(2 * brake * left + 0.01));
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
    add({ seconds: lift, distance, speed, over: -side * 0.72 });
    distance += ((speed + first) / 2) * lift;
    speed = first;

    let startle = 0;
    for (let guard = 0; guard < 4000; guard += 1) {
      const left = goal.at - distance;
      if (left < 0.4 && (left < 0.16 || left < 0.6 * speed * lift + 0.1)) break;
      const place = 100 + count;
      // The two steps of a skip are decided at once.
      const ahead = cruise.seconds * (cruise.skip > 0 ? 2 : 1);
      const goalSpeed = Math.min(limit(distance), limit(distance + speed * ahead));
      const bend = Math.abs(way.at(distance).curve);
      const least = Math.min(bend > 0 ? goalSpeed : 0.25 * habits.speed, habits.speed);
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
      let gait = gaitAt(habits, (speed + target) / 2);
      // Turning on the spot takes many short steps, at the pace of long ones.
      const longest = (gait.step * bend > TURN_PER_STEP ? 1 : 1.12) * cruise.seconds;
      if (gait.seconds > longest) gait = shortened(gait, longest);
      // A gust that has not been answered yet, and one push too hard, are both met by a quick step.
      const shove = Math.abs(wind.push(clock) - wind.answer(clock));
      const wide = clamp((shove - 0.05) * 6, 0, 1);
      const leap = habit * lightness * clamp(0.35 + 0.9 * chanceOf(place + 5000), 0, 1);
      let stretch = 1 + 0.03 * chanceOf(place) + tired * 0.05 * chanceOf(place + 1000);
      stretch *= 1 + tired * 0.045 * side;
      const catching = startle > 0.55 || wide > 0.45;
      if (catching) {
        stretch *= 0.74;
        startle = 0;
      } else {
        stretch *= 1 + LEAP * leap;
        startle = leap;
      }
      const skips = gait.skip > 0 && !catching && goalSpeed > 0.8 * habits.speed;
      if (skips) target = after(ahead);
      const common = {
        gait,
        leap: catching ? 0 : LEAP * leap,
        bounces: true,
        lands: true,
        widen: 0.045 * wide + (catching ? 0.035 : 0) + 0.012 * chanceOf(place + 2000),
        spread: clamp(Math.max(wide, habit * (0.25 + 0.75 * leap) * (0.4 + lightness)), 0, 1),
        lookDown: 0.12 * habit,
      };
      const seconds = gait.seconds * stretch;
      const uneven = skips ? gait.skip : 0;
      const from = speed;
      const steps = skips ? 2 : 1;
      for (let i = 0; i < steps; i += 1) {
        const part = seconds * (1 + (i === 0 ? -uneven : uneven));
        const until = lerp(from, target, (i + 1) / steps);
        const pair = (skips ? i + 1 : 0) as 0 | 1 | 2;
        add({ ...common, seconds: part, distance, speed, side, pair });
        distance += ((speed + until) / 2) * part;
        speed = until;
        side = side === 1 ? -1 : 1;
        count += 1;
      }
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

/** The same speed with shorter and quicker steps, as when somebody sets off or turns around. */
function shortened(gait: Gait, seconds: number): Gait {
  const share = seconds / gait.seconds;
  const { step, contact, strike, pushOff, rise } = gait;
  return {
    ...gait,
    seconds,
    step: step * share,
    contact: contact * share,
    strike: strike * share,
    pushOff: pushOff * Math.sqrt(share),
    rise: rise * share * share,
  };
}

/** Eight equal steps, and as many before and after them that nobody sees. */
export const EVEN_STEPS = 8;

export function evenSteps(habits: Habits, { wind }: PlanOptions): Draft[] {
  const speed = speedInWind(habits.speed, wind.steady * wind.toward[1]);
  const gait = gaitAt(habits, speed);
  const uneven = gait.skip;
  let distance = 0;
  return Array.from({ length: EVEN_STEPS * 3 }, (_, i) => {
    const second = i % 2 === 1;
    const seconds =
      gait.seconds * (1 + (second ? uneven : -uneven) + habits.tired * (second ? 0.045 : -0.045));
    const draft: Draft = {
      seconds,
      gait,
      bounces: true,
      pair: uneven > 0 ? (second ? 2 : 1) : 0,
      distance,
      speed,
      side: second ? -1 : 1,
      lands: true,
      stands: false,
      over: 0,
      until: Infinity,
      rest: 0,
      spread: habits.habit * (0.3 + 0.4 * habits.lightness),
      lookAside: 0,
      lookDown: 0.12 * habits.habit,
      widen: 0,
      leap: 0,
    };
    distance += speed * seconds;
    return draft;
  });
}
