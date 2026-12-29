/** Where a window goes that somebody has let go of, so that it hides behind no other piece. */

import { GAP, edge } from './room.ts';

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Steps aside from one piece after another, each time on the shortest way that stays inside of a
 * window of some width and height. Where there is no such way, it stays.
 */
export function asideOf(box: Box, pieces: readonly Box[], width: number, height: number): Box {
  return pieces.reduce((from, piece) => {
    const ways = [
      { ...from, left: piece.left - GAP - from.width },
      { ...from, left: piece.left + piece.width + GAP },
      { ...from, top: piece.top - GAP - from.height },
      { ...from, top: piece.top + piece.height + GAP },
    ];
    const isFree =
      from.left <= ways[0]!.left ||
      from.left >= ways[1]!.left ||
      from.top <= ways[2]!.top ||
      from.top >= ways[3]!.top;
    if (isFree) return from;
    const wayTo = (to: Box): number => Math.abs(to.left - from.left) + Math.abs(to.top - from.top);
    const [nearest = from] = ways
      .filter(
        (to) =>
          to.left >= edge.left &&
          to.top >= edge.top &&
          to.left + to.width <= width - edge.right &&
          to.top + to.height <= height - edge.bottom,
      )
      .sort((a, b) => wayTo(a) - wayTo(b));
    return nearest;
  }, box);
}
