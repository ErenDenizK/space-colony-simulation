import { Color, type Vector3 } from 'three';
import type { Footing } from '../../contract';
import { pressureGauge } from '../../kit/hard-parts';
import { PALETTE, shade } from '../../kit/palette';
import { gridSurface, type PartBin, rod, softBox } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { sandbag } from '../../../../buildings/hall-parts/ground';
import { type Entrance, entrance } from '../../../../buildings/hall-parts/entrance';
import { Nook } from '../../../../buildings/hall-parts/nook';
import { bent } from '../../../../buildings/power-kit/lagging';
import { thinTube, v } from '../../../../buildings/power-kit/plain';
import { coatedPipe, roofCoat } from './coat';
import { DIRTY, DOOR, melterPlace, TAP } from './form';
import { doubled } from './tank';

const SILT = new Color(0xa88964);
const DIRTY_CLOTH = doubled(PALETTE.ballast);

/** The crate with the pumps: one door, a padded roof, and three filters at its side. */
export function addCare(parts: PartBin, footing: Footing): Entrance {
  const { x, front, depth, width, bottom, top } = DOOR;
  const door = entrance(parts, {
    at: [x, front],
    depth,
    width,
    bottom,
    top,
    footing,
    way: 'steps',
    wayDepth: 0.95,
    back: 'open',
    grips: [1],
  });
  const middle = (top + bottom) / 2;
  // Whoever looks in through the open door sees a small lock with a lamp. It is one bent sheet.
  const [half, floor, ceiling] = [width / 2 - 0.2, 0.36, top - 0.21];
  const [near, far] = [front - 0.68, front - 2];
  const wall = [
    v(x - half, 0, near),
    v(x - half, 0, far),
    v(x + half, 0, far),
    v(x + half, 0, near),
  ];
  for (let i = 0; i < 3; i += 1)
    parts.add(
      'porch',
      gridSurface([floor, ceiling].map((y) => wall.slice(i, i + 2).map((p) => p.clone().setY(y)))),
      PALETTE.shellInside,
    );
  for (const [y, paint] of [
    [floor, PALETTE.fitting],
    [ceiling, PALETTE.shellInside],
  ] as const)
    parts.add(
      'porch',
      gridSurface([
        [wall[1]!.clone().setY(y), wall[2]!.clone().setY(y)],
        [wall[0]!.clone().setY(y), wall[3]!.clone().setY(y)],
      ]),
      paint,
    );
  parts.add(
    'glow',
    gridSurface(
      [-0.35, 0.35].map((dx) =>
        [-0.07, 0.07].map((dz) => v(x + dx, ceiling - 0.03, (near + far) / 2 + dz)),
      ),
    ),
    PALETTE.linen,
  );
  roofCoat(parts, {
    space: (a, b, c) => door.space(a, b + middle, c - depth / 2),
    width,
    height: top - bottom,
    radius: 0.34,
    from: -depth / 2 + 0.15,
    to: depth / 2 - 0.2,
    drop: 0.78,
    bays: 2,
    color: PALETTE.canvas,
    hem: doubled(PALETTE.canvas),
  });

  addSpares(parts, x - width / 2, [front - 3.35, front - 0.95]);

  // Three filters, one after the other. Each is a little paler than the last.
  const filters = new Nook(parts, 'hard', [1.0, 0, 2.95]);
  filters.box([2.5, 0.12, 0.85], [0.62, 0.06, 0], PALETTE.woodDark, 0);
  for (let i = 0; i < 3; i += 1) {
    const at = i * 0.76 - 0.12;
    filters.lathe(
      [
        [0.3, 0.1],
        [0.3, 1.42],
        [0.25, 1.52],
        [0.12, 1.58],
        [0.1, 1.72],
      ],
      [at, 0, 0],
      [SILT, PALETTE.canvasSoil.clone().lerp(PALETTE.linen, 0.55), PALETTE.linen][i]!,
      12,
    );
    filters.lathe(
      [
        [0.305, 1.0],
        [0.325, 1.02],
        [0.325, 1.14],
        [0.305, 1.16],
      ],
      [at, 0, 0],
      PALETTE.shellDark,
      12,
    );
    // The handle that turns it out of the line when it has to be washed.
    filters.bar([at - 0.11, 1.78, 0.02], [at + 0.11, 1.78, 0.02], 0.024, PALETTE.accent, 7);
    if (i < 2)
      filters.add(
        thinTube(
          [
            v(at + 0.03, 1.66, 0),
            v(at + 0.2, 1.86, 0),
            v(at + 0.56, 1.86, 0),
            v(at + 0.73, 1.66, 0),
          ],
          0.045,
          7,
        ),
        PALETTE.steel,
      );
  }
  pressureGauge(parts, {
    at: { position: [1.64, 1.0, 3.265] },
    radius: 0.085,
    reading: 0.6,
    detail: 0.5,
  });
  contactShade(parts, boxLoop(v(1.62, 0, 2.95), 2.4, 0.8, 0.05), {
    reachMeters: 0.35,
    strength: 0.7,
    detail: 0.25,
    steps: 3,
  });
  addPipes(parts);
  // A bag lies on the pipe where it goes into the ground, or the wind would dig it out.
  sandbag(parts, footing, {
    at: v(8.95, 0, -3.5),
    out: v(0.45, 0, 1).normalize(),
    length: 1.05,
    height: 0.34,
    depth: 0.56,
    seed: 4.2,
    color: shade(doubled(PALETTE.ballast), 0.88),
  });
  return door;
}

/** Two lengths of pipe hang ready in their coats, because a pipe that freezes cannot wait. */
function addSpares(parts: PartBin, wall: number, [back, front]: readonly [number, number]): void {
  for (const [y, short, paint] of [
    [1.42, 0, PALETTE.canvas],
    [1.06, 0.5, DIRTY_CLOTH],
  ] as const) {
    const x = wall - 0.17;
    parts.add('canvas', rod(v(x, y, back + short), v(x, y, front), 0.115, 8), paint);
    for (const z of [back + 0.75, front - 0.35])
      parts.add('hard', softBox([0.32, 0.05, 0.12], [wall - 0.14, y - 0.13, z], 0), PALETTE.steel);
  }
}

/**
 * The way of the water, from left to right. Every pipe wears a coat against the frost: a brown one
 * before the filters, and a pale one behind them.
 */
function addPipes(parts: PartBin): void {
  coatedPipe(
    parts,
    [
      melterPlace(0.5, -0.55, -1.45),
      melterPlace(0.5, -0.5, -1.95),
      v(DIRTY.x - DIRTY.radius - 0.35, 0.75, -1.9),
      v(DIRTY.x - DIRTY.radius + 0.35, 0.85, DIRTY.z + 0.2),
    ],
    0.18,
    DIRTY_CLOTH,
  );
  // From the last filter into the clean tank.
  coatedPipe(
    parts,
    [v(2.44, 1.62, 2.95), v(2.66, 1.95, 2.86), v(2.9, 1.95, 2.3), v(2.75, 1.9, 1.3)],
    0.11,
    PALETTE.canvas,
  );
  // Out of the tank to where it is drawn.
  coatedPipe(
    parts,
    [v(6.1, 0.62, -0.4), v(6.85, 0.6, 0.2), v(7.4, 0.45, 1.0), v(TAP.x, 0.35, TAP.z)],
    0.14,
    PALETTE.canvas,
  );
  // And on to the houses.
  coatedPipe(
    parts,
    [
      v(6.2, 0.62, -2.3),
      v(7.2, 0.5, -2.7),
      v(8.2, 0.3, -3.15),
      v(8.85, -0.02, -3.45),
      v(9.1, -0.4, -3.55),
    ],
    0.17,
    PALETTE.canvas,
  );
}

/** Where people come with their cans. */
export function addTap(parts: PartBin, cans: number): Vector3 {
  const tap = new Nook(parts, 'hard', [TAP.x, 0, TAP.z], 0.12);
  // Boards, because water that is spilled freezes at once.
  for (const x of [-0.85, 0, 0.85]) tap.box([0.12, 0.12, 2.1], [x, 0.05, 1.35], PALETTE.fitting, 0);
  for (let i = 0; i < 6; i += 1)
    tap.box(
      [2.05, 0.05, 0.31],
      [0, 0.135, 0.47 + i * 0.35],
      shade(PALETTE.wood, 0.78 + 0.1 * ((i * 7) % 3)),
      0,
    );
  // The post with its crook, and the lever that opens it.
  tap.box([0.5, 1.1, 0.42], [0, 0.55, 0], PALETTE.shell, 0.08);
  tap.box([0.54, 0.08, 0.46], [0, 1.1, 0], PALETTE.shellDark, 0.025);
  const crook = bent(
    [v(0, 1.05, 0), v(0, 1.7, 0), v(0, 2.02, 0.22), v(0, 1.98, 0.62), v(0, 1.62, 0.74)],
    14,
  );
  tap.add(thinTube(crook, 0.075, 10), PALETTE.shellDark);
  tap.bar([0, 1.62, 0.74], [0, 1.48, 0.745], 0.095, PALETTE.steel, 10);
  tap.bar([0, 1.32, 0.18], [0.42, 1.44, 0.24], 0.022, PALETTE.steel, 7);
  tap.bar([0.4, 1.435, 0.235], [0.58, 1.485, 0.26], 0.042, PALETTE.accent, 9);
  const colors = [
    PALETTE.linen,
    PALETTE.ink,
    PALETTE.linen,
    PALETTE.clay,
    PALETTE.linen,
    PALETTE.ink,
  ];
  const spots = [
    [0, 0.84, 0.02],
    [-0.72, 1.15, 0.3],
    [-0.68, 1.62, -0.2],
    [0.7, 1.35, 0.1],
    [0.74, 1.84, 0.5],
    [-0.2, 2.05, 0.8],
  ] as const;
  for (const [i, [x, z, turn]] of spots.slice(0, cans).entries()) {
    const can = tap.nook([x, 0.16, z], turn);
    can.box([0.24, 0.42, 0.38], [0, 0.22, 0], colors[i]!, 0.05);
    can.bar([0, 0.47, 0.1], [0, 0.52, 0.12], 0.045, PALETTE.accent, 8);
    can.cord(
      [
        [0, 0.42, -0.13],
        [0, 0.51, -0.1],
        [0, 0.51, 0.02],
        [0, 0.42, 0.05],
      ],
      0.018,
      colors[i]!,
      5,
    );
  }
  // One lamp under a small hood, so that nobody spills at night.
  tap.box([0.36, 0.07, 0.3], [0, 2.3, 0.42], PALETTE.shell, 0.03);
  tap.bar([0, 2.02, 0.3], [0, 2.3, 0.4], 0.03, PALETTE.shellDark, 7);
  tap.nook([0, 0, 0], 0, 'glow').box([0.24, 0.03, 0.18], [0, 2.255, 0.42], PALETTE.linen);
  contactShade(parts, boxLoop(tap.place([0, 0, 1.0]), 1.95, 2.5, 0.05, 0.12), {
    reachMeters: 0.35,
    strength: 0.7,
    detail: 0.25,
    steps: 3,
  });
  return tap.place([0, 2.2, 0.42]);
}
