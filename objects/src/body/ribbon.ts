/**
 * The loose end of the strap on the pack. It weighs next to nothing, so it shows what the air does:
 * it hangs like lead where there is none, stands out flat in the wind of a dense one, and in a storm
 * on Mars it streams although the storm moves nobody.
 */
import { clamp, type Triple } from './skeleton.ts';

/** Length of one piece, in meters. The ribbon is a chain of them. */
export const RIBBON_PIECE = 0.105;
export const RIBBON_PIECES = 4;
/** Where it is sewn on, in the space of the pack: the upper left corner of the pack. */
export const RIBBON_AT: Triple = [0.158, 0.352, -0.262];

/** Kilograms per square meter of doubled webbing. An estimate. */
const CLOTH = 0.3;
/** Drag of a strip that lies along the wind and flutters, for its area. Estimate from flags. */
const DRAG = 0.4;

export interface Air {
  gravity: number;
  density: number;
  /** Two paces of the flutter, in radians per second. See `flutterSeconds`. */
  paces: readonly [number, number];
}

/** A flag flutters about once while the wind passes some lengths of it. */
export const flutterSeconds = (passing: number): number => 1 / Math.min(4.5, 0.3 + 0.35 * passing);

/**
 * Directions of the pieces, seen by the person. `wind` is the air that passes, along the x and z of
 * the figure, `climb` the speed of the body upward, and `facing` the turn of the chest.
 */
export function ribbonAt(
  { gravity, density, paces }: Air,
  wind: readonly [number, number],
  climb: number,
  facing: number,
  clock: number,
  phase: number,
): Triple[] {
  const speed = Math.hypot(wind[0], wind[1]);
  const lift = Math.min((0.5 * density * DRAG * speed) / (CLOTH * gravity), 9 / (speed + 1e-9));
  /** How far the air holds the ribbon out, from 0 to 1. */
  const held = (lift * speed) / Math.hypot(1, lift * speed);
  const [s, c] = [Math.sin(facing), Math.cos(facing)];
  return Array.from({ length: RIBBON_PIECES }, (_, i): Triple => {
    const loose = (i + 1) / RIBBON_PIECES;
    const wave = paces[0] * clock - i * 1.35 + phase * Math.PI * 2;
    const flutter = held * (0.12 + 0.3 * loose);
    // Cloth has no weight while the body falls, and drags while it rises.
    const floats = clamp(-0.35 * climb * loose, -0.12, 0.4);
    const x = wind[0] * lift + flutter * Math.sin(wave) * (speed > 0 ? wind[1] / speed : 0);
    const z = wind[1] * lift - flutter * Math.sin(wave) * (speed > 0 ? wind[0] / speed : 0);
    const y = -1 + flutter * 0.5 * Math.sin(paces[1] * clock - i + phase * 9) + floats;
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
