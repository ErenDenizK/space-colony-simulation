/**
 * Two at one table who do not speak to each other. They sit straight, for this is no grief: nothing
 * about them hangs. Each has turned a little away, holds on to a cup, and looks at the other one only
 * while that one looks elsewhere.
 */

import { clamp, type V3 } from './math.ts';
import type { Draft, Moment } from './moment.ts';
import { chance, ease, slotAt } from './time.ts';

/** On which side somebody turns away: from the other one, and toward the window if both would do. */
export function awayFrom([x, , z]: V3, visitor: V3): 1 | -1 {
  const bearing = Math.atan2(x, z);
  if (Math.abs(bearing) > 0.35) return bearing > 0 ? -1 : 1;
  return visitor[0] >= 0 ? 1 : -1;
}

/** Angle by which the shoulders are turned from the table. */
export const TURNED = 0.62;

export function turnedAway({ temper, figure }: Moment, draft: Draft, side: 1 | -1): void {
  const { limb } = figure.sizes;
  const upright = 1 - 0.5 * temper.sink;
  draft.pelvisTurn[1] += 0.6 * TURNED * side;
  draft.chestTurn[1] += TURNED * side;
  draft.pelvis[0] += 0.025 * limb * side;
  draft.pelvis[2] -= 0.02 * limb;
  // Back from the table, with the shoulders held.
  draft.chestTurn[0] -= 0.07 * upright;
  draft.spine -= 0.09 * upright;
  draft.shrug += 0.007 * limb;
  draft.headTurn[0] += 0.06;
}

/**
 * Whether the one or the other looks up in a half of a turn: 0 for the first of the two, 1 for the
 * second, and -1 for nobody. It is never both. Often the other one looks up just after the first one
 * has looked away.
 */
export function looksUp(seed: number, index: number, part: 0 | 1): -1 | 0 | 1 {
  const roll = chance(seed ^ 0x701, index);
  const first = chance(seed ^ 0x702, index) < 0.5 ? 0 : 1;
  const second = first === 0 ? 1 : 0;
  if (roll < 0.36) return part === 0 ? first : second;
  if (roll < 0.62) return part === 0 ? -1 : first;
  return -1;
}

/** How a cup is turned in the hands: a little way with both, and then the fingers go back alone. */
export interface Turning {
  /** Angle of the cup, and of the hands around it. */
  cup: number;
  hands: number;
  /** How far the fingers have opened to go back. */
  open: number;
}

const STEP = 0.5;
/** Steps to either side within which a cup is turned. */
const MOST = 2;

export function cupTurn({ time, seed, temper }: Moment): Turning {
  const { index, into, seconds } = slotAt(time, 8.5 * (0.6 + 0.4 * temper.slow), seed ^ 0x711);
  const stand = (i: number): number =>
    Math.round((chance(seed ^ 0x712, i) - 0.5) * 2 * (MOST + 0.49));
  const [from, to] = [stand(index - 1), stand(index)];
  const [toward, count] = [Math.sign(to - from), Math.abs(to - from)];
  const one = clamp(seconds / (2 * MOST + 1), 0.8, 1.5);
  const t = into / one;
  const step = Math.min(count, Math.floor(t));
  const part = step < count ? t - step : 0;
  const goes = ease(part / 0.55);
  const back = ease((part - 0.6) / 0.4);
  return {
    cup: STEP * (from + toward * (step + goes)),
    hands: toward * STEP * (goes - back),
    open: part > 0.55 && part < 1 ? Math.sin((Math.PI * (part - 0.55)) / 0.45) : 0,
  };
}
