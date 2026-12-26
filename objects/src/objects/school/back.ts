import { type Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { trodden } from '../../kit/hall/ground';
import { Nook, roundTurned, type Triple } from '../../kit/hall/nook';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, orientOutward, type PartBin } from '../../kit/shapes';
import { boxLoop, circleLoop, contactShade } from '../../kit/soft-parts';
import { pointAt } from './form';

/**
 * The yard behind belongs to the children. They were born here or came too small to remember it, so
 * they play the landing again and again, in a ship made of what the real one left over.
 */

const SHIP = { x: 8.0, z: -8.05 } as const;
/** The round way out, just as high as somebody of ten years. */
export const BURROW = { x: 4.0, z: -8.0, radius: 0.74 } as const;
const PAINTS: readonly Color[] = [PALETTE.wool, PALETTE.accent, PALETTE.leaf, PALETTE.ink];

function addShip(parts: PartBin): void {
  // Nobody of twelve years builds a true vertical.
  const nook = new Nook(parts, 'hard', [SHIP.x, 0, SHIP.z], [0.03, 0.5, -0.055]);
  const white = shade(PALETTE.linen, 0.98);
  const r = 0.74;
  nook.lathe(
    [
      [0.42, 0.62],
      [r, 0.78],
      [r, 1.86],
      [r + 0.05, 1.9],
      [r + 0.05, 2.0],
      [r, 2.04],
      [r, 3.05],
    ],
    [0, 0, 0],
    (p) => (p.y > 2.02 ? white : blend(PALETTE.shell, PALETTE.linen, 0.25)),
    22,
  );
  // The nose is the lid of a filter, and two rings of paint make it a ship.
  nook.add(
    roundTurned(
      [
        [r + 0.06, 3.0],
        [r + 0.06, 3.1],
        [r * 0.9, 3.42],
        [r * 0.66, 3.82],
        [r * 0.36, 4.16],
        [0.06, 4.38],
        [0.001, 4.4],
      ],
      [0, 0, 0],
      22,
    ),
    PALETTE.wool,
  );
  nook.bar([0, 4.36, 0], [0, 4.86, 0], 0.025, PALETTE.steel, 6);
  nook.ball([0, 4.88, 0], 0.075, PALETTE.accent, 9);
  nook.lathe(
    [
      [r + 0.006, 2.62],
      [r + 0.006, 2.84],
    ],
    [0, 0, 0],
    PALETTE.ink,
    22,
  );
  // One window, which is the lid of a tin, and a hatch that opens.
  nook.bar([0, 2.42, r - 0.05], [0, 2.42, r + 0.06], 0.25, PALETTE.shellDark, 16);
  nook.bar([0, 2.42, r], [0, 2.42, r + 0.075], 0.18, PALETTE.lining, 16);
  nook.box([0.66, 0.86, 0.1], [0, 1.34, r - 0.02], PALETTE.accent, 0.12);
  nook.box([0.2, 0.05, 0.06], [0.12, 1.36, r + 0.06], PALETTE.fitting, 0.015);
  // Legs, as on the real one.
  for (let i = 0; i < 4; i += 1) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    nook.bar(
      [cos * r * 0.9, 1.3, sin * r * 0.9],
      [cos * 1.34, 0.04, sin * 1.34],
      0.05,
      PALETTE.woodDark,
    );
    nook.bar(
      [cos * 0.4, 0.68, sin * 0.4],
      [cos * 1.08, 0.5, sin * 1.08],
      0.035,
      PALETTE.woodDark,
      6,
    );
    nook.box([0.36, 0.06, 0.36], [cos * 1.34, 0.03, sin * 1.34], PALETTE.woodDark, 0.012);
  }
  nook.lathe(
    [
      [0.44, 0.24],
      [0.2, 0.62],
    ],
    [0, 0, 0],
    PALETTE.fitting,
    16,
  );
  nook.box([0.6, 0.42, 0.5], [0, 0.2, 1.12], blend(PALETTE.shell, PALETTE.ballast, 0.45), 0.06);
  contactShade(parts, circleLoop(new Vector3(SHIP.x, 0, SHIP.z), 0.9), {
    reachMeters: 0.8,
    strength: 0.6,
    detail: 0.4,
    steps: 3,
  });
}

/** Folded like a lantern of paper, so that it packs flat. Each class painted one hoop. */
function addBurrow(parts: PartBin): void {
  const { x, z, radius: r } = BURROW;
  const from = pointAt(0.775, 0.1).z + 0.35;
  const sides = 17;
  const folds = 4;
  const ring = (at: number, radius: number): Vector3[] =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const y = r * 0.94 + Math.sin(angle) * radius;
      return new Vector3(x + Math.cos(angle) * radius, Math.max(-0.05, y), at);
    });
  const rows: Vector3[][] = [];
  for (let k = 0; k <= folds * 3; k += 1) {
    const u = k / (folds * 3);
    const swell = k % 3 === 0 ? 0 : 0.11;
    rows.push(ring(from + (z - from) * u, r + swell));
  }
  parts.add('canvas', orientOutward(gridSurface(rows, { closed: true })), (_p, _n, i) =>
    shade(PALETTE.canvas, Math.floor(i / sides) % 3 === 0 ? 0.74 : 1),
  );
  const hoops = new Nook(parts, 'hard');
  for (let k = 1; k <= folds; k += 1) {
    const at = from + ((z - from) * k) / folds;
    hoops.cord(
      ring(at, r + 0.03).map((p): Triple => [p.x, p.y, p.z]),
      k === folds ? 0.085 : 0.05,
      k === folds ? PALETTE.shellDark : blend(PAINTS[k % 4]!, PALETTE.ballast, 0.15),
      7,
      true,
    );
  }
  const leaf = new Nook(parts, 'hard', [x, r * 0.94, z], Math.PI);
  leaf.bar([0, 0, -0.06], [0, 0, 0.05], r - 0.02, PALETTE.accent, sides);
  leaf.bar([0, 0, 0.04], [0, 0, 0.085], r * 0.7, shade(PALETTE.accent, 0.86), sides);
  leaf.box([0.5, 0.07, 0.07], [0, 0.02, 0.13], PALETTE.shellDark, 0.02);
  contactShade(parts, boxLoop(new Vector3(x, 0, (z + from) / 2 - 0.3), 1.3, 1.5, 0.2), {
    reachMeters: 0.45,
    strength: 0.7,
    detail: 0.35,
    steps: 3,
  });
}

/** Somebody has built the town again, of sand that holds together because no rain ever falls on it. */
function addSandTown(parts: PartBin, footing: Footing): void {
  if (footing !== 'soil') return;
  const mounds: [x: number, z: number, radius: number, height: number][] = [
    [5.5, -9.0, 0.42, 0.34],
    [4.72, -9.12, 0.3, 0.26],
    [6.12, -8.62, 0.26, 0.42],
    [5.2, -8.55, 0.2, 0.18],
  ];
  const sand = new Nook(parts, 'ground');
  for (const [x, z, radius, height] of mounds)
    sand.add(
      roundTurned(
        [
          [radius * 1.5, -0.03],
          [radius * 1.08, 0.035],
          [radius * 0.92, height * 0.5],
          [radius * 0.66, height * 0.86],
          [radius * 0.3, height],
          [0.001, height * 1.02],
        ],
        [x, 0, z],
        12,
      ),
      PALETTE.linen,
    );
  const flag = new Nook(parts, 'hard', [mounds[0]![0], 0, mounds[0]![1]]);
  flag.bar([0, 0.3, 0], [0, 0.74, 0], 0.012, PALETTE.wood, 5);
  flag.box([0.2, 0.13, 0.012], [0.1, 0.66, 0], PALETTE.wool, 0);
}

export function addBack(parts: PartBin, footing: Footing): void {
  addShip(parts);
  addBurrow(parts);
  addSandTown(parts, footing);
  const way = [
    [4.0, -7.9],
    [4.05, -8.6],
    [4.6, -9.45],
    [5.7, -9.7],
    [6.9, -9.55],
    [7.6, -9.2],
    [8.2, -8.6],
  ].map(([x, z]) => new Vector3(x, 0.01, z));
  trodden(parts, footing, way, { width: 0.42, strength: 0.4 });
}
