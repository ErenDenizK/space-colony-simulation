import { type Color, CylinderGeometry, Shape, ShapeGeometry, Vector2, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import {
  gridSurface,
  lerp,
  type PartBin,
  place,
  roundedRectangle,
} from '../../objects/src/kit/shapes';
import { Nook, type Triple } from '../hall-parts/nook';
import { TrimmingBin, type Solid } from '../hall-parts/trim';
import { EAVE, FLOOR_METERS, heightAt, SHOW, taut, TENT } from './form';
import { LINING } from './tent';

const BIRCH = blend(PALETTE.wood, PALETTE.linen, 0.28);
const BOARD = blend(PALETTE.shellDark, PALETTE.ink, 0.35);
const CHALK = blend(PALETTE.linen, PALETTE.shellInside, 0.2);
/** The colors that children have here: what the workshop has paint for. */
const COLORS = [
  PALETTE.wool,
  PALETTE.ink,
  PALETTE.accent,
  PALETTE.leaf,
  PALETTE.clay,
  PALETTE.shell,
];

/** Where the lamps hang, over the table and over the shelves. */
export const LAMPS = [new Vector3(1.35, 3.12, 2.1), new Vector3(4.35, 3.12, 2.1)] as const;
export const ROOM_LAMP = new Vector3(2.85, 2.95, 3.7);
const TABLE = { x: 2.55, z: 2.75, radius: 0.92, top: FLOOR_METERS + 0.5 } as const;
const WALL_Z = -1.35;

/** The inner skin, the floor, and the boards that people walk on. */
function addShell(parts: PartBin, count: number): void {
  const inShow: Solid = ({ x, y, z }) =>
    Math.max(
      Math.abs(x - SHOW.x) - SHOW.width / 2 + 0.06,
      y - SHOW.top + 0.06,
      SHOW.back - 0.02 - z,
    );
  const inner = new TrimmingBin(parts, [inShow]);
  const levels = [0.04, 0.12, 0.22, 0.31, EAVE, 0.44, 0.56, 0.68, 0.8, 0.9];
  const columns = count * 4;
  const rows = levels.map((s) =>
    Array.from({ length: columns + 1 }, (_, c) => {
      const { point, normal } = taut(c / columns, s);
      const bay = Math.sin((((c / columns) * count) % 1) * Math.PI) ** 0.6;
      return point.clone().addScaledVector(normal, -0.42 - 0.07 * bay);
    }),
  );
  inner.add('room', gridSurface(rows), (_p, _n, index) =>
    shade(LINING, index % 4 === 0 ? 0.72 : 1),
  );
  const floor = Array.from({ length: 73 }, (_, i) => {
    const { point, normal } = taut(i / 72, 0.05);
    return point.addScaledVector(normal, -0.36);
  });
  const outline = new Shape(floor.map((p) => new Vector2(p.x, -p.z)));
  inner.add(
    'room',
    place(new ShapeGeometry(outline), [0, FLOOR_METERS - 0.02, 0], [-Math.PI / 2, 0, 0]),
    blend(PALETTE.wood, PALETTE.canvasSoil, 0.45),
  );
  const show = new Nook(parts, 'room');
  show.box(
    [SHOW.width - 0.27, 0.05, SHOW.front - SHOW.back - 0.4],
    [SHOW.x, FLOOR_METERS - 0.024, (SHOW.front + SHOW.back) / 2 - 0.2],
    blend(PALETTE.wood, PALETTE.canvasSoil, 0.45),
  );
}

/** A crate on its side is a shelf. */
function addShelf(
  room: Nook,
  at: Triple,
  size: Triple,
  random: () => number,
  isFull: boolean,
): void {
  const shelf = room.nook(at);
  const [w, h, d] = size;
  const wall = 0.028;
  const paint = shade(BIRCH, 0.94 + 0.12 * random());
  shelf.box([w, wall, d], [0, wall / 2, 0], paint);
  shelf.box([w, wall, d], [0, h - wall / 2, 0], paint);
  for (const side of [-1, 1]) shelf.box([wall, h, d], [side * (w / 2 - wall / 2), h / 2, 0], paint);
  shelf.box([w, h, 0.02], [0, h / 2, -d / 2 + 0.01], shade(BIRCH, 0.62));
  if (!isFull) return;
  let x = -w / 2 + wall + 0.02;
  const end = w / 2 - wall - 0.05;
  while (x < end) {
    if (random() < 0.09) {
      x += 0.1 + random() * 0.12;
      continue;
    }
    const thick = 0.03 + random() * 0.035;
    const tall = (0.5 + random() * 0.32) * h;
    const deep = d * (0.62 + random() * 0.2);
    const color = COLORS[Math.floor(random() * COLORS.length)]!;
    const paper = blend(color, PALETTE.linen, random() < 0.4 ? 0.62 : 0.08 + random() * 0.25);
    const lean = random() < 0.08 ? 0.16 : 0;
    shelf.box([thick, tall, deep], [x + thick / 2, wall + tall / 2, 0.02], paper, 0.004, [
      0,
      0,
      lean,
    ]);
    x += thick + 0.004 + lean * 0.4;
  }
}

/** What was drawn on the board this morning: the ways of the planets, and one ship between them. */
function addBoard(room: Nook, at: Triple): void {
  const board = room.nook(at);
  const [w, h] = [2.5, 1.42];
  board.box([w + 0.14, h + 0.14, 0.05], [0, 0, 0], PALETTE.woodDark, 0.012);
  board.box([w, h, 0.05], [0, 0, 0.012], BOARD);
  board.box([w * 0.8, 0.035, 0.09], [0, -h / 2 - 0.06, 0.06], PALETTE.woodDark);
  const z = 0.04;
  const line = (
    points: readonly (readonly [number, number])[],
    color: Color,
    width = 0.016,
  ): void => {
    for (let i = 0; i + 1 < points.length; i += 1) {
      const [a, b] = [points[i]!, points[i + 1]!];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      board.box(
        [length + 0.006, width, 0.004],
        [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z],
        color,
        0,
        [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])],
      );
    }
  };
  const arc = (r: number, from: number, to: number, steps: number): [number, number][] =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const a = lerp(from, to, i / steps);
      return [-0.42 + Math.cos(a) * r, -0.04 + Math.sin(a) * r * 0.86];
    });
  const disc = (x: number, y: number, r: number, color: Color): void => {
    board.add(
      place(new CylinderGeometry(r, r, 0.006, 14), [x, y, z + 0.002], [Math.PI / 2, 0, 0]),
      color,
    );
  };
  disc(-0.42, -0.04, 0.1, blend(PALETTE.accent, PALETTE.linen, 0.3));
  line(arc(0.28, 0, Math.PI * 2, 22), CHALK);
  line(arc(0.46, 0, Math.PI * 2, 26), CHALK);
  line(arc(0.66, 0, Math.PI * 2, 30), CHALK);
  const [ax, ay] = arc(0.46, 2.4, 2.4, 1)[0]!;
  const [bx, by] = arc(0.66, 0.35, 0.35, 1)[0]!;
  disc(ax, ay, 0.05, blend(PALETTE.ink, PALETTE.linen, 0.45));
  disc(bx, by, 0.058, blend(PALETTE.clay, PALETTE.linen, 0.2));
  // The way from one to the other.
  line(
    Array.from({ length: 11 }, (_, i): [number, number] => {
      const u = i / 10;
      const a = lerp(2.4, 0.35 + Math.PI * 2, u);
      const r = lerp(0.46, 0.66, u);
      return [-0.42 + Math.cos(a) * r, -0.04 + Math.sin(a) * r * 0.86];
    }).filter((_, i) => i > 0),
    blend(PALETTE.accent, PALETTE.linen, 0.35),
    0.02,
  );
  // Rows of numbers, too far away to read.
  for (let row = 0; row < 4; row += 1)
    for (let i = 0; i < 5 - (row % 2); i += 1)
      board.box(
        [0.045 + 0.03 * ((i * 7 + row) % 3), 0.05, 0.004],
        [0.48 + i * 0.135, 0.42 - row * 0.2, z],
        CHALK,
        0,
      );
  line(
    [
      [0.46, -0.42],
      [1.08, -0.42],
    ],
    CHALK,
  );
}

/** A stool made of a drum, with a cushion on top. */
function addStool(room: Nook, x: number, z: number, color: Color): void {
  const stool = room.nook([x, FLOOR_METERS, z]);
  stool.lathe(
    [
      [0.17, 0],
      [0.18, 0.02],
      [0.155, 0.27],
      [0.165, 0.28],
    ],
    [0, 0, 0],
    BIRCH,
    12,
  );
  stool.lathe(
    [
      [0.18, 0.28],
      [0.2, 0.31],
      [0.19, 0.345],
      [0.12, 0.36],
    ],
    [0, 0, 0],
    color,
    14,
  );
}

function addTable(room: Nook, random: () => number): void {
  const table = room.nook([TABLE.x, FLOOR_METERS, TABLE.z]);
  const top = TABLE.top - FLOOR_METERS;
  table.lathe(
    [
      [TABLE.radius - 0.02, top - 0.045],
      [TABLE.radius, top - 0.03],
      [TABLE.radius, top - 0.01],
      [TABLE.radius - 0.015, top],
    ],
    [0, 0, 0],
    BIRCH,
    40,
  );
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    table.bar(
      [Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62],
      [Math.cos(a) * 0.5, top - 0.04, Math.sin(a) * 0.5],
      0.026,
      PALETTE.woodDark,
      7,
    );
  }
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.42;
    addStool(
      room,
      TABLE.x + Math.cos(a) * 1.32,
      TABLE.z + Math.sin(a) * 1.22,
      COLORS[(i * 2 + 1) % 5]!,
    );
  }
  // Paper, pencils, and a town of blocks in the middle.
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.36;
    const r = 0.62;
    table.box(
      [0.3, 0.004, 0.22],
      [Math.cos(a) * r, top + 0.003, Math.sin(a) * r],
      shade(PALETTE.linen, 1.05),
      0,
      [0, -a + 0.2 * random(), 0],
    );
    const blot = COLORS[i % 5]!;
    table.box(
      [0.12, 0.005, 0.09],
      [Math.cos(a) * r, top + 0.006, Math.sin(a) * r],
      blend(blot, PALETTE.linen, 0.15),
      0,
      [0, -a + 0.4, 0],
    );
    table.bar(
      [Math.cos(a + 0.36) * r, top + 0.012, Math.sin(a + 0.36) * r],
      [Math.cos(a + 0.5) * (r + 0.09), top + 0.012, Math.sin(a + 0.5) * (r + 0.09)],
      0.008,
      COLORS[(i + 2) % 5]!,
      5,
    );
  }
  const blocks: [number, number, number, number, Color][] = [
    [-0.12, 0, 0.02, 0.13, PALETTE.linen],
    [0.04, 0, 0.05, 0.13, PALETTE.wool],
    [0.2, 0, -0.03, 0.11, PALETTE.leaf],
    [-0.03, 0, -0.14, 0.12, PALETTE.accent],
    [-0.04, 0.13, 0.03, 0.12, PALETTE.ink],
    [-0.02, 0.25, 0.02, 0.1, PALETTE.accent],
  ];
  for (const [x, y, z, size, color] of blocks)
    table.box(
      [size, size, size],
      [x, top + y + size / 2, z],
      blend(color, PALETTE.linen, 0.12),
      0.004,
      [0, x * 9 + y * 5, 0],
    );
  table.lathe(
    [
      [0.06, 0],
      [0.055, 0.02],
      [0.003, 0.13],
    ],
    [-0.02, top + 0.35, 0.02],
    PALETTE.wool,
    10,
  );
}

/** Planets on strings, in the order of their distance. */
function addMobile(room: Nook): void {
  const y = 3.42;
  const [x0, z0] = [2.6, 3.7];
  const mobile = room.nook([x0, 0, z0], 0.25);
  mobile.bar([-1.5, y, 0], [1.5, y, 0], 0.012, PALETTE.woodDark, 5);
  mobile.bar([0, y, 0], [0, SHOW.top - 0.14, 0], 0.005, PALETTE.ink, 4);
  const planets: [number, number, number, Color][] = [
    [-1.42, 0.32, 0.055, blend(PALETTE.shellInside, PALETTE.linen, 0.3)],
    [-1.02, 0.52, 0.085, blend(PALETTE.accent, PALETTE.linen, 0.45)],
    [-0.55, 0.3, 0.09, blend(PALETTE.ink, PALETTE.leaf, 0.25)],
    [-0.12, 0.62, 0.07, PALETTE.clay],
    [0.45, 0.42, 0.17, blend(PALETTE.wood, PALETTE.linen, 0.4)],
    [1.02, 0.66, 0.13, blend(PALETTE.accent, PALETTE.linen, 0.2)],
    [1.44, 0.36, 0.1, blend(PALETTE.ink, PALETTE.linen, 0.5)],
  ];
  for (const [x, drop, radius, color] of planets) {
    mobile.bar([x, y, 0], [x, y - drop, 0], 0.004, PALETTE.ink, 4);
    mobile.ball([x, y - drop - radius, 0], radius, color, 14);
  }
  mobile.lathe(
    [
      [0.17, -0.003],
      [0.235, 0],
      [0.17, 0.003],
    ],
    [1.02, y - 0.66 - 0.13, 0],
    PALETTE.linen,
    22,
  );
}

/** Pictures on a line across the window. They face the town. */
function addPictures(parts: PartBin): void {
  const z = SHOW.front - 0.42;
  const line = new Nook(parts, 'pictures', [SHOW.x, 0, z]);
  const half = SHOW.width / 2 - 0.35;
  const at = (x: number): number => 3.32 - 0.16 * (1 - (x / half) ** 2);
  line.cord(
    Array.from({ length: 13 }, (_, i): Triple => {
      const x = lerp(-half, half, i / 12);
      return [x, at(x), 0];
    }),
    0.006,
    PALETTE.woodDark,
    4,
  );
  const count = 9;
  const flat = (points: readonly (readonly [number, number])[]): ShapeGeometry =>
    new ShapeGeometry(new Shape(points.map(([x, y]) => new Vector2(x, y))));
  const round = (x: number, y: number, r: number): ShapeGeometry =>
    flat(roundedRectangle(r * 2, r * 2, r, 3).map((p) => [p.x + x, p.y + y]));
  const drawings: ((sheet: Nook, a: Color, b: Color, c: Color) => void)[] = [
    // A house below a sun.
    (sheet, a, b, c) => {
      sheet.add(
        flat([
          [-0.11, -0.13],
          [0.05, -0.13],
          [0.05, 0],
          [-0.11, 0],
        ]),
        a,
      );
      sheet.add(
        flat([
          [-0.13, 0],
          [0.07, 0],
          [-0.03, 0.1],
        ]),
        b,
      );
      sheet.add(round(0.09, 0.12, 0.04), c);
    },
    // A ship on its fire.
    (sheet, a, b, c) => {
      sheet.add(
        flat([
          [-0.045, -0.06],
          [0.045, -0.06],
          [0.045, 0.07],
          [0, 0.16],
          [-0.045, 0.07],
        ]),
        a,
      );
      sheet.add(
        flat([
          [-0.09, -0.08],
          [-0.045, 0],
          [-0.045, -0.06],
        ]),
        b,
      );
      sheet.add(
        flat([
          [0.09, -0.08],
          [0.045, -0.06],
          [0.045, 0],
        ]),
        b,
      );
      sheet.add(
        flat([
          [-0.03, -0.07],
          [0, -0.16],
          [0.03, -0.07],
        ]),
        c,
      );
    },
    // A world with a ring.
    (sheet, a, _b, c) => {
      sheet.add(round(0, 0, 0.09), a);
      sheet.add(
        flat([
          [-0.15, -0.045],
          [0.15, 0.03],
          [0.15, 0.05],
          [-0.15, -0.025],
        ]),
        c,
      );
    },
    // Two people, one large and one small.
    (sheet, a, b, c) => {
      sheet.add(
        flat([
          [-0.12, -0.14],
          [-0.01, -0.14],
          [-0.065, 0.05],
        ]),
        a,
      );
      sheet.add(round(-0.065, 0.085, 0.036), c);
      sheet.add(
        flat([
          [0.02, -0.14],
          [0.11, -0.14],
          [0.065, -0.02],
        ]),
        b,
      );
      sheet.add(round(0.065, 0.012, 0.03), c);
    },
    // A plant with a flower.
    (sheet, a, _b, c) => {
      sheet.add(
        flat([
          [-0.008, -0.15],
          [0.008, -0.15],
          [0.008, 0.03],
          [-0.008, 0.03],
        ]),
        PALETTE.leaf,
      );
      sheet.add(
        flat([
          [0, -0.08],
          [0.09, -0.01],
          [0.05, -0.08],
        ]),
        PALETTE.leaf,
      );
      sheet.add(
        flat([
          [0, -0.1],
          [-0.09, -0.03],
          [-0.05, -0.1],
        ]),
        PALETTE.leaf,
      );
      for (let i = 0; i < 5; i += 1)
        sheet.add(
          round(Math.cos(i * 1.257) * 0.045, 0.075 + Math.sin(i * 1.257) * 0.045, 0.032),
          a,
        );
      sheet.add(round(0, 0.075, 0.025), c);
    },
  ];
  for (let i = 0; i < count; i += 1) {
    const x = lerp(-half + 0.28, half - 0.28, i / (count - 1));
    const tilt = 0.05 * Math.sin(i * 4.3);
    const sheet = line.nook([x, at(x) - 0.27, 0.012]);
    const paper = blend(PALETTE.linen, COLORS[(i * 3) % 5]!, i % 3 === 1 ? 0.28 : 0.06);
    sheet.box([0.37, 0.46, 0.004], [0, 0, 0], paper, 0, [0, 0, tilt]);
    sheet.box([0.03, 0.05, 0.02], [0, 0.235, 0.005], PALETTE.wood, 0);
    const colors = [COLORS[i % 5]!, COLORS[(i + 2) % 5]!, COLORS[(i + 1) % 5]!] as const;
    drawings[i % drawings.length]!(sheet.nook([0, 0, 0.006]), ...colors);
  }
  // Cut paper on the pane itself, as high as an arm of five years reaches.
  const pane = new Nook(parts, 'pictures', [SHOW.x, 0, SHOW.front - 0.33]);
  for (const [x, y, r, k] of [
    [-2.35, 0.98, 0.11, 2],
    [-2.05, 1.2, 0.07, 0],
    [2.38, 1.05, 0.12, 0],
    [2.12, 0.86, 0.075, 1],
    [2.2, 1.34, 0.06, 2],
  ] as const) {
    const star = Array.from({ length: 10 }, (_, i): [number, number] => {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      const reach = r * (i % 2 ? 0.48 : 1);
      return [x + Math.cos(a) * reach, y + Math.sin(a) * reach];
    });
    pane.add(k === 1 ? round(x, y, r) : flat(star), COLORS[k]!);
  }
}

export function addClassroom(parts: PartBin, count: number, random: () => number): void {
  addShell(parts, count);
  const room = new Nook(parts, 'room');
  // A round rug, and a lower one for the corner where stories are read.
  room.lathe(
    [
      [1.98, 0],
      [1.98, 0.014],
      [1.93, 0.018],
    ],
    [TABLE.x, FLOOR_METERS, TABLE.z],
    blend(PALETTE.wool, PALETTE.linen, 0.16),
    48,
  );
  room.lathe(
    [
      [1.6, 0.018],
      [1.55, 0.021],
    ],
    [TABLE.x, FLOOR_METERS, TABLE.z],
    blend(PALETTE.wool, PALETTE.clay, 0.5),
    48,
  );
  addTable(room, random);
  // The wall of crates, with the board in its middle.
  const [w, h, d] = [1.02, 0.74, 0.42];
  for (let column = -4; column <= 4; column += 1)
    for (let row = 0; row < 4; row += 1) {
      const behindBoard = Math.abs(column) <= 1;
      if (behindBoard && row > 0) continue;
      if (row === 3 && Math.abs(column) !== 3) continue;
      const x = SHOW.x + column * (w + 0.012);
      addShelf(
        room,
        [x, FLOOR_METERS + row * (h + 0.008), WALL_Z - Math.abs(column) * 0.05],
        [w, h, d],
        random,
        random() < 0.93,
      );
    }
  addBoard(room, [SHOW.x, FLOOR_METERS + h + 0.92, WALL_Z + 0.02]);
  addMobile(room);
  addPictures(parts);
  // A globe of this world on a crate, and a plant that somebody waters on Tuesdays.
  const corner = room.nook([5.0, FLOOR_METERS, 4.3]);
  corner.box([0.46, 0.42, 0.42], [0, 0.21, 0], shade(BIRCH, 0.9), 0.012);
  corner.lathe(
    [
      [0.12, 0],
      [0.11, 0.02],
      [0.016, 0.04],
      [0.016, 0.1],
    ],
    [0, 0.42, 0],
    PALETTE.woodDark,
    12,
  );
  corner.ball(
    [0, 0.72, 0],
    0.2,
    (p) =>
      Math.sin(p.x * 21) * Math.sin(p.y * 17 + p.z * 9) > 0.15
        ? shade(PALETTE.clay, 0.8)
        : blend(PALETTE.clay, PALETTE.wood, 0.45),
    18,
  );
  corner.cord(
    Array.from({ length: 11 }, (_, i): Triple => {
      const a = -1.45 + (i / 10) * Math.PI * 0.98;
      return [Math.cos(a) * 0.235, 0.72 + Math.sin(a) * 0.235, 0];
    }),
    0.009,
    PALETTE.accent,
    5,
  );
  const green = room.nook([0.35, FLOOR_METERS, 4.75]);
  green.lathe(
    [
      [0.1, 0],
      [0.15, 0.25],
      [0.165, 0.25],
      [0.165, 0.29],
      [0.14, 0.29],
      [0.13, 0.26],
    ],
    [0, 0, 0],
    PALETTE.clay,
    14,
  );
  for (let i = 0; i < 9; i += 1) {
    const a = i * 2.4;
    const reach = 0.14 + 0.03 * (i % 4);
    const tall = 0.55 + 0.42 * ((i * 0.37) % 1);
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const leaf = [0, 0.25, 0.5, 0.75, 1].map((v) => {
      const half = 0.055 * Math.sin(Math.PI * Math.min(1, v * 0.86 + 0.1));
      const mid: Triple = [dx * reach * v ** 1.6, 0.27 + tall * v, dz * reach * v ** 1.6];
      return [-1, 0, 1].map((k) =>
        green.place([mid[0] - dz * half * k, mid[1] + Math.abs(k) * 0.012, mid[2] + dx * half * k]),
      );
    });
    parts.add('room', gridSurface(leaf), i % 2 ? PALETTE.leaf : PALETTE.leafDark);
  }
  for (const lamp of LAMPS) {
    room.bar(
      [lamp.x, lamp.y + 0.1, lamp.z],
      [lamp.x, heightAt(lamp.x, lamp.z) - 0.3, lamp.z],
      0.008,
      PALETTE.ink,
      4,
    );
    parts.add(
      'shine',
      place(new CylinderGeometry(0.3, 0.3, 0.05, 28), [lamp.x, lamp.y, lamp.z]),
      PALETTE.linen,
    );
    room.lathe(
      [
        [0.32, 0.028],
        [0.33, 0.045],
        [0.2, 0.1],
        [0.03, 0.13],
      ],
      [lamp.x, lamp.y, lamp.z],
      PALETTE.shellDark,
      26,
    );
  }
}

/** Depth of the tent behind the front, for lamps that light the back wall. */
export const BACK_LAMP = new Vector3(TENT.x, 3.4, -0.3);
