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
  climber,
  Corner,
  cushion,
  drape,
  fruit,
  jar,
  mug,
  slab,
  stool,
  tableTop,
  v3,
} from './furnish';
import {
  FLOOR,
  type LandedForm,
  LOCK,
  MAIN_LAMP,
  PARTITION,
  TABLE,
  TANK,
  WINDOW,
} from './landed-form';
import { addGauge, addSewing, CHUTE } from './landed-sewing';
import { onTank } from './landed-envelope';
import { MovedBin, shiftBy } from './moved-bin';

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
function addSofa(room: Corner, form: LandedForm): void {
  const [x0, x1] = [-2.6, 0.0];
  const isLight = form.weight === 0;
  const seat = FLOOR + 0.36;
  const middle = (x0 + x1) / 2;
  if (isLight) {
    // Boards on pins are enough to carry somebody here, and the space below holds what may drift.
    room.add(softBox([x1 - x0, 0.03, 0.62], [middle, FLOOR + 0.265, -0.9], 0.009), WOOD);
    for (const x of [x0 + 0.06, middle, x1 - 0.06])
      room.add(rod(v3(x, FLOOR, -0.64), v3(x, FLOOR + 0.26, -0.62), 0.014, 8), WOOD_DARK);
  } else room.add(softBox([x1 - x0, 0.28, 0.62], [middle, FLOOR + 0.14, -0.9], 0.014), WOOD);
  for (let i = 0; i < (isLight ? 0 : 3); i += 1) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / 3;
    room.add(
      softBox([(x1 - x0) / 3 - 0.05, 0.2, 0.022], [x, FLOOR + 0.15, -0.585], 0.009),
      shade(WOOD, 1.08),
    );
    room.add(softBox([0.13, 0.02, 0.03], [x, FLOOR + 0.2, -0.57], 0.009), WOOD_DARK);
  }
  for (const [i, x] of [x0 + 0.65, x0 + 1.95].entries())
    cushion(room, [1.3, isLight ? 0.15 : 0.2, 0.68], [x, seat, -0.88], shade(TEAL, 1 + 0.06 * i));
  for (const [dx, color, roll] of [
    [0.92, OCHER, 0.1],
    [2.3, CREAM, -0.12],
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
    Math.floor(index / 7) % 5 === 2 ? TEAL : CREAM,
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

/** Rolls of film, felt, and canvas: the stock from which every hole in the house is mended. */
function rolls(room: Corner, from: Vector3, count: number, deep: number): void {
  const tones = [CREAM, CHUTE, PALETTE.canvas, TEAL, OCHER, PALETTE.shellInside];
  for (let i = 0; i < count; i += 1) {
    const r = 0.052 + 0.016 * ((i * 0.43) % 1);
    const at = from.clone().add(v3(i * 0.145, r + 0.002, 0));
    const color = tones[i % tones.length]!;
    const back = at.clone().add(v3(0, 0, -deep / 2));
    const front = at.clone().add(v3(0, 0, deep / 2 - 0.02 * (i % 2)));
    room.add(rod(back, front, r, 14), color);
    room.add(rod(front, front.clone().add(v3(0, 0, 0.004)), r * 0.3, 8), WOOD_DARK);
  }
}

/**
 * The far wall, where one sees what weight does to people from Earth. They hang the room full where
 * nothing pulls. Where everything pulls, the board bends, and a post stands below it.
 */
function addFarWall(room: Corner, form: LandedForm): void {
  const { weight } = form;
  if (weight === 0) {
    // Nothing needs a shelf that hardly falls.
    addHammock(room);
    addGauge(room, v3(-0.98, 2.3, wallZ(2.3) + 0.07), 0.2, 0.2);
    return;
  }
  const y = weight === 2 ? 1.98 : 2.24;
  const [x0, x1, deep] = [-2.7, 0.42, 0.27];
  const back = wallZ(y + 0.12);
  const z = back + deep / 2;
  const sag = weight === 2 ? 0.085 : 0;
  const board = (x: number, up: number): Vector3 => {
    const u = ((x - x0) / (x1 - x0)) * 2;
    return v3(x, y + up - sag * Math.sin((u % 1) * Math.PI), 0);
  };
  const columns = Array.from({ length: 25 }, (_, i) => lerp(x0, x1, i / 24));
  const at = (x: number, up: number, dz: number): Vector3 => board(x, up).setZ(back + dz);
  room.add(
    gridSurface(
      (
        [
          [0.017, 0],
          [0.017, deep],
          [-0.017, deep],
          [-0.017, 0],
        ] as const
      ).map(([up, dz]) => columns.map((x) => at(x, up, dz))),
      { flip: true },
    ),
    WOOD,
  );
  const supports = weight === 2 ? [x0 + 0.03, (x0 + x1) / 2, x1 - 0.03] : [x0 + 0.3, x1 - 0.3];
  for (const x of supports)
    room.add(
      softBox([0.026, 0.11, deep * 0.6], [x, y - 0.07, back + deep * 0.36], 0.009),
      WOOD_DARK,
    );
  const on = (x: number): Vector3 => board(x, 0.017).setZ(z);
  if (weight === 2) {
    // Two struts of the landing gear, from the seat to the board.
    for (const x of [x0 + (x1 - x0) * 0.25, x0 + (x1 - x0) * 0.75]) {
      const head = at(x, -0.02, deep - 0.05);
      const foot = v3(x, FLOOR + 0.28, head.z + 0.12);
      room.add(rod(foot, head, 0.034, 12), PALETTE.shellInside);
      room.add(softBox([0.2, 0.035, 0.12], [x, head.y - 0.012, head.z], 0.01), WOOD_DARK);
      room.add(
        rod(foot.clone().lerp(head, 0.42), foot.clone().lerp(head, 0.5), 0.046, 12),
        WOOD_DARK,
      );
    }
    // At the height of the hand a rail runs along the whole room.
    const rail = 1.62;
    room.add(
      rod(v3(-2.95, rail, wallZ(rail) + 0.1), v3(0.7, rail, wallZ(rail) + 0.1), 0.026, 10),
      OCHER,
    );
  }
  const from = on(x0 + 0.12);
  if (weight === 2) {
    rolls(room, from, 4, 0.24);
    rolls(room, on(-0.95), 3, 0.24);
  } else rolls(room, from, 6, 0.24);
  // The few books that were allowed: one a person.
  books(room, -0.35, on(-0.2).y, z, 0.24, 9);

  addGauge(
    room,
    weight === 2 ? v3(-1.13, 2.62, wallZ(2.62) + 0.07) : v3(-1.13, 2.72, wallZ(2.72) + 0.07),
    0.215,
    0.42,
  );
  if (weight === 1) {
    // Bread, thread, and onions hang from the ribs in nets, as they did in the ship.
    for (const [x, size] of [
      [-2.35, 0.15],
      [0.28, 0.17],
    ] as const)
      netBag(room, v3(x, 3.36, -0.5), 0.34, size);
  }
}

/** A bag of net on a line, with something round in it. */
function netBag(room: Corner, hook: Vector3, line: number, size: number): void {
  const at = hook.clone().add(v3(0, -line - size, 0));
  const color = PALETTE.webbing;
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2;
    for (const turn of [0.7, -0.7])
      room.add(
        rope(
          Array.from({ length: 8 }, (_, k) => {
            const u = k / 7;
            const r = size * Math.sin(Math.PI * Math.min(1, 0.06 + u * 0.94)) ** 0.7;
            const b = a + turn * u;
            return at.clone().add(v3(Math.cos(b) * r, size * (1.15 - 2.2 * u), Math.sin(b) * r));
          }),
          0.004,
          4,
        ),
        color,
      );
  }
  room.add(rod(hook, at.clone().add(v3(0, size, 0)), 0.006, 5), color);
  for (const [dx, dy, dz, r, tone] of [
    [-0.4, -0.45, 0.1, 0.42, PALETTE.clay],
    [0.35, -0.5, -0.1, 0.45, OCHER],
    [0, 0.12, 0.15, 0.46, PALETTE.leaf],
  ] as const)
    fruit(
      room,
      at.clone().add(v3(dx * size, dy * size, dz * size)),
      r * size,
      blend(tone, CREAM, 0.15),
    );
}

/** A bed that weighs nothing, for people who weigh next to nothing: cloth between two ribs. */
function addHammock(room: Corner): void {
  const [a, b] = [v3(-2.85, 3.02, -0.85), v3(-0.75, 3.02, -0.85)];
  const rows = Array.from({ length: 15 }, (_, i) => {
    const u = i / 14;
    const full = Math.sin(u * Math.PI) ** 0.6;
    return Array.from({ length: 9 }, (__, k) => {
      const s = (k / 8) * 2 - 1;
      return a
        .clone()
        .lerp(b, 0.08 + 0.84 * u)
        .add(v3(0, -0.34 * Math.sin(u * Math.PI) + 0.17 * s * s * full, 0.27 * s * full));
    });
  });
  room.add(gridSurface(rows), (_p, _n, index) =>
    shade(TEAL, index % 9 === 0 || index % 9 === 8 ? 1.5 : 1.05),
  );
  for (const [end, row] of [
    [a, rows[0]!],
    [b, rows[14]!],
  ] as const)
    room.add(rod(end, row[4]!, 0.01, 6), PALETTE.rope);
  slab(room, [0.4, 0.13, 0.34], [-2.3, 2.88, -0.85], CREAM);
  // What one needs is tied to a line and comes along when one pulls.
  const line = [v3(-0.7, 3.12, -0.8), v3(0.05, 2.99, -0.75), v3(0.75, 3.12, -0.7)];
  room.add(rope(line, 0.007, 5), PALETTE.rope);
  for (const [x, size] of [
    [-0.32, 0.13],
    [0.12, 0.16],
    [0.5, 0.12],
  ] as const)
    netBag(room, v3(x, 3.0, -0.76), 0.1, size);
}

export const STOOL = [TABLE.x - 0.86, TABLE.z + 0.04] as const;

function addTable(room: Corner, form: LandedForm): void {
  const { x, z } = TABLE;
  const top = FLOOR + 0.74;
  const { weight } = form;
  const leg = [0.014, 0.022, 0.042][weight]!;
  tableTop(room, v3(x, top, z), 1.14, 0.74, 0.18, shade(WOOD, 1.06));
  const foot = (sx: number, sz: number): Vector3 => v3(x + sx * 0.46, FLOOR, z + sz * 0.27);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      room.add(rod(foot(sx, sz), v3(x + sx * 0.42, top - 0.03, z + sz * 0.24), leg, 10), WOOD_DARK);
  // Somebody nailed laths across after the first table had folded up.
  if (weight === 2)
    for (const sz of [-1, 1])
      for (const sx of [-1, 1])
        room.add(
          rod(
            foot(sx, sz).add(v3(0, 0.08, 0.03 * sz)),
            foot(-sx, sz).add(v3(0, 0.66, 0.03 * sz)),
            0.02,
            8,
          ),
          WOOD,
        );
  addSewing(room);
  mug(room, v3(x + 0.47, top, z + 0.2), CREAM);
  if (weight === 2)
    // A stool on thin legs broke. A case of the ship cannot break.
    room.add(
      softBox([0.42, 0.45, 0.4], [STOOL[0], FLOOR + 0.225, STOOL[1]], 0.045, [0, 0.4, 0], 3),
      PALETTE.shell,
    );
  else stool(room, v3(STOOL[0], FLOOR, STOOL[1]), WOOD, WOOD_DARK, 0.4);
  const rug = (share: number, y: number): Vector3[] =>
    roundedRectangle(2.3 * share, 1.1 * share, 0.08 * share, 4).map((p) =>
      v3(-1.05 + p.x, FLOOR + y, 0.36 - p.y),
    );
  room.add(
    gridSurface([rug(1, 0.002), rug(0.995, 0.016), rug(0.88, 0.018)], { closed: true }),
    CREAM,
  );
  room.add(
    gridSurface([rug(0.88, 0.018), rug(0.004, 0.018)], { closed: true }),
    blend(TEAL, CREAM, 0.35),
  );
}

/** A shade of parachute cloth. It shines, so its cloth is drawn apart. */
export function lampShade(form: LandedForm): Vector3[][] {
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
      return form.up(MAIN_LAMP).add(v3(Math.cos(angle) * r!, y!, Math.sin(angle) * r!));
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

/** Beans climb on strings to the light. What grows at the window need not be carried up. */
function addGreen(room: Corner): void {
  const [x0, x1, z] = [-2.72, -2.3, 1.02];
  const sill = WINDOW.y - WINDOW.height / 2;
  room.add(
    softBox([x1 - x0 + 0.16, 0.2, 0.24], [(x0 + x1) / 2, FLOOR + 0.24, z], 0.05, [0, 0, 0], 3),
    PALETTE.shellInside,
  );
  room.add(
    softBox([x1 - x0 + 0.06, 0.03, 0.15], [(x0 + x1) / 2, FLOOR + 0.335, z], 0.008),
    shade(PALETTE.woodDark, 0.5),
  );
  for (const x of [x0 + 0.08, x1 - 0.08])
    room.add(softBox([0.05, 0.15, 0.2], [x, FLOOR + 0.075, z], 0.012), WOOD_DARK);
  const tall = [1.62, 1.1, 1.4];
  tall.forEach((height, i) => {
    const x = lerp(x0 + 0.04, x1 - 0.02, i / 2);
    const foot = v3(x, FLOOR + 0.34, z);
    const head = v3(x + 0.03, 2.98, 1.1);
    room.add(rod(foot, head, 0.0035, 4), PALETTE.rope);
    climber(room, foot, foot.clone().lerp(head, height / (head.y - foot.y)), i * 1.7);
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
  // It hangs behind the porthole, for whoever comes home late, over a cup that waits there.
  const { bunkLamp: at } = form;
  const sill = v3(form.porthole.x, 1.83, 1.42);
  snug.add(softBox([0.62, 0.03, 0.3], sill.toArray(), 0.01), WOOD);
  mug(snug, sill.clone().add(v3(0.12, 0.015, 0)), OCHER);
  jar(snug, sill.clone().add(v3(-0.1, 0.015, -0.02)), 0.13, PALETTE.leaf, WOOD_DARK);
  snug.add(rod(at, at.clone().setY(3.6), 0.006, 5), PALETTE.fitting);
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
  const [x, z0, wide, tall] = [RIGHT, LOCK.neckZ, 0.86, 1.86];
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

export function addLandedRoom(deck: PartBin, form: LandedForm): void {
  const parts = new MovedBin(deck, shiftBy(0, form.build.lift, 0));
  const room = new Corner(parts, 'room');
  addLining(parts, form, 'room');
  addLining(parts, form, 'snug');
  addSofa(room, form);
  addFarWall(room, form);
  addTable(room, form);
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
