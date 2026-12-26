import { Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { lump } from '../../kit/hall/lump';
import { Nook, type Triple } from '../../kit/hall/nook';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, type PartBin, smoothstep } from '../../kit/shapes';
import { boxLoop, circleLoop, contactShade } from '../../kit/soft-parts';
import { plainPlate, v } from '../../../../buildings/power-kit/plain';
import { troddenWay } from '../../kit/yard';
import { TOWER } from './form';

/**
 * What a furnace does not keep leaves it behind: smoke through the wide pipe, with half a ton of
 * iron dust in it that is too good to lose, and slag through a hole at the ground.
 */

const WALL = TOWER.z - TOWER.depth / 2;
/** Smoke turns slowly in here, and what it carries falls into the cone. */
const CATCHER = { x: 0.35, z: -4.72, radius: 0.88 } as const;
/** Smoke enters at its side, so that it has to turn, and leaves clean through the middle. */
const INTAKE = 4.72;
/** Where the smoke leaves the furnace, above the melt. */
const OUTLET: Triple = [-3.05, 6.32, WALL];
export const TAP = { x: -3.25, y: 1.0 } as const;
const SLAG = new Color(0x232228);
const BRICK = new Color(0x94694c);
const HOT = new Color(0x7a4c36);

/** The pipe comes out of the coat and slants down over its whole back into the side of the catcher. */
function addSmokePipe(parts: PartBin, footing: Footing): void {
  const nook = new Nook(parts, 'hard');
  const [x, y, z] = OUTLET;
  const into: Triple = [CATCHER.x - 0.46, INTAKE, CATCHER.z + 0.36];
  const path: Triple[] = [
    [x, y, z + 0.3],
    [x, y, z - 0.62],
    [x + 0.04, y + 0.02, z - 0.92],
    [x + 0.2, y - 0.02, z - 1.18],
    [x + 0.48, y - 0.13, z - 1.32],
    [x + 0.86, y - 0.36, z - 1.4],
    [into[0] - 0.75, INTAKE + 0.42, into[2]],
    [into[0] - 0.42, INTAKE + 0.2, into[2]],
    into,
  ];
  // Paint does not last on what is hot, so the first length is bare and brown.
  nook.cord(path, 0.4, (p) => blend(HOT, PALETTE.shellInside, smoothstep(-3.3, -1.7, p.x)), 16);
  const ring = (from: Triple, to: Triple, radius = 0.5): Nook =>
    nook.bar(from, to, radius, PALETTE.shellDark, 18);
  ring([x, y, z - 0.18], [x, y, z - 0.34], 0.62);
  const along = (share: number): Vector3 =>
    v(x + 0.86, y - 0.36, z - 1.4).lerp(v(into[0] - 0.75, INTAKE + 0.42, into[2]), share);
  for (const share of [0.06, 0.55]) {
    const [a, b] = [along(share - 0.035), along(share + 0.035)];
    ring([a.x, a.y, a.z], [b.x, b.y, b.z]);
  }
  addTrestle(parts, footing, along(0.55));
}

/** Two legs under the middle of the pipe. It lies loose on them, because it grows when it is hot. */
function addTrestle(parts: PartBin, footing: Footing, under: Vector3): void {
  const nook = new Nook(parts, 'hard', [under.x, 0, 0]);
  const saddle = under.y - 0.6;
  const [near, far] = [WALL - 0.42, WALL - 2.05];
  const legs = [near, far].map((z): [Triple, Triple] => [
    [0, 0, z],
    [0, saddle, under.z + (z === near ? 0.3 : -0.3)],
  ]);
  for (const [foot, top] of legs) {
    nook.bar(foot, top, 0.08, PALETTE.fitting, 8);
    plainPlate(parts, footing, v(under.x, 0, foot[2]), 0.2, 10);
  }
  const onLeg = (leg: number, share: number): Triple => {
    const [foot, top] = legs[leg]!;
    return [0, saddle * share, foot[2] + (top[2] - foot[2]) * share];
  };
  for (const share of [0.36, 0.7])
    nook.bar(onLeg(0, share), onLeg(1, share), 0.045, PALETTE.fitting, 6);
  nook.bar(onLeg(0, 0.03), onLeg(1, 0.36), 0.028, PALETTE.steel, 5);
  nook.bar(onLeg(1, 0.36), onLeg(0, 0.7), 0.028, PALETTE.steel, 5);
  nook.box([0.3, 0.16, 1.2], [0, saddle, under.z], PALETTE.shellDark, 0.03);
  for (const side of [-1, 1])
    nook.box([0.26, 0.36, 0.12], [0, saddle + 0.2, under.z + side * 0.5], PALETTE.shellDark, 0);
}

/** What has lost its dust rises out of the middle, below a cap that keeps the grit of storms out. */
function addOutlet(nook: Nook): void {
  nook.bar([0, 5.6, 0], [0, 6.7, 0], 0.3, PALETTE.shellInside, 16);
  for (const y of [5.78, 6.67])
    nook.bar([0, y - 0.05, 0], [0, y + 0.05, 0], 0.37, PALETTE.shellDark, 16);
  for (const angle of [0.5, 2.6, 4.7]) {
    const [cos, sin] = [Math.cos(angle) * 0.27, Math.sin(angle) * 0.27];
    nook.bar([cos, 6.65, sin], [cos, 7.02, sin], 0.024, PALETTE.steel, 5);
  }
  nook.lathe(
    [
      [0.52, 6.94],
      [0.52, 7.0],
      [0.05, 7.22],
    ],
    [0, 0, 0],
    PALETTE.shell,
    16,
  );
}

function addCatcher(parts: PartBin, footing: Footing): void {
  const { x, z, radius: r } = CATCHER;
  const nook = new Nook(parts, 'hard', [x, 0, z]);
  nook.lathe(
    [
      [0.17, 1.22],
      [0.2, 1.4],
      [r, 2.75],
      [r, 5.24],
      [r * 0.86, 5.48],
      [0.46, 5.66],
      [0.42, 5.74],
    ],
    [0, 0, 0],
    (p) => blend(shade(PALETTE.shell, 1.05), PALETTE.canvasSoil, 0.4 * smoothstep(2.6, 1.3, p.y)),
    26,
  );
  for (const y of [2.75, 5.22])
    nook.lathe(
      [
        [r - 0.02, -0.08],
        [r + 0.075, -0.06],
        [r + 0.075, 0.06],
        [r - 0.02, 0.08],
      ],
      [0, y, 0],
      PALETTE.shellDark,
      26,
    );
  addOutlet(nook);
  for (let i = 0; i < 4; i += 1) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const foot = v(x + cos * (r + 0.02), 0, z + sin * (r + 0.02));
    nook.bar(
      [cos * r * 0.98, 3.0, sin * r * 0.98],
      [cos * (r + 0.02), 0, sin * (r + 0.02)],
      0.075,
      PALETTE.fitting,
      9,
    );
    plainPlate(parts, footing, foot, 0.2, 10);
  }
  for (const side of [-1, 1])
    nook.bar([side * 0.62, 1.55, -0.62], [-side * 0.62, 0.35, -0.62], 0.03, PALETTE.steel, 6);
  // A slide gate lets the dust out into a tub, once in a shift.
  nook.box([0.5, 0.1, 0.42], [0, 1.24, 0], PALETTE.fitting, 0.02);
  nook.box([0.1, 0.07, 0.3], [0, 1.25, -0.34], PALETTE.accent, 0.02);
  nook.box([1.0, 0.56, 0.86], [0, 0.34, 0], shade(PALETTE.shell, 1.12), 0.07);
  nook.box([1.07, 0.08, 0.93], [0, 0.61, 0], PALETTE.shellDark, 0.03);
  new Nook(parts, 'canvas', [x, 0, z]).lathe(
    [
      [0.42, 0.6],
      [0.24, 0.78],
      [0.02, 0.9],
    ],
    [0, 0, 0],
    blend(PALETTE.clay, SLAG, 0.35),
    12,
  );
  contactShade(parts, circleLoop(v(x, 0, z), 0.8), {
    reachMeters: 0.6,
    strength: 0.68,
    detail: 0.4,
    steps: 3,
  });
}

/** An arch of brick around the hole, and the runner in which slag flows out. */
function addTap(parts: PartBin): void {
  const nook = new Nook(parts, 'hard', [TAP.x, 0, WALL], Math.PI);
  nook.box([1.86, 1.72, 0.3], [0, 1.02, 0.06], shade(PALETTE.shellDark, 1.05), 0.08);
  const count = 9;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / (count - 1)) * Math.PI;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    nook.box(
      [0.3, 0.215, 0.36],
      [cos * 0.6, TAP.y + 0.1 + sin * 0.6, 0.2],
      shade(BRICK, 0.8 + 0.3 * ((i * 0.618) % 1)),
      0.03,
      [0, 0, angle],
    );
  }
  for (const side of [-1, 1])
    for (const y of [0.42, 0.82])
      nook.box([0.3, 0.37, 0.36], [side * 0.6, y, 0.2], shade(BRICK, y > 0.5 ? 0.95 : 0.78), 0.03);
  nook.box([0.92, 1.24, 0.04], [0, 0.9, 0.22], new Color(0x241d1a), 0);
  // The runner is brick as well, and slag has made a second skin in it.
  for (const side of [-1, 1])
    nook.box([0.16, 0.22, 1.2], [side * 0.34, 0.62, 0.74], shade(BRICK, 0.72), 0.03, [0.2, 0, 0]);
  nook.box([0.6, 0.12, 1.24], [0, 0.55, 0.74], SLAG, 0.04, [0.2, 0, 0]);
  nook.box([0.9, 0.4, 0.22], [0, 0.22, 1.1], PALETTE.shellDark, 0.03);
  // What is left in the hole keeps its color for days.
  new Nook(parts, 'ember', [TAP.x, 0, WALL], Math.PI).box(
    [0.44, 0.035, 0.3],
    [0, 0.62, 0.36],
    PALETTE.linen,
    0.01,
  );
  // The hood that keeps the heat off the coat above.
  nook.box([2.2, 0.09, 0.8], [0, 2.02, 0.34], PALETTE.shell, 0.035, [0.24, 0, 0]);
}

/** One tapping: where it left the runner, which way it ran, and how far. */
interface Tongue {
  from: readonly [x: number, z: number];
  heading: number;
  long: number;
  wide: number;
  low: number;
  bend: number;
}
const TONGUES: readonly Tongue[] = [
  { from: [-3.45, -4.1], heading: -0.95, long: 2.35, wide: 0.86, low: 0, bend: -0.45 },
  { from: [-3.1, -4.1], heading: 0.75, long: 1.85, wide: 0.72, low: 0.02, bend: 0.5 },
  { from: [-3.25, -3.9], heading: -0.12, long: 1.62, wide: 0.6, low: 0.13, bend: 0.3 },
];

/** A place on a tongue: `u` runs along it, `a` across from -1 to 1. */
function onTongue({ from, heading, long, wide, low, bend }: Tongue, u: number, a: number): Vector3 {
  const turn = heading + bend * u;
  // It leaves the runner narrow, spreads as it slows, and ends in a round toe.
  const half =
    wide * (0.42 + 0.58 * smoothstep(0, 0.55, u)) * Math.sqrt(Math.max(0, 1 - (u * 1.02) ** 6));
  const wrinkle = 0.05 * Math.sin(u * 21 - 5.5 * a * a) * smoothstep(0.1, 0.5, u);
  const tall = 0.3 - 0.1 * u + wrinkle;
  const round = (1 - Math.abs(a) ** 3.2) ** 0.6 * Math.min(1, ((1.0 - u) / 0.14) ** 0.55);
  const aside = a * half * (1 + 0.1 * Math.sin(u * 9 + heading * 4));
  const [x, z] = [Math.sin(turn) * u * long, -Math.cos(turn) * u * long];
  return v(
    from[0] + x + Math.cos(turn) * aside,
    low * (1 - 0.6 * u) - 0.05 + tall * round,
    from[1] + z + Math.sin(turn) * aside,
  );
}

const ALONG = 22;
const ACROSS = [-1, -0.86, -0.55, -0.2, 0.2, 0.55, 0.86, 1] as const;

/** A place on the mesh of a tongue, not on its formula: a crack must lie on the facets one sees. */
function onSkin(tongue: Tongue, u: number, a: number): Vector3 {
  const i = Math.min(ALONG - 1, Math.floor(u * ALONG));
  const after = ACROSS.findIndex((edge) => edge > a);
  const k = after < 1 ? ACROSS.length - 2 : after - 1;
  const [left, right] = [ACROSS[k]!, ACROSS[k + 1]!];
  const share = (a - left) / (right - left);
  const acrossAt = (row: number): Vector3 =>
    onTongue(tongue, row / ALONG, left).lerp(onTongue(tongue, row / ALONG, right), share);
  return acrossAt(i).lerp(acrossAt(i + 1), u * ALONG - i);
}

/**
 * Slag freezes to black glass where it runs, in wrinkles like the skin on milk. Each tapping finds
 * its own way over the one before, and the last one still glows where it has cracked.
 */
function addSlag(parts: PartBin, random: () => number): void {
  for (const [k, tongue] of TONGUES.entries()) {
    const rows = Array.from({ length: ALONG + 1 }, (_, i) =>
      ACROSS.map((a) => onTongue(tongue, i / ALONG, a)),
    );
    const up = gridSurface(rows);
    const isUp = up.getAttribute('normal').getY(8 * 9 + 4) > 0;
    parts.add('slag', isUp ? up : gridSurface(rows, { flip: true }), (p, _n, i) => {
      const u = Math.floor(i / ACROSS.length) / ALONG;
      const crest = 1.1 + 0.7 * smoothstep(0.02, 0.35, p.y) + 0.3 * Math.sin(u * 21);
      return blend(
        shade(SLAG, crest - 0.05 * k),
        PALETTE.canvasSoil,
        0.07 * smoothstep(0.5, 1, u) * (2 - k),
      );
    });
  }
  addCracks(parts);
  // What was broken off to be used as gravel.
  for (const [x, z, size] of [
    [-5.6, -4.3, 0.55],
    [-5.95, -4.75, 0.34],
    [-1.55, -5.45, 0.36],
  ] as const)
    parts.add('slag', lump(v(x, size * 0.24, z), size, random), shade(SLAG, 1.7));
  contactShade(parts, boxLoop(v(-3.6, 0, -4.85), 3.0, 1.4, 0.6), {
    reachMeters: 0.6,
    strength: 0.6,
    detail: 0.4,
    steps: 3,
  });
}

/** The skin of the last tongue has torn, and there one sees how hot it is below. */
function addCracks(parts: PartBin): void {
  const [first, , last] = TONGUES as readonly [Tongue, Tongue, Tongue];
  const cracks: readonly (readonly [Tongue, readonly (readonly [u: number, a: number])[]])[] = [
    [
      last,
      [
        [0.04, 0.02],
        [0.17, -0.14],
        [0.3, 0.06],
        [0.46, -0.08],
        [0.62, 0.1],
      ],
    ],
    [
      last,
      [
        [0.3, 0.06],
        [0.37, 0.34],
        [0.35, 0.62],
      ],
    ],
    [
      last,
      [
        [0.62, 0.1],
        [0.78, -0.16],
        [0.9, -0.05],
        [0.96, -0.2],
      ],
    ],
    [
      last,
      [
        [0.7, 0.62],
        [0.82, 0.42],
        [0.92, 0.45],
      ],
    ],
    [
      first,
      [
        [0.3, 0.3],
        [0.42, 0.12],
        [0.52, 0.28],
      ],
    ],
  ];
  const steps = 6;
  for (const [tongue, crack] of cracks) {
    const line = crack.slice(1).flatMap(([u, a], i) => {
      const [u0, a0] = crack[i]!;
      const from = i === 0 ? 0 : 1;
      return Array.from({ length: steps + 1 - from }, (_, k) => {
        const share = (k + from) / steps;
        return [u0 + (u - u0) * share, a0 + (a - a0) * share] as const;
      });
    });
    const rows = [-1, 1].map((side) =>
      line.map(([u, a], i) => {
        const open = side * 0.03 * Math.sin((Math.PI * i) / (line.length - 1)) ** 0.6;
        return onSkin(tongue, u + open * 0.7, a + open * 1.4).add(v(0, 0.022, 0));
      }),
    );
    const sheet = gridSurface(rows);
    const isUp = sheet.getAttribute('normal').getY(steps) > 0;
    parts.add('ember', isUp ? sheet : gridSurface(rows, { flip: true }), PALETTE.linen);
  }
}

export function addBack(parts: PartBin, footing: Footing, random: () => number): void {
  addSmokePipe(parts, footing);
  addCatcher(parts, footing);
  addTap(parts);
  addSlag(parts, random);
  // Somebody empties the tub below the catcher once in a shift.
  const way = [
    [9.8, -3.2],
    [8.6, -4.8],
    [6.4, -5.5],
    [4.2, -5.7],
    [2.2, -5.9],
    [0.6, -6.05],
    [-0.4, -5.9],
  ].map(([x, z]) => v(x!, 0, z!));
  troddenWay(parts, footing, way, 0.66);
}
