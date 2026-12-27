import { type Color, CylinderGeometry, Shape, ShapeGeometry, Vector2, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import { gridSurface, lerp, type PartBin, place, softBox } from '../../objects/src/kit/shapes';
import { Nook, type Triple } from '../hall-parts/nook';
import { type Solid, TrimmingBin } from '../hall-parts/trim';
import { BAY, BAYS, FLOOR_METERS, FRONT, placeOf, pointAt, sizeAt, taut } from './form';

const WHITE = blend(PALETTE.linen, PALETTE.shellInside, 0.25);
const WALL = blend(PALETTE.lining, PALETTE.linen, 0.45);
const FLOOR = blend(PALETTE.wood, PALETTE.linen, 0.35);
const CURTAIN = blend(PALETTE.leaf, PALETTE.linen, 0.3);
const PANEL = blend(PALETTE.wood, PALETTE.linen, 0.18);
const FRAME = blend(PALETTE.shell, PALETTE.linen, 0.45);

/** The ward ends at two walls. Behind the left one lies the lock. */
const LEFT = -4.15;
const RIGHT = 8.55;
/** Lamps hang in a row over the middle. */
export const LAMPS = [-2.2, 1.6, 4.4, 7.0].map((x) => new Vector3(x, 3.22, 0.35));
export const ROOM_LAMP = new Vector3(2.2, 3.1, 0.6);

function addShell(parts: PartBin): void {
  const inBay = BAYS.map(
    ({ x, width }): Solid =>
      (p) =>
        Math.max(
          Math.abs(p.x - x) - width / 2 + 0.06,
          Math.abs(p.y - BAY.y) - BAY.height / 2 + 0.06,
          BAY.back - 0.02 - p.z,
        ),
  );
  const inner = new TrimmingBin(parts, inBay);
  const [t0, t1] = [placeOf(LEFT), placeOf(RIGHT)];
  const columns = 32;
  const levels = [
    0.03,
    0.09,
    0.15,
    0.21,
    FRONT - 0.01,
    0.34,
    0.42,
    0.5,
    0.58,
    0.66,
    0.73,
    0.8,
    0.88,
    0.97,
  ];
  const rows = levels.map((s) =>
    Array.from({ length: columns + 1 }, (_, c) => {
      const { point, normal } = taut(lerp(t0, t1, c / columns), s);
      return point.addScaledVector(normal, -0.34);
    }),
  );
  inner.add('room', gridSurface(rows), WALL);
  const room = new Nook(parts, 'room');
  room.box([RIGHT - LEFT, 0.04, 7.7], [(LEFT + RIGHT) / 2, FLOOR_METERS - 0.02, 0], FLOOR);
  // Wood behind the beds, as high as a hand on a rail.
  room.box([RIGHT - LEFT, 1.15, 0.05], [(LEFT + RIGHT) / 2, FLOOR_METERS + 0.575, -3.62], PANEL);
  room.box(
    [RIGHT - LEFT, 0.06, 0.11],
    [(LEFT + RIGHT) / 2, FLOOR_METERS + 1.16, -3.58],
    PALETTE.woodDark,
    0.02,
  );
  // Both end walls follow the skin.
  for (const [x, way] of [
    [LEFT, 1],
    [RIGHT, -1],
  ] as const) {
    const outline = Array.from({ length: 33 }, (_, i) => {
      const p = pointAt(placeOf(x), lerp(0.03, 0.97, i / 32));
      return new Vector2(p.z * 0.95, Math.max(FLOOR_METERS - 0.04, p.y - 0.2));
    });
    const wall = place(new ShapeGeometry(new Shape(outline)), [0, 0, 0], [0, -Math.PI / 2, 0]);
    room.add(place(wall, [x - way * 0.02, 0, 0]), shade(WALL, 0.94));
    room.box([0.05, 1.15, 7.2], [x, FLOOR_METERS + 0.575, 0], PANEL);
    room.box([0.11, 0.06, 7.2], [x + way * 0.03, FLOOR_METERS + 1.16, 0], PALETTE.woodDark, 0.02);
  }
}

/** A bed on wheels, along x. Its head is on the left. */
function addBed(room: Nook, at: Triple, turn: number, blanket: Color, raised = 0.5): void {
  const bed = room.nook(at, turn);
  const [long, wide, y] = [2.02, 0.92, 0.66];
  bed.box([long, 0.07, wide - 0.06], [0, y, 0], FRAME, 0.012);
  for (const x of [-0.82, 0.82]) {
    bed.box([0.05, 0.05, wide - 0.1], [x, 0.17, 0], FRAME);
    for (const z of [-0.38, 0.38]) {
      bed.bar([x, 0.1, z], [x, y, z], 0.022, FRAME, 6);
      bed.add(
        place(new CylinderGeometry(0.075, 0.075, 0.04, 12), [x, 0.075, z], [Math.PI / 2, 0, 0]),
        PALETTE.rubber,
      );
    }
  }
  bed.box([1.32, 0.15, wide - 0.04], [0.34, y + 0.11, 0], WHITE, 0.05);
  // The head end is raised, so that one can look out.
  const reach = 0.72;
  const [c, s] = [Math.cos(raised), Math.sin(raised)];
  bed.box(
    [reach, 0.15, wide - 0.04],
    [-0.32 - (reach / 2) * c, y + 0.11 + (reach / 2) * s, 0],
    WHITE,
    0.05,
    [0, 0, -raised],
  );
  bed.box(
    [0.32, 0.13, 0.62],
    [-0.32 - reach * 0.8 * c + 0.05, y + 0.21 + reach * 0.8 * s, 0],
    shade(PALETTE.linen, 1.06),
    0.055,
    [0, 0, -raised],
  );
  // The blanket hangs over both sides and is folded back below the pillow.
  const across = [
    -0.26, -0.1, -0.095, 0.1, 0.3, 0.52, 0.525, 0.61, 0.615, 0.7, 0.705, 0.79, 0.795, 1.03,
  ];
  const rows = across.map((x) =>
    Array.from({ length: 13 }, (_, i) => {
      const u = (i / 12) * 2 - 1;
      const edge = Math.max(0, Math.abs(u) - 0.62) / 0.38;
      const z = Math.sign(u) * (Math.min(Math.abs(u) / 0.62, 1) * (wide / 2 - 0.02) + 0.03 * edge);
      // Even its deepest fold stays clear of the mattress.
      const fold = (0.014 + 0.016 * Math.sin(x * 9 + u * 5)) * (1 - edge);
      const drop = 0.3 * edge ** 0.9 + 0.012 * Math.sin(x * 14) * edge;
      return bed.place([x, y + 0.205 + fold - drop, z]);
    }),
  );
  const pale = blend(blanket, PALETTE.linen, 0.62);
  // Two stripes were woven in, and the sheet is folded over its end.
  const paints = [2, 6, 8, 10, 12, 14].map((end, i) => ({
    end,
    paint: [shade(PALETTE.linen, 1.04), blanket, pale][i === 0 ? 0 : 1 + ((i + 1) % 2)]!,
  }));
  room.parts.add('room', gridSurface(rows), (_p, _n, i) => {
    const row = Math.floor(i / 13);
    return paints.find(({ end }) => row < end)!.paint;
  });
  bed.box([0.05, 0.62, wide], [-1.04, y + 0.18, 0], FRAME, 0.02);
  bed.box([0.05, 0.4, wide], [1.05, y + 0.06, 0], FRAME, 0.02);
}

/** A curtain on a rail below the ceiling. It is drawn back a little, or all the way. */
function addCurtain(room: Nook, from: Triple, to: Triple, color: Color, folds = 9): void {
  const [a, b] = [new Vector3(...from), new Vector3(...to)];
  const across = b.clone().sub(a);
  const aside = new Vector3(-across.z, 0, across.x).normalize();
  const columns = folds * 4;
  const rows = [0, 0.12, 0.5, 1].map((v) =>
    Array.from({ length: columns + 1 }, (_, i) => {
      const u = i / columns;
      const wave =
        Math.sin(u * folds * Math.PI * 2) * (0.035 + 0.045 * v) + 0.03 * v * Math.sin(u * 5);
      return a
        .clone()
        .addScaledVector(across, u)
        .addScaledVector(aside, wave)
        .setY(lerp(from[1], FLOOR_METERS + 0.16, v));
    }),
  );
  room.parts.add('room', gridSurface(rows), (_p, _n, i) => {
    const wave = Math.sin(((i % (columns + 1)) / columns) * folds * Math.PI * 2);
    return shade(color, 0.93 + 0.11 * wave);
  });
}

/** A table with drawers beside a bed, with what somebody has brought. */
function addTable(room: Nook, at: Triple, flowers: Color): void {
  const table = room.nook(at);
  table.box([0.48, 0.62, 0.44], [0, 0.37, 0], WHITE, 0.02);
  for (const y of [0.24, 0.5]) table.box([0.4, 0.2, 0.012], [0, y, 0.222], shade(WHITE, 0.86));
  for (const y of [0.24, 0.5]) table.box([0.12, 0.018, 0.02], [0, y + 0.05, 0.236], PALETTE.accent);
  table.lathe(
    [
      [0.045, 0],
      [0.06, 0.08],
      [0.04, 0.17],
      [0.05, 0.19],
    ],
    [0.08, 0.68, 0],
    PALETTE.ink,
    10,
  );
  for (let i = 0; i < 6; i += 1) {
    const a = i * 2.4;
    const [x, z] = [0.08 + Math.cos(a) * 0.09, Math.sin(a) * 0.09];
    const y = 1.0 + 0.05 * Math.sin(i * 2);
    table.bar([0.08, 0.84, 0], [x, y, z], 0.006, PALETTE.leaf, 4);
    table.ball([x, y + 0.02, z], 0.042, i % 3 ? flowers : PALETTE.linen, 7);
  }
  table.box([0.16, 0.03, 0.22], [-0.12, 0.7, 0.04], PALETTE.wool, 0.004, [0, 0.3, 0]);
}

/** A stand with a bag of clear fluid, and a small screen with a calm line. */
function addStand(room: Nook, at: Triple): void {
  const stand = room.nook(at);
  stand.bar([0, 0.05, 0], [0, 1.9, 0], 0.014, PALETTE.steel, 7);
  for (let i = 0; i < 4; i += 1) {
    const a = i * (Math.PI / 2) + 0.4;
    stand.bar(
      [0, 0.09, 0],
      [Math.cos(a) * 0.25, 0.04, Math.sin(a) * 0.25],
      0.013,
      PALETTE.steel,
      5,
    );
  }
  stand.bar([-0.14, 1.88, 0], [0.14, 1.88, 0], 0.01, PALETTE.steel, 5);
  stand.box([0.13, 0.24, 0.045], [0.12, 1.72, 0], shade(PALETTE.linen, 1.1), 0.02);
  stand.cord(
    [
      [0.12, 1.6, 0],
      [0.16, 1.2, 0.04],
      [0.05, 0.95, 0.12],
      [-0.2, 0.92, 0.2],
    ],
    0.006,
    WHITE,
    5,
  );
  stand.box([0.34, 0.24, 0.05], [0, 1.32, 0.04], PALETTE.shellDark, 0.012);
  const line = stand.nook([0, 0, 0], 0, 'screen');
  const beat = [0, 0, 0.012, -0.012, 0.062, -0.034, 0, 0.012, 0, 0];
  for (let i = 0; i + 1 < beat.length; i += 1) {
    const [x0, x1] = [-0.135 + i * 0.03, -0.135 + (i + 1) * 0.03];
    const rise = beat[i + 1]! - beat[i]!;
    line.box(
      [Math.hypot(0.03, rise) + 0.004, 0.009, 0.003],
      [(x0 + x1) / 2, 1.32 + (beat[i]! + beat[i + 1]!) / 2, 0.068],
      PALETTE.linen,
      0,
      [0, 0, Math.atan2(rise, 0.03)],
    );
  }
}

/** Shelves for everything that has to be found at once. */
function addCabinet(room: Nook, at: Triple, width: number, random: () => number): void {
  const cabinet = room.nook(at);
  const height = 1.95;
  cabinet.box([width, height, 0.36], [0, height / 2, 0], shade(PANEL, 0.72), 0.012);
  const columns = Math.round(width / 0.62);
  const wide = width / columns;
  for (let i = 0; i < columns; i += 1) {
    const x = -width / 2 + (i + 0.5) * wide;
    cabinet.box([wide - 0.025, 0.72, 0.03], [x, 0.4, 0.18], WHITE, 0.008);
    cabinet.box([0.12, 0.02, 0.025], [x, 0.68, 0.205], PALETTE.accent);
    for (const y of [0.8, 1.17, 1.54, 1.92])
      cabinet.box([wide - 0.02, 0.025, 0.36], [x, y, 0.05], WHITE);
    for (const y of [0.813, 1.183, 1.553])
      for (let k = 0; k < 4; k += 1) {
        if (random() < 0.16) continue;
        const tall = 0.12 + random() * 0.13;
        const paint = [PALETTE.linen, CURTAIN, PALETTE.wool, PALETTE.ink, PALETTE.shellInside][
          Math.floor(random() * 5)
        ]!;
        const px = x - wide / 2 + 0.1 + k * (wide - 0.18) * 0.31;
        if (random() < 0.5)
          cabinet.lathe(
            [
              [0.042, 0],
              [0.042, tall * 0.7],
              [0.018, tall * 0.8],
              [0.018, tall],
            ],
            [px, y, 0.12],
            paint,
            8,
          );
        else cabinet.box([0.095, tall * 0.8, 0.12], [px, y + tall * 0.4, 0.12], paint);
      }
  }
}

function addChair(room: Nook, at: Triple, turn: number): void {
  const chair = room.nook(at, turn);
  chair.box([0.5, 0.09, 0.5], [0, 0.43, 0], CURTAIN, 0.035);
  chair.box([0.5, 0.56, 0.08], [0, 0.74, -0.25], CURTAIN, 0.035, [-0.14, 0, 0]);
  for (const x of [-0.2, 0.2])
    for (const z of [-0.2, 0.2])
      chair.bar([x * 1.12, 0, z * 1.12], [x, 0.4, z], 0.018, PALETTE.wood, 6);
}

export function addWard(parts: PartBin, beds: number, random: () => number): void {
  addShell(parts);
  const room = new Nook(parts, 'room', [0, FLOOR_METERS, 0]);
  const [left, right] = [BAYS[0].x, BAYS[1].x];
  addBed(room, [left + 0.15, 0, 1.75], 0, blend(PALETTE.ink, PALETTE.linen, 0.16));
  addTable(room, [left - 1.35, 0, 1.55], PALETTE.wool);
  addStand(room, [left - 0.62, 0, 0.95]);
  addChair(room, [left + 1.75, 0, 1.3], -1.1);
  addBed(room, [right - 0.75, 0, 1.75], 0, blend(PALETTE.wool, PALETTE.linen, 0.12), 0.2);
  addTable(room, [right - 2.2, 0, 1.55], PALETTE.accent);
  if (beds > 2)
    addBed(
      room,
      [right + 1.85, 0, -0.35],
      Math.PI / 2,
      blend(PALETTE.accent, PALETTE.linen, 0.2),
      0.62,
    );
  addChair(room, [right + 0.95, 0, 1.55], -0.7);

  // Curtains hang from the ceiling between the beds, all drawn back a little.
  const top = 2.62;
  const rail = (from: Triple, to: Triple): void => {
    room.bar(from, to, 0.014, PALETTE.steel, 6);
  };
  for (const [x, z0, z1] of [
    [left - 2.12, 0.4, 2.35],
    [left + 2.5, 0.2, 2.3],
    [right + 0.52, 0.5, 2.35],
  ] as const) {
    rail([x, top + 0.03, -0.6], [x, top + 0.03, 2.5]);
    addCurtain(room, [x, top, z0], [x, top, z1], CURTAIN, 7);
  }
  rail([left - 2.1, top + 0.03, 0.35], [left + 2.5, top + 0.03, 0.35]);
  addCurtain(room, [left + 1.2, top, 0.35], [left + 2.45, top, 0.35], CURTAIN, 6);

  addCabinet(room, [left + 0.3, 0, -2.95], 3.1, random);
  addCabinet(room, [right - 0.7, 0, -2.95], 2.5, random);
  // A basin between them, with a round mirror above it.
  const basin = room.nook([2.0, 0, -2.85]);
  basin.box([0.9, 0.12, 0.5], [0, 0.86, 0], WHITE, 0.04);
  basin.box([0.7, 0.8, 0.36], [0, 0.4, -0.04], shade(WHITE, 0.8), 0.012);
  basin.cord(
    [
      [0, 0.92, -0.16],
      [0, 1.14, -0.16],
      [0, 1.18, -0.08],
      [0, 1.12, 0.02],
    ],
    0.016,
    PALETTE.steel,
    7,
  );
  basin.add(
    place(new CylinderGeometry(0.33, 0.33, 0.03, 28), [0, 1.62, -0.16], [Math.PI / 2, 0, 0]),
    PALETTE.wood,
  );
  basin.add(
    place(new CylinderGeometry(0.29, 0.29, 0.035, 28), [0, 1.62, -0.155], [Math.PI / 2, 0, 0]),
    blend(PALETTE.ink, PALETTE.linen, 0.75),
  );
  // Something green, where everybody can see it from bed.
  const green = room.nook([right + 2.75, 0, 1.75]);
  green.lathe(
    [
      [0.15, 0],
      [0.21, 0.36],
      [0.22, 0.4],
      [0.18, 0.4],
      [0.16, 0.36],
    ],
    [0, 0, 0],
    PALETTE.clay,
    14,
  );
  for (let i = 0; i < 11; i += 1) {
    const a = i * 2.4;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const [reach, tall] = [0.22 + 0.05 * (i % 4), 0.6 + 0.5 * ((i * 0.37) % 1)];
    const leaf = [0, 0.3, 0.6, 0.85, 1].map((v) => {
      const half = 0.085 * Math.sin(Math.PI * Math.min(1, v * 0.86 + 0.1));
      const [x, y, z] = [
        dx * reach * v ** 1.5,
        0.38 + tall * v - 0.12 * v ** 3,
        dz * reach * v ** 1.5,
      ];
      return [-1, 0, 1].map((k) =>
        green.place([x - dz * half * k, y + Math.abs(k) * 0.02, z + dx * half * k]),
      );
    });
    parts.add('room', gridSurface(leaf), i % 2 ? PALETTE.leaf : PALETTE.leafDark);
  }

  // What people leave on a sill: books, a plant in a cup, and a bird of folded paper.
  const sill = new Nook(parts, 'room', [0, BAY.y - BAY.height / 2 + 0.125, 4.05]);
  for (const [x, turn] of [
    [left - 1.75, 0.2],
    [right + 1.7, -0.3],
  ] as const) {
    const pile = sill.nook([x, 0, 0], turn);
    [PALETTE.wool, PALETTE.linen, PALETTE.ink].forEach((paint, i) =>
      pile.box([0.3 - i * 0.03, 0.045, 0.21], [i * 0.01, 0.023 + i * 0.047, 0], paint, 0.004, [
        0,
        i * 0.24,
        0,
      ]),
    );
  }
  const cup = sill.nook([left + 1.5, 0, 0.05]);
  cup.lathe(
    [
      [0.055, 0],
      [0.075, 0.13],
      [0.06, 0.13],
    ],
    [0, 0, 0],
    PALETTE.clay,
    12,
  );
  for (let i = 0; i < 7; i += 1) {
    const a = i * 2.4;
    cup.bar(
      [0, 0.1, 0],
      [Math.cos(a) * 0.1, 0.27 + 0.05 * Math.sin(i * 3), Math.sin(a) * 0.1],
      0.006,
      PALETTE.leafDark,
      4,
    );
    cup.ball(
      [Math.cos(a) * 0.1, 0.27 + 0.05 * Math.sin(i * 3), Math.sin(a) * 0.1],
      0.036,
      PALETTE.leaf,
      6,
      0.6,
    );
  }
  const bird = sill.nook([right - 1.35, 0.13, 0.08], 0.5);
  const paper = shade(PALETTE.linen, 1.08);
  for (const side of [-1, 1])
    bird.add(
      gridSurface([
        [new Vector3(-0.03, 0, 0), new Vector3(0.07, 0, 0)],
        [new Vector3(-0.06, 0.12, side * 0.12), new Vector3(0.0, 0.13, side * 0.12)],
      ]),
      paper,
    );
  bird.box([0.24, 0.05, 0.012], [0, 0, 0], paper, 0.004, [0, 0, 0.24]);

  // Flat lamps in a row. They shine at the ceiling too, so that nobody in bed looks into them.
  for (const { x, y, z } of LAMPS) {
    if (Math.abs(sizeAt(x) - 1) > 0.01) continue;
    parts.add('shine', softBox([1.5, 0.05, 0.3], [x, y, z], 0.02, [0, 0, 0], 2), PALETTE.linen);
    for (const dx of [-0.6, 0.6]) {
      const wire = new Nook(parts, 'room', [x + dx, 0, z]);
      wire.bar([0, y, 0], [0, 4.3, 0], 0.006, PALETTE.shellDark, 4);
    }
  }
}
