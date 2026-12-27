import { CatmullRomCurve3, type Color, CylinderGeometry, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import {
  gridSurface,
  lerp,
  orientOutward,
  type PartBin,
  place,
  rope,
  softBox,
} from '../../objects/src/kit/shapes';
import { Nook, type Triple } from '../hall-parts/nook';
import { BODY, FLOOR_METERS, SLIT } from './form';

const WHITE = blend(PALETTE.linen, PALETTE.shellInside, 0.22);
const PANEL = blend(PALETTE.shellInside, PALETTE.shell, 0.18);
const GRAY = blend(PALETTE.shell, PALETTE.linen, 0.3);
/** Pale blue, so that people stand out from white machines. */
const SUIT = blend(PALETTE.linen, PALETTE.ink, 0.3);
const GLOVE = blend(PALETTE.ink, PALETTE.linen, 0.5);
const MASK = blend(PALETTE.ink, PALETTE.linen, 0.62);
const BOARD = shade(PALETTE.leaf, 0.82);

const [LEFT, RIGHT] = [BODY.x - 5.1, BODY.x + 4.95];
const BACK_Z = -2.15;
const BENCH = { z: 1.98, top: 0.92, depth: 0.78 } as const;
const PEOPLE_Z = 1.32;

/** White light runs the length of the room. It hangs behind the people, who would be too bright below it. */
export const LAMPS: readonly Vector3[] = [-3.9, -1.9, 0.1, 2.1, 3.9].map(
  (x) => new Vector3(BODY.x + x, 3.42, 0.5),
);
export const ROOM_LAMP = new Vector3(BODY.x, 3.35, 1.7);

/** Somebody in a white suit with a hood, who sits at the bench and looks at their hands. */
function addPerson(
  parts: PartBin,
  at: Triple,
  pose: { turn: number; bow: number; reach: number; skin: Color; standing?: boolean },
): void {
  const { turn, bow, reach, skin, standing = false } = pose;
  const seat = standing ? 0.2 : 0;
  const body = new Nook(parts, 'people', [at[0], at[1] + seat, at[2]], turn);
  // Heights are those of somebody on a high stool. A suit hangs wide and has no waist.
  const torso: [across: number, deep: number, height: number][] = [
    [0.2, 0.17, 0.72],
    [0.215, 0.18, 0.85],
    [0.2, 0.155, 1.02],
    [0.225, 0.145, 1.2],
    [0.225, 0.13, 1.3],
    [0.185, 0.115, 1.37],
    [0.1, 0.1, 1.43],
    [0.07, 0.08, 1.47],
  ];
  body.add(
    orientOutward(
      gridSurface(
        torso.map(([across, deep, height]) =>
          Array.from({ length: 16 }, (_, i) => {
            const a = (i / 16) * Math.PI * 2;
            return new Vector3(
              Math.cos(a) * across,
              height,
              Math.sin(a) * deep + 0.02 + (height - 1) * 0.05 * (1 + bow),
            );
          }),
        ),
        { closed: true },
      ),
    ),
    SUIT,
  );
  const face: Triple = [0, 1.55 - bow * 0.05, 0.03 + bow * 0.13];
  body.ball(face, 0.132, SUIT, 16, 1.12);
  // Between the hood and the mask, a face looks out.
  body.ball([face[0], face[1] + 0.004 - bow * 0.02, face[2] + 0.05], 0.104, skin, 16, 0.98);
  body.ball([face[0], face[1] - 0.05 - bow * 0.02, face[2] + 0.062], 0.1, MASK, 14, 0.72);
  for (const side of [-1, 1])
    body.ball(
      [face[0] + side * 0.037, face[1] + 0.025 - bow * 0.03, face[2] + 0.143],
      0.0125,
      PALETTE.ink,
      6,
    );
  // A sleeve is one soft tube from the shoulder to the glove.
  for (const side of [-1, 1]) {
    const wide = 0.25 + 0.04 * reach;
    const lift = side > 0 ? reach : 0;
    const way = new CatmullRomCurve3(
      [
        [side * 0.13, 1.31, 0.03],
        [side * 0.225, 1.25, 0.05],
        [side * (wide + 0.02), 1.08, 0.13 + 0.04 * reach],
        [side * wide * 0.86, 1.0, 0.24 + 0.08 * reach],
        [side * 0.12, 1.0 + 0.03 * lift, 0.4 + 0.1 * reach],
      ].map(([x, y, z]) => new Vector3(x, y, z)),
      false,
      'centripetal',
    );
    const points = way.getPoints(10);
    body.add(orientOutward(rope(points, (t) => lerp(0.075, 0.046, t), 9)), SUIT);
    const hand = points[points.length - 1]!;
    body.ball([hand.x - side * 0.02, hand.y - 0.005, hand.z + 0.03], 0.043, GLOVE, 8, 0.8);
  }
  if (standing) {
    for (const side of [-1, 1])
      body.bar([side * 0.09, 0.8, 0], [side * 0.1, -0.12, 0], 0.085, SUIT, 10);
    return;
  }
  const stool = new Nook(parts, 'room', [at[0], at[1], at[2]]);
  stool.lathe(
    [
      [0.22, 0],
      [0.05, 0.04],
      [0.04, 0.66],
      [0.2, 0.69],
      [0.2, 0.75],
      [0.12, 0.77],
    ],
    [0, 0, 0],
    GRAY,
    14,
  );
  for (const side of [-1, 1])
    body.bar([side * 0.1, 0.8, 0.02], [side * 0.12, 0.76, 0.4], 0.08, SUIT, 9);
}

/** A board with parts on it, too small to name. */
function addBoard(room: Nook, at: Triple, turn: number, random: () => number): void {
  const board = room.nook(at, turn);
  board.box([0.3, 0.012, 0.2], [0, 0.03, 0], BOARD);
  const paints = [PALETTE.ink, PALETTE.steel, PALETTE.accent, PALETTE.linen, PALETTE.wool];
  for (let i = 0; i < 9; i += 1) {
    const size = 0.02 + random() * 0.035;
    board.box(
      [size * 1.4, 0.012 + random() * 0.03, size],
      [-0.11 + (i % 3) * 0.11, 0.045, -0.06 + Math.floor(i / 3) * 0.06],
      paints[Math.floor(random() * paints.length)]!,
      0,
    );
  }
}

function addMicroscope(room: Nook, at: Triple, turn: number): void {
  const scope = room.nook(at, turn);
  scope.box([0.24, 0.035, 0.3], [0, 0.018, 0], GRAY, 0.012);
  scope.box([0.06, 0.4, 0.07], [0, 0.22, 0.1], WHITE, 0.02);
  scope.box([0.09, 0.09, 0.24], [0, 0.42, 0.02], WHITE, 0.03);
  scope.bar([0, 0.38, -0.05], [0, 0.23, -0.05], 0.034, PALETTE.shellDark, 12);
  for (const x of [-0.035, 0.035])
    scope.bar([x, 0.44, -0.08], [x, 0.53, -0.17], 0.021, PALETTE.shellDark, 9);
  for (const x of [-0.055, 0.055])
    scope.bar([x, 0.2, 0.1], [x * 1.4, 0.2, 0.1], 0.028, PALETTE.accent, 10);
}

/** A lens on an arm, with a ring of light around it. */
function addLens(room: Nook, parts: PartBin, at: Triple, turn: number): void {
  const arm = room.nook(at, turn);
  arm.bar([0, 0, 0.1], [0, 0.4, 0.16], 0.014, PALETTE.steel, 6);
  arm.bar([0, 0.4, 0.16], [0, 0.52, -0.14], 0.012, PALETTE.steel, 6);
  arm.lathe(
    [
      [0.075, -0.015],
      [0.115, -0.015],
      [0.115, 0.02],
      [0.075, 0.02],
    ],
    [0, 0.52, -0.24],
    WHITE,
    20,
  );
  const ring = arm.place([0, 0.502, -0.24]);
  parts.add(
    'shine',
    place(new CylinderGeometry(0.098, 0.098, 0.006, 20), ring.toArray()),
    PALETTE.linen,
  );
}

/** Tape with parts on it, wound on reels. The machine below them eats it. */
function addReels(room: Nook, at: Triple, count: number, random: () => number): void {
  const paints = [
    PALETTE.ink,
    PALETTE.wool,
    PALETTE.accent,
    PALETTE.leaf,
    PALETTE.linen,
    PALETTE.clay,
  ];
  for (let i = 0; i < count; i += 1) {
    const r = 0.13 + random() * 0.05;
    const x = at[0] + i * 0.105;
    const paint = blend(paints[Math.floor(random() * paints.length)]!, PALETTE.linen, 0.12);
    room.add(
      place(
        new CylinderGeometry(r, r, 0.028, 18),
        [x, at[1] + r, at[2]],
        [0, 0, Math.PI / 2 - 0.12],
      ),
      paint,
    );
    room.add(
      place(
        new CylinderGeometry(r * 0.4, r * 0.4, 0.036, 10),
        [x, at[1] + r, at[2]],
        [0, 0, Math.PI / 2 - 0.12],
      ),
      PALETTE.shellInside,
    );
  }
}

function addMachines(room: Nook, parts: PartBin, random: () => number): void {
  const row = room.nook([BODY.x, 0, -0.95]);
  // The machine that sets parts on boards: a white box with a wide window and light inside.
  const setter = row.nook([-2.95, 0, 0]);
  setter.box([1.9, 1.05, 0.95], [0, 0.53, 0], WHITE, 0.05);
  setter.box([1.9, 0.66, 0.9], [0, 1.4, 0], WHITE, 0.07);
  setter.box([1.36, 0.4, 0.03], [-0.12, 1.41, 0.45], PALETTE.shellDark, 0.012);
  const inside = setter.place([-0.12, 1.41, 0.468]);
  parts.add('cyan', softBox([1.26, 0.3, 0.008], inside.toArray(), 0.004), PALETTE.linen);
  setter.box([0.24, 0.3, 0.05], [-0.4, 1.4, 0.475], PALETTE.shellDark, 0.012);
  setter.box([0.09, 0.5, 0.12], [0.77, 1.36, 0.45], PALETTE.accent, 0.02);
  addReels(setter, [-0.75, 1.75, 0.1], 14, random);
  // The oven for crystals: a drum with a round door.
  const oven = row.nook([-0.35, 0, 0]);
  oven.box([1.3, 0.78, 0.95], [0, 0.39, 0], GRAY, 0.05);
  oven.add(
    place(new CylinderGeometry(0.52, 0.52, 1.0, 30), [0, 1.34, 0], [Math.PI / 2, 0, 0]),
    WHITE,
  );
  oven.add(
    place(new CylinderGeometry(0.44, 0.44, 0.08, 30), [0, 1.34, 0.52], [Math.PI / 2, 0, 0]),
    PALETTE.steel,
  );
  oven.add(
    place(new CylinderGeometry(0.31, 0.31, 0.1, 26), [0, 1.34, 0.53], [Math.PI / 2, 0, 0]),
    PALETTE.shellDark,
  );
  const door = oven.place([0, 1.34, 0.585]);
  parts.add(
    'ember',
    place(new CylinderGeometry(0.23, 0.23, 0.01, 24), door.toArray(), [Math.PI / 2, 0, 0]),
    PALETTE.linen,
  );
  for (let i = 0; i < 6; i += 1) {
    const a = i * (Math.PI / 3);
    oven.bar(
      [Math.cos(a) * 0.37, 1.34 + Math.sin(a) * 0.37, 0.55],
      [Math.cos(a) * 0.37, 1.34 + Math.sin(a) * 0.37, 0.6],
      0.035,
      PALETTE.accent,
      8,
    );
  }
  oven.cord(
    [
      [0.3, 1.8, 0],
      [0.34, 2.2, -0.1],
      [0.5, 2.55, -0.3],
      [0.5, 2.8, -0.4],
    ],
    0.06,
    PALETTE.steel,
    9,
  );
  // A cabinet of thin drawers, each with one kind of part.
  const drawers = row.nook([1.75, 0, 0]);
  drawers.box([1.9, 1.72, 0.6], [0, 0.86, 0], GRAY, 0.02);
  for (let c = 0; c < 5; c += 1)
    for (let r = 0; r < 7; r += 1) {
      const paint =
        random() < 0.12 ? blend(PALETTE.accent, WHITE, 0.3) : shade(WHITE, 0.94 + 0.09 * random());
      drawers.box([0.35, 0.21, 0.025], [-0.74 + c * 0.37, 0.16 + r * 0.232, 0.305], paint);
      if (r > 2)
        drawers.box(
          [0.1, 0.022, 0.025],
          [-0.74 + c * 0.37, 0.18 + r * 0.232, 0.325],
          PALETTE.shellDark,
          0,
        );
    }
  addReels(drawers, [-0.7, 1.72, 0.05], 9, random);
  // A tall glass-fronted rack for finished boards.
  const rack = row.nook([3.85, 0, 0]);
  rack.box([1.2, 2.2, 0.55], [0, 1.1, -0.05], shade(GRAY, 0.6), 0.02);
  for (let r = 0; r < 7; r += 1) {
    rack.box([1.12, 0.025, 0.55], [0, 0.4 + r * 0.27, 0.02], WHITE);
    if (r < 2) continue;
    for (let i = 0; i < 9; i += 1)
      if (random() < 0.82)
        rack.box(
          [0.014, 0.19, 0.32],
          [-0.46 + i * 0.115, 0.51 + r * 0.27, 0.1],
          i % 4 === 3 ? PALETTE.ink : BOARD,
          0,
        );
  }
  for (const x of [-0.6, 0.6]) rack.box([0.05, 2.2, 0.62], [x, 1.1, 0], WHITE, 0.012);
}

/** Up to four people work behind the long window, and a fifth brings them boards. */
export function addCleanRoom(parts: PartBin, people: number, random: () => number): void {
  const base = new Nook(parts, 'room');
  const height = BODY.top - 0.42 - FLOOR_METERS;
  const middle = (LEFT + RIGHT) / 2;
  const front = SLIT.back + 0.03;
  base.box(
    [RIGHT - LEFT, 0.05, front - BACK_Z],
    [middle, FLOOR_METERS - 0.025, (front + BACK_Z) / 2],
    blend(PANEL, PALETTE.shell, 0.2),
  );
  const room = base.nook([0, FLOOR_METERS, 0]);
  room.box([RIGHT - LEFT, 0.05, front - BACK_Z], [middle, height, (front + BACK_Z) / 2], WHITE);
  for (const x of [LEFT, RIGHT])
    room.box([0.05, height, front - BACK_Z], [x, height / 2, (front + BACK_Z) / 2], PANEL);
  // The back wall is made of panels, and air comes out of the upper ones.
  const panels = 9;
  for (let i = 0; i < panels; i += 1) {
    const wide = (RIGHT - LEFT) / panels;
    const x = LEFT + (i + 0.5) * wide;
    room.box([wide - 0.02, height, 0.05], [x, height / 2, BACK_Z], shade(PANEL, i % 2 ? 1 : 0.97));
    for (let k = 0; k < 4; k += 1)
      room.box([wide - 0.3, 0.03, 0.03], [x, height - 0.18 - k * 0.075, BACK_Z + 0.03], GRAY);
  }
  // The inner side of the front wall, above and below the window.
  for (const [low, high] of [
    [0, SLIT.y - SLIT.height / 2 + 0.06 - FLOOR_METERS],
    [SLIT.y + SLIT.height / 2 - 0.06 - FLOOR_METERS, height],
  ] as const)
    room.box([RIGHT - LEFT, high - low, 0.05], [middle, (low + high) / 2, front], WHITE);

  addMachines(room, parts, random);

  // One bench, as long as the window.
  const wide = SLIT.width - 0.3;
  room.box([wide, 0.05, BENCH.depth], [SLIT.x, BENCH.top, BENCH.z], WHITE, 0.012);
  room.box(
    [wide, 0.03, 0.04],
    [SLIT.x, BENCH.top + 0.02, BENCH.z - BENCH.depth / 2],
    PALETTE.accent,
    0.008,
  );
  for (let i = 0; i <= 6; i += 1)
    room.box(
      [0.05, BENCH.top, BENCH.depth - 0.1],
      [SLIT.x - wide / 2 + 0.05 + (i / 6) * (wide - 0.1), BENCH.top / 2, BENCH.z],
      GRAY,
    );
  const y = BENCH.top + 0.025;
  const places = [-3.35, -1.35, 0.65, 2.75].map((x) => SLIT.x + x);
  const skins = [
    blend(PALETTE.wood, PALETTE.linen, 0.35),
    shade(PALETTE.woodDark, 0.95),
    blend(PALETTE.wood, PALETTE.linen, 0.62),
    PALETTE.wood,
  ];
  const poses = [
    { turn: 0.12, bow: 0.9, reach: 0.4 },
    { turn: -0.35, bow: 0.55, reach: 0.9 },
    { turn: 0.3, bow: 0.75, reach: 0.1 },
    { turn: -0.1, bow: 1, reach: 0.6 },
  ];
  places.forEach((x, i) => {
    addBoard(room, [x, y, BENCH.z - 0.14], 0.2 * Math.sin(i * 2), random);
    if (i % 2 === 0) addLens(room, parts, [x + 0.34, y, BENCH.z + 0.12], 0.75);
    else addMicroscope(room, [x + 0.52, y, BENCH.z - 0.02], 0.35);
    addBoard(room, [x - 0.52, y, BENCH.z + 0.08], 0.5, random);
    // Trays of small parts, each with one color.
    for (let k = 0; k < 3; k += 1)
      room.box(
        [0.13, 0.07, 0.17],
        [x - 0.86 + k * 0.145, y + 0.035, BENCH.z + 0.2],
        [PALETTE.ink, PALETTE.wool, PALETTE.ballast][(k + i) % 3]!,
        0.004,
      );
    if (i < people)
      addPerson(parts, [x, FLOOR_METERS, PEOPLE_Z], { ...poses[i]!, skin: skins[i]! });
  });
  if (people > 4) {
    const at: Triple = [SLIT.x + 1.72, FLOOR_METERS, 0.35];
    addPerson(parts, at, { turn: 1.15, bow: 0.1, reach: 0.5, skin: skins[1]!, standing: true });
    const tray = new Nook(parts, 'people', [at[0], at[1] + 0.2, at[2]], 1.15);
    tray.box([0.44, 0.03, 0.3], [0, 1.02, 0.5], PALETTE.shell, 0.008);
    for (let i = 0; i < 5; i += 1)
      tray.box([0.012, 0.12, 0.22], [-0.16 + i * 0.08, 1.09, 0.5], BOARD, 0);
  }

  // Two unbroken lines of light.
  for (const z of [1.5, -0.1]) {
    parts.add(
      'shine',
      softBox([RIGHT - LEFT - 0.9, 0.035, 0.16], [middle, 3.56, z], 0.004),
      PALETTE.linen,
    );
    base.box([RIGHT - LEFT - 0.8, 0.05, 0.24], [middle, 3.6, z], GRAY);
  }
}
