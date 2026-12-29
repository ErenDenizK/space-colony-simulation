import { type Color, CylinderGeometry, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import { type PartBin, place } from '../../objects/src/kit/shapes';
import { Nook, type Triple } from '../hall-parts/nook';
import { DOOR, FLOOR_METERS, heightAt, MOUTH, placeOf, pointAt } from './form';
import { addWheel } from './wheel';

const MACHINE = blend(PALETTE.shell, PALETTE.leaf, 0.18);
const MACHINE_DARK = shade(PALETTE.shellDark, 0.9);
const BOARD = blend(PALETTE.wood, PALETTE.canvasSoil, 0.35);
const CONCRETE = blend(PALETTE.ballast, PALETTE.shell, 0.45);

/** Bells over the floor: two rows that leave room for the crane. */
export const LAMPS: readonly Vector3[] = [
  new Vector3(-4.6, 4.1, 0.9),
  new Vector3(0.4, 4.35, 1.5),
  new Vector3(3.0, 3.75, 0.2),
  new Vector3(-3.4, 3.7, -2.4),
  new Vector3(0.9, 3.5, -2.5),
];
export const ROOM_LAMP = new Vector3(-0.4, 3.9, 0.8);
/** The lamp on a stand beside the rover. */
export const STAND_LAMP = new Vector3(-0.35, 1.75, 2.0);

function addFloor(room: Nook, parts: PartBin): void {
  // Plates laid side by side, so that a rover does not sink in.
  const count = 6;
  const front = MOUTH.z + 0.1;
  const long = 1.42;
  for (let i = 0; i < count; i += 1) {
    const z = front - (i + 0.5) * long;
    const far = z - long / 2;
    const half = Math.abs(pointAt(Math.min(0.98, placeOf(far)), 0).x - MOUTH.x) - 0.12;
    const tone = 0.94 + 0.09 * Math.sin(i * 2.1);
    room.box(
      [half * 2, 0.1, long - 0.025],
      [MOUTH.x, FLOOR_METERS - 0.05, z],
      shade(CONCRETE, tone),
      0.004,
    );
  }
  for (const side of [-1, 1])
    room.box(
      [0.09, 0.006, 5.4],
      [-2.45 + side * 1.75, FLOOR_METERS + 0.003, 0.95],
      blend(PALETTE.accent, CONCRETE, 0.35),
      0,
    );
  // The edge that wheels roll over.
  const sill = new Nook(parts, 'hard');
  sill.box(
    [10.6, 0.05, 0.75],
    [MOUTH.x, 0.05, MOUTH.z + 0.5],
    PALETTE.fitting,
    0.012,
    [0.12, 0, 0],
  );
  sill.box([10.6, 0.02, 0.1], [MOUTH.x, 0.115, MOUTH.z + 0.16], PALETTE.steel, 0.004);
}

/** A rover on the lift: its hood is open, and one wheel is off. x points ahead of it. */
function addRover(room: Nook, at: Triple, turn: number): void {
  const lift = room.nook(at, turn);
  const up = 0.78;
  // Two posts with arms.
  for (const side of [-1, 1]) {
    lift.box([0.32, 2.7, 0.24], [-0.1, 1.35, side * 1.72], PALETTE.accent, 0.03);
    lift.box([0.75, 0.07, 0.6], [-0.1, 0.035, side * 1.72], MACHINE_DARK, 0.012);
    lift.box([0.26, 0.4, 0.3], [-0.1, up + 0.2, side * 1.6], PALETTE.shellDark, 0.02);
    for (const x of [-0.95, 0.85])
      lift.bar(
        [-0.1, up + 0.13, side * 1.5],
        [x, up + 0.13, side * 0.62],
        0.055,
        PALETTE.shellDark,
        7,
      );
  }
  const rover = lift.nook([0, up, 0]);
  rover.box([4.5, 0.16, 0.5], [0, 0.72, 0], PALETTE.fitting, 0.03);
  for (const side of [-1, 1])
    rover.box([4.3, 0.12, 0.1], [-0.05, 0.76, side * 0.72], PALETTE.fitting, 0.02);
  // The cab: a crate with a deep window at its front and an ochre door.
  rover.box([1.85, 1.75, 2.0], [0.95, 1.8, 0], PALETTE.shell, 0.26);
  rover.box([0.1, 1.72, 1.98], [0.2, 1.8, 0], PALETTE.shellDark, 0.05);
  rover.box([0.16, 1.16, 1.6], [1.86, 1.98, 0], PALETTE.shellDark, 0.07);
  rover.box([0.05, 0.94, 1.38], [1.94, 1.98, 0], blend(PALETTE.ink, PALETTE.linen, 0.22), 0.02);
  for (const side of [-1, 1]) {
    rover.box([0.84, 1.36, 0.06], [0.8, 1.78, side * 1.0], PALETTE.shellDark, 0.03);
    rover.box([0.7, 1.22, 0.06], [0.8, 1.78, side * 1.03], PALETTE.accent, 0.03);
    rover.add(
      place(
        new CylinderGeometry(0.13, 0.13, 0.05, 18),
        [0.8, 2.08, side * 1.05],
        [Math.PI / 2, 0, 0],
      ),
      PALETTE.ink,
    );
    rover.bar([1.9, 1.16, side * 0.72], [2.0, 1.16, side * 0.72], 0.12, PALETTE.linen, 14);
  }
  rover.box([1.5, 0.12, 1.6], [0.95, 2.72, 0], PALETTE.canvas, 0.05);
  // The bed behind it, with the drive laid open.
  rover.box([2.3, 0.09, 1.95], [-1.2, 0.92, 0], MACHINE_DARK, 0.012);
  for (const side of [-1, 1])
    rover.box([2.3, 0.3, 0.05], [-1.2, 1.06, side * 0.97], PALETTE.shell, 0.012);
  rover.box([0.95, 0.5, 0.85], [-0.75, 1.23, 0.25], PALETTE.shellInside, 0.04);
  for (let i = 0; i < 5; i += 1)
    rover.box([0.05, 0.54, 0.89], [-1.07 + i * 0.16, 1.24, 0.25], PALETTE.shellDark, 0.004);
  rover.add(
    place(new CylinderGeometry(0.24, 0.24, 0.7, 18), [-1.75, 1.24, -0.2], [Math.PI / 2, 0, 0]),
    PALETTE.steel,
  );
  rover.add(
    place(new CylinderGeometry(0.27, 0.27, 0.12, 18), [-1.75, 1.24, 0.05], [Math.PI / 2, 0, 0]),
    PALETTE.clay,
  );
  rover.cord(
    [
      [-1.5, 1.4, -0.4],
      [-1.2, 1.75, -0.5],
      [-0.8, 1.6, -0.4],
      [-0.6, 1.45, 0],
    ],
    0.032,
    PALETTE.wool,
    6,
  );
  rover.cord(
    [
      [-1.9, 1.45, 0.1],
      [-1.5, 1.8, 0.2],
      [-1.0, 1.55, 0.45],
    ],
    0.026,
    PALETTE.ink,
    6,
  );
  // Its cover stands open on two struts.
  rover.box([1.7, 0.06, 1.8], [-1.75, 2.2, 0], PALETTE.shell, 0.025, [0, 0, -0.85]);
  rover.bar([-1.2, 1.05, 0.85], [-1.55, 2.3, 0.85], 0.02, PALETTE.steel, 6);
  rover.bar([-1.2, 1.05, -0.85], [-1.55, 2.3, -0.85], 0.02, PALETTE.steel, 6);
  for (const [x, side] of [
    [1.75, 1],
    [1.75, -1],
    [-1.6, -1],
    [-1.6, 1],
  ] as const) {
    rover.bar([x, 0.62, side * 0.3], [x, 0.52, side * 1.08], 0.07, PALETTE.shellDark, 8);
    rover.bar([x - 0.28, 0.85, side * 0.7], [x, 0.56, side * 0.98], 0.045, PALETTE.steel, 7);
    const hub: Triple = [x, 0.5, side * 1.22];
    // The wheel in front on the open side hangs from the crane.
    if (x > 0 && side > 0) {
      rover.add(
        place(new CylinderGeometry(0.2, 0.2, 0.07, 18), [x, 0.5, 1.12], [Math.PI / 2, 0, 0]),
        PALETTE.steel,
      );
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        rover.bar(
          [x + Math.cos(a) * 0.14, 0.5 + Math.sin(a) * 0.14, 1.14],
          [x + Math.cos(a) * 0.14, 0.5 + Math.sin(a) * 0.14, 1.24],
          0.014,
          PALETTE.steel,
          5,
        );
      }
    } else addWheel(rover.nook(hub, Math.PI / 2), 16);
  }
}

/** Every tool hangs in its own outline, so that a gap shows what is missing. */
function addToolWall(room: Nook, at: Triple, width: number): void {
  const wall = room.nook(at);
  const height = 1.55;
  wall.box([width, height, 0.05], [0, height / 2, 0], BOARD, 0.012);
  wall.box([width + 0.1, 0.06, 0.09], [0, height + 0.02, 0.01], MACHINE_DARK, 0.012);
  const z = 0.05;
  // Wrenches in the order of their size.
  for (let i = 0; i < 8; i += 1) {
    const long = 0.62 - i * 0.055;
    const x = -width / 2 + 0.22 + i * 0.16;
    const y = 1.36 - long / 2;
    wall.box([0.03, long, 0.018], [x, y, z], PALETTE.steel, 0.004);
    for (const end of [-1, 1])
      wall.box(
        [0.075, 0.07, 0.02],
        [x, y + (end * long) / 2, z],
        PALETTE.steel,
        0.004,
        [0, 0, 0.3],
      );
  }
  // Saws, hammers, and round blades.
  for (let i = 0; i < 3; i += 1) {
    const x = -width / 2 + 0.45 + i * 0.52;
    wall.box([0.42, 0.11, 0.012], [x, 0.42, z], shade(PALETTE.steel, 1.1), 0.004, [0, 0, -0.05]);
    wall.box([0.12, 0.13, 0.03], [x - 0.25, 0.43, z], PALETTE.accent, 0.02);
  }
  for (let i = 0; i < 4; i += 1) {
    const x = width / 2 - 1.55 + i * 0.17;
    wall.box([0.03, 0.42, 0.03], [x, 0.98, z], PALETTE.wood, 0.004);
    wall.box([0.13, 0.06 + i * 0.01, 0.06], [x, 1.2, z + 0.01], PALETTE.shellDark, 0.012);
  }
  for (let i = 0; i < 3; i += 1) {
    const r = 0.2 - i * 0.045;
    wall.add(
      place(
        new CylinderGeometry(r, r, 0.014, 22),
        [width / 2 - 0.34 - i * 0.03, 1.18 - i * 0.37, z],
        [Math.PI / 2, 0, 0],
      ),
      PALETTE.steel,
    );
    wall.add(
      place(
        new CylinderGeometry(0.03, 0.03, 0.03, 8),
        [width / 2 - 0.34 - i * 0.03, 1.18 - i * 0.37, z],
        [Math.PI / 2, 0, 0],
      ),
      PALETTE.wool,
    );
  }
}

function addBench(room: Nook, at: Triple, width: number, random: () => number): void {
  const bench = room.nook(at);
  bench.box([width, 0.07, 0.75], [0, 0.93, 0], BOARD, 0.02);
  for (const x of [-width / 2 + 0.36, width / 2 - 0.36]) {
    bench.box([0.6, 0.86, 0.66], [x, 0.45, 0], MACHINE, 0.02);
    for (let i = 0; i < 4; i += 1) {
      bench.box([0.52, 0.17, 0.02], [x, 0.15 + i * 0.2, 0.335], shade(MACHINE, 1.25), 0.004);
      bench.box([0.2, 0.02, 0.03], [x, 0.19 + i * 0.2, 0.35], PALETTE.accent);
    }
  }
  // A vise, a motor taken apart, and boxes of screws.
  const vise = bench.nook([-width / 2 + 0.85, 0.965, 0.22]);
  vise.box([0.18, 0.12, 0.3], [0, 0.07, 0], PALETTE.ink, 0.02);
  vise.box([0.24, 0.14, 0.05], [0, 0.17, 0.1], PALETTE.ink, 0.012);
  vise.box([0.24, 0.14, 0.05], [0, 0.17, 0.2], PALETTE.ink, 0.012);
  vise.bar([0, 0.1, 0.2], [0, 0.1, 0.36], 0.018, PALETTE.steel, 7);
  vise.bar([-0.11, 0.1, 0.36], [0.11, 0.1, 0.36], 0.012, PALETTE.steel, 6);
  bench.add(
    place(new CylinderGeometry(0.15, 0.15, 0.3, 18), [0.15, 1.12, 0.05], [0, 0, Math.PI / 2]),
    PALETTE.shellInside,
  );
  bench.add(
    place(new CylinderGeometry(0.09, 0.09, 0.12, 16), [0.42, 1.06, 0.12], [0, 0, 0]),
    PALETTE.clay,
  );
  for (let i = 0; i < 6; i += 1) {
    const paint = [PALETTE.wool, PALETTE.ink, PALETTE.leaf, PALETTE.accent][
      Math.floor(random() * 4)
    ]!;
    bench.box([0.15, 0.11, 0.24], [width / 2 - 0.2 - i * 0.17, 1.02, -0.2], paint, 0.012);
  }
}

/** A lathe. Its long bed and its round chuck tell what it does. */
function addLathe(room: Nook, at: Triple, turn: number): void {
  const lathe = room.nook(at, turn);
  lathe.box([0.62, 0.72, 0.62], [-0.85, 0.36, 0], MACHINE, 0.03);
  lathe.box([0.5, 0.72, 0.62], [0.9, 0.36, 0], MACHINE, 0.03);
  lathe.box([2.3, 0.12, 0.7], [0, 0.74, 0], MACHINE_DARK, 0.02);
  for (const z of [-0.13, 0.13])
    lathe.box([1.9, 0.12, 0.08], [0.18, 0.88, z], PALETTE.steel, 0.012);
  lathe.box([0.66, 0.56, 0.58], [-0.82, 1.1, 0], MACHINE, 0.06);
  lathe.box([0.34, 0.2, 0.02], [-0.85, 1.2, 0.3], MACHINE_DARK);
  for (const x of [-0.95, -0.75]) lathe.ball([x, 1.2, 0.33], 0.035, PALETTE.accent, 8);
  lathe.bar([-0.5, 1.12, 0], [-0.34, 1.12, 0], 0.17, PALETTE.steel, 20);
  lathe.bar([-0.34, 1.12, 0], [0.52, 1.12, 0], 0.055, shade(PALETTE.steel, 1.25), 14);
  lathe.box([0.3, 0.34, 0.26], [0.68, 1.06, 0], MACHINE, 0.04);
  lathe.box([0.3, 0.16, 0.5], [0.08, 0.98, 0.1], MACHINE_DARK, 0.02);
  for (const x of [0.02, 0.9]) {
    lathe.add(
      place(
        new CylinderGeometry(0.1, 0.1, 0.025, 16),
        [x, x > 0.5 ? 1.08 : 0.92, x > 0.5 ? 0 : 0.4],
        x > 0.5 ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0],
      ),
      PALETTE.accent,
    );
  }
  // Curls of metal below it.
  for (let i = 0; i < 9; i += 1)
    lathe.cord(
      [
        [-0.3 + i * 0.09, 0.03, 0.42 + 0.06 * Math.sin(i * 5)],
        [-0.27 + i * 0.09, 0.08, 0.46],
        [-0.24 + i * 0.09, 0.03, 0.43 + 0.05 * Math.sin(i * 3)],
      ],
      0.008,
      PALETTE.steel,
      4,
    );
}

function addDrill(room: Nook, at: Triple, turn: number): void {
  const drill = room.nook(at, turn);
  drill.box([0.5, 0.09, 0.62], [0, 0.045, 0.05], MACHINE_DARK, 0.02);
  drill.bar([0, 0.05, -0.12], [0, 1.95, -0.12], 0.06, PALETTE.steel, 12);
  drill.box([0.46, 0.06, 0.42], [0, 0.95, 0.1], MACHINE_DARK, 0.012);
  drill.box([0.36, 0.42, 0.72], [0, 1.78, 0.04], MACHINE, 0.07);
  drill.bar([0, 1.6, 0.2], [0, 1.36, 0.2], 0.05, PALETTE.steel, 12);
  drill.bar([0, 1.36, 0.2], [0, 1.16, 0.2], 0.014, PALETTE.steel, 7);
  for (let i = 0; i < 3; i += 1) {
    const a = i * 2.09 + 0.5;
    const end: Triple = [0.3, 1.68 + Math.cos(a) * 0.2, 0.16 + Math.sin(a) * 0.2];
    drill.bar([0.2, 1.68, 0.16], end, 0.012, PALETTE.steel, 5);
    drill.ball(end, 0.03, PALETTE.accent, 8);
  }
}

/** Shelves with everything that might fit something one day. */
export function addShelves(
  nook: Nook,
  size: Triple,
  levels: readonly number[],
  random: () => number,
  load = 0.86,
): void {
  const [w, h, d] = size;
  for (const x of [-w / 2, 0, w / 2])
    for (const z of [-d / 2, d / 2]) nook.box([0.07, h, 0.07], [x, h / 2, z], PALETTE.fitting);
  for (const y of levels) {
    nook.box([w + 0.07, 0.05, d + 0.05], [0, y, 0], shade(PALETTE.fitting, 1.35), 0.004);
    nook.box([w + 0.08, 0.1, 0.03], [0, y, d / 2 + 0.03], PALETTE.accent, 0.004);
  }
  for (const x of [-w / 2, w / 2])
    nook.bar([x, 0.15, -d / 2], [x, h - 0.1, d / 2], 0.016, PALETTE.steel, 5);
  const paints: readonly Color[] = [
    PALETTE.shell,
    PALETTE.shellInside,
    PALETTE.wool,
    PALETTE.ink,
    PALETTE.ballast,
    PALETTE.clay,
    PALETTE.shellDark,
  ];
  for (const [row, y] of levels.entries()) {
    const room = (levels[row + 1] ?? h + 0.35) - y - 0.14;
    let x = -w / 2 + 0.12;
    while (x < w / 2 - 0.3) {
      const kind = random();
      const wide = 0.32 + random() * 0.42;
      if (random() > load) {
        x += wide * 0.7;
        continue;
      }
      const at = Math.min(x + wide / 2, w / 2 - wide / 2 - 0.04);
      const tall = Math.min(room, 0.28 + random() * 0.42);
      const paint = paints[Math.floor(random() * paints.length)]!;
      if (kind < 0.5) {
        nook.box([wide * 0.92, tall, d * 0.8], [at, y + 0.025 + tall / 2, 0], paint, 0.03);
        nook.box(
          [wide * 0.5, 0.07, 0.02],
          [at, y + 0.025 + tall * 0.62, d * 0.4 + 0.008],
          shade(PALETTE.linen, 0.96),
        );
      } else if (kind < 0.72) {
        const r = Math.min(wide / 2, room / 2, 0.24);
        nook.add(
          place(
            new CylinderGeometry(r, r, d * 0.72, 18),
            [at, y + 0.025 + r, 0],
            [Math.PI / 2, 0, 0],
          ),
          paint,
        );
        nook.add(
          place(
            new CylinderGeometry(r * 0.55, r * 0.55, d * 0.76, 14),
            [at, y + 0.025 + r, 0],
            [Math.PI / 2, 0, 0],
          ),
          PALETTE.steel,
        );
      } else if (kind < 0.88) {
        for (let i = 0; i < 4; i += 1)
          nook.bar(
            [at - 0.12 + i * 0.075, y + 0.075 + (i % 2) * 0.07, -d * 0.6],
            [at - 0.12 + i * 0.075, y + 0.075 + (i % 2) * 0.07, d * 0.62],
            0.035,
            i % 2 ? PALETTE.steel : PALETTE.shellDark,
            8,
          );
      } else {
        const r = 0.15;
        nook.lathe(
          [
            [r * 0.9, 0],
            [r, 0.03],
            [r, tall * 0.8],
            [r * 0.6, tall],
          ],
          [at, y + 0.025, 0],
          paint,
          14,
        );
      }
      x += wide + 0.03;
    }
  }
}

/** Machines, a rover on the lift, and a wall of tools under warm lamps. */
export function addShop(parts: PartBin, random: () => number): void {
  const base = new Nook(parts, 'room');
  addFloor(base, parts);
  const room = base.nook([0, FLOOR_METERS, 0]);
  addRover(room, [-2.45, 0, 0.55], -Math.PI / 2 + 0.42);
  addToolWall(room, [0.6, 1.1, -3.95], 3.4);
  addBench(room, [0.6, 0, -3.5], 3.4, random);
  addDrill(room, [2.95, 0, -2.9], -0.45);
  addLathe(room, [3.35, 0, -1.35], -0.95);
  addShelves(room.nook([-3.2, 0, -3.7]), [2.6, 2.2, 0.6], [0.2, 0.9, 1.6], random);
  // The inner face of the lock.
  room.box(
    [0.05, DOOR.top - 0.3, DOOR.depth - 0.2],
    [DOOR.x - DOOR.width / 2 - 0.02, (DOOR.top - 0.1) / 2, DOOR.front - DOOR.depth / 2],
    PALETTE.shellInside,
    0.02,
  );
  // A cart with a motor that is being rebuilt, close to the gate.
  const cart = room.nook([1.0, 0, 1.55], 0.35);
  cart.box([1.15, 0.05, 0.7], [0, 0.62, 0], MACHINE_DARK, 0.012);
  cart.box([1.05, 0.04, 0.62], [0, 0.22, 0], MACHINE_DARK, 0.012);
  for (const x of [-0.5, 0.5])
    for (const z of [-0.28, 0.28]) {
      cart.bar([x, 0.1, z], [x, 0.64, z], 0.022, PALETTE.steel, 6);
      cart.add(
        place(new CylinderGeometry(0.075, 0.075, 0.05, 12), [x, 0.075, z], [Math.PI / 2, 0, 0]),
        PALETTE.rubber,
      );
    }
  cart.bar([-0.26, 0.87, 0], [0.24, 0.87, 0], 0.21, PALETTE.shellInside, 20);
  for (let i = 0; i < 6; i += 1)
    cart.bar([-0.2 + i * 0.075, 0.87, 0], [-0.175 + i * 0.075, 0.87, 0], 0.235, PALETTE.shell, 20);
  cart.bar([0.24, 0.87, 0], [0.42, 0.87, 0], 0.045, PALETTE.steel, 10);
  cart.box([0.3, 0.16, 0.24], [0.28, 0.32, 0.1], PALETTE.wool, 0.02);
  cart.box([0.24, 0.12, 0.3], [-0.25, 0.3, 0], PALETTE.ink, 0.02);
  // A stool, a drum for rags, and a stand with a lamp that is pointed at the open axle.
  room.nook([0.9, 0, -2.45]).lathe(
    [
      [0.2, 0],
      [0.05, 0.04],
      [0.035, 0.6],
      [0.19, 0.62],
      [0.2, 0.68],
      [0.1, 0.7],
    ],
    [0, 0, 0],
    PALETTE.woodDark,
    14,
  );
  room.nook([4.1, 0, 0.3]).lathe(
    [
      [0.29, 0],
      [0.3, 0.03],
      [0.285, 0.3],
      [0.3, 0.32],
      [0.285, 0.6],
      [0.3, 0.84],
      [0.27, 0.86],
    ],
    [0, 0, 0],
    PALETTE.clay,
    18,
  );
  const { x, y, z } = STAND_LAMP;
  const stand = room.nook([x, 0, z]);
  for (let i = 0; i < 3; i += 1)
    stand.bar(
      [0, 0.5, 0],
      [Math.cos(i * 2.1 + 0.6) * 0.42, 0, Math.sin(i * 2.1 + 0.6) * 0.42],
      0.018,
      PALETTE.shellDark,
      6,
    );
  stand.bar([0, 0.4, 0], [0, y - 0.1, 0], 0.022, PALETTE.steel, 7);
  stand.box([0.36, 0.3, 0.1], [0, y - FLOOR_METERS + 0.1, 0], PALETTE.accent, 0.03, [0, 0.8, 0]);
  parts.add(
    'shine',
    place(
      new CylinderGeometry(0.11, 0.11, 0.03, 20),
      [x - 0.05, y + 0.1, z + 0.055],
      [Math.PI / 2, 0, 0.8],
    ),
    PALETTE.linen,
  );

  for (const lamp of LAMPS) {
    const bell = base.nook(lamp.toArray());
    bell.lathe(
      [
        [0.42, -0.02],
        [0.4, 0.06],
        [0.24, 0.2],
        [0.1, 0.27],
        [0.07, 0.4],
      ],
      [0, 0, 0],
      PALETTE.shellDark,
      22,
    );
    bell.bar(
      [0, 0.36, 0],
      [0, heightAt(lamp.x, lamp.z) - lamp.y - 0.3, 0],
      0.012,
      PALETTE.rubber,
      5,
    );
    parts.add(
      'shine',
      // Lower than the rim of the shade, whose underside is closed.
      place(new CylinderGeometry(0.34, 0.34, 0.05, 24), [lamp.x, lamp.y - 0.035, lamp.z]),
      PALETTE.linen,
    );
  }
}
