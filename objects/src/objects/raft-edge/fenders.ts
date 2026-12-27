/**
 * Two fenders on long lines, for whoever comes alongside. They hang where a boat would touch: against
 * the pipe, at the height of its edge, and the sea has pressed them flat there.
 */
import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  belayed,
  chafeGuard,
  cleat,
  fender,
  fenderGirth,
  helix,
  layRope,
  RAFT,
  resampled,
  SEA,
  type SeaPlace,
  seaworn,
  smooth,
  tube,
} from '../../kit/sea';
import { lerp, type PartBin } from '../../kit/shapes';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** How far the raft reaches out at a height: the beam above, and the pipe below it. */
export function hullAt(y: number): number {
  const { beam, pipe } = RAFT;
  if (y > beam.bottom) return 0;
  const off = y - pipe.y;
  return Math.abs(off) < pipe.radius ? pipe.z + Math.sqrt(pipe.radius ** 2 - off ** 2) : -Infinity;
}

/** The share of its radius by which the pipe has pressed a fender in. */
const PRESSED = 0.42;
const LINE = 0.0125;

/** Where the middle of a fender hangs: straight below the edge of the beam, or farther out. */
export function restsAt(top: number, length: number, radius: number): number {
  let out = LINE * 1.6;
  for (let i = 0; i <= 60; i += 1)
    out = Math.max(out, hullAt(top - (i / 60) * length) + radius * (fenderGirth(i / 60) - PRESSED));
  return out;
}

interface Hung {
  x: number;
  top: number;
  length: number;
  radius: number;
  color: Color;
  /** Where its cleat is, to the side. */
  cleatX: number;
}

const PAIR: readonly Hung[] = [
  {
    x: -0.62,
    top: -1.02,
    length: 1.0,
    radius: 0.21,
    color: shade(SEA.oldRope, 0.8),
    cleatX: -0.46,
  },
  // Plaited last winter, when the old one had burst.
  {
    x: 0.58,
    top: -0.94,
    length: 1.08,
    radius: 0.2,
    color: blend(SEA.rope, SEA.oldRope, 0.45),
    cleatX: 0.44,
  },
];

function hang(parts: PartBin, one: Hung, place: SeaPlace, random: () => number): void {
  const z = restsAt(one.top, one.length, one.radius);
  const top = v3(one.x, one.top, z);
  const pressed = (at: Vector3): Vector3 => at.setZ(Math.max(at.z, hullAt(at.y) + 0.004));
  fender(parts, { top, length: one.length, radius: one.radius, pressed }, place, one.color, random);

  // The eye on top is one turn of rope, whipped where it enters the plait.
  const eye = top.clone().add(v3(0, 0.035, 0));
  const ring = helix({ start: eye, axis: v3(0, 0, 1), radius: 0.05, turns: 1, pitch: 0.004 });
  parts.add('rope', tube(ring, 0.017, 7), shade(one.color, 0.9));

  const where = {
    position: v3(one.cleatX, RAFT.beam.top, -0.085),
    along: v3(1, 0, 0),
    length: 0.34,
  };
  cleat(parts, where, seaworn(SEA.magnesium, place));
  const edge = v3(lerp(one.cleatX, one.x, 0.7), RAFT.beam.top + LINE * 1.35, -0.03);
  const splice = eye.clone().add(v3(0, 0.06, 0));
  const over = v3(lerp(one.cleatX, one.x, 0.9), RAFT.beam.top - 0.004, LINE * 1.2);
  const low = v3(one.x, RAFT.beam.bottom + 0.1, LINE * 1.3);
  const down = smooth([edge, over, low, low.clone().lerp(splice, 0.55), splice], 6);
  layRope(parts, [...belayed(where, LINE, edge).toReversed(), ...down.slice(1)], { radius: LINE });
  const cloth = blend(PALETTE.canvas, PALETTE.ballast, 0.4);
  chafeGuard(parts, resampled(down.slice(0, 9), 0.02), { radius: LINE, color: cloth });
  // The line comes back through the eye and is spliced into itself.
  const back = eye.clone().add(v3(0, 0.03, 0));
  parts.add(
    'rope',
    tube(
      resampled([splice.clone().lerp(low, 0.25), back], 0.03),
      (t) => LINE * lerp(1.1, 1.75, t),
      7,
    ),
    shade(SEA.rope, 0.9),
  );
}

export function addFenders(parts: PartBin, place: SeaPlace, random: () => number): void {
  for (const one of PAIR) hang(parts, one, place, random);
}
