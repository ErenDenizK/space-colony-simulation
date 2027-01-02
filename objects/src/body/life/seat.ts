/**
 * Getting up and sitting down. Nothing else shows as quickly what a body has to carry: the feet are
 * drawn in, the trunk swings ahead until the weight is over them, and then the legs do the work.
 */

import { dangles, type LifeFigure } from './figure.ts';
import { clamp, mix, type V3 } from './math.ts';
import type { Temper } from './temper.ts';
import { chance, during, ease, slotAt, swing } from './time.ts';

export interface Seat {
  /** Height of the hips: 0 on the seat, 1 on straight legs. */
  up: number;
  /** Way of the hips from over the seat to over the feet. */
  ahead: number;
  /** Way of the left and the right foot to below the body, from 0 to 1. */
  feet: readonly [number, number];
  /** Bend of the trunk beyond its posture, in radians. */
  lean: number;
  /** How much a hand pushes on a thigh or on the table. */
  push: number;
  /** 1 on the way, 0 sitting or standing still. */
  busy: number;
  /** Turn on the balls of the feet at the end of a push that was more than enough. */
  toes: number;
  /** Depth of the seat below somebody who has just come down on it, in meters. */
  dip: number;
}

export const SEATED: Seat = {
  up: 0,
  ahead: 0,
  feet: [0, 0],
  lean: 0,
  push: 0,
  busy: 0,
  toes: 0,
  dip: 0,
};

/** What a seat has to know about whoever sits on it. */
export interface Sitting {
  figure: LifeFigure;
  temper: Temper;
  seed: number;
  time: number;
  /** A table over the knees, which has to be pushed away before anybody can get up. */
  hasTable: boolean;
  /** See `LifeRoom.restless`. */
  restless: number;
  /** Whether they hold on to somebody then, or somebody to them. */
  touchedAt: (time: number) => boolean;
}

/** Place of an ankle below somebody who has risen, and of their hips. */
export function standingPlace({ sizes, pelvis }: LifeFigure): { ankle: V3; hips: V3 } {
  const { hipHalf, thigh, shin, ankle, limb } = sizes;
  // As far back as a foot goes with its heel on the floor.
  const z = pelvis[2] + 0.45 * thigh;
  return {
    ankle: [hipHalf * 1.25, ankle, z],
    hips: [0, thigh + shin + ankle - 0.012, z + 0.03 * limb],
  };
}

/** Times of one stretch of life with a seat: when they get up, and when they come down again. */
interface Rising {
  into: number;
  /** Start of getting up, seconds of swinging ahead, and seconds of the legs. */
  from: number;
  swing: number;
  legs: number;
  /** Start of sitting down, and seconds until the last bit. */
  down: number;
  lower: number;
}

function risingAt({ temper, seed, time, restless, touchedAt }: Sitting): Rising | null {
  const { slow, lift, fall, old, sink, load, light } = temper;
  const slot = slotAt(time, 38 * (0.5 + 0.5 * slow) * (0.6 + 0.4 * temper.pause), seed ^ 0x3e1);
  const { index, into, seconds, start } = slot;
  const roll = (question: number): number => chance(seed ^ (0x3e2 + question), index);
  // Whoever has little strength left thinks twice, and so does a heavy body.
  const wish = 0.9 - 0.4 * sink - 0.25 * Math.min(1, load) + 0.1 * light;
  if (roll(1) > wish * restless) return null;
  const way = {
    swing: 0.75 * slow * (1 + 0.7 * old) * (1 + 0.3 * Math.min(1, load)),
    legs: 1.05 * slow * lift,
    lower: 1.25 * slow * mix(1, fall, 0.45) * (1 + 0.15 * old),
  };
  const from = 2 + roll(2) * 0.3 * seconds;
  const stays = (6 + 9 * roll(3)) * (1 - 0.35 * sink) * (1 - 0.2 * Math.min(1, load));
  const spare = seconds - 3.5 - from - way.swing - way.legs - way.lower;
  if (spare < 3) return null;
  const down = from + way.swing + way.legs + Math.min(stays, spare);
  // Nobody gets up from under a hand.
  for (let at = from; at < down + way.lower + 1; at += 0.8) if (touchedAt(start + at)) return null;
  return { into, from, ...way, down };
}

interface Descent {
  /** Seconds in which the legs let the hips down, and the way that they leave to the weight. */
  lower: number;
  drop: number;
  height: number;
  gravity: number;
}
/** Height of hips over a seat on their way down to it, as a share of `height`. */
function lowered(t: number, { lower, height, drop, gravity }: Descent): number {
  const late = Math.max(0, t - 0.72 * lower);
  const free = height - (height - drop) * ease(t / lower) - (gravity * late * late) / 2;
  // Legs and canvas take them over a few centimeters, not at once.
  const soft = 0.045 * ease((2 * t) / lower);
  return (free + Math.hypot(free, soft)) / 2 / height;
}

/** How somebody who was sculpted on a seat sits, or stands beside it, at a moment. */
export function seatAt(sitting: Sitting): Seat {
  const { figure, temper } = sitting;
  // Those who freeze stay where their own warmth is, and those at a table stay at it.
  if (!figure.seated || figure.doing === 'cold' || sitting.hasTable) return SEATED;
  // Whoever cannot reach the floor would have to climb down. Nobody has drawn that yet.
  if (dangles(figure)) return SEATED;
  const rising = risingAt(sitting);
  if (!rising || rising.into <= rising.from) return SEATED;
  const { into, from, down } = rising;
  const { old, sink, light, native, reflex, gravity, fall } = temper;
  const load = Math.min(1, temper.load);
  // The weaker the legs are for the weight, the farther the trunk goes ahead to help them.
  const deep = 0.5 + 0.38 * load + 0.22 * old + 0.18 * sink - 0.2 * light * (1 - reflex);
  // Settlers on a light world still push with their hands, as they did on Earth.
  const helps = clamp(1.5 * temper.brace + 0.35 * sink + 0.8 * reflex * light, 0, 1);
  if (into < down) {
    const t = into - from;
    const { swing: gather, legs } = rising;
    const end = gather + legs;
    // The old take a run-up: they rock once before they trust their legs.
    const rocks = 0.55 * old * during(t, 0, 0.62 * gather, 0.34 * gather, 0.28 * gather);
    const bows = ease((t - 0.4 * old * gather) / (gather * (1 - 0.4 * old)));
    // A strong push on a light world is over soon, and the body coasts. A heavy one starts late.
    const gait = 1 - 0.28 * light + 0.3 * load + 0.15 * old;
    const up = ease(clamp((t - 0.9 * gather) / legs, 0, 1) ** gait);
    const bob = light * (0.34 + 0.5 * reflex) * (1 - sink);
    return {
      up,
      // The hips stay on the seat until the weight has left it.
      ahead: ease((t - 0.85 * gather) / (0.15 * gather + 0.68 * legs)),
      feet: [t / (0.62 * gather), (t - 0.3 * gather) / (0.62 * gather)],
      lean: deep * (rocks + bows - ease((t - gather - 0.15 * legs) / (0.95 * legs + 0.2))),
      push: helps * during(t, 0.1 * gather, end, 0.6 * gather, 0.55 * legs),
      busy: during(t, 0, end + 0.5, 0.5 * gather, 0.5),
      toes: bob * during(t, gather + 0.45 * legs, end + 0.9 * fall, 0.5 * legs, 0.7 * fall),
      dip: 0,
    };
  }
  const t = into - down;
  const { lower } = rising;
  const { hips } = standingPlace(figure);
  const height = hips[1] - figure.pelvis[1];
  // The last centimeters belong to the planet. Strong legs leave it little.
  const drop = Math.min(0.062, 0.012 + 0.05 * sink + 0.05 * load + 0.03 * old);
  const touch = 0.72 * lower + Math.sqrt((2 * drop) / gravity);
  const care = 0.85 - 0.25 * native * light;
  return {
    up: lowered(t, { lower, height, drop, gravity }),
    ahead: 1 - ease(t / (0.8 * lower)),
    feet: [
      1 - (t - touch - 0.5) / (0.8 * temper.slow),
      1 - (t - touch - 0.9) / (0.8 * temper.slow),
    ],
    lean: deep * care * (ease(t / (0.65 * lower)) - ease((t - touch - 0.05) / (1.1 * temper.slow))),
    push: helps * during(t, 0.05, touch + 0.9 * temper.slow, 0.6 * lower, 0.7 * temper.slow),
    busy: during(t, 0, touch + 1, 0.4 * lower, 0.8),
    toes: 0,
    dip: swing(t - touch, 0.36, 0.2) * 0.012 * Math.sqrt(2 * gravity * drop),
  };
}
