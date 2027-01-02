import { Color, CylinderGeometry, IcosahedronGeometry, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { crateShell } from '../../kit/hard-parts';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, type PartBin } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { windowBay } from '../../kit/hall/bay';
import { sandbag } from '../../kit/hall/ground';
import { Nook } from '../../kit/hall/nook';
import { roofPad } from '../../kit/hall/pad';
import { plainLip, thinTube, v } from '../../../../buildings/power-kit/plain';
import { block } from './sunk';
import { alongCrate, CELLS, FRONT, WINDOW } from './form';

const WALL = blend(PALETTE.lining, PALETTE.shellInside, 0.5);
const FLOOR = CELLS.lift + 0.16;
const COLUMN = { count: 5, from: FLOOR + 0.62, to: 2.28, radius: 0.2, z: 2.85 } as const;
export const COLUMNS = Array.from(
  { length: COLUMN.count },
  (_, i) => WINDOW.x + ((i + 0.5) / COLUMN.count - 0.5) * (WINDOW.width - 0.5),
);
/** Light stands behind the columns and in front of them. */
export const CELL_LAMPS: readonly Vector3[] = [-1.3, 0, 1.3].map((dx) =>
  v(WINDOW.x + dx, 2.1, 3.35),
);

/** The crate, and in it the columns in which current splits water into bubbles. */
export function addCells(parts: PartBin, footing: Footing, random: () => number): void {
  crateShell(parts, {
    at: { position: alongCrate(0, 0, 0), facing: [1, 0, 0] },
    width: CELLS.width,
    height: CELLS.height,
    depth: CELLS.length,
    radius: 0.34,
    front: 'closed',
    back: 'closed',
    left: [
      {
        z: WINDOW.x - CELLS.x,
        y: WINDOW.y - CELLS.lift - CELLS.height / 2,
        width: WINDOW.width - 0.12,
        height: WINDOW.height - 0.12,
        radius: WINDOW.radius,
      },
    ],
    hoops: [-2.62, 2.35],
  });
  roofPad(parts, {
    // The pad runs along the crate, and the crate lies along x.
    space: (a, b, c) => alongCrate(c, b, -a),
    width: CELLS.width,
    height: CELLS.height,
    radius: 0.34,
    from: -CELLS.length / 2 + 0.42,
    to: CELLS.length / 2 - 0.42,
    straps: 5,
    drop: 0.36,
  });
  windowBay(parts, {
    center: [WINDOW.x, WINDOW.y],
    size: [WINDOW.width, WINDOW.height],
    front: FRONT + 0.16,
    back: FRONT - 0.3,
    radius: WINDOW.radius,
    bars: [-WINDOW.width / 6, WINDOW.width / 6],
    room: 'room',
  });
  addRoom(parts, random);

  const loop = boxLoop(v(CELLS.x, 0, CELLS.z), CELLS.length - 0.1, CELLS.width - 0.1, 0.3);
  // The crate lies on a sill, and the sill goes down as far as the ground may dip.
  block(parts, footing, [CELLS.x, CELLS.z], [CELLS.length - 0.24, CELLS.width - 0.24], 0.3, {
    buried: true,
  });
  contactShade(parts, loop, { reachMeters: 0.5, strength: 0.75, detail: 0.35, steps: 3 });
  plainLip(parts, footing, loop, { height: 0.11, reach: 0.55, seed: 4 });
  for (const [i, x] of [-5.0, -3.9, -2.4].entries())
    sandbag(parts, footing, {
      at: v(x, 0, FRONT + 0.36),
      out: v(0, 0, 1),
      length: 1.05,
      height: 0.4,
      depth: 0.62,
      seed: i * 2.3 + 1,
    });
}

function addRoom(parts: PartBin, random: () => number): void {
  const room = new Nook(parts, 'room');
  const [left, right] = [WINDOW.x - WINDOW.width / 2, WINDOW.x + WINDOW.width / 2];
  const back = 1.62;
  const wide = right - left;
  room.box([wide, 2.4, 0.06], [WINDOW.x, 1.5, back], WALL);
  room.box([wide, 0.06, 2.1], [WINDOW.x, FLOOR - 0.03, 2.62], shade(PALETTE.wood, 0.8));
  room.box([wide, 0.06, 2.1], [WINDOW.x, 2.6, 2.62], WALL);
  for (const x of [left + 0.02, right - 0.02]) room.box([0.06, 2.3, 2.1], [x, 1.46, 2.62], WALL);
  // Panels of the wall behind.
  for (let i = 1; i < 6; i += 1)
    room.box([0.05, 2.3, 0.03], [lerp(left, right, i / 6), 1.5, back + 0.04], shade(WALL, 0.82));

  // A bench of plates: this is where the current goes through.
  room.box([wide - 0.5, 0.12, 0.66], [WINDOW.x, FLOOR + 0.06, COLUMN.z], PALETTE.fitting, 0.02);
  const plates = 30;
  for (let i = 0; i < plates; i += 1)
    room.box(
      [0.06, 0.36, 0.54],
      [lerp(left + 0.36, right - 0.36, i / (plates - 1)), FLOOR + 0.3, COLUMN.z],
      i % 2 ? PALETTE.clay : PALETTE.steel,
    );
  room.box([wide - 0.5, 0.09, 0.62], [WINDOW.x, FLOOR + 0.53, COLUMN.z], PALETTE.shellDark, 0.02);

  for (const [i, x] of COLUMNS.entries()) {
    const water = new Nook(parts, 'cells', [x, 0, COLUMN.z]);
    water.lathe(
      [
        [COLUMN.radius * 0.8, COLUMN.from + 0.06],
        [COLUMN.radius * 0.8, COLUMN.to - 0.3],
      ],
      [0, 0, 0],
      PALETTE.linen,
      14,
    );
    // It stands in a deep cup and hangs on a bell, and two rods pull the two together.
    const { from, to, radius } = COLUMN;
    room.lathe(
      [
        [radius + 0.1, from - 0.04],
        [radius + 0.1, from + 0.03],
        [radius + 0.035, from + 0.06],
        [radius + 0.035, from + 0.17],
        [radius - 0.05, from + 0.18],
      ],
      [x, 0, COLUMN.z],
      PALETTE.shellDark,
      12,
    );
    room.lathe(
      [
        [radius - 0.05, to - 0.2],
        [radius + 0.035, to - 0.19],
        [radius + 0.035, to - 0.07],
        [radius + 0.1, to - 0.04],
        [radius + 0.1, to + 0.02],
        [0.07, to + 0.15],
      ],
      [x, 0, COLUMN.z],
      PALETTE.shellDark,
      12,
    );
    for (const turn of [-0.95, 0.95]) {
      const [dx, dz] = [Math.sin(turn) * (radius + 0.06), Math.cos(turn) * (radius + 0.06)];
      room.bar(
        [x + dx, from, COLUMN.z + dz],
        [x + dx, to, COLUMN.z + dz],
        0.014,
        PALETTE.fitting,
        4,
      );
    }
    parts.add(
      'glass',
      thinTube([v(x, COLUMN.from, COLUMN.z), v(x, COLUMN.to, COLUMN.z)], COLUMN.radius, 14),
      PALETTE.linen,
    );
    // Bubbles grow on their way up.
    for (let k = 0; k < 18; k += 1) {
      const u = (k + random() * 0.8) / 18;
      const angle = (random() - 0.5) * 2.2;
      const size = 0.013 + 0.024 * u * (0.4 + random());
      const at = v(
        x + Math.sin(angle) * COLUMN.radius * 0.74,
        lerp(COLUMN.from + 0.2, COLUMN.to - 0.32, u),
        COLUMN.z + Math.cos(angle) * COLUMN.radius * 0.74,
      );
      const bubble = new IcosahedronGeometry(size, 0);
      bubble.translate(at.x, at.y, at.z);
      parts.add('bubbles', bubble, PALETTE.linen);
    }
    room.bar([x, COLUMN.to, COLUMN.z], [x, 2.56, COLUMN.z], 0.05, PALETTE.steel, 7);
    room.box([0.16, 0.045, 0.05], [x, COLUMN.to + 0.19, COLUMN.z + 0.06], PALETTE.accent, 0.01, [
      0,
      0,
      i % 3 ? 0 : 0.9,
    ]);
  }
  // What rises is gathered in two pipes: one leads to the balls, the other to the vent.
  room.bar([left, 2.56, COLUMN.z], [right, 2.56, COLUMN.z], 0.055, PALETTE.steel, 9);
  room.bar([left, 2.5, COLUMN.z - 0.24], [right, 2.5, COLUMN.z - 0.24], 0.04, PALETTE.clay, 8);

  // The board from which all of it is watched hangs on the left wall, and its two lines join the pipes.
  const board = room.nook([left + 0.1, 1.5, 3.12], Math.PI / 2);
  board.box([0.74, 0.86, 0.12], [0, 0, 0], PALETTE.shell, 0.02);
  for (const [i, px] of [-0.19, 0.19].entries()) {
    board.add(
      new CylinderGeometry(0.13, 0.13, 0.05, 12).rotateX(Math.PI / 2).translate(px, 0.2, 0.08),
      PALETTE.fitting,
    );
    board.add(
      new CylinderGeometry(0.105, 0.105, 0.05, 12).rotateX(Math.PI / 2).translate(px, 0.2, 0.09),
      PALETTE.linen,
    );
    board.box([0.018, 0.1, 0.01], [px, 0.22, 0.12], PALETTE.clay, 0, [0, 0, i ? 0.5 : -0.7]);
    board.bar([px, 0.43, 0], [px, 1.05, 0], 0.03, i ? PALETTE.steel : PALETTE.clay);
  }
  board.box([0.56, 0.2, 0.04], [0, -0.2, 0.07], PALETTE.fitting);
  for (const px of [-0.18, 0, 0.18]) board.box([0.05, 0.11, 0.05], [px, -0.2, 0.1], PALETTE.accent);

  // Somebody's stool, a log book on a cord, a cup, and a plant that likes it here.
  const corner = room.nook([right - 0.75, FLOOR, 3.45], -0.4);
  corner.lathe(
    [
      [0.17, 0.42],
      [0.18, 0.47],
      [0.16, 0.5],
    ],
    [0, 0, 0],
    PALETTE.wood,
    14,
  );
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2;
    corner.bar(
      [Math.sin(a) * 0.1, 0.43, Math.cos(a) * 0.1],
      [Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2],
      0.018,
      PALETTE.woodDark,
      6,
    );
  }
  const shelf = room.nook([left + 0.55, 1.28, back + 0.17]);
  shelf.box([0.8, 0.04, 0.26], [0, 0, 0], PALETTE.wood);
  shelf.lathe(
    [
      [0.04, 0.02],
      [0.045, 0.11],
    ],
    [0.22, 0, 0.02],
    PALETTE.clay,
    10,
  );
  shelf.lathe(
    [
      [0.07, 0.02],
      [0.1, 0.17],
    ],
    [-0.16, 0, 0],
    PALETTE.linen,
    12,
  );
  for (let i = 0; i < 9; i += 1) {
    const a = i * 2.4;
    const long = 0.16 + 0.12 * random();
    shelf.box(
      [0.035, long, 0.012],
      [-0.16 + Math.sin(a) * 0.06, 0.2 + long / 2, Math.cos(a) * 0.06],
      i % 2 ? PALETTE.leaf : PALETTE.leafDark,
      0,
      [Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5],
    );
  }
}

/** Light behind clear water. */
export const WATER = new Color(0.09, 0.33, 0.68);
