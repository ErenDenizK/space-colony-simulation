/** The ropes of a bridge: two to hold on to on each side, and one on each side that ties the rafts. */
import type { Vector3 } from 'three';
import { PALETTE, shade } from '../../kit/palette';
import {
  chafeGuard,
  cleat,
  type CleatAt,
  cleatHitch,
  hanging,
  layRope,
  resampled,
  SEA,
  seaworn,
  smooth,
  tube,
} from '../../kit/sea';
import type { PartBin } from '../../kit/shapes';
import { boundTo } from './bridge';
import { v3 } from './forms';
import { type Age, GAP, LANE } from './layout';

/** Ropes to hold on to: heights above the deck, radii, and how far they hang in the middle. */
export const HAND = {
  upper: { y: GAP.deck + 1.12, radius: 0.017, sag: 0.2 },
  lower: { y: GAP.deck + 0.62, radius: 0.012, sag: 0.16 },
} as const;
const POST_RADIUS = 0.042;

type Hand = (typeof HAND)[keyof typeof HAND];

/** Where a rope leaves the turns around the post of a gate. */
export const atPost = (side: number, end: number, { y, radius }: Hand): Vector3 =>
  v3(side * (GAP.post + POST_RADIUS * 0.4), y, end * (GAP.rail - POST_RADIUS - radius * 0.6));

export const handLine = (side: number, hand: Hand): Vector3[] =>
  hanging(atPost(side, -1, hand), atPost(side, 1, hand), hand.sag, 12);

/** Turns around a post, and the end that hangs out of them. */
export function addKnot(parts: PartBin, side: number, end: number, hand: Hand, age: Age): void {
  const look = { radius: hand.radius * 0.92, color: age.rope };
  const post = v3(side * GAP.post, hand.y - 0.004, end * GAP.rail);
  boundTo(parts, post, POST_RADIUS, look, 3);
  const start = v3(side * (GAP.post + POST_RADIUS + hand.radius), hand.y - 0.02, end * GAP.rail);
  const tail = [
    start,
    start.clone().add(v3(side * 0.03, -0.05, end * 0.012)),
    start.clone().add(v3(side * 0.026, -0.17 - hand.radius * 3, end * 0.02)),
  ];
  parts.add('rope', tube(smooth(tail, 3), hand.radius, 5), age.rope);
}

/** A knot: a small body, thickest in its middle. */
function knot(parts: PartBin, at: Vector3, radius: number, color: Age['rope']): void {
  const path = [-1, -0.4, 0.4, 1].map((t) => at.clone().add(v3(0, t * radius * 1.5, 0)));
  const girth = (t: number): number => radius * (t > 0.1 && t < 0.9 ? 1 : 0.4);
  parts.add('rope', tube(path, girth, 5), color);
}

/** Droppers between the two ropes, so that no child slips through. */
export function addDroppers(
  parts: PartBin,
  [upper, lower]: readonly [Vector3[], Vector3[]],
  age: Age,
): void {
  for (const share of [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6]) {
    const i = Math.round(share * (upper.length - 1));
    const [top, foot] = [upper[i]!, lower[i]!];
    parts.add('rope', tube([top, foot], 0.0065, 5), shade(age.rope, 0.92));
    knot(parts, top, 0.028, shade(age.rope, 0.82));
    knot(parts, foot, 0.022, shade(age.rope, 0.82));
  }
}

/** Cloth around a hand rope, where hands take it first. */
export function addGrip(parts: PartBin, line: readonly Vector3[], hand: Hand): void {
  const near = resampled(line, 0.04).slice(3, 14);
  chafeGuard(parts, near, { radius: hand.radius, color: PALETTE.wool });
}

/** One side of the bridge: both ropes, tied to the posts at both gates. */
export function addHandRopes(loose: PartBin, fixed: PartBin, side: number, age: Age): void {
  const lines = [HAND.upper, HAND.lower].map((hand) => {
    const line = handLine(side, hand);
    layRope(loose, line, { radius: hand.radius, color: age.rope });
    for (const end of [-1, 1]) addKnot(fixed, side, end, hand, age);
    return line;
  }) as [Vector3[], Vector3[]];
  addDroppers(loose, lines, age);
  if (age.cloth) addGrip(loose, side > 0 ? lines[0] : lines[0].toReversed(), HAND.upper);
}

const TIE = 0.026;

/** The cleats of a tie: on the beam of raft A far out, and on that of raft B nearer to the bridge. */
export const tieCleat = (side: number, end: number): CleatAt => ({
  position: v3(side * (end < 0 ? 6.28 : 4.1), GAP.beam, end * (GAP.rail + 0.02)),
  along: v3(end < 0 ? side : -side, 0, end * 0.35),
  length: 0.36,
});

/** Where a tie bends over the outer edge of a beam. */
function overEdge(side: number, end: number, toward: Vector3): Vector3[] {
  const { position } = tieCleat(side, end);
  const at = (z: number, y: number): Vector3 => {
    const share = (GAP.rail - z) / (2 * GAP.rail);
    return v3(position.x + (toward.x - position.x) * share, y, end * z);
  };
  const lies = GAP.beam + TIE;
  return [at(GAP.face + 0.1, lies), at(GAP.face + 0.02, lies), at(GAP.face - 0.028, lies - 0.05)];
}

/** A rope across the gap at an angle, so that one raft cannot slip along the other. */
export function addTie(
  loose: PartBin,
  fixed: PartBin,
  side: number,
  age: Age,
  { sag, twice = false }: { sag: number; twice?: boolean },
): void {
  const ends = [-1, 1].map((end) => tieCleat(side, end));
  const [a, b] = [ends[0]!.position, ends[1]!.position];
  const metal = seaworn(SEA.magnesium, LANE);
  const [first, last] = [overEdge(side, -1, b), overEdge(side, 1, a)];
  const free = hanging(first.at(-1)!, last.at(-1)!, sag, 10);
  const line = [...first, ...free.slice(1, -1), ...last.toReversed()];
  const look = { radius: TIE, color: age.rope, strands: true };
  layRope(loose, resampled(smooth(line, 4), 0.09), look);
  if (twice) {
    const beside = line.map((p, i) => {
      const lower = 0.05 * Math.sin((i / (line.length - 1)) * Math.PI);
      return p.clone().add(v3(side * TIE * 2.1, -lower, 0));
    });
    layRope(loose, smooth(beside, 3), { ...look, strands: false });
  }
  ends.forEach((where, i) => {
    const edge = (i === 0 ? first : last)[0]!;
    cleat(fixed, where, metal);
    layRope(fixed, cleatHitch(where, TIE * 0.9, edge), { radius: TIE, color: age.rope });
    const bend = smooth(i === 0 ? first : last, 5);
    chafeGuard(fixed, bend.slice(2), {
      radius: TIE,
      color: age.cloth ? PALETTE.ink : PALETTE.canvas,
    });
  });
}
