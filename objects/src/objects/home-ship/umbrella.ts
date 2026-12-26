import { type BufferGeometry, type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rope, smoothstep, softBox } from '../../kit/shapes';
import { outward } from './cloak';
import { rod } from './shapes';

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
const ROWS = 9;
const COLUMNS = 7;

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
    const tint = random();
    const base = blend(PALETTE.canvas, PALETTE.ballast, 0.25 + 0.2 * tint);
    const seamTone = (v: number): number =>
      Math.min(
        ...[0.34, 0.68].map((line) => 0.72 + 0.28 * smoothstep(0, 0.035, Math.abs(v - line))),
      );
    const [r0, r1, t0, t1] = [roots[i]!, roots[i + 1]!, tips[i]!, tips[i + 1]!];
    const facing = t0.clone().sub(r0).cross(r1.clone().sub(r0)).normalize();
    if (facing.y < 0 && Math.abs(facing.y) > 0.3) facing.negate();
    const outer = outward((ribs[i]!.angle + ribs[i + 1]!.angle) / 2);
    if (Math.abs(facing.y) <= 0.3 && facing.dot(outer) < 0) facing.negate();
    const at = (u: number, w: number, lift: number): Vector3 => {
      // The hem is drawn in between two ribs, and wind has left a belly in the cloth.
      const drawn = 0.09 * Math.sin(Math.PI * u) * w;
      const v = w * (0.985 - drawn);
      const quilt =
        0.05 * Math.abs(Math.sin(w * Math.PI * 3)) ** 0.6 * Math.sin(Math.PI * u) ** 0.4;
      const belly = -0.16 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, w * 1.05));
      return r0
        .clone()
        .lerp(r1, u)
        .lerp(t0.clone().lerp(t1, u), v)
        .addScaledVector(facing, lift + belly + (lift > 0 ? quilt : -quilt));
    };
    const rows = (lift: number): Vector3[][] =>
      Array.from({ length: ROWS + 1 }, (_, j) =>
        Array.from({ length: COLUMNS + 1 }, (_, k) => at(k / COLUMNS, j / ROWS, lift)),
      );
    const share = (index: number): [number, number] => [
      (index % (COLUMNS + 1)) / COLUMNS,
      Math.floor(index / (COLUMNS + 1)) / ROWS,
    ];
    const burnt = (index: number, most: number): Color => {
      const [u, w] = share(index);
      const tongue = 0.12 * Math.sin(u * 9 + i * 2.1) + 0.07 * Math.sin(u * 23 + i);
      const heat = smoothstep(0.35, 1.05, w + tongue) * most;
      const scorched = blend(
        blend(base, PALETTE.woodDark, Math.min(1, heat * 1.3)),
        PALETTE.fitting,
        heat * 0.75,
      );
      return shade(blend(scorched, PALETTE.canvasSoil, 0.25 * wear), seamTone(w));
    };
    // Each layer looks away from the other. The page finds no light on a layer that looks inward.
    const isTurned = r1.clone().sub(r0).cross(t0.clone().sub(r0)).dot(facing) < 0;
    const layer = (side: 1 | -1): BufferGeometry =>
      gridSurface(rows((side * THICK) / 2), { flip: isTurned === side > 0 });
    // The lower side of a raised bay, and the inner side of a hanging one, met the air.
    parts.add('canvas', layer(1), (_p, _n, index) => burnt(index, 0.35));
    parts.add('canvas', layer(-1), (_p, _n, index) => burnt(index, 1));
    const hem = Array.from({ length: COLUMNS + 1 }, (_, k) => at(k / COLUMNS, 1, 0));
    parts.add('canvas', rope(hem, 0.05, 6), shade(PALETTE.webbing, 0.6));
    // Cords tie each side to its rib.
    for (const [side, root, tip] of [
      [0.03, r0, t0],
      [0.97, r1, t1],
    ] as const) {
      const cord: Vector3[] = [];
      for (let k = 1; k <= 7; k += 1) {
        cord.push(at(side, k / 7.6, THICK / 2 + 0.01));
        cord.push(
          root
            .clone()
            .lerp(tip, lerp(k, k + 1, 0.5) / 7.8)
            .addScaledVector(facing, 0.06),
        );
      }
      parts.add('canvas', rope(cord, 0.013, 3), PALETTE.rope);
    }
  }
  return tips;
}
