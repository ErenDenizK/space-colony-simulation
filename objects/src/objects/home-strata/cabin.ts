import { type BufferGeometry, Color, SphereGeometry, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  type PartBin,
  place,
  profileRing,
  rod,
  softBox,
  turned,
} from '../../kit/shapes';
import type { Form } from './form';
import { BIRCH, from, Furnisher } from './furniture';

/** The room of the landed is a box, as rooms are on Earth: 2.45 m high, lined with boards of crates. */
export const CABIN = { left: -3.0, right: 1.75, front: -0.5, back: -3.7, high: 2.45 };
/** The table, and the lamp over it. */
export const TABLE: [x: number, z: number] = [-0.3, -2.0];
export const CABIN_LAMP: [number, number, number] = [-0.4, 1.86, -1.95];
export const CHAIRS = { left: [-1.32, -1.85], right: [0.62, -1.62] } as const;
export const BUNK = { x: -2.35, z: -2.78, top: 0.46 };
const COOL = blend(PALETTE.shell, PALETTE.linen, 0.26);

export function addCabin(
  parts: PartBin,
  form: Form,
  random: () => number,
): { lantern: Vector3; den: Vector3 } {
  const { glass, floor } = form;
  const origin = from(glass.x, floor, glass.z);
  const kit = new Furnisher(parts, origin);
  addLining(kit, form);
  addTable(kit);
  addKitchen(kit);
  addBunk(kit);
  addSill(kit, form, random);
  // An enamel shade, as over any kitchen table at home.
  const [x, y, z] = CABIN_LAMP;
  const green = blend(PALETTE.leafDark, PALETTE.ink, 0.35);
  kit.turned(
    [
      [0.21, -0.02],
      [0.215, -0.005],
      [0.205, 0.022],
      [0.185, 0.053],
      [0.15, 0.088],
      [0.105, 0.118],
      [0.06, 0.137],
      [0.045, 0.15],
      [0.04, 0.2],
      [0.012, 0.21],
    ],
    [x, y, z],
    green,
    28,
  );
  kit.add(
    gridSurface(
      [
        [0.205, -0.012],
        [0.165, 0.06],
        [0.08, 0.115],
        [0.002, 0.12],
      ].map(([r, dy]) =>
        Array.from({ length: 28 }, (_, i) =>
          from(
            x + Math.cos((i / 28) * Math.PI * 2) * r!,
            y + dy!,
            z + Math.sin((i / 28) * Math.PI * 2) * r!,
          ),
        ),
      ),
      { closed: true, flip: true },
    ),
    PALETTE.linen,
  );
  kit.add(new SphereGeometry(0.052, 16, 12).translate(x, y + 0.01, z), PALETTE.linen, 'lantern');
  kit.bar([x, y + 0.2, z], [x, CABIN.high, z], 0.005, PALETTE.ink, 5);
  const den = addStore(parts, form);
  return { lantern: origin.clone().add(from(x, y - 0.06, z)), den };
}

function addLining(kit: Furnisher, form: Form): void {
  const { left, right, front, back, high } = CABIN;
  const wall = blend(PALETTE.lining, PALETTE.linen, 0.25);
  const panel = (rows: Vector3[][], color: Color): unknown => kit.add(gridSurface(rows), color);
  const grid = (at: (u: number, v: number) => Vector3): Vector3[][] =>
    Array.from({ length: 9 }, (_, r) => Array.from({ length: 13 }, (_c, c) => at(c / 12, r / 8)));
  const [w, d] = [right - left, front - back];
  panel(
    grid((u, v) => from(left + w * u, high * v, back)),
    wall,
  );
  panel(
    grid((u, v) => from(left, high * v, front - d * u)),
    wall,
  );
  panel(
    grid((u, v) => from(right, high * v, back + d * u)),
    wall,
  );
  panel(
    grid((u, v) => from(left + w * u, high, back + d * v)),
    shade(wall, 0.96),
  );
  // The front wall leaves the window free.
  const { window } = form;
  const [low, top] = [window.y - window.b - form.floor, window.y + window.b - form.floor];
  for (const [x0, x1, y0, y1] of [
    [left, -window.a, 0, high],
    [window.a, right, 0, high],
    [-window.a, window.a, 0, low],
    [-window.a, window.a, top, high],
  ] as const)
    panel(
      grid((u, v) => from(x1 - (x1 - x0) * u, y0 + (y1 - y0) * v, front)),
      wall,
    );
  // Panels from the hold, with a batten over each joint, and a skirting board: a room as on Earth.
  for (const x of [-1.75, -0.45, 0.85])
    kit.box([0.07, high, 0.02], [x, high / 2, back + 0.01], shade(wall, 0.9), 0.006);
  kit.box([w, 0.1, 0.024], [(left + right) / 2, 0.05, back + 0.012], BIRCH, 0.008);
  kit.box([0.024, 0.1, d], [left + 0.012, 0.05, (front + back) / 2], BIRCH, 0.008);
  for (const z of [-1.3, -2.45])
    kit.box([w, 0.13, 0.11], [(left + right) / 2, high - 0.05, z], PALETTE.shell, 0.02);
  for (let i = 0; i < 12; i += 1)
    kit.box(
      [w, 0.05, d / 12 - 0.005],
      [(left + right) / 2, -0.025, back + (d * (i + 0.5)) / 12],
      shade(BIRCH, 0.62 + 0.09 * Math.sin(i * 2.7)),
      0.006,
    );
  kit.box([2.3, 0.014, 1.6], [-0.45, 0.007, -1.95], PALETTE.wool, 0.006);
  kit.box(
    [2.1, 0.016, 1.4],
    [-0.45, 0.008, -1.95],
    blend(PALETTE.linen, PALETTE.wool, 0.18),
    0.006,
  );
  for (const dx of [-0.8, 0.8])
    kit.box([0.05, 0.018, 1.4], [-0.45 + dx, 0.0085, -1.95], PALETTE.ink, 0.006);
}

/** A chair with four legs and a back. It was drawn from memory, and it is a little too heavy. */
function addChair(
  kit: Furnisher,
  [x, z]: readonly [number, number],
  turn: number,
  color: Color,
): void {
  const put = (geometry: BufferGeometry, paint: Color): unknown =>
    kit.add(place(geometry, [x, 0, z], [0, turn, 0]), paint);
  put(softBox([0.42, 0.035, 0.4], [0, 0.435, 0], 0.012, [0, 0, 0], 2), color);
  for (const [dx, dz] of [
    [-0.18, -0.17],
    [0.18, -0.17],
    [-0.18, 0.17],
    [0.18, 0.17],
  ] as const)
    put(rod(from(dx * 1.12, 0, dz * 1.12), from(dx, 0.43, dz), 0.016, 8), color);
  for (const dx of [-0.17, 0.17])
    put(rod(from(dx, 0.43, -0.17), from(dx * 0.95, 0.86, -0.23), 0.015, 8), color);
  for (const y of [0.62, 0.8])
    put(
      softBox([0.38, 0.09, 0.018], [0, y, -0.2 - (y - 0.62) * 0.14], 0.0085, [-0.13, 0, 0]),
      color,
    );
}

function addTable(kit: Furnisher): void {
  const [x, z] = TABLE;
  const top = 0.74;
  // The lid of a crate, turned over, with its rim still on.
  kit.box([1.36, 0.04, 0.8], [x, top - 0.02, z], BIRCH, 0.014, [0, 0, 0], 2);
  kit.box([1.26, 0.05, 0.7], [x, top - 0.06, z], PALETTE.shell, 0.012);
  for (const dx of [-0.57, 0.57])
    for (const dz of [-0.29, 0.29])
      kit.box(
        [0.055, top - 0.05, 0.055],
        [x + dx, (top - 0.05) / 2, z + dz],
        shade(BIRCH, 0.86),
        0.01,
      );
  kit.mug([x - 0.38, top, z + 0.14], PALETTE.linen).mug([x + 0.42, top, z - 0.06], PALETTE.ink);
  kit.bowl([x + 0.06, top, z - 0.08], 0.135, 0.075, PALETTE.linen);
  for (const [i, [dx, dy, dz]] of (
    [
      [-0.045, 0.062, -0.02],
      [0.045, 0.06, -0.012],
      [0.002, 0.06, 0.048],
      [0.004, 0.112, 0.002],
    ] as const
  ).entries())
    kit.fruit(
      [x + 0.06 + dx, top + dy, z - 0.08 + dz],
      0.041,
      blend(PALETTE.accent, PALETTE.wool, 0.15 + 0.2 * i),
    );
  kit
    .book([x - 0.1, top + 0.012, z + 0.24], [0.22, 0.02, 0.16], PALETTE.ink, [0, 0.3, 0])
    .book([x - 0.1, top + 0.03, z + 0.24], [0.17, 0.016, 0.13], PALETTE.wool, [0, 0.05, 0]);
  addChair(kit, CHAIRS.left, 1.2, BIRCH);
  addChair(kit, CHAIRS.right, -0.75, BIRCH);
}

function addKitchen(kit: Furnisher): void {
  const z = CABIN.back + 0.25;
  const top = 0.9;
  for (let i = 0; i < 3; i += 1) {
    const x = -0.75 + i * 0.86;
    kit.box([0.84, 0.76, 0.46], [x, 0.48, z], COOL, 0.05, [0, 0, 0], 2);
    kit.add(
      profileRing(
        { width: 0.68, height: 0.6, radius: 0.07, cornerSteps: 5 },
        [
          [0, 0],
          [-0.006, 0.01],
          [-0.02, 0.012],
        ],
        (px, py, pz) => from(x + px, 0.48 + py, z + 0.23 + pz),
        { capEnd: true, orient: false },
      ),
      shade(COOL, 1.12),
    );
    kit.box([0.16, 0.022, 0.02], [x, 0.7, z + 0.255], PALETTE.accent, 0.009);
  }
  kit.box([2.62, 0.045, 0.52], [0.11, top - 0.02, z + 0.01], PALETTE.linen, 0.012, [0, 0, 0], 2);
  // Kettle, jars, a board: they came in the first hold.
  kit.turned(
    [
      [0.075, 0],
      [0.095, 0.02],
      [0.1, 0.07],
      [0.08, 0.14],
      [0.045, 0.165],
      [0.018, 0.17],
      [0.018, 0.19],
    ],
    [-0.5, top, z],
    PALETTE.wool,
  );
  kit.bar([-0.41, top + 0.06, z + 0.02], [-0.34, top + 0.14, z + 0.04], 0.012, PALETTE.wool);
  for (const [i, color] of [PALETTE.clay, PALETTE.linen, PALETTE.accent].entries()) {
    const h = 0.17 - i * 0.025;
    kit.turned(
      [
        [0.04, 0],
        [0.047, 0.01],
        [0.047, h * 0.75],
        [0.034, h * 0.88],
      ],
      [0.2 + i * 0.12, top, z - 0.08],
      color,
      14,
    );
    kit.turned(
      [
        [0.037, h * 0.88],
        [0.037, h],
      ],
      [0.2 + i * 0.12, top, z - 0.08],
      PALETTE.woodDark,
      14,
    );
  }
  kit.box([0.3, 0.02, 0.2], [0.82, top + 0.012, z + 0.03], PALETTE.woodDark, 0.006, [0, 0.2, 0]);
  // Books from Earth on a board, and the sea in a frame.
  const shelf = 1.48;
  kit.box([1.5, 0.03, 0.21], [0.45, shelf - 0.015, CABIN.back + 0.12], BIRCH, 0.008);
  for (const x of [-0.2, 1.1])
    kit.box([0.03, 0.16, 0.18], [x, shelf - 0.1, CABIN.back + 0.1], PALETTE.shellDark, 0.008);
  const spines: [number, number, Color][] = [
    [0.034, 0.23, PALETTE.ink],
    [0.024, 0.2, PALETTE.wool],
    [0.04, 0.25, PALETTE.linen],
    [0.028, 0.22, PALETTE.leafDark],
    [0.022, 0.19, PALETTE.accent],
    [0.036, 0.24, PALETTE.clay],
    [0.03, 0.21, PALETTE.ink],
    [0.026, 0.23, PALETTE.shell],
  ];
  let x = -0.18;
  for (const [thick, height, color] of spines) {
    kit.book([x + thick / 2, shelf + height / 2, CABIN.back + 0.12], [thick, height, 0.15], color);
    x += thick + 0.004;
  }
  kit.book(
    [x + 0.05, shelf + 0.105, CABIN.back + 0.12],
    [0.03, 0.22, 0.15],
    PALETTE.linen,
    [0, 0, 0.24],
  );
  kit.pot([0.62, shelf, CABIN.back + 0.12], 0.065, 0.1, PALETTE.clay);
  kit.plant([0.62, shelf + 0.085, CABIN.back + 0.12], {
    leaves: 11,
    height: 0.1,
    reach: 0.2,
    width: 0.026,
    droop: 0.26,
    seed: 1.3,
  });
  kit
    .mug([0.88, shelf, CABIN.back + 0.12], PALETTE.linen)
    .mug([1.0, shelf, CABIN.back + 0.12], PALETTE.wool);
  addPicture(kit);
}

/** Sea, a shore, and a sun behind haze, painted by somebody who has seen them. */
function addPicture(kit: Furnisher): void {
  const [x, y] = [-1.1, 1.62];
  const z = CABIN.back + 0.024;
  kit.box([0.62, 0.46, 0.026], [x, y, z], PALETTE.woodDark, 0.008);
  kit.box([0.55, 0.39, 0.006], [x, y, z + 0.0125], PALETTE.linen, 0.002);
  const layer = (y0: number, y1: number, color: Color): unknown =>
    kit.box([0.47, y1 - y0, 0.004], [x, y + (y0 + y1) / 2, z + 0.0165], color, 0.001);
  layer(0.02, 0.155, blend(PALETTE.ink, PALETTE.linen, 0.72));
  layer(-0.075, 0.02, blend(PALETTE.ink, PALETTE.leafDark, 0.15));
  layer(-0.155, -0.075, blend(PALETTE.rope, PALETTE.accent, 0.3));
  kit.add(
    place(
      turned(
        [
          [0.032, 0],
          [0.032, 0.003],
        ],
        [0, 0, 0],
        20,
      ),
      [x + 0.1, y + 0.085, z + 0.0185],
      [Math.PI / 2, 0, 0],
    ),
    PALETTE.linen,
  );
}

/** A bed of two crates along the wall, with drawers below and a blanket from home. */
function addBunk(kit: Furnisher): void {
  const { x, z, top } = BUNK;
  kit.box([1.24, top - 0.16, 1.8], [x, (top - 0.16) / 2, z], COOL, 0.04, [0, 0, 0], 2);
  kit.box([1.2, 0.17, 1.78], [x, top - 0.085, z], PALETTE.linen, 0.07, [0, 0, 0], 2);
  kit.box([1.25, 0.1, 1.12], [x, top - 0.035, z + 0.33], PALETTE.ink, 0.045, [0, 0, 0], 2);
  kit.box([1.255, 0.105, 0.09], [x, top - 0.033, z + 0.5], PALETTE.accent, 0.045, [0, 0, 0], 2);
  kit.box([1.255, 0.105, 0.09], [x, top - 0.033, z + 0.68], PALETTE.linen, 0.045, [0, 0, 0], 2);
  kit.cushion([0.6, 0.17, 0.38], [x, top + 0.08, z - 0.6], PALETTE.linen, [0.25, 0, 0]);
  // A reading lamp and a string of cards from people who stayed behind.
  kit.box([0.02, 0.1, 0.1], [CABIN.left + 0.02, 1.4, z - 0.3], PALETTE.shellDark, 0.008);
  kit.add(
    new SphereGeometry(0.05, 14, 10).translate(CABIN.left + 0.12, 1.38, z - 0.3),
    PALETTE.linen,
    'lantern',
  );
  const colors = [
    PALETTE.linen,
    PALETTE.wool,
    blend(PALETTE.ink, PALETTE.linen, 0.4),
    PALETTE.accent,
    PALETTE.linen,
  ];
  for (const [i, color] of colors.entries())
    kit.box(
      [0.11, 0.08, 0.004],
      [-2.72 + i * 0.17, 1.5 - 0.03 * Math.sin((i / 4) * Math.PI), CABIN.back + 0.02],
      color,
      0.001,
      [0, 0, 0.08 * Math.sin(i * 2.4)],
    );
}

function addSill(kit: Furnisher, form: Form, random: () => number): void {
  const low = form.window.y - form.window.b - form.floor;
  kit.pot([-0.86, low, -0.26], 0.1, 0.16, PALETTE.clay);
  kit.plant([-0.86, low + 0.14, -0.26], {
    leaves: 14,
    height: 0.56,
    reach: 0.36,
    width: 0.048,
    droop: 0.2,
    seed: 0.4 + random() * 3,
  });
  kit.pot([-0.56, low, -0.2], 0.055, 0.085, PALETTE.linen);
  kit.plant([-0.56, low + 0.075, -0.2], {
    leaves: 9,
    height: 0.16,
    reach: 0.11,
    width: 0.02,
    droop: 0.03,
    seed: 2.2,
  });
  kit
    .book([0.42, low + 0.016, -0.24], [0.2, 0.03, 0.15], PALETTE.wool, [0, 0.3, 0])
    .mug([0.42, low + 0.031, -0.24], PALETTE.linen);
  // Curtains, although nobody ever walks past, and the sun is weak.
  const top = form.window.y + form.window.b - form.floor + 0.12;
  const [a, z] = [form.window.a, CABIN.front - 0.09];
  kit.bar([-a - 0.3, top, z], [a + 0.3, top, z], 0.012, PALETTE.woodDark);
  const cloth = blend(PALETTE.wool, PALETTE.linen, 0.62);
  kit.drape([-a - 0.24, top, z], [-a + 0.05, top, z], 1.6, 3, 0.03, cloth);
  kit.drape([a - 0.05, top, z], [a + 0.24, top, z], 1.6, 3, 0.03, cloth);
  // Low things in front: a crate of toys and a cushion on the floor.
  kit.box([0.42, 0.3, 0.32], [-1.95, 0.15, -0.95], COOL, 0.03, [0, 0.2, 0], 2);
  kit.box([0.36, 0.02, 0.26], [-1.95, 0.296, -0.95], shade(COOL, 0.45), 0.004, [0, 0.2, 0]);
  kit
    .fruit([-2.0, 0.34, -0.98], 0.075, PALETTE.wool)
    .box([0.09, 0.09, 0.09], [-1.85, 0.33, -0.92], PALETTE.accent, 0.008, [0.3, 0.5, 0.2]);
}

/** The store behind the portholes: coats, a shelf, and a lamp of its own. */
function addStore(parts: PartBin, form: Form): Vector3 {
  const { glass, floor, small } = form;
  const [left, right] = [glass.x + CABIN.right + 0.15, glass.x + small.at(-1)!.s + 0.54];
  const middle = (left + right) / 2;
  const kit = new Furnisher(parts, from(middle, floor, glass.z), 'den');
  const half = (right - left) / 2;
  const [front, back, high] = [-0.44, -1.7, 2.1];
  const face = (a: Vector3, b: Vector3, c: Vector3): unknown =>
    kit.add(
      gridSurface(
        Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 8 }, (_c, i) =>
            a
              .clone()
              .addScaledVector(b, i / 7)
              .addScaledVector(c, r / 5),
          ),
        ),
      ),
      blend(PALETTE.lining, PALETTE.linen, 0.2),
    );
  face(from(-half, 0, back), from(2 * half, 0, 0), from(0, high, 0));
  face(from(-half, 0, front), from(0, 0, back - front), from(0, high, 0));
  face(from(half, 0, back), from(0, 0, front - back), from(0, high, 0));
  face(from(-half, high, back), from(2 * half, 0, 0), from(0, 0, front - back));
  face(from(-half, 0, front), from(2 * half, 0, 0), from(0, 0, back - front));
  kit.box([half * 2 - 0.1, 0.03, 0.26], [0, 1.18, back + 0.14], BIRCH, 0.008);
  for (let i = 0; i < 4; i += 1)
    kit.box(
      [0.2, 0.17, 0.2],
      [-half + 0.3 + i * 0.32, 1.285, back + 0.14],
      [COOL, PALETTE.clay, PALETTE.linen, COOL][i]!,
      0.02,
    );
  kit.drape([-0.2, 1.05, back + 0.12], [0.22, 1.05, back + 0.12], 0.85, 2, 0.04, PALETTE.wool);
  kit.drape([0.4, 1.05, back + 0.12], [0.75, 1.05, back + 0.12], 0.75, 2, 0.04, PALETTE.ink);
  const lamp: [number, number, number] = [0.1, 1.85, (front + back) / 2];
  kit.add(new SphereGeometry(0.06, 16, 12).translate(...lamp), PALETTE.linen, 'lantern');
  kit.bar([0.1, 1.85, lamp[2]], [0.1, high, lamp[2]], 0.005, PALETTE.ink, 5);
  return kit.origin.clone().add(from(...lamp));
}
