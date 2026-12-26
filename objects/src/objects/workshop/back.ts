import { CatmullRomCurve3, type Color, ExtrudeGeometry, Shape, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { crateShell } from '../../kit/hard-parts';
import { Nook, type Triple, vector } from '../../kit/hall/nook';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  loftLoops,
  orientOutward,
  type PartBin,
  roundedRectangle,
  smoothstep,
} from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { troddenWay } from '../../kit/yard';
import { addWheel } from './wheel';

/**
 * Behind the hall stands what it could not mend. The next ship is two years away, so a rover that
 * no longer runs is not scrap: it is where the parts for the other rovers come from. Beside it a
 * fan draws the smoke of the torches out of the hall, because whoever cuts metal has to breathe.
 */

const DONOR = { x: 2.9, z: -6.75, floor: 0.72 } as const;
const CAB = { width: 2.05, height: 2.0, depth: 1.5 } as const;
/** The fan stands on the ground, on a line with the wheel of the donor. */
const FAN = { x: -3.35, y: 1.42, near: -6.62, far: -7.24 } as const;
/** Where the duct leaves the hall, below the turn of its roof. */
const OUTLET: Triple = [-0.7, 3.0, -5.42];

/** A bent tube has to look bent, and not broken, so its corners are rounded over. */
const bent = (points: readonly Triple[], steps: number): Triple[] =>
  new CatmullRomCurve3(points.map((p) => vector(p)))
    .getSpacedPoints(steps)
    .map((p): Triple => [p.x, p.y, p.z]);

/** The seat has been bleached for years, and nobody wipes it. */
const RED = blend(PALETTE.wool, PALETTE.canvasSoil, 0.42);

/** Edge of the side that is left where the rest was cut away for plate, from its low end to its high. */
const CUT: readonly (readonly [x: number, y: number])[] = [
  [0.89, 0.5],
  [0.72, 0.56],
  [0.6, 0.44],
  [0.38, 0.6],
  [0.16, 0.54],
  [-0.02, 0.72],
  [-0.22, 0.66],
  [-0.36, 0.98],
  [-0.52, 0.94],
  [-0.6, 1.38],
  [-0.74, 1.42],
  [-0.89, 1.72],
];

/** The far wall of the cab, the desk that lost its screens, and what the torch left of the side. */
function addCabInside(nook: Nook): void {
  nook.box([1.86, 1.82, 0.05], [0, CAB.height / 2, 0.66], shade(PALETTE.shellInside, 0.72), 0);
  nook.box([0.42, 0.5, 1.2], [0.62, 0.56, 0.02], PALETTE.shellDark, 0);
  nook.box([0.05, 0.3, 0.42], [0.5, 0.92, -0.2], PALETTE.rubber, 0, [0, 0, -0.35]);
  const side = new Shape();
  side.moveTo(0.9, 0.14);
  for (const [x, y] of CUT) side.lineTo(x, y);
  side.lineTo(-0.9, 0.14);
  side.closePath();
  const plate = new ExtrudeGeometry(side, { depth: 0.04, bevelEnabled: false });
  nook.add(plate.translate(0, 0, -0.72), (p) =>
    blend(PALETTE.shell, PALETTE.canvasSoil, 0.45 * smoothstep(1.4, 0.8, p.y)),
  );
  // Where the torch went, the metal is bare.
  nook.cord(
    CUT.map(([x, y]): Triple => [x, y, -0.7]),
    0.026,
    PALETTE.steel,
    5,
  );
}

/** What is left of the cab: its shell, one seat, and half of one side. */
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
  addCabInside(new Nook(parts, 'hard', [DONOR.x, DONOR.floor, DONOR.z]));
  const seat = new Nook(parts, 'canvas', [DONOR.x + 0.28, DONOR.floor + 0.14, DONOR.z], 0.12);
  seat.box([0.52, 0.16, 0.52], [0, 0.36, 0], RED, 0.07);
  seat.box([0.15, 0.72, 0.5], [-0.27, 0.72, 0], RED, 0.07, [0, 0, 0.16]);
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

/** One wheel is still on. The other hubs are bare, because wheels wear out first. It stands on whatever was at hand. */
function addChassis(parts: PartBin, nook: Nook): void {
  const y = DONOR.floor;
  for (const z of [-0.52, 0.52])
    nook.box([4.35, 0.17, 0.15], [-1.1, y - 0.09, z], PALETTE.shellDark, 0.03);
  for (const x of [0.62, -2.35]) {
    nook.bar([x, y - 0.2, -0.86], [x, y - 0.2, 0.86], 0.075, PALETTE.fitting, 9);
    for (const side of [-1, 1]) {
      if (x > 0 && side < 0) continue;
      nook.bar([x, y - 0.2, side * 0.8], [x, y - 0.2, side * 0.94], 0.29, PALETTE.shellInside, 18);
      nook.bar([x, y - 0.2, side * 0.9], [x, y - 0.2, side * 1.0], 0.13, PALETTE.fitting, 12);
    }
  }
  addWheel(nook.nook([0.62, y - 0.17, -0.98], Math.PI / 2), 14);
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

/** Outline of the housing seen from behind: it widens like a snail toward the way out. */
function scroll(grow: number, z: number): Vector3[] {
  const steps = 24;
  const spiral = Array.from({ length: steps + 1 }, (_, i) => {
    const turn = i / steps;
    const angle = 0.35 + turn * Math.PI * 1.9;
    const r = (0.66 + 0.4 * turn) * grow;
    return new Vector3(-Math.cos(angle) * r, Math.sin(angle) * r, z);
  });
  return spiral;
}

/** A fan in the shape of a snail. It throws the smoke outward and up into its pipe. */
function addFan(parts: PartBin): void {
  const nook = new Nook(parts, 'hard', [FAN.x, FAN.y, 0]);
  const { near, far } = FAN;
  const paint = (p: Vector3): Color =>
    blend(shade(PALETTE.shell, 1.1), PALETTE.canvasSoil, 0.4 * smoothstep(1.3, 0.4, p.y));
  nook.add(
    loftLoops(
      [scroll(0.95, near), scroll(1, near - 0.04), scroll(1, far + 0.04), scroll(0.95, far)],
      {
        capStart: true,
        capEnd: true,
      },
    ),
    paint,
  );
  for (const z of [near - 0.04, far + 0.04])
    nook.cord(
      scroll(1.01, z).map((p): Triple => [p.x, p.y, p.z]),
      0.045,
      PALETTE.shellDark,
      5,
      true,
    );
  // The motor hangs in the middle of the far side, on three arms.
  for (let i = 0; i < 3; i += 1) {
    const angle = 0.4 + (i * Math.PI * 2) / 3;
    nook.bar(
      [0, 0, far - 0.03],
      [Math.cos(angle) * 0.62, Math.sin(angle) * 0.62, far - 0.03],
      0.05,
      PALETTE.shellDark,
      6,
    );
  }
  nook.bar([0, 0, far + 0.02], [0, 0, far - 0.34], 0.27, PALETTE.fitting, 18);
  nook.bar([0, 0, far - 0.3], [0, 0, far - 0.4], 0.2, PALETTE.steel, 16);
  // It stands on one level sledge, as it was drawn here.
  const base = new Nook(parts, 'hard', [FAN.x - 0.1, 0, (near + far) / 2]);
  for (const z of [-0.3, 0.3]) base.box([2.3, 0.16, 0.2], [0, 0.06, z], PALETTE.fitting, 0);
  for (const x of [-0.62, 0.62]) base.box([0.18, 0.72, 0.66], [x, 0.42, 0], PALETTE.shellDark, 0);
  contactShade(parts, boxLoop(base.place([0, 0, 0]).setY(0), 2.3, 0.75, 0.08), {
    reachMeters: 0.5,
    strength: 0.78,
    detail: 0.3,
    steps: 3,
  });
}

/** One thick duct comes out of the wall, bends down along it, and enters the fan from the hall's side. */
function addDuct(parts: PartBin): void {
  const nook = new Nook(parts, 'hard');
  const [x, y, z] = OUTLET;
  const path = bent(
    [
      [x, y - 0.12, z + 0.5],
      [x, y, z - 0.12],
      [x - 0.22, y - 0.02, z - 0.62],
      [x - 0.86, y - 0.34, z - 0.92],
      [x - 1.62, y - 0.98, z - 0.92],
      [FAN.x + 0.42, FAN.y + 0.18, z - 0.84],
      [FAN.x + 0.06, FAN.y, FAN.near + 0.24],
      [FAN.x, FAN.y, FAN.near - 0.05],
    ],
    24,
  );
  nook.cord(
    path,
    0.45,
    (p) =>
      blend(PALETTE.shellInside, PALETTE.canvasSoil, 0.45 * smoothstep(0.2, 1, p.y / 3.4) * 0.6),
    15,
  );
  // Hoops keep it round while the fan draws on it.
  for (const i of [6, 9, 12, 15, 18]) {
    const along = vector(path[i + 1]!)
      .sub(vector(path[i - 1]!))
      .setLength(0.05);
    const at = vector(path[i]!);
    const [a, b] = [at.clone().sub(along), at.clone().add(along)];
    nook.bar([a.x, a.y, a.z], [b.x, b.y, b.z], 0.485, PALETTE.shellDark, 18);
  }
  // A collar clamps the cloth of the hall around it.
  nook.bar([x, y - 0.06, z + 0.14], [x, y + 0.01, z - 0.12], 0.68, PALETTE.shellDark, 22);
  nook.bar([x, y - 0.02, z - 0.1], [x, y + 0.02, z - 0.19], 0.57, PALETTE.shell, 22);
}

/** The pipe rises from the widest place of the housing. Soot shows how far the smoke is still hot. */
function addStack(parts: PartBin): void {
  const x = FAN.x - 0.76;
  const nook = new Nook(parts, 'hard', [x, 0, (FAN.near + FAN.far) / 2]);
  const soot = blend(PALETTE.shellDark, PALETTE.fitting, 0.4);
  nook.add(
    loftLoops(
      [
        roundedRectangle(0.62, 0.68, 0.06, 3).map((p) => new Vector3(p.x, 1.35, -p.y)),
        roundedRectangle(0.62, 0.68, 0.06, 3).map((p) => new Vector3(p.x, 2.0, -p.y)),
        roundedRectangle(0.5, 0.5, 0.25, 3).map((p) => new Vector3(p.x, 2.5, -p.y)),
      ],
      {},
    ),
    shade(PALETTE.shell, 1.1),
  );
  nook.box([0.72, 0.1, 0.72], [0, 1.98, 0], PALETTE.shellDark, 0.02);
  nook.cord(
    [
      [0, 2.45, 0],
      [0, 3.4, 0],
      ...bent(
        [
          [0, 4.9, 0],
          [-0.03, 5.25, 0],
          [-0.18, 5.52, 0],
          [-0.44, 5.64, 0],
          [-0.8, 5.65, 0],
        ],
        9,
      ),
    ],
    0.25,
    (p) => blend(PALETTE.steel, soot, smoothstep(2.6, 5.2, p.y)),
    14,
  );
  nook.bar([-0.74, 5.65, 0], [-0.9, 5.65, 0], 0.33, PALETTE.shellDark, 16);
  nook.bar([-0.8, 5.65, 0], [-0.915, 5.65, 0], 0.26, PALETTE.rubber, 14);
  for (const y of [2.5, 3.7])
    nook.bar([0, y - 0.05, 0], [0, y + 0.05, 0], 0.3, PALETTE.shellDark, 14);
  // It leans on the hall by one strut.
  nook.bar([0, 3.7, 0], [0.12, 3.3, 1.5], 0.04, PALETTE.steel, 6);
}

export function addBack(parts: PartBin, footing: Footing): void {
  addCab(parts);
  const donor = new Nook(parts, 'hard', [DONOR.x, 0, DONOR.z]);
  addRibs(donor);
  addChassis(parts, donor);
  addDuct(parts);
  addFan(parts);
  addStack(parts);
  // People come around the lock and stop at the open side of the cab.
  const way = [
    [7.4, -2.6],
    [6.4, -4.6],
    [5.4, -6.6],
    [4.3, -8.0],
    [3.0, -8.35],
    [1.6, -8.3],
  ].map(([x, z]) => new Vector3(x, 0, z));
  troddenWay(parts, footing, way, 0.62);
}
