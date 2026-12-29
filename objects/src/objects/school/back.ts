import { type Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { Nook, type Triple } from '../../kit/hall/nook';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, orientOutward, type PartBin } from '../../kit/shapes';
import { boxLoop, circleLoop, contactShade } from '../../kit/soft-parts';
import { troddenWay } from '../../kit/yard';
import { pointAt } from './form';

/**
 * The yard behind belongs to the children. They were born here or came too small to remember it, so
 * they play the landing again and again, in a ship made of what the real one left over.
 */

const SHIP = { x: 8.0, z: -8.05 } as const;
/** The round way out, just as high as somebody of ten years. */
export const BURROW = { x: 4.0, z: -8.0, radius: 0.74 } as const;
const PAINTS: readonly Color[] = [PALETTE.wool, PALETTE.accent, PALETTE.leaf, PALETTE.ink];

/** How the children found the sides of their ship: length, shift, lean, and paint of each plate. */
const PLATES: readonly (readonly [tall: number, up: number, lean: number, paint: Color])[] = [
  [2.36, 0.02, 0.012, blend(PALETTE.linen, PALETTE.shell, 0.06)],
  [2.24, -0.05, -0.02, shade(PALETTE.linen, 0.93)],
  [2.44, 0.05, 0.016, blend(PALETTE.shell, PALETTE.linen, 0.34)],
  [2.3, 0.0, -0.014, PALETTE.linen],
  [2.2, 0.06, 0.03, shade(PALETTE.linen, 0.88)],
  [2.42, -0.03, -0.01, blend(PALETTE.ballast, PALETTE.linen, 0.3)],
  [2.28, 0.03, 0.02, PALETTE.linen],
  [2.36, -0.04, -0.026, blend(PALETTE.shell, PALETTE.linen, 0.5)],
];

/** Plates from crates stand around a drum, tied with two belts. No two of them are alike. */
function addHull(nook: Nook, r: number): void {
  nook.lathe(
    [
      [r - 0.12, 0.66],
      [r - 0.12, 3.02],
    ],
    [0, 0, 0],
    PALETTE.shellDark,
    12,
  );
  PLATES.forEach(([tall, up, lean, paint], i) => {
    const side = nook.nook([0, 1.86 + up, 0], (i * Math.PI) / 4);
    side.box([0.6, tall, 0.05], [0, 0, r - 0.03], paint, 0, [0, 0, lean]);
    // Rims and fields are still those of the crate that a plate comes from.
    if (i % 3 === 2) side.box([0.36, tall * 0.34, 0.03], [0, -0.55, r], shade(paint, 1.1), 0);
    // Everybody painted one piece of the stripe, as high as they thought it was.
    const height = [0.72, 0.78, 0.7, 0.8, 0.74, 0.68, 0.79, 0.73][i]!;
    const paintTilt = [0.05, -0.04, 0.02, 0.07, -0.05, 0.04, -0.02, 0.05][i]!;
    if (i === 5) return;
    side.box([0.585, 0.2 + 0.05 * (i % 3), 0.012], [0, height, r], PALETTE.ink, 0, [
      0,
      0,
      paintTilt,
    ]);
  });
  for (const y of [1.02, 2.86])
    nook.cord(
      Array.from({ length: 8 }, (_, i): Triple => {
        const angle = ((i + 0.5) * Math.PI) / 4;
        return [Math.sin(angle) * (r * 1.09), y, Math.cos(angle) * (r * 1.09)];
      }),
      0.035,
      PALETTE.webbing,
      5,
      true,
    );
}

/** The nose is sewn from what was red. It was filled with rags, and has sunk to one side. */
function addNose(nook: Nook, r: number): void {
  const sides = 16;
  const reds = [PALETTE.wool, blend(PALETTE.wool, PALETTE.linen, 0.14), shade(PALETTE.wool, 0.86)];
  const rings: readonly (readonly [radius: number, y: number, aside: number])[] = [
    [1.12, 2.96, 0],
    [1.16, 3.06, 0],
    [1.06, 3.3, 0.01],
    [0.86, 3.62, 0.05],
    [0.6, 3.92, 0.13],
    [0.36, 4.16, 0.24],
    [0.14, 4.32, 0.36],
    [0.001, 4.36, 0.4],
  ];
  const rows = rings.map(([radius, y, aside], k) =>
    Array.from({ length: sides + 1 }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      // Seams draw the cloth in between its gores.
      const out = radius * r * (i % 4 === 0 ? 0.95 : 1.02);
      return new Vector3(
        Math.sin(angle) * out - aside,
        y + 0.03 * Math.sin(angle * 2 + k),
        Math.cos(angle) * out,
      );
    }),
  );
  nook.add(orientOutward(gridSurface(rows)), (_p, _n, index) => {
    const i = index % (sides + 1);
    return shade(reds[Math.floor(i / 4) % 3]!, i % 4 === 0 ? 0.74 : 1);
  });
  nook.bar([-0.38, 4.3, 0], [-0.62, 4.78, 0], 0.022, PALETTE.steel, 6);
  nook.ball([-0.63, 4.8, 0], 0.075, PALETTE.accent, 9);
}

function addShip(parts: PartBin): void {
  // Nobody of twelve years builds a true vertical. The hatch looks to the way out of the school.
  const nook = new Nook(parts, 'hard', [SHIP.x, 0, SHIP.z], [0.03, Math.PI + 0.5, -0.055]);
  const r = 0.74;
  addHull(nook, r);
  addNose(nook, r);
  // One window, which is the lid of a tin, and a hatch that opens.
  nook.bar([0.03, 2.2, r - 0.05], [0.03, 2.2, r + 0.06], 0.24, PALETTE.shellDark, 16);
  nook.bar([0.03, 2.2, r], [0.03, 2.2, r + 0.075], 0.17, PALETTE.lining, 16);
  nook.box([0.52, 0.8, 0.08], [-0.02, 1.3, r + 0.01], PALETTE.accent, 0.1, [0, 0, 0.05]);
  nook.box([0.18, 0.05, 0.06], [0.1, 1.32, r + 0.08], PALETTE.fitting, 0);
  // Legs, as on the real one.
  for (let i = 0; i < 4; i += 1) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    nook.bar(
      [cos * r * 0.98, 1.3, sin * r * 0.98],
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
    nook.box([0.36, 0.06, 0.36], [cos * 1.34, 0.03, sin * 1.34], PALETTE.woodDark, 0);
  }
  nook.lathe(
    [
      [0.44, 0.24],
      [0.2, 0.62],
    ],
    [0, 0, 0],
    PALETTE.fitting,
    14,
  );
  nook.box([0.6, 0.42, 0.5], [0, 0.2, 1.08], blend(PALETTE.shell, PALETTE.ballast, 0.45), 0.06);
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
      5,
      true,
    );
  }
  const leaf = new Nook(parts, 'hard', [x, r * 0.94, z], Math.PI);
  leaf.bar([0, 0, -0.06], [0, 0, 0.05], r - 0.02, PALETTE.accent, sides);
  leaf.bar([0, 0, 0.04], [0, 0, 0.085], r * 0.7, shade(PALETTE.accent, 0.86), sides);
  addSun(leaf, r);
  addThreshold(new Nook(parts, 'hard', [x, 0, z], Math.PI));
  contactShade(parts, boxLoop(new Vector3(x, 0, (z + from) / 2 - 0.3), 1.3, 1.5, 0.2), {
    reachMeters: 0.45,
    strength: 0.7,
    detail: 0.35,
    steps: 3,
  });
}

/** Somebody has painted the sun of the old world on the door. Its middle is the handle. */
function addSun(leaf: Nook, r: number): void {
  const paint = blend(PALETTE.linen, PALETTE.accent, 0.12);
  leaf.bar([0, 0, 0.08], [0, 0, 0.1], r * 0.3, paint, 14);
  for (let i = 0; i < 9; i += 1) {
    const angle = (i / 9) * Math.PI * 2 + 0.09 * Math.sin(i * 5);
    const long = 0.15 + 0.035 * Math.sin(i * 3);
    leaf
      .nook([0, 0, 0], [0, 0, angle])
      .box([0.055, long, 0.012], [0, r * 0.38 + long / 2, 0.089], paint, 0);
  }
  leaf.bar([0, 0, 0.1], [0, 0, 0.17], 0.05, PALETTE.shellDark, 8);
  leaf.box([0.34, 0.06, 0.05], [0, 0, 0.18], PALETTE.shellDark, 0);
  for (const y of [-0.3, 0.3])
    leaf.box([0.22, 0.11, 0.08], [r - 0.02, y, 0.08], PALETTE.fitting, 0);
}

/** A tread, a mat for boots, and a rail as high as a hand of seven years reaches. */
function addThreshold(nook: Nook): void {
  nook.box([1.0, 0.15, 0.36], [0, 0.05, 0.3], PALETTE.woodDark, 0);
  for (const x of [-0.36, -0.12, 0.12, 0.36])
    nook.box([0.21, 0.03, 0.4], [x, 0.14, 0.3], shade(PALETTE.wood, 0.94 + 0.2 * Math.abs(x)), 0);
  for (let i = 0; i < 4; i += 1)
    nook.box(
      [1.16, 0.035, 0.18],
      [0.02 * Math.sin(i * 4), 0.02, 0.62 + i * 0.2],
      i % 2 ? PALETTE.webbing : blend(PALETTE.wool, PALETTE.ballast, 0.5),
      0,
    );
  const x = 0.86;
  nook.cord(
    [
      [x, 0.0, 1.22],
      [x, 0.48, 1.22],
      [x, 0.58, 1.18],
      [x, 0.62, 1.08],
      [x, 0.66, 0.3],
      [x - 0.04, 0.68, 0.06],
    ],
    0.034,
    PALETTE.accent,
    7,
  );
  nook.bar([x, 0, 0.5], [x, 0.65, 0.5], 0.026, PALETTE.steel, 6);
}

const TOWN = { x: 5.75, z: -9.0 } as const;
/** Buckets turned over, in a ring around the highest: place, radius below, and height. */
const TOWERS: readonly (readonly [x: number, z: number, radius: number, height: number])[] = [
  [0, 0, 0.24, 0.56],
  [-0.62, 0.12, 0.17, 0.3],
  [-0.3, -0.48, 0.17, 0.32],
  [0.36, -0.46, 0.17, 0.27],
  [0.62, 0.1, 0.17, 0.33],
];

/** Somebody has built the town again, of sand that holds together because no rain ever falls on it. */
function addSandTown(parts: PartBin, footing: Footing): void {
  if (footing !== 'soil') return;
  const damp = shade(PALETTE.linen, 0.86);
  const sand = new Nook(parts, 'ground', [TOWN.x, 0, TOWN.z]);
  for (const [x, z, radius, height] of TOWERS)
    sand.lathe(
      [
        [radius * 1.35, -0.02],
        [radius * 1.02, 0.05],
        [radius * 0.8, height],
      ],
      [x, 0, z],
      damp,
      12,
    );
  // A wall runs from tower to tower, and has a gate where the ship lands.
  for (let i = 1; i + 1 < TOWERS.length; i += 1) {
    const [a, b] = [TOWERS[i]!, TOWERS[i + 1]!];
    const turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    sand.box([long, 0.2, 0.12], [(a[0] + b[0]) / 2, 0.07, (a[1] + b[1]) / 2], damp, 0, [
      0,
      turn,
      0,
    ]);
  }
  const top = TOWERS[0]![3];
  const flag = new Nook(parts, 'hard', [TOWN.x, 0, TOWN.z], 0.3);
  flag.bar([0, top - 0.05, 0], [0, top + 0.52, 0], 0.013, PALETTE.wood, 5);
  flag.box([0.3, 0.18, 0.012], [0.16, top + 0.42, 0], PALETTE.wool, 0);
  // The bucket lies where it was dropped.
  const bucket = new Nook(parts, 'hard', [TOWN.x + 0.95, 0.15, TOWN.z - 0.42], [1.35, 0.7, 0]);
  bucket.lathe(
    [
      [0.13, -0.15],
      [0.17, 0.15],
    ],
    [0, 0, 0],
    PALETTE.ink,
    12,
  );
  bucket.bar([0, 0.13, 0], [0, 0.156, 0], 0.145, PALETTE.rubber, 12);
}

/** Two tracks lead down the drift. They were pressed by the lid of a drum, which lies below. */
export const SLIDES = [
  { at: -0.55, depth: 0.17 },
  { at: 1.15, depth: 0.12 },
] as const;

function addSled(parts: PartBin, footing: Footing): void {
  if (footing === 'deck') return;
  const sled = new Nook(parts, 'hard', [SLIDES[0].at - 0.35, 0.17, -8.75], [-0.3, 0, 0.14]);
  const paint = blend(PALETTE.leaf, PALETTE.linen, 0.12);
  sled.lathe(
    [
      [0.3, -0.07],
      [0.46, 0.04],
      [0.5, 0.045],
      [0.49, 0.08],
      [0.42, 0.055],
      [0.26, -0.02],
    ],
    [0, 0, 0],
    (p) => shade(paint, p.y < 0.02 ? 0.8 : 1.1),
    18,
  );
  for (const x of [-0.24, 0.24]) sled.box([0.05, 0.07, 0.2], [x, 0.04, 0], PALETTE.rope, 0);
}

export function addBack(parts: PartBin, footing: Footing): void {
  addShip(parts);
  addBurrow(parts);
  addSandTown(parts, footing);
  addSled(parts, footing);
  // They walk around their town, never through it.
  const way = [
    [3.9, -9.1],
    [4.3, -10.0],
    [5.4, -10.35],
    [6.6, -10.2],
    [7.4, -9.7],
  ].map(([x, z]) => new Vector3(x, 0, z));
  troddenWay(parts, footing, way, 0.62);
}
