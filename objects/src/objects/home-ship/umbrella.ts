import { type BufferGeometry, type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { button, gridSurface, type PartBin, softBox } from '../../kit/shapes';
import { outward, SMALL } from './cloak';
import { cord, rod } from './shapes';

/** One rib of the umbrella: its direction from the middle of the ring, and where its tip is. */
export interface Rib {
  angle: number;
  reach: number;
  y: number;
}

export interface UmbrellaOptions {
  /** Middle of the ring at the height where the ribs have their hinges. */
  middle: Vector3;
  radius: number;
  ribs: readonly Rib[];
  wear: number;
  random: () => number;
  /** Bays, by number, that have been cut out for patches. Only their ribs are left. */
  cut?: readonly number[];
  /** Where the brace of a raised rib stands. Ribs over doors and windows hang from others. */
  brace?: (root: Vector3, angle: number) => Vector3 | null;
}

/** Two layers of cloth with felt between them are as thick as a hand. */
const THICK = 0.07;
const COLUMNS = 7;
/**
 * Rows of a bay from its hinge to its tip, as shares of its length, and the panel of cloth that each
 * lies on. Two rows close together make a seam that stays a line.
 */
const ROWS: readonly (readonly [share: number, panel: number])[] = [
  ...([0, 0.11, 0.22, 0.325].map((share) => [share, 0]) as [number, number][]),
  ...([0.343, 0.45, 0.555, 0.658].map((share) => [share, 1]) as [number, number][]),
  ...([0.676, 0.79, 0.9, 1].map((share) => [share, 2]) as [number, number][]),
];
/** How far the air has burnt each panel. The outer ones met it first. */
const BURNT = [0.06, 0.36, 0.72] as const;

/**
 * The umbrella that braked the ship in the air. Nobody needs it any more, so its bays hang around
 * the hold and keep the wind from the feet of the ship, or are raised as a roof over the ramp. The
 * side that met the air is scorched toward the tips. Returns the tips.
 */
export function addUmbrella(parts: PartBin, options: UmbrellaOptions): Vector3[] {
  const { middle, radius, ribs, wear, random, cut = [], brace } = options;
  const roots = ribs.map(({ angle }) => middle.clone().addScaledVector(outward(angle), radius));
  const tips = ribs.map(({ angle, reach, y }) =>
    middle.clone().setY(y).addScaledVector(outward(angle), reach),
  );
  ribs.forEach(({ angle }, i) => {
    const [root, tip] = [roots[i]!, tips[i]!];
    parts.add('hard', rod(root, tip, 0.055, 8), PALETTE.fitting);
    parts.add(
      'hard',
      softBox([0.24, 0.24, 0.24], root.toArray(), 0.03, [0, angle, 0]),
      PALETTE.shellDark,
    );
    parts.add(
      'fittings',
      softBox([0.1, 0.1, 0.14], tip.toArray(), 0.02, [0, angle, 0]),
      PALETTE.steel,
    );
    // Braces from the hold or from the cloak carry the raised ones.
    const from = brace?.(root, angle);
    if (from) {
      const out = root.clone().lerp(tip, 0.45);
      parts.add('hard', rod(from, out, 0.04, 6), PALETTE.fitting);
      parts.add('hard', softBox([0.14, 0.14, 0.14], from.toArray(), 0.02), PALETTE.shellDark);
    }
  });
  for (let i = 0; i + 1 < ribs.length; i += 1) {
    if (cut.includes(i)) continue;
    addBay(parts, [roots[i]!, tips[i]!], [roots[i + 1]!, tips[i + 1]!], {
      outer: outward((ribs[i]!.angle + ribs[i + 1]!.angle) / 2),
      wear,
      tint: random(),
      number: i,
    });
  }
  return tips;
}

export interface BayOptions {
  /** Away from the ship, for a bay that hangs upright. */
  outer: Vector3;
  wear: number;
  /** How far its cloth has faded, from 0 to 1. */
  tint: number;
  number: number;
}

/** One bay of two layers between two ribs, each from its root to its tip. */
export function addBay(
  parts: PartBin,
  [r0, t0]: readonly [Vector3, Vector3],
  [r1, t1]: readonly [Vector3, Vector3],
  { outer, wear, tint, number: i }: BayOptions,
): void {
  const base = blend(PALETTE.canvas, PALETTE.ballast, 0.25 + 0.2 * tint);
  const facing = t0.clone().sub(r0).cross(r1.clone().sub(r0)).normalize();
  if (facing.y < 0 && Math.abs(facing.y) > 0.3) facing.negate();
  if (Math.abs(facing.y) <= 0.3 && facing.dot(outer) < 0) facing.negate();
  const at = (u: number, w: number, lift: number): Vector3 => {
    // The hem is drawn in between two ribs, and wind has left a belly in the cloth.
    const drawn = 0.09 * Math.sin(Math.PI * u) * w;
    const v = w * (0.985 - drawn);
    const quilt = 0.05 * Math.abs(Math.sin(w * Math.PI * 3)) ** 0.6 * Math.sin(Math.PI * u) ** 0.4;
    const belly = -0.16 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, w * 1.05));
    return r0
      .clone()
      .lerp(r1, u)
      .lerp(t0.clone().lerp(t1, u), v)
      .addScaledVector(facing, lift + belly + (lift > 0 ? quilt : -quilt));
  };
  const rows = (lift: number): Vector3[][] =>
    ROWS.map(([w]) => Array.from({ length: COLUMNS + 1 }, (_, k) => at(k / COLUMNS, w, lift)));
  const burnt = (index: number, most: number): Color => {
    const u = (index % (COLUMNS + 1)) / COLUMNS;
    const row = Math.floor(index / (COLUMNS + 1));
    const [w, panel] = ROWS[row]!;
    // Each panel is burnt from its outer edge on, less in the shade of the ribs.
    const along = w * 3 - panel;
    const tongue = 0.07 * Math.sin(u * 5 + i * 2.1) + 0.1 * Math.sin(Math.PI * u);
    const heat = Math.min(1, BURNT[panel]! + 0.24 * along + tongue) * most;
    const scorched = blend(
      blend(base, PALETTE.woodDark, Math.min(1, heat * 1.3)),
      PALETTE.fitting,
      heat * 0.75,
    );
    const isSeam = row % 4 === 0 ? row > 0 : row % 4 === 3 && row < ROWS.length - 1;
    return shade(blend(scorched, PALETTE.canvasSoil, 0.25 * wear), isSeam ? 0.72 : 1);
  };
  // Each layer looks away from the other. The page finds no light on a layer that looks inward.
  const isTurned = r1.clone().sub(r0).cross(t0.clone().sub(r0)).dot(facing) < 0;
  const layer = (side: 1 | -1): BufferGeometry =>
    gridSurface(rows((side * THICK) / 2), { flip: isTurned === side > 0 });
  // The lower side of a raised bay, and the inner side of a hanging one, met the air.
  parts.add('canvas', layer(1), (_p, _n, index) => burnt(index, 0.35));
  parts.add('canvas', layer(-1), (_p, _n, index) => burnt(index, 1));
  const hem = Array.from({ length: COLUMNS + 1 }, (_, k) => at(k / COLUMNS, 1, 0));
  parts.add('canvas', cord(hem, 0.05), shade(PALETTE.webbing, 0.6));
  // Eyes along the hem, in which the lines ran that opened it.
  for (let k = 1; k < 2 * COLUMNS; k += 1)
    parts.add(
      SMALL,
      button(at(k / (2 * COLUMNS), 0.972, THICK / 2 - 0.012), facing, 0.032, 0.02, 8),
      PALETTE.steel,
    );
  // A line along each side, tied to the rib beside it.
  for (const [side, root, tip] of [
    [0.03, r0, t0],
    [0.97, r1, t1],
  ] as const) {
    const line = [0.03, 0.2, 0.4, 0.6, 0.8, 0.95].map((w) => at(side, w, THICK / 2 + 0.02));
    parts.add('canvas', cord(line, 0.014), PALETTE.rope);
    for (let k = 1; k <= 7; k += 1)
      parts.add(
        SMALL,
        rod(at(side, k / 7.6, THICK / 2 + 0.02), root.clone().lerp(tip, k / 7.8), 0.012),
        PALETTE.rope,
      );
  }
}
