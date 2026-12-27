/**
 * The loose end of the strap on the pack, with a steel tongue at its tip. It shows what the air does at
 * this moment: the pressure of the wind on the webbing against its weight. It hangs like lead where
 * there is no air, droops in a lull, and streams in a gust. A storm on Mars lifts it a little, although
 * the storm moves nobody.
 */
import { clamp, type Triple } from './skeleton.ts';

/** Length of one piece, in meters. The ribbon is a chain of them. */
export const RIBBON_PIECE = 0.105;
export const RIBBON_PIECES = 4;
/** Where it is sewn on, in the space of the pack: the upper left corner of the pack. */
export const RIBBON_AT: Triple = [0.158, 0.352, -0.262];

/** Kilograms per square meter. Webbing of seat belts weighs about 60 g/m at 48 mm; this is lighter. */
const CLOTH = 1;
/** The tongue at the tip, in pieces of webbing: 6 g. The wind finds little of it to push. */
const TONGUE = 1.6;
const TONGUE_DRAG = 0.3;
/** Drag of a strip that lies along the wind and flutters, for its area. Estimate from flags. */
const DRAG = 0.36;

export interface Air {
  gravity: number;
  density: number;
  /** Two paces of the flutter, in radians per second. See `flutterSeconds`. */
  paces: readonly [number, number];
}

/** A flag flutters about once while the wind passes some lengths of it. */
export const flutterSeconds = (passing: number): number => 1 / Math.min(4.5, 0.3 + 0.35 * passing);

/** Seconds until a gust has run from one piece to the next, and moved it. An estimate. */
export const RIBBON_LATE = 0.06;

/**
 * Directions of the pieces, seen by the person. `blows` is the air that passes each piece, x and z of
 * the figure for one after the other. `borne` is the weight that the body feels at this moment as a
 * share of its own: 0 in free fall. `climb` is its speed upward, and `facing` the turn of the chest.
 */
export function ribbonAt(
  { gravity, density, paces }: Air,
  blows: ArrayLike<number>,
  borne: number,
  climb: number,
  facing: number,
  clock: number,
  phase: number,
): Triple[] {
  const [s, c] = [Math.sin(facing), Math.cos(facing)];
  const pull = CLOTH * gravity * clamp(0.4 + 0.6 * borne, 0.4, 1.6);
  return Array.from({ length: RIBBON_PIECES }, (_, i): Triple => {
    const loose = (i + 1) / RIBBON_PIECES;
    const [windX, windZ] = [blows[2 * i]!, blows[2 * i + 1]!];
    const speed = Math.hypot(windX, windZ) + 1e-9;
    // Each piece hangs in line with the force of all that is below it: wind on the webbing, and the
    // weight of webbing and tongue.
    const below = RIBBON_PIECES - i - 0.5;
    const caught = (0.5 * density * DRAG * speed * speed * (below + TONGUE_DRAG)) / pull;
    const push = Math.min(14, caught / (below + TONGUE));
    /** How far the air holds this piece out, from 0 to 1. */
    const held = push / Math.hypot(1, push);
    // Air that leaves the webbing in turns throws it up and down, the more the looser it is.
    const flutter = held * (0.1 + 0.26 * loose) * Math.hypot(1, push);
    const wave = Math.sin(paces[0] * clock - i * 1.35 + phase * Math.PI * 2);
    const other = Math.sin(paces[1] * clock - i * 1.1 + phase * 9);
    // Cloth has no weight while the body falls, and drags while it rises.
    const floats = clamp(-0.35 * climb * loose, -0.12, 0.4);
    const x = (windX * push + 0.6 * flutter * wave * windZ) / speed;
    const z = (windZ * push - 0.6 * flutter * wave * windX) / speed;
    const y = -1 + floats + 0.8 * flutter * (0.6 * other + 0.4 * wave);
    // It cannot go through the pack, so it slides along its side.
    const ahead = x * s + z * c - 0.5 * floats;
    const outward = x * c - z * s;
    const free = 0.06 + 0.3 * Math.max(0, ahead);
    const beside = free + 0.1 * Math.log1p(Math.exp((outward - free) / 0.1));
    const [dx, dz] = [beside * c + ahead * s, ahead * c - beside * s];
    const size = Math.hypot(dx, y, dz);
    return [dx / size, y / size, dz / size];
  });
}
