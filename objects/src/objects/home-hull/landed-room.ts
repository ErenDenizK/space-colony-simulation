import type { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  type PartBin,
  profileRing,
  rod,
  rope,
  roundedRectangle,
  softBox,
  turned,
  webbing,
} from '../../kit/shapes';
import {
  book,
  bowl,
  Corner,
  cushion,
  drape,
  fruit,
  jar,
  mug,
  openBook,
  plant,
  pot,
  slab,
  stool,
  tableTop,
  trailing,
  v3,
} from './furnish';
import { FLOOR, type LandedForm, MAIN_LAMP, PARTITION, TABLE, TANK, WINDOW } from './landed-form';
import { onTank } from './landed-hull';

const WOOD = blend(PALETTE.wood, PALETTE.linen, 0.16);
const WOOD_DARK = PALETTE.woodDark;
const WALL = PALETTE.lining;
const TEAL = blend(PALETTE.shell, PALETTE.ink, 0.35);
const RUST = PALETTE.wool;
const CREAM = PALETTE.linen;
const OCHER = PALETTE.accent;
/** The far wall at a height. */
const wallZ = (y: number): number => -Math.sqrt(TANK.liner ** 2 - (y - TANK.y) ** 2);
const RIGHT = 0.78;

function addLining(parts: PartBin, form: LandedForm, group: 'room' | 'snug'): void {
  const corner = new Corner(parts, group);
  const [x0, x1] = group === 'room' ? [PARTITION, RIGHT] : [form.left, PARTITION];
  const { liner } = TANK;
  const halfW = WINDOW.width / 2 + 0.01;
  const halfH = WINDOW.height / 2 + 0.01;
  const { porthole } = form;
  const hole = 0.3;
  const lineAt = (y: number): number => Math.asin((y - TANK.y) / liner);
  const shoulder = lineAt(1.66);
  const cutsA =
    group === 'room'
      ? [lineAt(WINDOW.y - halfH), lineAt(WINDOW.y + halfH)]
      : [lineAt(porthole.y - hole), lineAt(porthole.y + hole)];
  const cutsX =
    group === 'room'
      ? [WINDOW.x - halfW, WINDOW.x + halfW]
      : [porthole.x - hole, porthole.x + hole];
  const angles = [
    ...Array.from({ length: 41 }, (_, i) => lerp(-0.83, Math.PI + 0.83, i / 40)),
    ...cutsA,
    shoulder,
    shoulder + 0.002,
    Math.PI - shoulder - 0.002,
    Math.PI - shoulder,
  ].sort((a, b) => a - b);
  const columns = [...Array.from({ length: 9 }, (_, i) => lerp(x0, x1, i / 8)), ...cutsX].sort(
    (a, b) => a - b,
  );
  corner.add(
    gridSurface(
      angles.map((a) => columns.map((x) => onTank(x, a, liner))),
      {
        flip: true,
        keep: (r, c) => {
          const x = (columns[c]! + columns[c + 1]!) / 2;
          const a = (angles[r]! + angles[r + 1]!) / 2;
          return !(x > cutsX[0]! && x < cutsX[1]! && a > cutsA[0]! && a < cutsA[1]!);
        },
      },
    ),
    // Boards up to the shoulder, plain lining above.
    (p) => (p.y < 1.659 ? WOOD : WALL),
  );
  for (let x = x0 + 0.42; x < x1; x += 0.86) {
    const path = Array.from({ length: 31 }, (_, i) =>
      onTank(x, lerp(0.72, Math.PI + 0.78, i / 30), liner),
    );
    corner.add(
      webbing(
        path,
        path.map((p) => v3(0, TANK.y - p.y, -p.z).normalize()),
        0.056,
        0.05,
      ),
      WOOD,
    );
  }
  corner.add(
    softBox([x1 - x0, 0.05, 0.022], [(x0 + x1) / 2, 1.66, wallZ(1.66) + 0.014], 0.006),
    WOOD_DARK,
  );
  for (let i = 0; i < 9; i += 1)
    corner.add(
      softBox(
        [x1 - x0, 0.04, 2.5 / 9 - 0.008],
        [(x0 + x1) / 2, FLOOR - 0.02, -1.25 + (2.5 * (i + 0.5)) / 9],
        0.004,
      ),
      shade(WOOD, 0.64 + 0.07 * Math.sin(i * 2.7)),
    );
  for (const [x, flip] of [
    [x0, false],
    [x1, true],
  ] as const) {
    if (group === 'snug' && x === x1) continue;
    const isOpen = group === 'snug' && form.smallWindows >= 2;
    const rows = Array.from({ length: 13 }, (_, r) => {
      const y = lerp(FLOOR - 0.02, TANK.y + liner - 0.004, r / 12);
      const half = Math.sqrt(liner ** 2 - (y - TANK.y) ** 2);
      return Array.from({ length: 13 }, (__, c) => v3(x, y, lerp(-half, half, c / 12)));
    });
    corner.add(
      gridSurface(rows, {
        flip,
        keep: (r, c) => {
          const [a, b] = [rows[r]![c]!, rows[r + 1]![c + 1]!];
          return !isOpen || Math.hypot((a.y + b.y) / 2 - TANK.y, (a.z + b.z) / 2) > 0.42;
        },
      }),
      shade(WALL, 0.93),
    );
  }
}

/** A bed-sofa fitted to the curve of the far wall. */
function addSofa(room: Corner): void {
  const [x0, x1] = [-2.6, 0.0];
  const seat = FLOOR + 0.36;
  const middle = (x0 + x1) / 2;
  room.add(softBox([x1 - x0, 0.28, 0.62], [middle, FLOOR + 0.14, -0.9], 0.014), WOOD);
  for (let i = 0; i < 3; i += 1) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / 3;
    room.add(
      softBox([(x1 - x0) / 3 - 0.05, 0.2, 0.022], [x, FLOOR + 0.15, -0.585], 0.009),
      shade(WOOD, 1.08),
    );
    room.add(softBox([0.13, 0.02, 0.03], [x, FLOOR + 0.2, -0.57], 0.009), WOOD_DARK);
  }
  for (const [i, x] of [x0 + 0.65, x0 + 1.95].entries())
    cushion(room, [1.3, 0.2, 0.68], [x, seat, -0.88], shade(TEAL, 1 + 0.06 * i));
  for (const [dx, color, roll] of [
    [0.3, OCHER, 0.1],
    [0.74, CREAM, -0.06],
    [1.72, RUST, 0.05],
    [2.2, CREAM, -0.12],
  ] as const)
    cushion(room, [0.45, 0.15, 0.4], [x0 + dx, seat + 0.27, -1.2], color, [-1.28, 0, roll]);
  // A blanket from home, thrown over the edge.
  const rows = Array.from({ length: 15 }, (_, i) => {
    const x = x0 + 1.12 + (0.52 * i) / 14;
    const fold = 0.01 * Math.sin(i * 1.2);
    return (
      [
        [0.095, -1.1],
        [0.11, -0.9],
        [0.105, -0.66],
        [0.08, -0.55],
        [0.0, -0.51],
        [-0.12, -0.51],
        [-0.24, -0.505],
      ] as const
    ).map(([y, z]) => v3(x, seat + y + fold + 0.012, z + fold));
  });
  room.add(gridSurface(rows, { flip: true }), (_p, _n, index) =>
    Math.floor(index / 7) % 5 === 2 ? CREAM : RUST,
  );
}

function books(
  room: Corner,
  from: number,
  y: number,
  z: number,
  width: number,
  seed: number,
): void {
  const tones = [PALETTE.ink, RUST, CREAM, OCHER, WOOD_DARK, PALETTE.leafDark, PALETTE.clay];
  let x = from;
  for (let i = 0; x < from + width; i += 1) {
    const u = (seed * 0.37 + i * 0.618) % 1;
    const thick = 0.022 + 0.026 * u;
    const tall = 0.17 + 0.08 * ((u * 7.3) % 1);
    const lean = u > 0.9 ? 0.16 : 0;
    book(
      room,
      [x + thick / 2 + (lean * tall) / 2, y + tall / 2, z],
      [thick - 0.003, tall, 0.15],
      tones[Math.floor(u * 6.99)]!,
      [0, 0, -lean],
    );
    x += thick + lean * tall;
  }
}

/** They brought books by the kilogram, and a picture of a sea. */
function addShelves(room: Corner): void {
  for (const [y, x0, x1, deep] of [
    [2.18, -2.7, 0.42, 0.25],
    [2.64, -2.7, -0.66, 0.24],
  ] as const) {
    const back = wallZ(y + 0.12);
    room.add(softBox([x1 - x0, 0.034, deep], [(x0 + x1) / 2, y, back + deep / 2], 0.009), WOOD);
    for (const x of [x0 + 0.3, (x0 + x1) / 2, x1 - 0.3])
      room.add(
        softBox([0.026, 0.11, deep * 0.6], [x, y - 0.07, back + deep * 0.36], 0.009),
        WOOD_DARK,
      );
  }
  const [low, high] = [wallZ(2.3) + 0.14, wallZ(2.76) + 0.13];
  books(room, -2.6, 2.197, low, 0.62, 4);
  books(room, -0.6, 2.197, low, 0.42, 9);
  books(room, -1.75, 2.657, high, 0.5, 14);
  for (const [x, color, tall] of [
    [-1.75, OCHER, 0.15],
    [-1.62, CREAM, 0.18],
    [-1.49, RUST, 0.13],
    [0.04, CREAM, 0.18],
    [0.18, TEAL, 0.14],
  ] as const)
    jar(room, v3(x, 2.197, low), tall, color, WOOD_DARK);
  // The radio of the ship. It has been silent for some years.
  room.add(softBox([0.3, 0.17, 0.13], [-1.16, 2.283, low], 0.028, [0, 0, 0], 2), PALETTE.shell);
  room.add(
    turned(
      [
        [0.05, 0],
        [0.045, 0.012],
      ],
      [0, 0, 0],
      16,
    )
      .rotateX(Math.PI / 2)
      .translate(-1.23, 2.283, low + 0.064),
    CREAM,
  );
  room.add(rod(v3(-1.04, 2.36, low), v3(-0.94, 2.58, low), 0.004, 6), PALETTE.steel);
  for (const x of [-2.5, -2.14])
    room.add(softBox([0.3, 0.2, 0.2], [x, 2.757, high], 0.028, [0, 0, 0], 2), PALETTE.shellInside);
  const at = v3(-0.86, 2.657, high);
  pot(room, at, 0.075, 0.11, PALETTE.clay);
  trailing(room, at.clone().add(v3(0, 0.09, 0.03)), 8, 0.42, 1.4);
  const [px, py] = [0.02, 2.76];
  const lean = 0.5;
  const pz = wallZ(py) + 0.09;
  const frame = (x: number, y: number, z: number): Vector3 =>
    v3(
      px + x,
      py + y * Math.cos(lean) - z * Math.sin(lean),
      pz + y * Math.sin(lean) + z * Math.cos(lean),
    );
  room.add(
    gridSurface([-0.17, 0.17].map((y) => [-0.24, 0.24].map((x) => frame(x, y, 0.0)))),
    WOOD_DARK,
  );
  for (const [from, to, color] of [
    [-0.14, 0, blend(PALETTE.ink, TEAL, 0.4)],
    [0, 0.14, blend(PALETTE.linen, TEAL, 0.25)],
  ] as const)
    room.add(
      gridSurface([from, to].map((y) => [-0.21, 0.21].map((x) => frame(x, y, 0.012)))),
      color,
    );
}

export const STOOL = [TABLE.x - 0.86, TABLE.z + 0.04] as const;

function addTable(room: Corner): void {
  const { x, z } = TABLE;
  const top = FLOOR + 0.74;
  tableTop(room, v3(x, top, z), 1.14, 0.74, 0.18, shade(WOOD, 1.06));
  for (const sx of [-0.42, 0.42])
    for (const sz of [-0.24, 0.24])
      room.add(
        rod(v3(x + sx * 1.1, FLOOR, z + sz * 1.12), v3(x + sx, top - 0.03, z + sz), 0.02, 10),
        WOOD_DARK,
      );
  const on = (dx: number, dz: number): Vector3 => v3(x + dx, top, z + dz);
  mug(room, on(0.3, 0.14), CREAM);
  mug(room, on(-0.08, -0.2), TEAL);
  // A teapot that crossed the space between two worlds in somebody's own five kilograms.
  const at = on(0.12, -0.08);
  room.add(
    turned(
      [
        [0.055, 0],
        [0.085, 0.035],
        [0.088, 0.07],
        [0.065, 0.115],
        [0.038, 0.126],
        [0.036, 0.136],
        [0.012, 0.142],
        [0.015, 0.162],
      ],
      at.toArray(),
      22,
    ),
    RUST,
  );
  room.add(
    rope(
      [v3(-0.07, 0.05, 0), v3(-0.115, 0.08, 0), v3(-0.145, 0.125, 0)].map((p) => p.add(at)),
      (u) => 0.018 - 0.009 * u,
      8,
    ),
    RUST,
  );
  room.add(
    rope(
      [
        v3(0.07, 0.105, 0),
        v3(0.12, 0.105, 0),
        v3(0.136, 0.07, 0),
        v3(0.116, 0.035, 0),
        v3(0.082, 0.03, 0),
      ].map((p) => p.add(at)),
      0.008,
      6,
    ),
    RUST,
  );
  bowl(room, on(-0.32, 0.04), 0.125, CREAM);
  for (const [i, [dx, dy, dz]] of (
    [
      [-0.035, 0.06, 0.02],
      [0.04, 0.06, 0.03],
      [0, 0.06, -0.045],
      [0.005, 0.105, 0.005],
    ] as const
  ).entries())
    fruit(room, on(-0.32 + dx, 0.04 + dz).add(v3(0, dy, 0)), 0.04, blend(RUST, OCHER, 0.28 * i));
  openBook(room, on(0.36, -0.12), 0.35, PALETTE.ink);
  stool(room, v3(STOOL[0], FLOOR, STOOL[1]), WOOD, WOOD_DARK, 0.4);
  stool(room, v3(x + 0.22, FLOOR, z - 0.62), WOOD, WOOD_DARK, 1.1);
  const rug = (share: number, y: number): Vector3[] =>
    roundedRectangle(2.3 * share, 1.1 * share, 0.08 * share, 4).map((p) =>
      v3(-1.05 + p.x, FLOOR + y, 0.36 - p.y),
    );
  room.add(
    gridSurface([rug(1, 0.002), rug(0.995, 0.016), rug(0.88, 0.018)], { closed: true }),
    CREAM,
  );
  room.add(gridSurface([rug(0.88, 0.018), rug(0.004, 0.018)], { closed: true }), shade(RUST, 0.92));
}

/** A shade of parachute cloth. It shines, so its cloth is drawn apart. */
export function lampShade(): Vector3[][] {
  return [
    [0.052, 0.19],
    [0.1, 0.12],
    [0.15, 0.05],
    [0.195, -0.02],
    [0.19, -0.03],
    [0.14, 0.04],
  ].map(([r, y]) =>
    Array.from({ length: 33 }, (_, i) => {
      const angle = (i / 32) * Math.PI * 2;
      return MAIN_LAMP.clone().add(v3(Math.cos(angle) * r!, y!, Math.sin(angle) * r!));
    }),
  );
}

/** The wall to the bunk: a doorway with a curtain, and hooks for what hangs beside it. */
function addPartition(room: Corner): void {
  const x = PARTITION;
  const [z0, wide, tall] = [-0.15, 0.8, 1.92];
  room.add(
    profileRing(
      { width: wide, height: tall, radius: 0.18, cornerSteps: 6 },
      [
        [0.06, 0],
        [0.055, 0.045],
        [0, 0.05],
        [0, 0.0],
      ],
      (px, py, pz) => v3(x + pz, FLOOR + tall / 2 + py, z0 - px),
      { orient: false },
    ),
    WOOD,
  );
  room.add(
    gridSurface(
      [0.02, tall - 0.02].map((y) => [-0.38, 0.38].map((dz) => v3(x + 0.006, FLOOR + y, z0 + dz))),
    ),
    shade(WOOD_DARK, 0.5),
  );
  room.add(
    drape(
      v3(x + 0.05, FLOOR + tall - 0.05, z0 - 0.38),
      v3(x + 0.05, FLOOR + tall - 0.05, z0 + 0.16),
      v3(1, 0, 0),
      tall - 0.09,
      5,
      0.03,
    ),
    blend(PALETTE.shell, CREAM, 0.42),
  );
  room.add(softBox([0.03, 0.07, 0.62], [x + 0.02, 2.5, 0.78], 0.01), WOOD_DARK);
  for (const z of [0.56, 0.78, 1.0])
    room.add(
      rope([v3(x + 0.03, 2.5, z), v3(x + 0.085, 2.49, z), v3(x + 0.095, 2.53, z)], 0.008, 6),
      PALETTE.steel,
    );
  // The jacket of a suit that no longer fits anybody.
  const rows = (
    [
      [2.5, 0.05, 0.03],
      [2.46, 0.13, 0.05],
      [2.4, 0.19, 0.07],
      [2.2, 0.205, 0.085],
      [1.95, 0.2, 0.085],
      [1.72, 0.225, 0.095],
      [1.7, 0.21, 0.08],
    ] as const
  ).map(([y, half, deep], k) =>
    Array.from({ length: 20 }, (_, i) => {
      const a = (i / 20) * Math.PI * 2;
      const fold = 1 + 0.1 * Math.sin(a * 5 + k * 0.4) * Math.min(k / 3, 1);
      return v3(x + 0.1 + deep * Math.cos(a) * fold, y, 0.64 + half * Math.sin(a) * fold);
    }),
  );
  room.add(gridSurface(rows, { closed: true, flip: true }), OCHER);
}

function addGreen(room: Corner): void {
  const at = v3(-1.78, FLOOR, 0.92);
  pot(room, at, 0.17, 0.3, PALETTE.clay);
  plant(room, at.clone().add(v3(0, 0.27, 0)), {
    leaves: 17,
    height: 1.0,
    reach: 0.42,
    width: 0.062,
    droop: 0.24,
    seed: 0.4,
  });
  const sill = WINDOW.y - WINDOW.height / 2;
  const small = v3(-0.3, sill + 0.004, 1.62);
  pot(room, small, 0.07, 0.11, CREAM);
  plant(room, small.clone().add(v3(0, 0.1, 0)), {
    leaves: 10,
    height: 0.22,
    reach: 0.14,
    width: 0.024,
    droop: 0.04,
    seed: 2.1,
  });
  // The reveal is as deep as a bench, so it is one. A crate below it lifts small feet.
  room.add(softBox([1.2, 0.045, 0.42], [-1.62, sill - 0.02, 1.4], 0.014, [0, 0, 0], 2), WOOD);
  cushion(room, [1.05, 0.1, 0.36], [-1.5, sill + 0.05, 1.52], OCHER, [0, 0, 0], true);
  room.add(
    softBox([0.6, 0.3, 0.38], [-0.85, FLOOR + 0.15, 1.16], 0.045, [0, 0.1, 0], 3),
    PALETTE.shell,
  );
  for (const dx of [-0.19, 0.19])
    room.add(
      softBox([0.05, 0.31, 0.4], [-0.85 + dx, FLOOR + 0.155, 1.16 - dx * 0.1], 0.012, [0, 0.1, 0]),
      PALETTE.shellDark,
    );
}

/** The bunk of those who sleep in shifts no longer, and kept its place all the same. */
function addSnug(parts: PartBin, form: LandedForm): void {
  const snug = new Corner(parts, 'snug');
  const [x0, x1] = [form.left + 0.08, PARTITION - 0.14];
  const middle = (x0 + x1) / 2;
  const long = x1 - x0;
  snug.add(softBox([long, 0.42, 0.92], [middle, FLOOR + 0.21, -0.72], 0.014), WOOD);
  slab(snug, [long, 0.19, 0.92], [middle, FLOOR + 0.5, -0.72], CREAM);
  slab(snug, [long - 0.55, 0.14, 0.98], [middle + 0.27, FLOOR + 0.58, -0.7], TEAL);
  cushion(snug, [0.36, 0.17, 0.6], [x0 + 0.24, FLOOR + 0.67, -0.74], CREAM);
  const y = 2.3;
  const back = wallZ(y + 0.1) + 0.12;
  snug.add(softBox([long * 0.8, 0.03, 0.22], [middle, y, back], 0.009), WOOD);
  books(snug, middle - 0.5, y + 0.015, back, 0.4, 3);
  jar(snug, v3(middle + 0.25, y + 0.015, back), 0.15, RUST, WOOD_DARK);
  const { bunkLamp: at } = form;
  snug.add(rod(at, at.clone().setY(3.7), 0.006, 5), PALETTE.fitting);
  snug.add(
    turned(
      [
        [0.03, -0.05],
        [0.11, -0.04],
        [0.05, 0.08],
        [0.02, 0.1],
      ],
      at.toArray(),
      20,
    ),
    PALETTE.wool,
  );
}

function addHatch(room: Corner): void {
  const [x, z0, wide, tall] = [RIGHT, 0.12, 0.86, 1.86];
  const ring = (
    steps: readonly (readonly [number, number])[],
    color: Color,
    capEnd = false,
  ): void => {
    room.add(
      profileRing(
        { width: wide, height: tall, radius: 0.22, cornerSteps: 6 },
        steps,
        (px, py, pz) => v3(x - pz, FLOOR + 0.06 + tall / 2 + py, z0 + px),
        { orient: false, capEnd },
      ),
      color,
    );
  };
  ring(
    [
      [0.09, 0],
      [0.085, 0.05],
      [0.07, 0.06],
      [0, 0.06],
      [-0.012, 0.03],
    ],
    PALETTE.shellDark,
  );
  ring(
    [
      [-0.012, 0.03],
      [-0.06, 0.042],
      [-0.14, 0.042],
      [-0.15, 0.03],
    ],
    PALETTE.shell,
    true,
  );
}

export function addLandedRoom(parts: PartBin, form: LandedForm): void {
  const room = new Corner(parts, 'room');
  addLining(parts, form, 'room');
  addLining(parts, form, 'snug');
  addSofa(room);
  addShelves(room);
  addTable(room);
  addPartition(room);
  addGreen(room);
  addHatch(room);
  addSnug(parts, form);
  const ceiling = TANK.y + Math.sqrt(TANK.liner ** 2 - MAIN_LAMP.z ** 2);
  room.add(
    rod(MAIN_LAMP.clone().add(v3(0, 0.17, 0)), MAIN_LAMP.clone().setY(ceiling), 0.007, 6),
    PALETTE.fitting,
  );
  room.add(
    turned(
      [
        [0.056, 0.17],
        [0.05, 0.19],
        [0.02, 0.21],
      ],
      MAIN_LAMP.toArray(),
      18,
    ),
    PALETTE.fitting,
  );
}
