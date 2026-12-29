import { Vector3 } from 'three';
import { byHand, type Step, type Where, type Window } from './making';
import type { Body } from './making-parts';
import type { Field, Move } from './making-ways';

/**
 * How everything that arrived folded gets its ridge: the end frame lies on the ground with its feet
 * in place, its stays pull it upright, and its head takes the far end of the spine along. So frame,
 * stays, and spine meet in one point all the way up.
 */

/** Where a corner of the frame is while the frame still lies. */
export type Lying = (x: number, y: number, z: number) => Vector3;

/** Flat things wait this far below the ground, so that nobody sees them. */
const HIDDEN_METERS = 0.06;
/** A corner goes straight, so what turns up has to start longer, or it looks short halfway. */
const LONGER = 1.35;

/** A frame that stands on the line through `foot`, and lies flat below the ground toward one side. */
export function lyingToward(foot: Vector3, toward: Vector3): Lying {
  const side = toward.clone().setY(0).normalize();
  return (x, y, z) => {
    const start = new Vector3(x, 0, z);
    const beside = start.dot(side) - foot.dot(side);
    return start.addScaledVector(side, y * LONGER - beside).setY(-HIDDEN_METERS);
  };
}

/** Turned up about its feet, with nothing tied to it. */
export function turnedUp(where: Where, window: Window, toward: Vector3): Step {
  return byHand(where, window, ({ middle }, own) => standing(lyingToward(middle, toward), own));
}

const standing =
  (lying: Lying, [comes, done]: Window): Field =>
  (x, y, z, out) => {
    [out.comes, out.done] = [comes, done];
    setStart(out, lying(x, y, z), x, y, z);
  };

export interface Pull {
  where: Where;
  /** The end that stays, and the one that is tied to the frame. */
  ends: (body: Body) => readonly Vector3[];
}

export interface FrameOptions {
  lying: Lying;
  frame: Where;
  pulls: readonly Pull[];
  spine: Pull;
}

export function frameRaised(window: Window, { lying, frame, pulls, spine }: FrameOptions): Step[] {
  return [
    byHand(frame, window, (_body, own) => standing(lying, own)),
    ...[...pulls, spine].map(({ where, ends }) =>
      byHand(where, window, (body, own) => {
        const [hold, tied] = ends(body);
        return between(own, hold!, tied!, lying);
      }),
    ),
  ];
}

/** Between an end that stays and one that is tied to the frame. It starts without thickness. */
function between(window: Window, hold: Vector3, tied: Vector3, lying: Lying): Field {
  const line = tied.clone().sub(hold);
  const start = lying(tied.x, tied.y, tied.z).sub(hold);
  const place = new Vector3();
  return (x, y, z, out) => {
    [out.comes, out.done] = window;
    const share = place.set(x, y, z).sub(hold).dot(line) / line.lengthSq();
    // What reaches back over the end that stays, such as the spine on the crate, grows from there.
    place.copy(start).multiplyScalar(Math.max(0, share)).add(hold);
    setStart(out, place, x, y, z);
  };
}

/** Says where a corner starts, as the offset that the attribute wants. */
export function setStart(out: Move, start: Vector3, x: number, y: number, z: number): void {
  out.x = start.x - x;
  out.y = start.y - y;
  out.z = start.z - z;
}
