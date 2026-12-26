import { Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { trodden } from '../../kit/hall/ground';
import { lump } from '../../kit/hall/lump';
import { Nook, type Triple } from '../../kit/hall/nook';
import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, loftLoops, type PartBin, smoothstep } from '../../kit/shapes';
import { boxLoop, circleLoop, contactShade } from '../../kit/soft-parts';
import { plainPlate, v } from '../../../../buildings/power-kit/plain';
import { TAIL, TOWER } from './form';

/**
 * What a furnace does not keep leaves it behind: smoke through the wide pipe, with half a ton of
 * iron dust in it that is too good to lose, and slag through a hole at the ground.
 */

const WALL = TOWER.z - TOWER.depth / 2;
/** Smoke turns slowly in here, and what it carries falls into the cone. */
const CATCHER = { x: 0.35, z: -4.72, radius: 0.88 } as const;
/** Where the smoke leaves the furnace, above the melt. */
const OUTLET: Triple = [-3.05, 6.32, WALL];
export const TAP = { x: -3.25, y: 1.0 } as const;
const SLAG = new Color(0x232228);
const BRICK = new Color(0x94694c);
const HOT = new Color(0x7a4c36);

/** The pipe comes out of the coat, stands out from the wall, and slants down over its whole back. */
function addSmokePipe(parts: PartBin): void {
  const nook = new Nook(parts, 'hard');
  const [x, y, z] = OUTLET;
  const top: Triple = [CATCHER.x, 5.08, CATCHER.z];
  const path: Triple[] = [
    [x, y, z + 0.3],
    [x, y, z - 0.62],
    [x + 0.04, y + 0.02, z - 0.92],
    [x + 0.2, y - 0.02, z - 1.18],
    [x + 0.48, y - 0.13, z - 1.32],
    [x + 1.0, y - 0.31, z - 1.42],
    [top[0] - 0.62, 5.66, top[2] + 0.12],
    [top[0] - 0.24, 5.5, top[2] + 0.04],
    [top[0] - 0.04, 5.28, top[2]],
    top,
    [top[0], 4.7, top[2]],
  ];
  // Paint does not last on what is hot, so the first length is bare and brown.
  nook.cord(path, 0.4, (p) => blend(HOT, PALETTE.shellInside, smoothstep(-3.3, -1.7, p.x)), 16);
  const ring = (from: Triple, to: Triple, radius = 0.5): Nook =>
    nook.bar(from, to, radius, PALETTE.shellDark, 18);
  ring([x, y, z - 0.18], [x, y, z - 0.34], 0.62);
  const along = (share: number): Vector3 =>
    v(x + 1.0, y - 0.31, z - 1.42).lerp(v(top[0] - 0.62, 5.66, top[2] + 0.12), share);
  for (const share of [0.12, 0.88]) {
    const [a, b] = [along(share - 0.035), along(share + 0.035)];
    ring([a.x, a.y, a.z], [b.x, b.y, b.z]);
  }
  // It hangs from the upper hoop of the crate, because it grows by a hand when the fire burns.
  const hung = along(0.45);
  nook.box(
    [0.3, 0.34, 1.02],
    [hung.x, hung.y + 0.02, (WALL + hung.z) / 2 - 0.02],
    PALETTE.fitting,
    0.04,
  );
  nook.bar(
    [hung.x, 4.62, WALL - 0.02],
    [hung.x, hung.y - 0.3, hung.z + 0.1],
    0.06,
    PALETTE.fitting,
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
      [r, 4.36],
      [r * 0.86, 4.62],
      [0.52, 4.8],
      [0.46, 4.95],
    ],
    [0, 0, 0],
    (p) => blend(shade(PALETTE.shell, 1.05), PALETTE.canvasSoil, 0.4 * smoothstep(2.6, 1.3, p.y)),
    26,
  );
  for (const y of [2.75, 4.34])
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
    [0.36, 0.09, 0.03],
    [0, 0.76, 0.27],
    PALETTE.linen,
    0.01,
  );
  // The hood that keeps the heat off the coat above.
  nook.box([2.2, 0.09, 0.8], [0, 2.02, 0.34], PALETTE.shell, 0.035, [0.24, 0, 0]);
}

/**
 * Slag freezes to black glass where it runs, one sheet on the other, and cracks as it cools. Each
 * tapping covers a part of the one before.
 */
function addSlag(parts: PartBin, random: () => number): void {
  const sheets: [x: number, z: number, wide: number, long: number, low: number, tilt: number][] = [
    [-4.0, -4.7, 1.3, 0.84, 0.0, 0.02],
    [-2.7, -4.62, 0.95, 0.76, 0.02, -0.03],
    [-3.5, -4.52, 0.95, 0.68, 0.17, -0.05],
    [-3.2, -4.26, 0.6, 0.44, 0.34, 0.04],
  ];
  const sides = 13;
  for (const [k, [x, z, wide, long, low, tilt]] of sheets.entries()) {
    const breaks = Array.from({ length: sides }, (_, i) => 1 + 0.17 * Math.sin(i * 2.4 + k * 1.9));
    const edge = (grow: number, y: number): Vector3[] =>
      breaks.map((far, i) => {
        const angle = ((i + 0.3 * Math.sin(i * 5 + k)) / sides) * Math.PI * 2;
        const across = Math.cos(angle) * wide * far * grow;
        return v(x + across, y + across * tilt, z + Math.sin(angle) * long * far * grow);
      });
    const top = low + 0.15;
    parts.add(
      'fittings',
      loftLoops(
        [
          edge(0.97, low - 0.06),
          edge(1.04, low + 0.04),
          edge(0.93, top - 0.03),
          edge(0.55, top + 0.05),
        ],
        {
          capEnd: true,
        },
      ),
      (_p, normal) =>
        blend(shade(SLAG, 0.9 + 0.12 * k), PALETTE.canvasSoil, clamp01(normal.y) * 0.06),
    );
  }
  // What was broken off to be used as gravel.
  for (const [x, z, size] of [
    [-5.15, -4.05, 0.62],
    [-5.5, -4.6, 0.42],
    [-4.95, -3.6, 0.36],
    [-1.75, -5.2, 0.4],
  ] as const)
    parts.add('fittings', lump(v(x, size * 0.24, z), size, random), shade(SLAG, 1.25));
  contactShade(parts, boxLoop(v(-3.6, 0, -4.65), 3.0, 1.4, 0.6), {
    reachMeters: 0.6,
    strength: 0.6,
    detail: 0.4,
    steps: 3,
  });
}

export function addBack(parts: PartBin, footing: Footing, random: () => number): void {
  addSmokePipe(parts);
  addCatcher(parts, footing);
  addTap(parts);
  addSlag(parts, random);
  const back = TAIL.z - 4.6;
  const way = [-1.3, -0.7, 0.4, 1.6, 3.2, 5, 6.9, 8.6].map((x, i) =>
    v(x, 0.01, back - 0.45 + 0.1 * Math.sin(i * 1.4)),
  );
  trodden(parts, footing, way, { width: 0.42, strength: 0.36 });
}
