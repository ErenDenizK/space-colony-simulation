import { Color, Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import {
  gridSurface,
  type PartBin,
  place,
  rod,
  rope,
  softBox,
  turned,
  webbing,
} from '../../kit/shapes';
import { addShell, type Room, type RoomReport } from './room';
import { addProps, addPhotograph } from './room-landed';
import { addCushion, addStool, drape, jar, mug, plant, pot } from './things';

/** Cloth of the parachutes: it was bright, so that one finds it, and three years have paled it. */
const FLAME = blend(new Color(0xc9683a), PALETTE.lining, 0.36);
const CRATE = blend(PALETTE.shell, PALETTE.linen, 0.42);
const EARTH = new Color(0x54402f);
const GORES = 16;

/** One young plant: two seed leaves, or a few true ones where the tray was sown first. */
function sprout(parts: PartBin, at: Vector3, high: number, turn: number): void {
  const leaves = high > 0.1 ? 4 : 2;
  parts.add(
    'room',
    rod(at, at.clone().add(new Vector3(0, high * 0.8, 0)), 0.0035, 3),
    PALETTE.leaf,
  );
  for (let i = 0; i < leaves; i += 1) {
    const angle = turn + (i / leaves) * Math.PI * 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const root = high * (0.55 + 0.25 * (i % 2) + (leaves === 2 ? 0.2 : 0));
    const long = 0.03 + high * 0.24;
    const rows = [0, 0.55, 1].map((v) =>
      [-1, 1].map((side) => {
        const wide = side * (0.004 + 0.3 * long * Math.sin(v * Math.PI * 0.85));
        return new Vector3(
          at.x + c * long * v - s * wide,
          at.y + root + high * 0.24 * Math.sin(v * 2),
          at.z + s * long * v + c * wide,
        );
      }),
    );
    parts.add(
      'room',
      gridSurface(rows),
      blend(PALETTE.leaf, new Color(0x8fb04c), (i * 0.37 + turn) % 1),
    );
  }
}

/** A long table of crate boards. On it stands what the settlement will eat, under a long lamp. */
function addNursery(parts: PartBin, room: Room, z: number): void {
  const { at, form, ceiling } = room;
  const isHeavy = form.weight === 2;
  const [left, right] = [-1.45, 1.3];
  const middle = (left + right) / 2;
  const long = right - left;
  const thick = isHeavy ? 0.08 : 0.04;
  parts.add(
    'room',
    softBox([long, thick, 0.72], at(middle, 0.74 - thick / 2, z).toArray(), 0.014, [0, 0, 0], 2),
    PALETTE.wood,
  );
  for (const x of isHeavy ? [left + 0.32, middle, right - 0.32] : [left + 0.36, right - 0.36])
    parts.add(
      'room',
      softBox(
        [0.5, 0.74 - thick, 0.56],
        at(x, (0.74 - thick) / 2, z).toArray(),
        0.045,
        [0, 0, 0],
        3,
      ),
      CRATE,
    );
  const trays = 5;
  for (let t = 0; t < trays; t += 1) {
    const x = left + 0.32 + (t * (long - 0.64)) / (trays - 1);
    const wide = 0.46;
    parts.add(
      'room',
      softBox([wide, 0.085, 0.5], at(x, 0.785, z).toArray(), 0.016, [0, 0, 0], 2),
      t === 3 ? FLAME : CRATE,
    );
    parts.add('room', softBox([wide - 0.05, 0.02, 0.45], at(x, 0.826, z).toArray(), 0.005), EARTH);
    // One tray did not come up. Nobody has thrown it out.
    const high = [0.13, 0.17, 0.055, 0, 0.1][t]! * [1.35, 1, 0.75][form.weight]!;
    for (let i = 0; i < (high > 0 ? 15 : 3); i += 1) {
      const [c, r] = [i % 5, Math.floor(i / 5)];
      const jitter = Math.sin(i * 7.7 + t * 3.1);
      sprout(
        parts,
        at(x + (c - 2) * 0.083 + jitter * 0.012, 0.835, z + (r - 1) * 0.145 + jitter * 0.02),
        Math.max(0.03, high * (0.85 + 0.25 * Math.sin(i * 3.3))),
        i * 1.3 + t,
      );
    }
  }
  // The lamp from the hold: a long tube under a folded sheet, hung low over the leaves.
  const y = isHeavy ? 1.34 : 1.42;
  const shape = [
    [-0.17, -0.05],
    [-0.06, 0.05],
    [0.06, 0.05],
    [0.17, -0.05],
  ] as const;
  parts.add(
    'room',
    gridSurface(
      shape.map(([dz, dy]) => [at(left + 0.25, y + dy, z + dz), at(right - 0.25, y + dy, z + dz)]),
    ),
    PALETTE.linen,
  );
  parts.add(
    'lantern',
    rod(at(left + 0.32, y, z), at(right - 0.32, y, z), 0.026, 10),
    PALETTE.linen,
  );
  for (const x of [left + 0.45, right - 0.45])
    parts.add('room', rod(at(x, y + 0.05, z), at(x, ceiling * 0.96, z), 0.005, 4), PALETTE.ink);
}

/** Crates pushed together, and over them all the cloth that was left. */
function addSofa(parts: PartBin, room: Room, x: number, z: number, turn: number): void {
  const origin = room.at(x, 0, z);
  const add = (
    size: [number, number, number],
    center: [number, number, number],
    color: Color,
    round: number,
    tilt = 0,
  ): unknown =>
    parts.add(
      'room',
      place(softBox(size, center, round, [tilt, 0, 0], 3), origin, [0, turn, 0]),
      color,
    );
  for (const dx of [-0.4, 0.4]) add([0.76, 0.3, 0.66], [dx, 0.16, 0], CRATE, 0.045);
  add([1.62, 0.15, 0.7], [0, 0.375, 0.02], FLAME, 0.07);
  add([1.6, 0.46, 0.17], [0, 0.62, -0.32], FLAME, 0.08, -0.16);
  add([0.5, 0.36, 0.15], [-0.46, 0.62, -0.17], PALETTE.linen, 0.07, -0.25);
}

/**
 * The room of the long house. In the first years everything turns around the question of what will
 * grow, so the best place under the best lamp belongs to the seedlings, and people sit around them.
 */
export function addSeedRoom(parts: PartBin, room: Room): RoomReport {
  const { at, form, ceiling, depth } = room;
  const { weight } = form;
  const pitch = (Math.PI * 2) / GORES;
  addShell(parts, room, {
    wall: PALETTE.linen,
    floor: blend(PALETTE.canvasSoil, PALETTE.wood, 0.35),
    columns: GORES * 6,
    rows: 16,
    paint: (angle) => (Math.floor(angle / pitch + 1e-6) % 2 === 0 ? FLAME : PALETTE.linen),
    relief: (angle, y) => {
      const u = Math.abs(Math.sin((angle / pitch) * Math.PI));
      const held = Math.min(1, (ceiling - y) / 0.5);
      return { inward: 0.06 * (1 - u ** 0.6) * held, shade: 0.92 + 0.08 * u ** 0.4 };
    },
  });
  for (let i = 0; i < GORES; i += 1) {
    const angle = i * pitch;
    const path = Array.from({ length: 11 }, (_, k) => {
      const y = Math.max(0.01, (k / 10) * ceiling * 0.97);
      return room.onWall(angle, y)(0, 0, 0.07 * Math.min(1, (ceiling - y) / 0.5));
    });
    if (path[0]!.z > at(0, 0, -0.1).z) continue;
    const normal = room
      .onWall(angle, 1)(0, 0, 1)
      .sub(room.onWall(angle, 1)(0, 0, 0));
    const normals = path.map(() => normal);
    parts.add('room', webbing(path, normals, 0.03, 0.006), PALETTE.webbing);
  }
  // People stand behind it, with their backs free of the wall.
  const table = -Math.min(2.75, depth - 1.32);
  addNursery(parts, room, table);
  if (weight === 2) addProps(parts, room, -1.95);
  // The harvest of the last season, dried and counted, on a board over the table.
  const shelf = weight === 2 ? 1.62 : 1.78;
  parts.add(
    'room',
    softBox([1.5, 0.04, 0.24], at(0.45, shelf, -depth + 0.36).toArray(), 0.01),
    PALETTE.wood,
  );
  for (let i = 0; i < 8; i += 1) {
    const color = [EARTH, PALETTE.accent, PALETTE.leafDark, PALETTE.clay, PALETTE.lining][
      (i * 3) % 5
    ]!;
    jar(
      parts,
      at(-0.18 + i * 0.18, 0, 0).x,
      at(0, shelf + 0.02, 0).y,
      at(0, 0, -depth + 0.36).z,
      0.15 + 0.04 * (i % 3),
      color,
    );
  }
  if (weight !== 2) addPhotograph(parts, room, -0.95, 1.86);
  addSofa(parts, room, 1.12, -1.42, -0.62);
  addStool(parts, at(-0.72, 0, -1.5), 0.4);
  // A can with a long spout, left where the last row was watered.
  const can = at(-0.3, 0, table + 0.6);
  parts.add(
    'room',
    turned(
      [
        [0.1, 0],
        [0.11, 0.02],
        [0.105, 0.24],
        [0.06, 0.27],
      ],
      can.toArray(),
      18,
    ),
    PALETTE.accent,
  );
  parts.add(
    'room',
    rod(
      can.clone().add(new Vector3(-0.09, 0.05, 0)),
      can.clone().add(new Vector3(-0.36, 0.33, 0.05)),
      0.014,
      7,
    ),
    PALETTE.accent,
  );
  parts.add(
    'room',
    rope(
      Array.from({ length: 11 }, (_, i) => {
        const angle = -0.9 + (i / 10) * 2.9;
        return can
          .clone()
          .add(new Vector3(0.08 + Math.cos(angle) * 0.09, 0.17 + Math.sin(angle) * 0.11, 0));
      }),
      0.01,
      6,
    ),
    PALETTE.accent,
  );
  // The first tomato stands at the glass, tied to a stick. Everybody passes it on the way out.
  const bed = at(-0.92, 0, -0.42);
  pot(parts, bed, 0.17, 0.3, CRATE);
  const tall = [1.15, 0.85, 0.62][weight]!;
  parts.add(
    'room',
    rod(
      bed.clone().add(new Vector3(0, 0.2, 0)),
      bed.clone().add(new Vector3(0.02, 0.36 + tall, 0)),
      0.009,
      6,
    ),
    PALETTE.woodDark,
  );
  for (let i = 0; i < 3; i += 1)
    plant(parts, bed.clone().add(new Vector3(0, 0.26 + (tall * i) / 3.2, 0)), {
      leaves: 6,
      height: 0.2,
      reach: 0.25 - 0.05 * i,
      width: 0.036,
      droop: 0.12 + 0.05 * weight,
      seed: 1.7 + i * 2.1,
    });
  for (const [x, y, z] of [
    [0.09, 0.42, 0.1],
    [-0.1, 0.55, 0.08],
    [0.05, 0.72, 0.09],
  ] as const) {
    const at0 = bed.clone().add(new Vector3(x, 0.14 + y * tall, z));
    parts.add(
      'room',
      turned(
        [
          [0.004, -0.032],
          [0.028, -0.018],
          [0.034, 0.002],
          [0.022, 0.024],
          [0.004, 0.028],
        ],
        at0.toArray(),
        12,
      ),
      PALETTE.wool,
    );
  }
  addCushion(parts, [0.7, 0.16, 0.6], at(0.42, 0.09, -0.66).toArray(), FLAME, [0, -0.3, 0], true);
  mug(parts, at(1.12, 0, 0).x, at(0, 0.74, 0).y, at(0, 0, table + 0.3).z, PALETTE.linen);
  const door = [at(-1.75, 2.0, -depth + 0.95), at(-1.3, 2.0, -depth + 0.55)] as [Vector3, Vector3];
  if (weight !== 2) {
    parts.add('room', drape(door, new Vector3(0.5, 0, 0.85), 1.9, 5, 0.035), PALETTE.ink);
    parts.add('room', rod(door[0], door[1], 0.014, 6), PALETTE.woodDark);
  }
  return {
    lamps: [
      at(-0.05, weight === 2 ? 1.25 : 1.32, table + 0.35),
      at(-1.4, 1.5, -1.6),
      at(0.8, 1.5, -1.6),
    ],
    stands: [
      { at: at(-0.42, 0, -0.68).toArray(), heading: -0.5, seated: false, task: 'plant' },
      { at: at(0.12, 0, table - 0.62).toArray(), heading: 0, seated: false, task: 'table' },
      { at: at(0.92, 0, -1.26).toArray(), heading: -0.62, seated: true },
      { at: at(-0.72, 0, -1.5).toArray(), heading: 0.4, seated: true },
      { at: at(0.42, 0, -0.66).toArray(), heading: -0.2, seated: false, low: true },
      { at: at(0.05, 0, -0.62).toArray(), heading: 0.1, seated: false, low: true },
      { at: at(-0.75, 0, table - 0.62).toArray(), heading: 0.1, seated: false },
      { at: at(0.1, 0, -1.75).toArray(), heading: 0, seated: false },
    ],
  };
}
