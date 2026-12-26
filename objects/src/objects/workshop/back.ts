import { CatmullRomCurve3, type Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { crateShell } from '../../kit/hard-parts';
import { trodden } from '../../kit/hall/ground';
import { louvers } from '../../kit/hall/lock';
import { Nook, type Triple, vector } from '../../kit/hall/nook';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, orientOutward, type PartBin, smoothstep } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { addWheel } from './wheel';

/**
 * Behind the hall stands what it could not mend. The next ship is two years away, so a rover that
 * no longer runs is not scrap: it is where the parts for the other rovers come from.
 */

const DONOR = { x: 2.9, z: -6.75, floor: 0.72 } as const;
const CAB = { width: 2.05, height: 2.0, depth: 1.5 } as const;
const COMPRESSOR = { x: -4.35, z: -6.3 } as const;

/** A bent tube has to look bent, and not broken, so its corners are rounded over. */
const bent = (points: readonly Triple[], steps: number): Triple[] =>
  new CatmullRomCurve3(points.map((p) => vector(p)))
    .getSpacedPoints(steps)
    .map((p): Triple => [p.x, p.y, p.z]);

/** What is left of the cab: a frame that one looks through, and one seat. */
function addCab(parts: PartBin): void {
  crateShell(parts, {
    at: {
      position: [DONOR.x, DONOR.floor + CAB.height / 2, DONOR.z],
      facing: [0, 0, -1],
    },
    groups: { lining: 'hard' },
    ...CAB,
    radius: 0.3,
    wall: 0.14,
    back: 'open',
    detail: 0.4,
    // Dust has settled on what nobody wipes any more.
    paint: (_position, normal) =>
      blend(PALETTE.shell, PALETTE.canvasSoil, 0.5 * smoothstep(0.5, 1, normal.y)),
  });
  const seat = new Nook(parts, 'canvas', [DONOR.x + 0.28, DONOR.floor + 0.14, DONOR.z], 0.12);
  seat.box([0.52, 0.16, 0.52], [0, 0.36, 0], PALETTE.wool, 0.07);
  seat.box([0.15, 0.72, 0.5], [-0.27, 0.72, 0], PALETTE.wool, 0.07, [0, 0, 0.16]);
  new Nook(parts, 'hard', [DONOR.x + 0.28, DONOR.floor + 0.14, DONOR.z]).box(
    [0.36, 0.3, 0.36],
    [0, 0.14, 0],
    PALETTE.fitting,
    0.02,
  );
}

/** The ribs of its load bed. The cloth that lay over them has long become something else. */
function addRibs(nook: Nook): void {
  const ribs: [x: number, height: number, half: number][] = [
    [-1.5, 1.52, 0.76],
    [-2.18, 1.24, 0.74],
    [-2.86, 0.94, 0.7],
  ];
  const y = DONOR.floor;
  for (const [x, height, half] of ribs) {
    const r = 0.34;
    const arch: Triple[] = [
      [x, y, -half],
      [x, y + height - r, -half],
      [x, y + height - r * 0.3, -half + r * 0.3],
      [x, y + height, -half + r],
      [x, y + height, half - r],
      [x, y + height - r * 0.3, half - r * 0.3],
      [x, y + height - r, half],
      [x, y, half],
    ];
    nook.cord(arch, 0.052, PALETTE.shellDark, 6);
  }
  nook.cord(
    [
      [-0.95, y + 1.72, 0],
      [-1.5, y + 1.55, 0],
      [-2.18, y + 1.27, 0],
      [-3.0, y + 0.9, 0],
    ],
    0.06,
    PALETTE.fitting,
    6,
  );
  // One strip still hangs from the first rib.
  const strip: readonly [number, number, number][] = [
    [-1.0, 1.7, 0.1],
    [-1.28, 1.6, 0.25],
    [-1.52, 1.46, 0.6],
    [-1.55, 1.1, 0.82],
    [-1.5, 0.66, 0.86],
    [-1.42, 0.3, 0.92],
  ];
  // Both faces look outward, because one walks around it.
  const rows = strip.map(([x, up, z], i) => {
    const face = (thick: number): Vector3[] =>
      Array.from({ length: 6 }, (_, k) => {
        const u = k / 5;
        const torn = i === strip.length - 1 ? 0.16 * Math.sin(k * 2.1) : 0;
        return nook.place([
          x + (u - 0.5) * (0.66 - 0.05 * i),
          y + up + torn - 0.24 * (u - 0.5) * (i < 3 ? 1 : 0),
          z + thick + 0.06 * Math.sin(k * 1.7 + i),
        ]);
      });
    return [...face(0.012), ...face(-0.012).reverse()];
  });
  nook.parts.add(
    'canvas',
    orientOutward(gridSurface(rows, { closed: true })),
    shade(PALETTE.canvas, 0.92),
  );
}

/** Three hubs are bare, because wheels wear out first. It stands on whatever was at hand. */
function addChassis(parts: PartBin, nook: Nook): void {
  const y = DONOR.floor;
  for (const z of [-0.52, 0.52])
    nook.box([4.35, 0.17, 0.15], [-1.1, y - 0.09, z], PALETTE.shellDark, 0.03);
  for (const x of [0.62, -2.35]) {
    nook.bar([x, y - 0.2, -0.86], [x, y - 0.2, 0.86], 0.075, PALETTE.fitting, 9);
    for (const side of [-1, 1]) {
      if (x > 0 && side > 0) continue;
      nook.bar([x, y - 0.2, side * 0.8], [x, y - 0.2, side * 0.94], 0.17, PALETTE.steel, 14);
      nook.bar([x, y - 0.2, side * 0.9], [x, y - 0.2, side * 0.99], 0.07, PALETTE.fitting, 9);
    }
  }
  addWheel(nook.nook([0.62, y - 0.14, 0.93], Math.PI / 2), 9);
  addWheel(nook.nook([-3.7, 0.42, 0.02], [0.2, Math.PI / 2 + 0.35, 0]), 0);
  const blocks: [number, number, number, Color][] = [
    [-0.55, 0.62, 0.32, PALETTE.woodDark],
    [-1.75, 0.6, 0.3, shade(PALETTE.ballast, 0.72)],
  ];
  for (const [x, wide, tall, paint] of blocks) {
    nook.box([wide, tall, 1.3], [x, tall / 2 - 0.04, 0], shade(paint, 0.85), 0.03);
    nook.box([wide * 0.8, y - 0.17 - tall, 1.24], [x, (y - 0.19 + tall) / 2, 0], paint, 0.02);
  }
  // Its lamp was the first thing that somebody else needed. The mast is left, bent.
  nook.cord(
    bent(
      [
        [-0.96, y + 1.3, -0.5],
        [-0.98, y + 2.3, -0.5],
        [-0.86, y + 2.85, -0.46],
        [-0.46, y + 3.12, -0.36],
        [0.02, y + 3.0, -0.24],
        [0.26, y + 2.62, -0.18],
      ],
      18,
    ),
    0.052,
    PALETTE.fitting,
    6,
  );
  nook.cord(
    [
      [0.26, y + 2.62, -0.18],
      [0.33, y + 2.3, -0.16],
      [0.27, y + 2.1, -0.15],
    ],
    0.016,
    PALETTE.clay,
    5,
  );
  contactShade(parts, boxLoop(nook.place([-1.0, 0, 0]).setY(0), 4.1, 1.05, 0.2), {
    reachMeters: 0.6,
    strength: 0.72,
    detail: 0.4,
    steps: 3,
  });
}

/** Tools run on air, and the smoke of the torch has to go somewhere: both machines stand outside. */
function addCompressor(parts: PartBin): void {
  const { x, z } = COMPRESSOR;
  const nook = new Nook(parts, 'hard', [x, 0, z], Math.PI - 0.2);
  for (const dx of [-0.62, 0.62]) nook.box([0.2, 0.66, 0.6], [dx, 0.3, 0], PALETTE.shellDark, 0.03);
  const tank = nook.nook([0, 0.98, 0], [0, 0, Math.PI / 2]);
  const r = 0.44;
  tank.lathe(
    [
      [0.12, -1.18],
      [r * 0.72, -1.1],
      [r * 0.95, -0.97],
      [r, -0.84],
      [r, 0.84],
      [r * 0.95, 0.97],
      [r * 0.72, 1.1],
      [0.12, 1.18],
    ],
    [0, 0, 0],
    blend(PALETTE.accent, PALETTE.canvasSoil, 0.35),
    16,
  );
  for (const y of [-0.62, 0.62])
    tank.lathe(
      [
        [r, -0.05],
        [r + 0.03, -0.04],
        [r + 0.03, 0.04],
        [r, 0.05],
      ],
      [0, y, 0],
      PALETTE.shellDark,
      16,
    );
  nook.box([0.72, 0.46, 0.5], [0.28, 1.62, -0.02], PALETTE.shell, 0.07);
  nook.bar([-0.34, 1.62, -0.26], [-0.34, 1.62, 0.24], 0.27, PALETTE.fitting, 16);
  nook.bar([-0.34, 1.62, 0.22], [-0.34, 1.62, 0.3], 0.09, PALETTE.accent, 10);
  addStack(parts);
  contactShade(parts, boxLoop(new Vector3(x, 0, z), 1.9, 0.6, 0.1, -0.2), {
    reachMeters: 0.45,
    strength: 0.7,
    detail: 0.3,
    steps: 3,
  });
}

function addStack(parts: PartBin): void {
  const nook = new Nook(parts, 'hard', [COMPRESSOR.x + 1.95, 0, -6.35], Math.PI);
  nook.box([0.95, 1.2, 0.74], [0, 0.52, 0], shade(PALETTE.shell, 1.1), 0.09);
  nook.box([1.01, 0.09, 0.8], [0, 1.1, 0], PALETTE.shellDark, 0.03);
  louvers(nook, [0.66, 0.5], [0, 0.58, 0.37], 4);
  const soot = blend(PALETTE.shellDark, PALETTE.fitting, 0.4);
  nook.cord(
    [
      [0, 1.1, 0],
      [0, 3.0, 0],
      ...bent(
        [
          [0, 4.7, 0],
          [0.03, 5.05, 0],
          [0.17, 5.31, 0],
          [0.43, 5.43, 0],
          [0.78, 5.44, 0],
        ],
        9,
      ),
    ],
    0.2,
    (p) => blend(PALETTE.steel, soot, smoothstep(2.6, 5.2, p.y)),
    12,
  );
  nook.bar([0.72, 5.44, 0], [0.86, 5.44, 0], 0.27, PALETTE.shellDark, 14);
  for (const y of [1.45, 3.1])
    nook.bar([0, y - 0.05, 0], [0, y + 0.05, 0], 0.25, PALETTE.shellDark, 14);
  // It leans on the hall by one strut.
  nook.bar([0, 3.1, 0], [-0.1, 2.9, -1.1], 0.035, PALETTE.steel, 6);
}

export function addBack(parts: PartBin, footing: Footing): void {
  addCab(parts);
  const donor = new Nook(parts, 'hard', [DONOR.x, 0, DONOR.z]);
  addRibs(donor);
  addChassis(parts, donor);
  addCompressor(parts);
  const way = [5.9, 5.3, 4.4, 3, 1.4, -0.2, -1.6, -3, -4.6].map(
    (x, i) =>
      new Vector3(x, 0.01, (i === 0 ? -4.6 : i === 1 ? -6.3 : -7.2) + 0.08 * Math.sin(i * 1.7)),
  );
  trodden(parts, footing, way, { width: 0.4, strength: 0.36 });
}
