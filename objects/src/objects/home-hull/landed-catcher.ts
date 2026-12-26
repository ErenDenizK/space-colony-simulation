import type { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rod, rope, softBox, turned } from '../../kit/shapes';
import { v3 } from './furnish';
import { type LandedForm, TANK } from './landed-form';
import { DARK, landingLeg, WHITE_OLD } from './landed-hull';
import { MovedBin } from './moved-bin';

/** How tall the sail is. Under much weight a wet one pulls its masts over, so there it is short. */
const TALL = [2.75, 2.45, 1.75] as const;
const HALF = 1.86;
/** How far before the end of the barrel the masts stand. */
const BEFORE = 0.5;

/**
 * The only water up here drifts by as a mist of acid. At the blind end of the tank they set the sail
 * of a landing parachute across the wind. What it catches runs down its belly to a gutter, and a
 * hose leads it to the still that makes water of it.
 */
export function addCatcher(parts: PartBin, form: LandedForm): void {
  const bin = new MovedBin(parts, form.tank(false));
  const x = form.left - BEFORE;
  const low = TANK.y + form.build.lift + 1.12;
  const top = low + TALL[form.weight];
  addSail(bin, x, low, top);
  addMasts(bin, form, x, top);
  addGutter(bin, x, low);
  addStill(bin, x + 0.12, low);
}

/** A place on the sail: `u` from mast to mast, `v` from its foot to its head. */
function onSail(x: number, low: number, top: number, u: number, v: number): Vector3 {
  const across = Math.sin(Math.PI * u) ** 0.8;
  const belly = 0.52 * across * Math.sin(Math.PI * Math.min(1, 0.12 + 0.8 * v)) ** 0.9;
  // Its edges are cut hollow, so that the wind does not shake them.
  const edge = 1 - 0.09 * Math.sin(Math.PI * v);
  const foot = 0.1 * across;
  return v3(
    x - 0.03 - belly,
    lerp(low - foot, top - 0.16 * across, v),
    lerp(-HALF, HALF, u) * edge * lerp(1, 0.8, v),
  );
}

function addSail(parts: PartBin, x: number, low: number, top: number): void {
  const cloth = blend(PALETTE.canvas, PALETTE.linen, 0.3);
  const acid = blend(PALETTE.accent, PALETTE.canvasSoil, 0.5);
  const paint = (p: Vector3) => {
    const wet = Math.max(0, 1 - (p.y - low) / (0.62 * (top - low)));
    const panel = Math.floor(((p.z + HALF) / (HALF * 2)) * 5) % 2;
    return blend(panel ? cloth : shade(cloth, 0.9), acid, 0.62 * wet ** 1.4);
  };
  const rows = (lift: number): Vector3[][] =>
    Array.from({ length: 9 }, (_, r) =>
      Array.from({ length: 16 }, (__, i) => onSail(x + lift, low, top, i / 15, r / 8)),
    );
  // Two faces, because cloth that looks away from the light with one face would turn black.
  parts.add('cloth', gridSurface(rows(-0.012), { flip: false }), paint);
  parts.add('cloth', gridSurface(rows(0.012), { flip: true }), (p) => shade(paint(p), 0.92));
  for (const u of [0.2, 0.4, 0.6, 0.8])
    parts.add(
      'cloth',
      rope(
        Array.from({ length: 9 }, (_, i) => onSail(x - 0.015, low, top, u, i / 8)),
        0.014,
        5,
      ),
      PALETTE.webbing,
    );
  for (const v of [0, 1])
    parts.add(
      'cloth',
      rope(
        Array.from({ length: 12 }, (_, i) => onSail(x, low, top, i / 11, v)),
        0.028,
        6,
      ),
      PALETTE.webbing,
    );
}

/** Two legs of the ship, a yard between them, and stays back to the frame that carries the tank. */
function addMasts(parts: PartBin, form: LandedForm, x: number, top: number): void {
  const radius = 0.05 + form.build.leg * 0.25;
  const wide = HALF + 0.12;
  for (const side of [-1, 1]) {
    const head = v3(x, top + 0.12, side * wide * 0.82);
    const foot = v3(x, 0, side * (wide + 0.22));
    landingLeg(parts, head, foot, radius);
    parts.add('hard', softBox([0.16, 0.18, 0.16], head.toArray(), 0.025), DARK);
    parts.add(
      'fittings',
      rod(
        head,
        v3(form.left + 1.35, TANK.y + form.build.lift + TANK.radius * 0.98, side * 0.6),
        0.014,
        5,
      ),
      PALETTE.steel,
    );
  }
  parts.add(
    'hard',
    rod(v3(x, top + 0.12, -wide * 0.95), v3(x, top + 0.12, wide * 0.95), 0.045, 9),
    WHITE_OLD,
  );
}

/** Half a pipe under the foot of the sail. It falls to one side, where the hose begins. */
function addGutter(parts: PartBin, x: number, low: number): void {
  const line = [-1, -0.5, 0, 0.5, 1].map((s) =>
    v3(x - 0.05 - 0.3 * (1 - s * s), low - 0.17 - 0.07 * s, s * (HALF + 0.02)),
  );
  parts.add('hard', rope(line, 0.075, 8), DARK);
}

/** A drum that is warmed, a coil in which the steam turns to water, and the bottle for the water. */
function addStill(parts: PartBin, x: number, low: number): void {
  const at = v3(x, 0, 0.98);
  parts.add(
    'hard',
    turned(
      [
        [0.4, 0.1],
        [0.43, 0.13],
        [0.43, 0.42],
        [0.455, 0.44],
        [0.455, 0.5],
        [0.43, 0.52],
        [0.43, 0.86],
        [0.36, 0.98],
        [0.12, 1.06],
        [0.1, 1.16],
      ],
      at.toArray(),
      22,
    ),
    blend(PALETTE.shell, PALETTE.steel, 0.35),
  );
  parts.add('hard', softBox([1.0, 0.1, 1.5], [x, 0.05, 0.65], 0.03), DARK);
  // The hose comes down from the low end of the gutter and stays clear of the leg.
  parts.add(
    'hard',
    rope(
      [
        v3(x - 0.16, low - 0.24, HALF - 0.08),
        v3(x - 0.2, low - 0.7, HALF - 0.16),
        v3(x - 0.12, lerp(low, 1, 0.6), 1.42),
        v3(x - 0.04, 1.42, 1.2),
        v3(x, 1.14, 1.0),
      ],
      0.035,
      7,
    ),
    PALETTE.rubber,
  );
  const coil = Array.from({ length: 37 }, (_, i) => {
    const t = (i / 12) * Math.PI * 2;
    return v3(x + Math.cos(t) * 0.17, 0.82 - i * 0.015, 0.24 + Math.sin(t) * 0.17);
  });
  parts.add(
    'fittings',
    rope([v3(x, 1.1, 0.95), v3(x + 0.05, 1.12, 0.6), ...coil], 0.022, 6),
    PALETTE.accent,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.13, 0.1],
        [0.14, 0.12],
        [0.14, 0.6],
        [0.06, 0.72],
        [0.05, 0.8],
      ],
      [x, 0, 0.24],
      14,
    ),
    PALETTE.linen,
  );
}
