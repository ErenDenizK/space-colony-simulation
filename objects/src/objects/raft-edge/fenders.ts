/** Two fenders that keep boats and other rafts off the beam and the pipe. */
import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  chafeGuard,
  cleat,
  cleatHitch,
  fender,
  fenderGirth,
  hanging,
  helix,
  layRope,
  RAFT,
  resampled,
  SEA,
  type SeaPlace,
  seaworn,
  smooth,
  tube,
  wetUpTo,
  weedTuft,
} from '../../kit/sea';
import { lerp, type PartBin } from '../../kit/shapes';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** How far the raft reaches out at a height: the beam above, and the pipe below it. */
function hullAt(y: number): number {
  const { beam, pipe } = RAFT;
  if (y > beam.bottom) return 0;
  const off = y - pipe.y;
  return Math.abs(off) < pipe.radius ? pipe.z + Math.sqrt(pipe.radius ** 2 - off ** 2) : -Infinity;
}

/** Where a fender comes to rest: it hangs straight down, as close as the hull lets it. */
export function restsAt(top: number, length: number, radius: number): number {
  // Its line runs down the outer face of the beam.
  let out = LINE * 1.6;
  for (let i = 0; i <= 60; i += 1)
    out = Math.max(out, hullAt(top - (i / 60) * length) + radius * fenderGirth(i / 60));
  return out;
}

interface Hung {
  x: number;
  top: number;
  length: number;
  radius: number;
  color: ReturnType<typeof shade>;
  cloth: ReturnType<typeof shade>;
  /** Where its cleat is, to the side. */
  cleatX: number;
}

const LINE = 0.0125;

const PAIR: readonly Hung[] = [
  {
    x: -0.5,
    top: -0.32,
    length: 1.06,
    radius: 0.29,
    color: shade(SEA.oldRope, 0.8),
    cloth: blend(PALETTE.clay, PALETTE.canvas, 0.25),
    cleatX: -0.36,
  },
  // Plaited last winter, when the old one had burst.
  {
    x: 0.46,
    top: -0.17,
    length: 0.92,
    radius: 0.25,
    color: blend(SEA.rope, SEA.oldRope, 0.2),
    cloth: blend(PALETTE.canvas, PALETTE.ballast, 0.4),
    cleatX: 0.36,
  },
];

function hang(parts: PartBin, one: Hung, place: SeaPlace): Vector3 {
  const z = restsAt(one.top, one.length, one.radius);
  const top = v3(one.x, one.top, z);
  fender(parts, { top, length: one.length, radius: one.radius }, place, one.color);

  // The eye on top is one turn of rope, whipped where it enters the plait.
  const eye = top.clone().add(v3(0, 0.035, 0));
  const ring = helix({ start: eye, axis: v3(0, 0, 1), radius: 0.05, turns: 1, pitch: 0.004 });
  parts.add('rope', tube(ring, 0.017, 7), shade(one.color, 0.9));

  const where = {
    position: v3(one.cleatX, RAFT.beam.top, -0.085),
    along: v3(1, 0, 0),
    length: 0.31,
  };
  cleat(parts, where, seaworn(SEA.magnesium, place));
  const edge = v3(lerp(one.cleatX, one.x, 0.7), RAFT.beam.top + LINE * 1.35, -0.03);
  const splice = eye.clone().add(v3(0, 0.06, 0));
  const over = v3(lerp(one.cleatX, one.x, 0.9), RAFT.beam.top - 0.004, LINE * 1.2);
  const down = smooth([edge, over, over.clone().lerp(splice, 0.45), splice], 6);
  layRope(parts, [...cleatHitch(where, LINE, edge).toReversed(), ...down.slice(1)], {
    radius: LINE,
  });
  chafeGuard(parts, resampled(down.slice(0, 12), 0.02), { radius: LINE, color: one.cloth });
  // The line comes back through the eye and is spliced into itself.
  const back = eye.clone().add(v3(0, 0.03, 0));
  parts.add(
    'rope',
    tube(
      resampled([splice.clone().lerp(down[12]!, 0.7), back], 0.03),
      (t) => LINE * lerp(1.1, 1.75, t),
      7,
    ),
    shade(SEA.rope, 0.9),
  );
  return v3(one.x, one.top - one.length, z);
}

/** A slack line between the lower ends keeps both from swinging out and climbing onto the beam. */
function tieBelow(
  parts: PartBin,
  ends: readonly Vector3[],
  place: SeaPlace,
  random: () => number,
): void {
  const [from, to] = ends as [Vector3, Vector3];
  const line = hanging(from, to, 0.34, 16);
  layRope(parts, line, { radius: 0.012, color: SEA.oldRope, wetBelow: wetUpTo(place) });
  for (const i of [5, 8, 10])
    weedTuft(parts, { root: line[i]!, length: 0.34, count: 6, spread: 0.05 }, random);
}

export function addFenders(parts: PartBin, place: SeaPlace, random: () => number): void {
  tieBelow(
    parts,
    PAIR.map((one) => hang(parts, one, place)),
    place,
    random,
  );
}
