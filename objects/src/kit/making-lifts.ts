import { type Common, type Field, step, type Step, type Where, type Window } from './making-ways';
import { SHORTEST, SINK_METERS } from './making-ways';

/** What is laid in one go, up to a height in meters. Between two lifts the wall dries or freezes. */
export interface Lift {
  to: number;
  window: Window;
}

/** When the front of a wall passes a height. */
export function passes(lifts: readonly Lift[], y: number): number {
  let from = 0;
  for (const { to, window } of lifts) {
    if (y <= to)
      return (
        window[0] + (window[1] - window[0]) * Math.min(1, Math.max(0, (y - from) / (to - from)))
      );
    from = to;
  }
  return lifts.at(-1)!.window[1];
}

/**
 * Lifts for a wall of this height, with a rest after each but the last. `shares` say how much of the
 * height each lift has. High up, everything has to be carried farther, so it takes longer there.
 */
export function liftsOf(
  high: number,
  [comes, done]: Window,
  shares: readonly number[],
  rest: number,
): Lift[] {
  const at = shares.map((_, i) => shares.slice(0, i + 1).reduce((sum, share) => sum + share, 0));
  const labor = shares.map((share, i) => share * (1 + 0.35 * (at[i]! - share / 2)));
  const whole = labor.reduce((sum, value) => sum + value, 0);
  const working = done - comes - rest * (shares.length - 1);
  let start = comes;
  return shares.map((_, i) => {
    const end = start + (working * labor[i]!) / whole;
    const lift: Lift = { to: high * at[i]!, window: [start, end] };
    start = end + rest;
    return lift;
  });
}

export interface LiftOptions extends Common {
  /** How long a corner is under way, as a share of the work. */
  travel?: number;
  /** When the front comes to a place, where it does more than climb. Otherwise `passes` says it. */
  arrives?: (x: number, y: number, z: number) => number;
}

/**
 * A wall that rises in lifts, with rests between them. What is still missing hangs down from the
 * front into the wall, so its top looks open. Below the ground everything lies in its place from the
 * beginning, where nobody sees it.
 */
export function inLifts(where: Where, lifts: readonly Lift[], options: LiftOptions = {}): Step {
  const { travel = 0.09, arrives = (_x: number, y: number) => passes(lifts, y) } = options;
  const window: Window = [lifts[0]!.window[0], lifts.at(-1)!.window[1]];
  return step('in lifts', where, window, options, (): Field => (x, y, z, out) => {
    out.done = Math.max(window[0] + SHORTEST, arrives(x, y, z));
    out.comes = Math.max(window[0], out.done - travel);
    out.x = 0;
    out.y = -Math.max(0, y + SINK_METERS);
    out.z = 0;
  });
}
