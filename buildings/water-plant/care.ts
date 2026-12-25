import { Color, type Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { pressureGauge } from '../../objects/src/kit/hard-parts';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { type PartBin } from '../../objects/src/kit/shapes';
import { boxLoop, contactShade } from '../../objects/src/kit/soft-parts';
import { type Entrance, entrance } from '../hall-parts/entrance';
import { Nook } from '../hall-parts/nook';
import { roofPad } from '../hall-parts/pad';
import { bent, laggedPipe } from '../power-kit/lagging';
import { thinTube, v } from '../power-kit/plain';
import { DIRTY, DOOR, melterPlace, TAP } from './form';

const SILT = new Color(0xc2a581);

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
    hoops: [-1.2],
  });
  const middle = (top + bottom) / 2;
  roofPad(parts, {
    space: (a, b, c) => door.space(a, b + middle, c - depth / 2),
    width,
    height: top - bottom,
    radius: 0.34,
    from: -depth / 2 + 0.15,
    to: depth / 2 - 0.2,
    straps: 4,
  });

  // Three filters, one after the other. Each is a little paler than the last.
  const filters = new Nook(parts, 'hard', [1.0, 0, 2.95]);
  filters.box([2.5, 0.12, 0.85], [0.62, 0.06, 0], PALETTE.woodDark, 0.012);
  for (let i = 0; i < 3; i += 1) {
    const at = i * 0.76 - 0.12;
    filters.lathe(
      [
        [0.24, 0.12],
        [0.3, 0.16],
        [0.3, 1.42],
        [0.25, 1.52],
        [0.12, 1.58],
        [0.1, 1.72],
      ],
      [at, 0, 0],
      [SILT, PALETTE.canvasSoil.clone().lerp(PALETTE.linen, 0.55), PALETTE.linen][i]!,
      18,
    );
    for (const y of [0.42, 1.18])
      filters.lathe(
        [
          [0.3, y - 0.05],
          [0.325, y - 0.045],
          [0.325, y + 0.045],
          [0.3, y + 0.05],
        ],
        [at, 0, 0],
        PALETTE.fitting,
        18,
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
  return door;
}

/** The way of the water, from left to right. Every pipe wears a coat against the frost. */
function addPipes(parts: PartBin): void {
  const melted = melterPlace(0.5, -0.55, -1.45);
  laggedPipe(
    parts,
    bent(
      [
        melted,
        melterPlace(0.5, -0.5, -1.95),
        v(DIRTY.x - DIRTY.radius - 0.35, 0.75, -1.9),
        v(DIRTY.x - DIRTY.radius + 0.35, 0.85, DIRTY.z + 0.2),
      ],
      16,
    ),
    { radius: 0.17, color: shade(PALETTE.ballast, 1.02) },
  );
  // From the last filter into the clean tank.
  laggedPipe(
    parts,
    bent([v(2.44, 1.62, 2.95), v(2.66, 1.95, 2.86), v(2.9, 1.95, 2.3), v(2.75, 1.9, 1.3)], 12),
    { radius: 0.1, pitch: 0.42 },
  );
  // Out of the tank to where it is drawn.
  laggedPipe(
    parts,
    bent([v(6.1, 0.62, -0.4), v(6.75, 0.6, 0.2), v(7.3, 0.45, 1.2), v(TAP.x, 0.35, TAP.z)], 14),
    { radius: 0.13, pitch: 0.45 },
  );
  // And on to the houses.
  laggedPipe(
    parts,
    bent([v(6.2, 0.62, -2.3), v(7.2, 0.5, -2.7), v(8.3, 0.2, -3.2), v(9.3, -0.12, -3.7)], 14),
    { radius: 0.16, pitch: 0.5 },
  );
}

/** Where people come with their cans. */
export function addTap(parts: PartBin, footing: Footing, cans: number): Vector3 {
  const tap = new Nook(parts, 'hard', [TAP.x, 0, TAP.z], 0.12);
  // Boards, because water that is spilled freezes at once.
  for (const x of [-0.85, 0, 0.85])
    tap.box([0.12, 0.12, 2.1], [x, 0.05, 1.35], PALETTE.fitting, 0.01);
  for (let i = 0; i < 9; i += 1)
    tap.box(
      [2.05, 0.045, 0.2],
      [0, 0.135, 0.42 + i * 0.232],
      shade(PALETTE.wood, 0.86 + 0.08 * ((i * 7) % 3)),
      0.01,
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
  void footing;
  return tap.place([0, 2.2, 0.42]);
}
