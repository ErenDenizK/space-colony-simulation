import { type Box3, type BufferGeometry, Color, type Matrix4, Vector3 } from 'three';
import { bakeRoomLight, solid } from './bake';
import { FLOOR_HEIGHT } from './entrance';
import {
  bar,
  bentLine,
  box,
  type Corner,
  line,
  panel,
  type PartBin,
  rim,
  roundCorners,
  roundedRectangle,
  sweep,
  turned,
} from './geometry';
import { addPlant } from './plants';

/** The living room, in the frame of its window: x to the right, z toward the court. */
const LEFT = -2.05;
const RIGHT = 1.62;
const FRONT = -1.14;
const BACK = -3.72;
const FLOOR = FLOOR_HEIGHT + 0.03;
const CEILING = 2.44;
const TABLE = { x: 0.12, z: -2.42, width: 1.3, depth: 0.74, top: FLOOR + 0.74 };

/** The middle of the lamp that hangs over the table. */
export const PENDANT = new Vector3(TABLE.x - 0.1, 1.86, TABLE.z);
/** The sleeping place: a hole in the earth behind the room, as deep as a body is wide. */
const ALCOVE = { left: -1.86, right: -0.62, bottom: 0.78, top: 2.02, depth: 0.85 };
export const ALCOVE_LAMP = new Vector3(-0.95, 1.8, BACK - 0.35);

const PLASTER = new Color(0.52, 0.375, 0.255);
/** Limewash with ground copper ore, up to where shoulders rub: the one cool field in the room. */
const LIMEWASH = new Color(0.27, 0.31, 0.24);
const DADO_TOP = 1.3;
const TIMBER = new Color(0.36, 0.19, 0.09);
const TIMBER_PALE = new Color(0.42, 0.27, 0.15);
const CREAM = new Color(0.78, 0.72, 0.6);
const MADDER = new Color(0.44, 0.1, 0.06);
const INDIGO = new Color(0.08, 0.14, 0.2);
const LEAF_GREEN = new Color(0.1, 0.23, 0.08);
const CLAY = new Color(0.5, 0.2, 0.1);
const INK = new Color(0.05, 0.05, 0.055);

const vector = (x: number, y: number, z: number) => new Vector3(x, y, z);

export function addRoom(
  bin: PartBin,
  place: Matrix4,
  random: () => number,
  opening: { width: number; height: number; cornerRadius: number; centerY: number; glass: number },
): void {
  const sillTop = opening.centerY - opening.height / 2;
  const shelfY = 1.62;
  const shelf = { left: -0.36, right: 1.46, depth: 0.24 };
  const solids: Box3[] = [
    solid(TABLE.x, TABLE.top - 0.035, TABLE.z, TABLE.width, 0.035, TABLE.depth),
    solid((shelf.left + shelf.right) / 2, shelfY - 0.03, BACK + 0.12, 1.9, 0.03, 0.24),
    solid(-0.65, FLOOR + 0.44, TABLE.z - 0.1, 0.42, 0.04, 0.42),
    solid(0.98, FLOOR + 0.44, TABLE.z + 0.1, 0.42, 0.04, 0.42),
    solid(0, sillTop - 0.05, -0.62, opening.width, 0.05, 0.9),
    solid(1.2, FLOOR, -1.72, 0.34, 0.34, 0.34),
    solid(0.68, FLOOR, BACK + 0.25, 1.55, 0.8, 0.46),
    // The top of the lamp keeps the ceiling and the tops of the walls dim.
    solid(PENDANT.x, PENDANT.y + 0.1, PENDANT.z, 0.2, 0.05, 0.2),
  ];
  const shade = bakeRoomLight(solids, PENDANT, 0.17, 0.24);
  const add = (geometry: BufferGeometry, color: Color, material = 'room') =>
    bin.add(material, geometry, color, { place, shade });

  addShell(add);
  addReveal(add, opening, sillTop);
  addTable(add);
  addChairs(add);
  addShelf(add, random, shelf, shelfY);
  addSill(add, bin, place, shade, random, sillTop, opening.width);
  addPendant(add, bin, place);
  addAlcove(bin, place);

  const pot = turned(
    [
      [0, 0],
      [0.13, 0, 0.02],
      [0.175, 0.3, 0.015],
      [0.15, 0.3, 0.01],
      [0.14, 0.26],
      [0, 0.26],
    ],
    28,
  ).translate(1.2, FLOOR, -1.72);
  add(pot, CREAM);
  addPlant(
    bin,
    'room',
    {
      position: vector(1.2, FLOOR + 0.26, -1.72),
      stems: 10,
      height: 1.3,
      leafLength: 0.42,
      leafWidth: 0.21,
      spread: 0.42,
      color: LEAF_GREEN,
    },
    random,
    { place, shade },
  );
}

type Add = (geometry: BufferGeometry, color: Color, material?: string) => void;

function addShell(add: Add): void {
  const width = RIGHT - LEFT;
  const depth = FRONT - BACK;
  const height = CEILING - FLOOR;
  add(
    panel(vector(LEFT, FLOOR, FRONT), vector(width, 0, 0), vector(0, 0, -depth)),
    TIMBER_PALE.clone().multiplyScalar(0.7),
  );
  // The back wall is laid around the hole for the bed.
  const { left, right, bottom, top } = ALCOVE;
  const dado = DADO_TOP - FLOOR;
  for (const [x, y, across, up, color] of [
    [LEFT, FLOOR, left - LEFT, dado, LIMEWASH],
    [LEFT, DADO_TOP, left - LEFT, height - dado, PLASTER],
    [right, FLOOR, RIGHT - right, dado, LIMEWASH],
    [right, DADO_TOP, RIGHT - right, height - dado, PLASTER],
    [left, FLOOR, right - left, bottom - FLOOR, LIMEWASH],
    [left, top, right - left, CEILING - top, PLASTER],
  ] as const) {
    add(panel(vector(x, y, BACK), vector(across, 0, 0), vector(0, up, 0)), color);
  }
  for (const [y, up, color] of [
    [FLOOR, dado, LIMEWASH],
    [DADO_TOP, height - dado, PLASTER],
  ] as const) {
    add(panel(vector(LEFT, y, FRONT), vector(0, 0, -depth), vector(0, up, 0)), color);
  }
  add(panel(vector(RIGHT, FLOOR, BACK), vector(0, 0, depth), vector(0, height, 0)), PLASTER);
  add(panel(vector(LEFT, CEILING, BACK), vector(width, 0, 0), vector(0, 0, depth)), PLASTER);
  // The inside of the front wall is seen only in reflections, but it stops light from leaking.
  add(panel(vector(RIGHT, FLOOR, FRONT), vector(-width, 0, 0), vector(0, 0.7, 0)), PLASTER);
  // Skirting, and a rail at the height of a hand where the plaster would otherwise be rubbed dark.
  add(
    box(width, 0.09, 0.025, 0.006, 1).translate((LEFT + RIGHT) / 2, FLOOR + 0.045, BACK + 0.012),
    TIMBER,
  );
  add(
    box(0.025, 0.09, depth, 0.006, 1).translate(LEFT + 0.012, FLOOR + 0.045, (FRONT + BACK) / 2),
    TIMBER,
  );
}

function addReveal(
  add: Add,
  opening: { width: number; height: number; cornerRadius: number; centerY: number; glass: number },
  sillTop: number,
): void {
  const { width, height, cornerRadius, centerY, glass } = opening;
  const outline = roundedRectangle(width, height, cornerRadius, 0, centerY, 5);
  const steps = [glass - 0.03, -0.32, -0.5, -0.68, -0.85, -1, FRONT];
  for (let index = 0; index < steps.length - 1; index += 1) {
    const near = steps[index] ?? 0;
    const far = steps[index + 1] ?? 0;
    const flare = (z: number) => ((glass - z) / (glass - FRONT)) * 0.07;
    add(
      rim(outline, [
        [flare(near), near],
        [flare(far), far],
      ]),
      PLASTER,
    );
  }
  // A deep board joins the window to the room: half sill, half desk, worn round in front.
  const board = sweep(
    roundCorners([
      [FRONT - 0.12, sillTop - 0.055, 0.02],
      [glass - 0.03, sillTop - 0.055],
      [glass - 0.03, sillTop + 0.004],
      [FRONT - 0.12, sillTop + 0.004, 0.025],
    ]),
    Array.from({ length: 16 }, (_, index) => ({
      origin: vector(-width / 2 - 0.1 + ((width + 0.2) * index) / 15, 0, 0),
      x: vector(0, 0, 1),
      y: vector(0, 1, 0),
      along: vector(1, 0, 0),
    })),
    { capStart: true, capEnd: true },
  );
  add(board, TIMBER_PALE.clone().multiplyScalar(0.75));
}

function addTable(add: Add): void {
  const { x, z, width, depth, top } = TABLE;
  const outline = roundedRectangle(width, depth, 0.16, 0, 0, 6);
  const lay = (geometry: BufferGeometry, y: number) =>
    geometry.rotateX(-Math.PI / 2).translate(x, y, z);
  add(
    lay(
      rim(outline, [
        [-0.03, -0.034],
        [0, -0.012, 0.01],
        [0, 0, 0.007],
        [-0.05, 0],
      ]),
      top,
    ),
    TIMBER,
  );
  add(
    panel(
      vector(x - width / 2 + 0.05, top, z + depth / 2 - 0.05),
      vector(width - 0.1, 0, 0),
      vector(0, 0, -depth + 0.1),
    ),
    TIMBER,
  );
  for (const [side, end] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const) {
    const foot = vector(x + side * (width / 2 - 0.09), FLOOR, z + end * (depth / 2 - 0.08));
    const head = vector(x + side * (width / 2 - 0.19), top - 0.03, z + end * (depth / 2 - 0.15));
    add(
      bar(line(head, foot), (t) => 0.022 - 0.008 * t, 1, 8),
      TIMBER,
    );
  }
  // Tea for two, a bowl, and a book left face down.
  add(
    turned(
      [
        [0, 0],
        [0.06, 0, 0.01],
        [0.085, 0.05, 0.03],
        [0.045, 0.115, 0.02],
        [0.03, 0.12, 0.004],
        [0.012, 0.128, 0.004],
        [0.012, 0.145, 0.008],
        [0, 0.147],
      ],
      24,
    ).translate(x - 0.18, top, z + 0.06),
    CREAM,
  );
  add(
    bar(
      bentLine(
        [
          vector(x - 0.11, top + 0.05, z + 0.08),
          vector(x - 0.05, top + 0.06, z + 0.095),
          vector(x - 0.03, top + 0.115, z + 0.1),
        ],
        0.03,
      ),
      (t) => 0.014 - 0.006 * t,
      8,
      8,
    ),
    CREAM,
  );
  const cup = () =>
    turned(
      [
        [0, 0.004],
        [0.024, 0, 0.004],
        [0.038, 0.06, 0.003],
        [0.034, 0.06, 0.002],
        [0.022, 0.012],
        [0, 0.012],
      ],
      18,
    );
  add(cup().translate(x - 0.42, top, z + 0.14), MADDER);
  add(cup().translate(x + 0.16, top, z + 0.2), CREAM);
  add(
    turned(
      [
        [0, 0],
        [0.05, 0, 0.006],
        [0.14, 0.07, 0.004],
        [0.13, 0.07, 0.004],
        [0.05, 0.016],
        [0, 0.014],
      ],
      26,
    ).translate(x + 0.36, top, z - 0.04),
    INDIGO.clone().multiplyScalar(1.8),
  );
  for (const [dx, dz, size] of [
    [0.02, 0.03, 0.043],
    [-0.055, -0.01, 0.04],
    [0.035, -0.05, 0.038],
  ] as const) {
    add(
      turned(
        [
          [0, 0],
          [size, size * 0.3, size * 0.7],
          [size * 0.8, size * 1.8, size * 0.7],
          [0, size * 1.75],
        ],
        14,
      ).translate(x + 0.36 + dx, top + 0.03, z - 0.04 + dz),
      new Color(0.62, 0.3, 0.05),
    );
  }
}

function addChairs(add: Add): void {
  const chair = (x: number, z: number, turn: number, hasCardigan: boolean) => {
    const lay = (geometry: BufferGeometry, color: Color) =>
      add(geometry.rotateY(turn).translate(x, FLOOR, z), color);
    const seat = box(0.42, 0.035, 0.42, 0.016, 1).translate(0, 0.45, 0);
    lay(seat, TIMBER_PALE);
    // One bent hoop makes both back legs and the back rest.
    const hoop = bentLine(
      [
        vector(-0.2, 0, -0.24),
        vector(-0.17, 0.9, -0.2),
        vector(0.17, 0.9, -0.2),
        vector(0.2, 0, -0.24),
      ],
      0.14,
    );
    lay(bar(hoop, 0.013, 26, 7), TIMBER);
    for (const side of [-1, 1])
      lay(
        bar(line(vector(side * 0.15, 0.44, 0.15), vector(side * 0.19, 0, 0.19)), 0.013, 1, 7),
        TIMBER,
      );
    for (const y of [0.62, 0.74])
      lay(bar(line(vector(-0.175, y, -0.21), vector(0.175, y, -0.21)), 0.009, 1, 6), TIMBER);
    if (!hasCardigan) return;
    // A cardigan thrown over the back: a folded sheet that hangs unevenly on both sides.
    const cloth = sweep(
      roundCorners(
        [
          [-0.055, 0.44, 0.02],
          [-0.03, 0.9, 0.03],
          [0.03, 0.9, 0.03],
          [0.05, 0.55, 0.02],
          [0.03, 0.55, 0.01],
          [0.015, 0.875, 0.012],
          [-0.015, 0.875, 0.012],
          [-0.035, 0.44, 0.01],
        ],
        true,
        3,
      ),
      Array.from({ length: 22 }, (_, index) => {
        const t = index / 21;
        const fold = 0.012 * Math.sin(t * 19);
        return {
          origin: vector(-0.21 + 0.42 * t, 0.028 - 0.03 * (2 * t - 1) ** 4, -0.205 + fold),
          x: vector(0, 0, -1),
          y: vector(0, 1 + 0.05 * Math.sin(t * 7), 0),
          along: vector(1, 0, 0),
        };
      }),
      { capStart: true, capEnd: true },
    );
    lay(cloth, MADDER);
  };
  chair(-0.66, TABLE.z - 0.12, Math.PI / 2 - 0.35, false);
  chair(0.98, TABLE.z + 0.08, -Math.PI / 2 - 0.3, true);
}

function addShelf(
  add: Add,
  random: () => number,
  shelf: { left: number; right: number; depth: number },
  y: number,
): void {
  const width = shelf.right - shelf.left;
  const middle = (shelf.left + shelf.right) / 2;
  const z = BACK + shelf.depth / 2;
  add(box(width, 0.032, shelf.depth, 0.008, 1).translate(middle, y - 0.016, z), TIMBER);
  for (const x of [shelf.left + 0.2, shelf.right - 0.2]) {
    add(
      bar(
        bentLine(
          [
            vector(x, y - 0.24, BACK),
            vector(x, y - 0.2, BACK + 0.02),
            vector(x, y - 0.03, BACK + 0.2),
          ],
          0.02,
        ),
        0.008,
        8,
        8,
      ),
      INK,
    );
  }
  // Books by weight, not by color; two lean because someone took one out.
  const spines = [MADDER, CREAM, INDIGO, CLAY, CREAM, TIMBER_PALE, INDIGO, MADDER, CREAM];
  let x = shelf.left + 0.12;
  spines.forEach((color, index) => {
    const thickness = 0.022 + random() * 0.026;
    const height = 0.19 + random() * 0.09;
    const book = box(thickness, height, 0.15 + random() * 0.03, 0).translate(0, height / 2, 0);
    if (index >= 7) book.rotateZ(0.2);
    add(book.translate(x + thickness / 2 + (index >= 7 ? 0.035 : 0), y, z + 0.01), color);
    x += thickness + 0.003 + (index >= 7 ? 0.02 : 0);
  });
  const jar = (at: number, radius: number, height: number, color: Color) => {
    add(
      turned(
        [
          [0, 0],
          [radius, 0, 0.012],
          [radius, height * 0.78, radius * 0.4],
          [radius * 0.62, height * 0.86, 0.006],
          [radius * 0.66, height, 0.006],
          [0, height],
        ],
        22,
      ).translate(at, y, z),
      color,
    );
  };
  jar(0.66, 0.065, 0.2, CREAM);
  jar(0.83, 0.05, 0.14, CLAY);
  jar(0.95, 0.04, 0.1, CREAM);
  // A small model of a ship, the kind one arrives with and never throws away.
  add(
    turned(
      [
        [0, 0.03],
        [0.03, 0.03, 0.008],
        [0.036, 0.12, 0.05],
        [0.012, 0.225, 0.03],
        [0, 0.24],
      ],
      20,
    ).translate(1.24, y, z),
    CREAM,
  );
  for (let index = 0; index < 3; index += 1) {
    const turn = (index * Math.PI * 2) / 3 + 0.4;
    add(
      bar(
        line(
          vector(1.24 + Math.cos(turn) * 0.025, y + 0.06, z + Math.sin(turn) * 0.025),
          vector(1.24 + Math.cos(turn) * 0.055, y + 0.004, z + Math.sin(turn) * 0.055),
        ),
        0.004,
        2,
        6,
      ),
      INK,
    );
  }
  // A low cupboard stands below, with doors that slide in one groove.
  add(box(1.55, 0.78, 0.44, 0.014, 1).translate(0.68, FLOOR + 0.41, BACK + 0.24), TIMBER_PALE);
  add(box(0.72, 0.62, 0.02, 0.008, 1).translate(0.31, FLOOR + 0.41, BACK + 0.465), TIMBER);
  add(box(0.72, 0.62, 0.02, 0.008, 1).translate(1.05, FLOOR + 0.41, BACK + 0.465), TIMBER);
  // A woven band from home hangs over it.
  const stripes = [MADDER, CREAM, INDIGO, CREAM, CLAY, CREAM, MADDER];
  stripes.forEach((color, index) => {
    add(
      box(0.36, index % 2 ? 0.02 : 0.055, 0.012, 0).translate(
        0.14,
        2.24 - index * 0.042,
        BACK + 0.012,
      ),
      color,
    );
  });
}

function addSill(
  add: Add,
  bin: PartBin,
  place: Matrix4,
  shade: ReturnType<typeof bakeRoomLight>,
  random: () => number,
  sillTop: number,
  width: number,
): void {
  const y = sillTop + 0.004;
  const pot = (x: number, z: number, radius: number, height: number, color: Color) =>
    add(
      turned(
        [
          [0, 0],
          [radius * 0.74, 0, 0.008],
          [radius, height, 0.006],
          [radius * 0.86, height, 0.005],
          [radius * 0.8, height * 0.86],
          [0, height * 0.86],
        ],
        24,
      ).translate(x, y, z),
      color,
    );
  const left = -width / 2;
  // It stands where its leaves throw their shadow out onto the court at night.
  pot(left + 0.52, -0.5, 0.085, 0.14, CLAY);
  addPlant(
    bin,
    'room',
    {
      position: vector(left + 0.52, y + 0.12, -0.5),
      stems: 11,
      height: 0.42,
      leafLength: 0.2,
      leafWidth: 0.085,
      spread: 0.2,
      color: LEAF_GREEN.clone().multiplyScalar(1.3),
    },
    random,
    { place, shade },
  );
  pot(left + 0.25, -0.42, 0.05, 0.075, CREAM);
  addPlant(
    bin,
    'room',
    {
      position: vector(left + 0.25, y + 0.06, -0.42),
      stems: 7,
      height: 0.1,
      leafLength: 0.09,
      leafWidth: 0.035,
      spread: 0.05,
      color: new Color(0.22, 0.32, 0.2),
    },
    random,
    { place, shade },
  );
  // An open notebook, a pencil, and a mug: someone sat here a moment ago.
  for (const side of [-1, 1]) {
    const page = sweep(
      roundCorners([
        [0, 0],
        [0.135, 0, 0.003],
        [0.135, 0.008, 0.003],
        [0.05, 0.017, 0.04],
        [0, 0.004],
      ]),
      [-0.1, -0.05, 0, 0.05, 0.1].map((z) => ({
        origin: vector(0, 0, z),
        x: vector(side, 0, 0),
        y: vector(0, 1, 0),
        along: vector(0, 0, 1),
      })),
      { capStart: true, capEnd: true },
    );
    add(page.rotateY(0.25).translate(0.02, y + 0.004, -0.72), CREAM.clone().multiplyScalar(0.7));
  }
  add(bar(line(vector(0.1, y + 0.022, -0.8), vector(0.2, y + 0.006, -0.62)), 0.0045, 2, 6), MADDER);
  const mug = vector(-0.26, y, -0.66);
  add(
    turned(
      [
        [0, 0],
        [0.038, 0, 0.006],
        [0.041, 0.09, 0.004],
        [0.036, 0.09, 0.003],
        [0.033, 0.07],
        [0, 0.07],
      ],
      24,
    ).translate(mug.x, mug.y, mug.z),
    INDIGO.clone().multiplyScalar(2.2),
  );
  add(
    bar(
      bentLine(
        [
          vector(mug.x - 0.038, mug.y + 0.075, mug.z),
          vector(mug.x - 0.075, mug.y + 0.072, mug.z),
          vector(mug.x - 0.07, mug.y + 0.022, mug.z),
          vector(mug.x - 0.037, mug.y + 0.018, mug.z),
        ],
        0.02,
      ),
      0.0055,
      18,
      8,
    ),
    INDIGO.clone().multiplyScalar(2.2),
  );
  // Three stones from outside, sorted by size.
  [0.036, 0.028, 0.02].forEach((size, index) => {
    const stone = turned(
      [
        [0, 0],
        [size, size * 0.2, size * 0.5],
        [size * 0.8, size * 1.1, size * 0.5],
        [0, size * 1.15],
      ],
      9,
    );
    add(
      stone
        .scale(1.25, 1, 0.9)
        .rotateY(index * 1.3)
        .translate(0.68 + index * 0.085, y, -0.36),
      index === 1 ? CREAM : CLAY.clone().multiplyScalar(0.7),
    );
  });
}

/** A paper lantern: light to carry, and it turns one small lamp into a moon over the table. */
function addPendant(add: Add, bin: PartBin, place: Matrix4): void {
  const { x, y, z } = PENDANT;
  const radius = 0.185;
  const ribs = 9;
  const corners: Corner[] = [];
  for (let rib = 0; rib <= ribs; rib += 1) {
    const angle = -Math.PI * 0.42 + (rib / ribs) * Math.PI * 0.84;
    corners.push([Math.cos(angle) * radius, Math.sin(angle) * radius * 0.86]);
    if (rib === ribs) break;
    // Between two hoops the paper bulges a little.
    const middle = angle + (Math.PI * 0.42) / ribs;
    corners.push([Math.cos(middle) * radius * 1.03, Math.sin(middle) * radius * 0.89, 0.02]);
  }
  bin.add('paper', turned(corners, 28, 1).translate(x, y, z), CREAM, { place });
  for (const end of [-1, 1]) {
    const collar = turned(
      [
        [0, -0.006],
        [radius * 0.27, -0.006, 0.004],
        [radius * 0.27, 0.006, 0.004],
        [0, 0.006],
      ],
      20,
      1,
    );
    add(collar.translate(x, y + end * radius * 0.84, z), TIMBER);
  }
  add(bar(line(vector(x, y + radius * 0.84, z), vector(x, CEILING, z)), 0.004, 2, 6), INK);
}

function addAlcove(bin: PartBin, place: Matrix4): void {
  const { left, right, bottom, top, depth } = ALCOVE;
  const width = right - left;
  const height = top - bottom;
  const back = BACK - depth;
  const solids = [
    solid((left + right) / 2, bottom, back + depth / 2, width, 0.16, depth),
    solid(left + 0.2, bottom + 0.16, back + depth / 2, 0.36, 0.1, 0.6),
  ];
  const shade = bakeRoomLight(solids, ALCOVE_LAMP, 0.06, 0.45);
  const add = (geometry: BufferGeometry, color: Color) =>
    bin.add('alcove', geometry, color, { place, shade });
  add(panel(vector(left, bottom, back), vector(width, 0, 0), vector(0, height, 0)), PLASTER);
  add(panel(vector(left, bottom, BACK), vector(0, 0, -depth), vector(0, height, 0)), PLASTER);
  add(panel(vector(right, bottom, back), vector(0, 0, depth), vector(0, height, 0)), PLASTER);
  add(panel(vector(left, top, back), vector(width, 0, 0), vector(0, 0, depth)), PLASTER);
  add(
    box(width - 0.02, 0.16, depth - 0.03, 0.05, 1).translate(
      (left + right) / 2,
      bottom + 0.08,
      back + depth / 2,
    ),
    CREAM,
  );
  // Pillow, and a blanket pushed to the foot of the bed.
  add(
    box(0.36, 0.13, 0.62, 0.06, 2)
      .rotateZ(0.55)
      .translate(right - 0.19, bottom + 0.28, back + 0.42),
    CREAM,
  );
  add(
    box(0.5, 0.1, depth - 0.01, 0.045, 1).translate(
      left + 0.27,
      bottom + 0.19,
      back + depth / 2 + 0.01,
    ),
    INDIGO.clone().multiplyScalar(2),
  );
  add(
    box(0.42, 0.09, depth - 0.06, 0.04, 2)
      .rotateZ(0.05)
      .translate(left + 0.24, bottom + 0.27, back + depth / 2 + 0.02),
    MADDER,
  );
  // A timber lip keeps the edge of the plaster whole where people climb in.
  bin.add(
    'room',
    box(width + 0.08, 0.05, 0.06, 0.015, 1).translate(
      (left + right) / 2,
      bottom - 0.02,
      BACK + 0.012,
    ),
    TIMBER,
    { place },
  );
  bin.add(
    'paper',
    turned(
      [
        [0, -0.04],
        [0.03, -0.035, 0.015],
        [0.03, 0.03, 0.01],
        [0, 0.03],
      ],
      16,
    ).translate(ALCOVE_LAMP.x + 0.1, ALCOVE_LAMP.y - 0.05, back + 0.1),
    CREAM,
    { place },
  );
}
