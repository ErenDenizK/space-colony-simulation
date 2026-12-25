import {
  type BufferGeometry,
  type Color,
  ConeGeometry,
  Matrix4,
  SphereGeometry,
  Vector3,
} from 'three';
import type { HomeDescription } from '../../homes/description';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, rod, softBox, turned } from '../../kit/shapes';
import { addStool } from '../house/room';
import { byWeight, type Form, type House } from './form';
import { cane, type Hole, holeOf, lashing, sheet, ticks } from './shapes';
import {
  addCushion,
  addFruit,
  addMattress,
  addOpenBook,
  addRadio,
  at,
  book,
  drape,
  jar,
  mug,
  plant,
  pot,
  uprightPlant,
} from './things';
import { BIRCH, CANE, CORD, FIRED, SAGE, vary } from './tints';
import { basket, wallTone } from './walls';

type Stand = HomeDescription['stands'][number];

/** Places that the lamps, the people, and the furniture share. */
export interface RoomPlan {
  table: { x: number; z: number; high: number };
  lamp: Vector3;
  /** All lamps in the living room, the one over the table first. */
  lamps: Vector3[];
  stands: Stand[];
}

export function planRoom(form: Form): RoomPlan {
  const { window, floor, room, wishes } = form;
  const w = window.x;
  const stand = (x: number, z: number, heading: number, more: Partial<Stand> = {}): Stand => ({
    at: [x, floor, z],
    heading,
    seated: false,
    ...more,
  });
  if (!wishes.isBorn) {
    const table = { x: w - 0.2, z: -0.42, high: 0.74 };
    const lamp = at(table.x + 0.12, floor + 1.92, table.z);
    return {
      table,
      lamp,
      lamps: [
        lamp,
        at(w - 1.75, floor + 1.72, -1.72),
        at(w + 0.9, floor + 1.32, -1.62),
        at(w + 1.75, floor + 1.7, -0.6),
        at(w - 0.95, floor + 2.1, 0.45),
      ],
      stands: [
        stand(w - 0.42, 0.62, -0.5, { task: 'plant' }),
        stand(w - 1.02, -0.32, 0.75, { seated: true }),
        stand(w + 0.92, -0.32, -0.35, { seated: true }),
        stand(w + 0.32, 0.5, 0.15, { low: true }),
        stand(w - 0.25, -1.16, 0.05, { task: 'table' }),
        stand(w + 0.74, -1.12, -0.1),
        stand(w - 1.62, -0.92, 0.45, { seated: true }),
      ],
    };
  }
  const table = { x: w - 0.25, z: -0.5, high: 0.74 };
  const hang = byWeight(wishes, 2.05, 1.95, 1.9);
  const lamp = at(table.x + 0.1, floor + hang, table.z);
  const bed = nicheOf(form).y0 - floor;
  return {
    table,
    lamp,
    lamps: [
      lamp,
      at(table.x + 0.42, floor + hang + 0.22, table.z - 0.12),
      at(table.x - 0.24, floor + hang + 0.3, table.z + 0.1),
      at(w - 1.9, floor + bed + 0.86, room.back - 0.55),
      at(w + 1.15, floor + 1.72, room.back + 0.32),
    ],
    stands: [
      stand(w - 0.5, 0.36, -0.5, { task: 'plant' }),
      stand(w - 0.98, -0.42, 0.75, { seated: true }),
      stand(w + 0.78, -0.4, -0.4, { seated: true }),
      stand(w + 0.3, 0.36, 0.15, { low: true }),
      stand(w - 0.3, -1.22, 0.05, { task: 'table' }),
      stand(w + 0.42, -1.18, -0.05),
      // The bench at the wall shows only through a wide window.
      ...(window.width > 2.4 ? [stand(w - 1.98, -0.66, 0.9, { seated: true })] : []),
    ],
  };
}

/** What stands on a floor, for the soft shade below it: middle, half sizes, and strength. */
type Footprint = readonly [x: number, z: number, halfX: number, halfZ: number, dark: number];

/** Boards toward the window, darker where something stands on them. */
function addBoards(
  { parts, form, random }: House,
  color: Color,
  wide: number,
  prints: readonly Footprint[],
): void {
  const { room, floor } = form;
  const count = Math.round((room.right - room.left) / wide);
  const zs = ticks(room.back, room.front, 0.12);
  for (let i = 0; i < count; i += 1) {
    const [a, b] = [
      lerp(room.left, room.right, i / count),
      lerp(room.left, room.right, (i + 1) / count),
    ];
    const own = vary(color, 0.07, random);
    parts.add(
      'room',
      gridSurface(
        zs.map((z) => [at(a + 0.004, floor, z), at(b - 0.004, floor, z)]),
        { flip: true },
      ),
      (p) =>
        prints.reduce((tone, [x, z, hx, hz, dark]) => {
          const away = Math.hypot(
            Math.max(0, Math.abs(p.x - x) - hx),
            Math.max(0, Math.abs(p.z - z) - hz),
          );
          return shade(tone, 1 - dark * Math.max(0, 1 - away / 0.4) ** 2);
        }, own),
    );
  }
  parts.add(
    'room',
    gridSurface(
      [
        [at(room.left, floor - 0.01, room.back), at(room.right, floor - 0.01, room.back)],
        [at(room.left, floor - 0.01, room.front), at(room.right, floor - 0.01, room.front)],
      ],
      { flip: true },
    ),
    shade(color, 0.3),
  );
}

const print = (x: number, z: number, hx: number, hz: number, dark = 0.55): Footprint => [
  x,
  z,
  hx,
  hz,
  dark,
];

/** The cabin inside: curved lining of the ship, crates for a kitchen, and what fit in one trunk. */
export function addLandedRoom(house: House, plan: RoomPlan): void {
  const { parts, form, random } = house;
  const { room, floor, window, others } = form;
  const w = window.x;
  const high = floor + 2.4;
  const { table } = plan;
  const wall = blend(PALETTE.lining, PALETTE.linen, 0.3);
  addBoards(house, shade(BIRCH, 0.82), 0.19, [
    print(table.x, table.z, 0.2, 0.2, 0.5),
    print(w + 0.75, -1.7, 1.3, 0.2, 0.65),
    print(w - 1.75, -1.45, 0.8, 0.45, 0.6),
    print(w - 1.02, -0.32, 0.12, 0.12, 0.4),
    print(w + 0.95, -0.35, 0.2, 0.2, 0.5),
    print(w - 1.0, 0.7, 0.1, 0.1, 0.5),
  ]);
  // One lining from the front wall over the ceiling to the back wall.
  const holes: Hole[] = [window, ...others].map((o) => holeOf(o, 0.05));
  const xs = ticks(
    room.left,
    room.right,
    0.45,
    holes.flatMap(({ x0, x1 }) => [x0, x1]),
  );
  const corner = 0.42;
  const ys = ticks(
    floor,
    high - corner,
    0.3,
    holes.flatMap(({ y0, y1 }) => [y0, y1]),
  );
  const front = ys.map((y): [number, number] => [room.front, y]);
  const arc = (z: number, from: number): [number, number][] =>
    Array.from({ length: 7 }, (_, i) => {
      const angle = from + ((i / 6) * Math.PI) / 2;
      return [z + Math.cos(angle) * corner, high - corner + Math.sin(angle) * corner];
    });
  const section = [
    ...front.slice(0, -1),
    ...arc(room.front - corner, 0),
    ...arc(room.back + corner, Math.PI / 2),
    [room.back, floor + 1] as [number, number],
    [room.back, floor] as [number, number],
  ];
  parts.add(
    'room',
    gridSurface(
      section.map(([z, y]) => xs.map((x) => at(x, y, z))),
      {
        flip: true,
        keep: (r, c) => {
          if (r >= front.length - 1) return true;
          const [x, y] = [(xs[c]! + xs[c + 1]!) / 2, (section[r]![1] + section[r + 1]![1]) / 2];
          return !holes.some((h) => x > h.x0 && x < h.x1 && y > h.y0 && y < h.y1);
        },
      },
    ),
    wall,
  );
  for (const [x, flip] of [
    [room.left, false],
    [room.right, true],
  ] as const)
    parts.add(
      'room',
      gridSurface(
        [0, 0.5, 1].map((v) =>
          ticks(room.back, room.front, 0.5).map((z) => at(x, lerp(floor, high, v), z)),
        ),
        { flip: !flip },
      ),
      blend(wall, SAGE, 0.35),
    );
  // Ribs of the hull, painted like the wall.
  for (const x of [w - 1.36, w + 1.36, w + 2.9]) {
    if (x > room.right - 0.1) continue;
    const rib = section
      .slice(front.length - 2)
      .map(([z, y]) =>
        at(
          x,
          Math.min(y, high - 0.02),
          Math.max(room.back + 0.025, Math.min(room.front - 0.025, z)),
        ),
      );
    parts.add('room', cane(rib, 0.035, 7, 1), blend(SAGE, PALETTE.linen, 0.2));
  }
  addShipKitchen(house, w);
  addBerth(house, w);
  addRoundTable(house, plan);
  addStool(parts, at(w - 1.02, floor, -0.32), 0.6);
  addCrewSeat(house, at(w + 0.95, floor, -0.38), -0.35);

  // Things at the window: a tall plant from the first seeds, a radio that hears the ship.
  pot(parts, at(w - 0.95, floor, 0.68), 0.17, 0.3, PALETTE.clay);
  plant(parts, at(w - 0.95, floor + 0.27, 0.68), {
    leaves: 13,
    height: 0.98,
    reach: 0.42,
    width: 0.055,
    droop: 0.22,
    seed: random() * 6,
  });
  const sill = window.y - window.height / 2 + 0.005;
  addRadio(parts, at(w + 0.3, sill, room.front + 0.2));
  pot(parts, at(w + 0.82, sill, room.front + 0.2), 0.05, 0.08, PALETTE.linen);
  plant(parts, at(w + 0.82, sill + 0.07, room.front + 0.2), {
    leaves: 9,
    height: 0.13,
    reach: 0.1,
    width: 0.019,
    droop: 0.03,
    seed: 2.2,
  });
  addCat(parts, at(w - 0.28, sill, room.front + 0.2), -0.5);
  // A trunk from Earth, low enough for a child to sit on.
  parts.add(
    'room',
    softBox([0.62, 0.27, 0.4], [w + 1.3, floor + 0.15, 0.5], 0.045, [0, -0.25, 0], 2),
    PALETTE.ink,
  );
  parts.add(
    'room',
    softBox([0.64, 0.03, 0.42], [w + 1.3, floor + 0.21, 0.5], 0.01, [0, -0.25, 0]),
    PALETTE.accent,
  );
  // Rug.
  parts.add(
    'room',
    softBox([1.9, 0.012, 1.25], [table.x + 0.05, floor + 0.007, table.z + 0.1], 0.005),
    blend(PALETTE.linen, PALETTE.ink, 0.35),
  );
  parts.add(
    'room',
    softBox([1.74, 0.013, 1.09], [table.x + 0.05, floor + 0.0085, table.z + 0.1], 0.005),
    blend(PALETTE.linen, PALETTE.shell, 0.15),
  );
  // Pendant of green enamel, as in every kitchen they knew.
  const { lamp } = plan;
  parts.add(
    'room',
    rod(at(lamp.x, lamp.y + 0.15, lamp.z), at(lamp.x, high, lamp.z), 0.006, 6),
    PALETTE.ink,
  );
  parts.add(
    'room',
    turned(
      [
        [0.19, -0.02],
        [0.195, -0.01],
        [0.15, 0.06],
        [0.06, 0.12],
        [0.03, 0.17],
        [0.0, 0.17],
      ],
      lamp.toArray(),
      24,
    ),
    shade(PALETTE.leafDark, 0.95),
  );
  parts.add(
    'lantern',
    new SphereGeometry(0.06, 16, 12).translate(lamp.x, lamp.y - 0.015, lamp.z),
    PALETTE.linen,
  );
}

function addShipKitchen({ parts, form, random }: House, w: number): void {
  const { floor, room } = form;
  const z = room.back + 0.24;
  const [from, to] = [w - 0.72, w + 2.0];
  const count = 3;
  const wide = (to - from) / count;
  const green = blend(SAGE, PALETTE.leafDark, 0.25);
  for (let i = 0; i < count; i += 1) {
    const x = from + wide * (i + 0.5);
    parts.add(
      'room',
      softBox([wide - 0.02, 0.76, 0.46], [x, floor + 0.46, z], 0.045, [0, 0, 0], 2),
      green,
    );
    parts.add(
      'room',
      softBox([wide - 0.16, 0.6, 0.02], [x, floor + 0.46, z + 0.23], 0.009),
      shade(green, 1.14),
    );
    parts.add(
      'room',
      softBox([0.16, 0.025, 0.03], [x, floor + 0.7, z + 0.25], 0.008),
      PALETTE.webbing,
    );
  }
  const top = floor + 0.9;
  parts.add(
    'room',
    softBox(
      [to - from + 0.04, 0.045, 0.54],
      [(from + to) / 2, top - 0.02, z + 0.02],
      0.014,
      [0, 0, 0],
      2,
    ),
    BIRCH,
  );
  // Kettle, board, jars.
  const k = w + 0.05;
  parts.add(
    'room',
    turned(
      [
        [0.075, 0],
        [0.095, 0.02],
        [0.1, 0.07],
        [0.08, 0.14],
        [0.045, 0.165],
        [0.018, 0.17],
        [0.018, 0.19],
      ],
      [k, top, z],
      18,
    ),
    PALETTE.wool,
  );
  parts.add(
    'room',
    cane(
      [
        at(k - 0.085, top + 0.12, z),
        at(k - 0.06, top + 0.22, z),
        at(k + 0.06, top + 0.22, z),
        at(k + 0.085, top + 0.12, z),
      ],
      0.007,
      6,
      3,
    ),
    PALETTE.ink,
  );
  parts.add(
    'room',
    softBox([0.24, 0.34, 0.02], [w + 0.42, top + 0.17, room.back + 0.06], 0.008, [-0.14, 0, 0]),
    PALETTE.woodDark,
  );
  for (let i = 0; i < 4; i += 1)
    jar(
      parts,
      w + 0.72 + i * 0.13,
      top,
      z - 0.1,
      0.15 + 0.03 * ((i * 7) % 3),
      [PALETTE.clay, PALETTE.linen, PALETTE.accent, PALETTE.linen][i]!,
    );
  // Two shelves on brackets.
  const [low, up] = [floor + 1.36, floor + 1.72];
  for (const y of [low, up]) {
    parts.add(
      'room',
      softBox([2.35, 0.03, 0.22], [w + 0.6, y - 0.015, room.back + 0.13], 0.008),
      BIRCH,
    );
    for (const dx of [-0.95, 0, 0.95])
      parts.add(
        'room',
        softBox([0.025, 0.1, 0.16], [w + 0.6 + dx, y - 0.075, room.back + 0.1], 0.006),
        PALETTE.shellDark,
      );
  }
  let x = w - 0.42;
  for (const [thick, high, color] of [
    [0.032, 0.23, PALETTE.ink],
    [0.024, 0.2, PALETTE.wool],
    [0.04, 0.25, PALETTE.linen],
    [0.028, 0.22, PALETTE.leafDark],
    [0.022, 0.19, PALETTE.accent],
    [0.036, 0.24, PALETTE.clay],
    [0.026, 0.21, PALETTE.ink],
    [0.034, 0.22, PALETTE.linen],
  ] as const) {
    book(parts, [x, low + high / 2, room.back + 0.13], [thick, high, 0.15], color);
    x += thick + 0.004;
  }
  for (let i = 0; i < 3; i += 1)
    mug(parts, w + 0.35 + i * 0.13, low, room.back + 0.14, [PALETTE.linen, PALETTE.wool, SAGE][i]!);
  pot(parts, at(w + 1.0, up, room.back + 0.14), 0.07, 0.1, PALETTE.linen);
  plant(parts, at(w + 1.0, up + 0.085, room.back + 0.14), {
    leaves: 13,
    height: 0.1,
    reach: 0.22,
    width: 0.026,
    droop: 0.34,
    seed: 1 + random(),
  });
  // The planet they left, as big as an apple.
  const sea = blend(PALETTE.ink, PALETTE.linen, 0.22).offsetHSL(0, 0.18, 0.02);
  const g = at(w + 0.12, up + 0.17, room.back + 0.14);
  parts.add('room', new SphereGeometry(0.115, 26, 18).translate(g.x, g.y, g.z), (p) => {
    const q = p.clone().sub(g).divideScalar(0.115);
    const land =
      Math.sin(q.x * 4.1 + 1.2) +
      Math.sin(q.y * 3.7 - q.z * 2.9) +
      Math.cos(q.z * 4.3 + q.x * 2.2) * 0.8;
    if (Math.abs(q.y) > 0.9) return PALETTE.linen;
    return land > 0.75 ? PALETTE.leaf : sea;
  });
  parts.add(
    'room',
    turned(
      [
        [0.07, 0],
        [0.065, 0.015],
        [0.015, 0.03],
        [0.012, 0.06],
      ],
      [g.x, up, g.z],
      14,
    ),
    PALETTE.woodDark,
  );
  for (const [i, dx] of [-0.35, -0.22].entries())
    jar(parts, w + dx, up, room.back + 0.13, 0.17 - i * 0.03, i ? PALETTE.clay : PALETTE.linen);
}

/** A berth of the ship with a curtain. The picture over it shows a sea. */
function addBerth({ parts, form }: House, w: number): void {
  const { floor, room } = form;
  const [x, z] = [w - 1.78, room.back + 0.5];
  parts.add(
    'room',
    softBox([1.56, 0.34, 0.94], [x, floor + 0.18, z], 0.05, [0, 0, 0], 2),
    blend(SAGE, PALETTE.leafDark, 0.25),
  );
  addMattress(parts, [1.52, 0.17, 0.92], [x, floor + 0.42, z], PALETTE.linen);
  addMattress(parts, [1.0, 0.1, 0.96], [x + 0.24, floor + 0.485, z], PALETTE.wool);
  parts.add(
    'room',
    drape(
      [at(x - 0.24, floor + 0.51, z + 0.475), at(x + 0.72, floor + 0.51, z + 0.475)],
      at(0, 0, 1),
      0.3,
      3,
      0.012,
    ),
    PALETTE.wool,
  );
  addCushion(parts, [0.4, 0.18, 0.6], [x - 0.52, floor + 0.58, z], PALETTE.linen, [0, 0, 0.3]);
  // A sea, a beach, a sky.
  const [px, py] = [x + 0.1, floor + 1.5];
  parts.add(
    'room',
    softBox([0.66, 0.46, 0.03], [px, py, room.back + 0.02], 0.008),
    PALETTE.woodDark,
  );
  for (const [y, h, color] of [
    [0.105, 0.17, blend(PALETTE.linen, PALETTE.ink, 0.14)],
    [-0.035, 0.11, blend(PALETTE.ink, PALETTE.linen, 0.25).offsetHSL(0, 0.12, 0)],
    [-0.14, 0.1, PALETTE.rope],
  ] as const)
    parts.add('room', softBox([0.56, h, 0.01], [px, py + y, room.back + 0.038], 0.002), color);
  parts.add(
    'room',
    drape(
      [at(room.left + 0.05, floor + 2.02, z + 0.5), at(room.left + 0.42, floor + 2.02, z + 0.5)],
      at(0, 0, 1),
      1.9,
      4,
      0.035,
    ),
    PALETTE.ink,
  );
  parts.add(
    'room',
    rod(at(room.left, floor + 2.03, z + 0.5), at(w - 0.9, floor + 2.03, z + 0.5), 0.01, 6),
    PALETTE.steel,
  );
  // Reading lamp.
  parts.add(
    'lantern',
    new SphereGeometry(0.045, 12, 8).translate(w - 1.75 - 0.6, floor + 1.72, room.back + 0.13),
    PALETTE.linen,
  );
}

/** A pilot's seat has no more ship to fly. It makes a good armchair. */
function addCrewSeat({ parts }: House, foot: Vector3, turn: number): void {
  const lay = (dx: number, dz: number): [number, number] => [
    foot.x + dx * Math.cos(turn) + dz * Math.sin(turn),
    foot.z - dx * Math.sin(turn) + dz * Math.cos(turn),
  ];
  const put = (
    size: [number, number, number],
    dx: number,
    y: number,
    dz: number,
    radius: number,
    color: Color,
    tilt = 0,
  ): void => {
    const [x, z] = lay(dx, dz);
    parts.add('room', softBox(size, [x, foot.y + y, z], radius, [tilt, turn, 0], 3), color);
  };
  const red = blend(PALETTE.wool, PALETTE.clay, 0.4);
  put([0.56, 0.13, 0.52], 0, 0.385, 0, 0.055, red);
  put([0.54, 0.62, 0.13], 0, 0.72, -0.27, 0.06, red, -0.14);
  put([0.34, 0.18, 0.12], 0, 1.1, -0.33, 0.05, PALETTE.linen, -0.14);
  for (const side of [-1, 1]) {
    put([0.07, 0.05, 0.42], side * 0.31, 0.6, -0.02, 0.022, PALETTE.shellDark);
    put([0.04, 0.3, 0.05], side * 0.31, 0.46, 0.1, 0.012, PALETTE.shellDark);
    put([0.045, 0.5, 0.012], side * 0.12, 0.76, -0.19, 0.005, PALETTE.webbing, -0.14);
  }
  put([0.5, 0.05, 0.46], 0, 0.3, 0, 0.012, PALETTE.shellDark);
  put([0.1, 0.27, 0.1], 0, 0.15, 0, 0.012, PALETTE.steel);
  put([0.48, 0.04, 0.44], 0, 0.02, 0, 0.012, PALETTE.shellDark);
}

function addRoundTable({ parts, form }: House, { table }: RoomPlan): void {
  const top = form.floor + table.high;
  const { x, z } = table;
  parts.add(
    'room',
    turned(
      [
        [0.2, -0.04],
        [0.55, -0.038],
        [0.565, -0.025],
        [0.565, -0.01],
        [0.55, 0],
      ],
      [x, top, z],
      40,
    ),
    BIRCH,
  );
  parts.add(
    'room',
    turned(
      [
        [0.26, 0],
        [0.24, 0.03],
        [0.05, 0.08],
        [0.038, 0.3],
        [0.045, 0.62],
        [0.16, 0.7],
      ],
      [x, form.floor, z],
      18,
    ),
    PALETTE.shellDark,
  );
  setTable(parts, top, x, z, PALETTE.linen);
}

/** A bowl of fruit, cups, and an open book: somebody sat here a minute ago. */
function setTable(parts: House['parts'], top: number, x: number, z: number, color: Color): void {
  parts.add(
    'room',
    turned(
      [
        [0.05, 0],
        [0.09, 0.02],
        [0.135, 0.075],
        [0.128, 0.075],
        [0.08, 0.026],
      ],
      [x + 0.12, top, z - 0.14],
      20,
    ),
    color,
  );
  for (const [i, [dx, dy, dz, r]] of (
    [
      [-0.045, 0.062, -0.02, 0.043],
      [0.045, 0.06, -0.012, 0.041],
      [0.002, 0.06, 0.048, 0.039],
      [0.004, 0.112, 0.002, 0.04],
    ] as const
  ).entries())
    addFruit(parts, at(x + 0.12 + dx, top + dy, z - 0.14 + dz), r, i);
  mug(parts, x - 0.3, top, z + 0.05, color);
  mug(parts, x + 0.38, top, z + 0.12, PALETTE.ink);
  addOpenBook(parts, at(x - 0.06, top, z + 0.26), 0.2);
}

/** The room under the sweep: arches overhead, a bed in the wall, clay, cane, and cloth. */
export function addBornRoom(house: House, plan: RoomPlan): void {
  const { parts, form, random } = house;
  const { room, floor, window, others, roof, thick, wishes, frame, bays } = form;
  const w = window.x;
  const wall = wallTone(form);
  const { table } = plan;
  const lift = -thick - 0.05;
  const under = (x: number, z: number): number => roof.heightAt(x, z, lift);
  addBoards(
    house,
    wishes.weight === 2 ? blend(FIRED, PALETTE.linen, 0.12) : shade(CANE, 0.74),
    wishes.weight === 2 ? 0.36 : 0.15,
    [
      print(table.x, table.z, 0.4, 0.2, 0.45),
      print(w + 0.75, room.back + 0.25, 1.2, 0.25, 0.6),
      print(room.left + 0.2, -0.5, 0.25, 0.9, 0.55),
      print(w + 0.78, -0.4, 0.12, 0.12, 0.45),
      print(w - 0.95, 0.4, 0.12, 0.12, 0.5),
    ],
  );
  // Ceiling: a mat below the reed.
  const xs = ticks(room.left, room.right, 0.35);
  const rows = 14;
  parts.add(
    'room',
    gridSurface(
      Array.from({ length: rows + 1 }, (_, i) =>
        xs.map((x) => {
          const z = lerp(room.front + 0.05, room.back - 0.05, i / rows);
          return at(x, under(x, z), z);
        }),
      ),
      { flip: true },
    ),
    blend(CANE, PALETTE.linen, 0.45),
  );
  for (const x of bays) {
    if (x < room.left + 0.1 || x > room.right - 0.1) continue;
    const path = Array.from({ length: 13 }, (_, i) => {
      const z = lerp(room.front, room.back, i / 12);
      return at(x, under(x, z) - frame * 0.42, z);
    });
    const r = wishes.weight === 2 ? 0.17 : frame * 0.36;
    for (const dx of wishes.weight === 2 ? [0] : [-r * 0.8, r * 0.8])
      parts.add(
        'room',
        cane(
          path.map((p) => p.clone().add(at(dx, 0, 0))),
          r,
          9,
          1,
        ),
        wishes.weight === 2 ? blend(FIRED, PALETTE.linen, 0.2) : CANE,
      );
    if (wishes.weight < 2)
      for (const i of [2, 5, 8, 11])
        lashing(parts, 'room', path[i]!, path[i + 1]!.clone().sub(path[i - 1]!), r * 1.75, CORD, 3);
  }
  // Side walls, and the front from inside.
  const zs = ticks(room.back, room.front, 0.3);
  for (const [x, flip] of [
    [room.left, false],
    [room.right, true],
  ] as const)
    parts.add(
      'room',
      gridSurface(
        [0, 0.25, 0.5, 0.75, 1].map((v) => zs.map((z) => at(x, lerp(floor, under(x, z), v), z))),
        { flip: !flip },
      ),
      wall,
    );
  const holes = [window, ...others].map((o) => holeOf(o, 0.03));
  const lintel = window.y + window.height / 2 + 0.2;
  parts.add(
    'room',
    sheet(
      ticks(
        room.left,
        room.right,
        0.6,
        holes.flatMap(({ x0, x1 }) => [x0, x1]),
      ),
      ticks(
        floor,
        lintel,
        0.6,
        holes.flatMap(({ y0, y1 }) => [y0, y1]),
      ),
      holes,
      (x, y) => at(x, y, room.front),
      true,
    ),
    wall,
  );

  addBackWall(house, wall, under);
  addHearthSide(house);
  addLongTable(house, plan);
  addSeats(house, plan);

  // Plants stand where the light is, in the pots they were sown in.
  const px = w - window.width / 2 + 0.16;
  pot(parts, at(px, floor, 0.42), 0.19, 0.34, FIRED);
  if (random() > 0.45)
    plant(parts, at(px, floor + 0.3, 0.42), {
      leaves: 15,
      // Behind a small window it stays small, or nobody would see the room.
      height: window.width > 2.4 ? 1.02 : 0.78,
      reach: window.width > 2.4 ? 0.44 : 0.3,
      width: 0.055,
      droop: 0.2,
      seed: random() * 6,
    });
  else uprightPlant(parts, at(px, floor + 0.3, 0.42), random() * 3);
  const sill = window.y - window.height / 2 + 0.005;
  for (const [i, dx] of [0.62, 0.8, 0.95].entries()) {
    const foot = at(w + dx * (window.width / 2.6), sill, room.front + 0.12);
    pot(parts, foot, 0.045 + 0.008 * i, 0.07, [FIRED, PALETTE.linen, PALETTE.clay][i]!);
    plant(parts, foot.clone().add(at(0, 0.06, 0)), {
      leaves: 7,
      height: 0.12 + 0.03 * i,
      reach: 0.08,
      width: 0.017,
      droop: 0.02,
      seed: i * 2 + random(),
    });
  }
  // Blown glass over the table, three breaths of three people.
  for (const [i, lamp] of plan.lamps.slice(0, 3).entries()) {
    const radius = [0.085, 0.062, 0.07][i]!;
    parts.add(
      'lantern',
      new SphereGeometry(radius, 18, 14).translate(lamp.x, lamp.y, lamp.z),
      PALETTE.linen,
    );
    parts.add(
      'room',
      turned(
        [
          [radius * 0.55, radius * 0.75],
          [radius * 0.6, radius * 0.95],
          [0.02, radius * 1.4],
          [0.012, radius * 1.7],
        ],
        lamp.toArray(),
        14,
      ),
      FIRED,
    );
    parts.add(
      'room',
      rod(at(lamp.x, lamp.y + radius, lamp.z), at(lamp.x, under(lamp.x, lamp.z), lamp.z), 0.005, 5),
      PALETTE.ink,
    );
  }
  // A mat for the small ones, with blocks and a cart of clay.
  const [mx, mz] = [w + 0.3, 0.3];
  parts.add(
    'room',
    turned(
      [
        [0.55, 0],
        [0.56, 0.006],
        [0.55, 0.014],
      ],
      [mx, floor + 0.002, mz],
      30,
    ),
    blend(PALETTE.linen, PALETTE.accent, 0.3),
  );
  parts.add(
    'room',
    turned(
      [
        [0.4, 0.0],
        [0.4, 0.003],
      ],
      [mx, floor + 0.015, mz],
      30,
    ),
    blend(PALETTE.linen, PALETTE.ink, 0.25),
  );
  for (const [dx, dz, y, color] of [
    [0.34, 0.06, 0, PALETTE.accent],
    [0.42, 0.1, 0, PALETTE.wood],
    [0.38, 0.08, 0.075, PALETTE.ink],
  ] as const)
    parts.add(
      'room',
      softBox([0.075, 0.075, 0.075], [mx + dx, floor + 0.055 + y, mz + dz], 0.01, [0, dx * 9, 0]),
      color,
    );
}

/** Turns a flat disc at a place, so that it faces the window. */
const facing = (x: number, y: number, z: number): Matrix4 =>
  new Matrix4()
    .makeTranslation(x, y, z)
    .multiply(new Matrix4().makeRotationX(Math.PI / 2))
    .multiply(new Matrix4().makeTranslation(-x, -y, -z));

/**
 * The opening of the bed. On a light world it lies as high as one hops; on a heavy one nobody climbs.
 * It ends below the arches, which come down behind its wall.
 */
function nicheOf({ window, floor, room, roof, thick, frame, wishes }: Form): Hole {
  const [x0, x1] = [window.x - 2.28, window.x - 0.62];
  const ceiling = roof.heightAt((x0 + x1) / 2, room.back - 0.96, -thick - 0.05) - frame - 0.1;
  const high = byWeight(wishes, 1.2, 1.22, 1.12);
  const y0 = Math.max(
    floor + 0.28,
    Math.min(floor + byWeight(wishes, 1.5, 0.42, 0.28), ceiling - high),
  );
  return { x0, x1, y0, y1: Math.min(y0 + high, ceiling) };
}

/** The bed is a deep niche in the back wall, under the low end of the roof. */
function addBackWall(
  { parts, form, random }: House,
  wall: Color,
  under: (x: number, z: number) => number,
): void {
  const { room, floor, window, wishes } = form;
  const w = window.x;
  const z = room.back;
  const deep = z - 0.96;
  const niche = nicheOf(form);
  const bed = niche.y0;
  const top = Math.min(...ticks(room.left, room.right, 0.4).map((x) => under(x, z)));
  // Up to the elbow the wall is washed with clay, where backs and hands touch it.
  const washed = blend(FIRED, PALETTE.linen, 0.42);
  const dado = (p: Vector3): Color => (p.y < floor + 1.0 ? washed : wall);
  parts.add(
    'room',
    sheet(
      ticks(room.left, room.right, 0.3, [niche.x0, niche.x1]),
      ticks(floor, top, 0.3, [niche.y0, niche.y1, floor + 0.99, floor + 1.01]),
      [niche],
      (x, y) => at(x, y, z),
    ),
    dado,
  );
  parts.add(
    'room',
    gridSurface(
      [0, 1].map((v) =>
        ticks(room.left, room.right, 0.4).map((x) => at(x, lerp(top, under(x, z) + 0.05, v), z)),
      ),
    ),
    wall,
  );
  // Its rim is as thick as an arm and round, with softened corners.
  const [cx, cy, hx, hy] = [
    (niche.x0 + niche.x1) / 2,
    (niche.y0 + niche.y1) / 2,
    (niche.x1 - niche.x0) / 2,
    (niche.y1 - niche.y0) / 2,
  ];
  const loop = (grow: number, depth: number): Vector3[] =>
    Array.from({ length: 41 }, (_, i) => {
      const angle = (i / 40) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const k = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** -0.2;
      return at(cx + c * k * (hx + grow), cy + s * k * (hy + grow), depth);
    });
  const cave = blend(PALETTE.ink, PALETTE.linen, 0.17);
  parts.add(
    'room',
    gridSurface(
      [loop(0.2, z + 0.004), loop(0.05, z + 0.03), loop(-0.03, z + 0.02), loop(-0.06, z - 0.04)],
      { flip: true },
    ),
    shade(wall, 1.05),
  );
  parts.add(
    'room',
    gridSurface(
      [loop(-0.06, z - 0.04), loop(-0.03, z - 0.4), loop(-0.05, deep + 0.15), loop(-0.3, deep)],
      { flip: true },
    ),
    cave,
  );
  parts.add('room', softBox([hx * 2, hy * 2, 0.02], [cx, cy, deep], 0.005), cave);
  addMattress(parts, [hx * 2 - 0.14, 0.16, 0.86], [cx, bed + 0.12, z - 0.5], PALETTE.linen);
  const blanket = [PALETTE.accent, blend(PALETTE.wool, PALETTE.clay, 0.5), PALETTE.leafDark][
    Math.floor(random() * 3)
  ]!;
  addMattress(parts, [hx * 1.25, 0.09, 0.9], [cx + hx * 0.28, bed + 0.19, z - 0.5], blanket);
  parts.add(
    'room',
    drape(
      [at(cx - hx * 0.3, bed + 0.215, z - 0.045), at(cx + hx * 0.86, bed + 0.215, z - 0.045)],
      at(0, 0, 1),
      0.2,
      3,
      0.01,
    ),
    blanket,
  );
  addCushion(
    parts,
    [0.36, 0.16, 0.56],
    [cx - hx * 0.68, bed + 0.28, z - 0.5],
    PALETTE.linen,
    [0, 0, 0.35],
  );
  // A night light, and the moons of the place on threads.
  parts.add(
    'lantern',
    new SphereGeometry(0.05, 12, 9).translate(w - 1.9, bed + 0.86, z - 0.55),
    PALETTE.linen,
  );
  for (const [dx, dy, r] of [
    [0.12, 0.02, 0.085],
    [0.36, 0.12, 0.05],
    [0.54, -0.04, 0.062],
  ] as const) {
    parts.add(
      'room',
      turned(
        [
          [r * 0.6, -0.006],
          [r, 0],
          [r * 0.6, 0.006],
        ],
        [cx + dx, niche.y1 - 0.24 + dy, z - 0.3],
        18,
      ).applyMatrix4(facing(cx + dx, niche.y1 - 0.24 + dy, z - 0.3)),
      PALETTE.linen,
    );
    parts.add(
      'room',
      rod(at(cx + dx, niche.y1 - 0.24 + dy, z - 0.3), at(cx + dx, niche.y1, z - 0.3), 0.002, 4),
      CORD,
    );
  }
  parts.add(
    'room',
    drape(
      [
        at(niche.x1 - 0.12, niche.y1 + 0.06, z + 0.07),
        at(niche.x1 + 0.14, niche.y1 + 0.06, z + 0.07),
      ],
      at(0, 0, 1),
      hy * 2 + 0.02,
      3,
      0.03,
    ),
    shade(PALETTE.rope, 1.02),
  );
  parts.add(
    'room',
    rod(
      at(niche.x0 - 0.1, niche.y1 + 0.07, z + 0.07),
      at(niche.x1 + 0.2, niche.y1 + 0.07, z + 0.07),
      0.013,
      7,
    ),
    CANE,
  );
  addWeave(
    parts,
    at(cx, Math.min(niche.y1 + 0.62, floor + 2.12), z + 0.05),
    1.3,
    wishes.weight === 0 ? 0 : 0.44,
    random,
  );
  if (bed - floor > 0.95) {
    // One hops up here: a peg for a foot is all it takes. Below it is room for jars and baskets.
    for (const [dx, y] of [
      [-0.2, 0.52],
      [0.05, 1.02],
    ] as const)
      parts.add(
        'room',
        softBox(
          [0.34, 0.07, 0.24],
          [niche.x1 - 0.15 + dx, floor + y, z + 0.12],
          0.025,
          [0, 0, 0],
          2,
        ),
        CANE,
      );
    basket({ parts, random }, at(w - 1.95, floor, z + 0.3), 0.2, 0.34, 'room');
    basket({ parts, random }, at(w - 1.5, floor, z + 0.26), 0.16, 0.26, 'room');
  }
}

/** A bench of plastered soil for cooking, warm on top, with shelves on cords over it. */
function addHearthSide(house: House): void {
  const { parts, form, random } = house;
  const { room, floor, window, wishes } = form;
  const w = window.x;
  const [from, to] = [w - 0.32, Math.min(room.right - 0.05, w + 2.0)];
  const z = room.back + 0.26;
  const high = 0.88;
  const tone = blend(wallTone(form), FIRED, 0.28);
  const top = floor + high;
  const posts = 4;
  for (let i = 0; i < posts; i += 1)
    parts.add(
      'room',
      softBox(
        [0.16, high - 0.06, 0.5],
        [lerp(from + 0.08, to - 0.08, i / (posts - 1)), floor + (high - 0.06) / 2, z],
        0.05,
        [0, 0, 0],
        2,
      ),
      tone,
    );
  parts.add(
    'room',
    softBox([to - from - 0.05, 0.12, 0.5], [(from + to) / 2, floor + 0.05, z], 0.04, [0, 0, 0], 2),
    tone,
  );
  parts.add(
    'room',
    softBox(
      [to - from - 0.05, high, 0.04],
      [(from + to) / 2, floor + high / 2, room.back + 0.03],
      0.01,
    ),
    shade(tone, 0.6),
  );
  parts.add(
    'room',
    softBox(
      [to - from + 0.04, 0.07, 0.56],
      [(from + to) / 2, top - 0.035, z + 0.02],
      0.03,
      [0, 0, 0],
      2,
    ),
    blend(CANE, PALETTE.linen, 0.25),
  );
  for (let i = 0; i + 1 < posts; i += 1)
    basket(
      house,
      at(lerp(from + 0.08, to - 0.08, (i + 0.5) / (posts - 1)), floor + 0.11, z + 0.04),
      0.19,
      0.3 + 0.08 * (i % 2),
      'room',
    );
  // An oven like a loaf, glazed where the hand goes.
  const ox = w + 1.15;
  parts.add(
    'room',
    turned(
      [
        [0.25, 0],
        [0.26, 0.05],
        [0.235, 0.18],
        [0.16, 0.28],
        [0.06, 0.325],
        [0.05, 0.36],
        [0.03, 0.37],
      ],
      [ox, top, z - 0.02],
      24,
    ),
    blend(PALETTE.clay, PALETTE.linen, 0.22),
  );
  parts.add(
    'room',
    turned(
      [
        [0.1, 0],
        [0.09, 0.02],
      ],
      [0, 0, 0],
      16,
    )
      .rotateX(Math.PI / 2 - 0.2)
      .translate(ox, top + 0.11, z + 0.225),
    PALETTE.woodDark,
  );
  // Bowls and a tall pitcher.
  const bowl = (x: number, y: number, bz: number, r: number, color: Color): void => {
    parts.add(
      'room',
      turned(
        [
          [r * 0.45, 0],
          [r * 0.8, r * 0.2],
          [r, r * 0.58],
          [r * 0.94, r * 0.58],
          [r * 0.7, r * 0.22],
        ],
        [x, y, bz],
        20,
      ),
      color,
    );
  };
  for (let i = 0; i < 3; i += 1)
    bowl(w + 0.02, top + i * 0.03, z, 0.13 - i * 0.012, i % 2 ? PALETTE.linen : FIRED);
  parts.add(
    'room',
    turned(
      [
        [0.06, 0],
        [0.09, 0.05],
        [0.095, 0.13],
        [0.05, 0.23],
        [0.045, 0.28],
        [0.06, 0.31],
        [0.05, 0.31],
      ],
      [w + 0.4, top, z - 0.04],
      18,
    ),
    blend(PALETTE.ink, PALETTE.linen, 0.3),
  );
  const [low, up] = [floor + 1.3, floor + 1.64];
  const [sa, sb] = [w - 0.3, Math.min(to - 0.05, w + 1.55)];
  for (const y of [low, up])
    for (const dz of [0.07, 0.15, 0.23])
      parts.add(
        'room',
        rod(at(sa, y - 0.02, room.back + dz), at(sb, y - 0.02, room.back + dz), 0.024, 8),
        vary(CANE, 0.06, random),
      );
  for (const x of [sa + 0.12, sb - 0.12])
    parts.add(
      'room',
      rod(
        at(x, low - 0.05, room.back + 0.26),
        at(x, Math.min(up + 1, floor + 2.5), room.back + 0.2),
        0.009,
        6,
      ),
      CORD,
    );
  for (let i = 0; i < 6; i += 1) {
    const x = sa + 0.26 + i * 0.2;
    if (x > sb - 0.2) break;
    if (i % 3 === 1) bowl(x, low, room.back + 0.15, 0.085, PALETTE.linen);
    else
      jar(
        parts,
        x,
        low,
        room.back + 0.15,
        0.14 + 0.03 * (i % 2),
        [FIRED, PALETTE.linen, PALETTE.accent, blend(PALETTE.ink, PALETTE.linen, 0.3)][i % 4]!,
      );
  }
  basket(house, at(sa + 0.4, up, room.back + 0.16), 0.12, 0.15, 'room');
  for (const [i, color] of [PALETTE.ink, PALETTE.linen, PALETTE.accent].entries())
    parts.add(
      'room',
      softBox([0.32, 0.05, 0.18], [sa + 0.86, up + 0.03 + i * 0.05, room.back + 0.15], 0.022),
      color,
    );
  pot(parts, at(sb - 0.32, up, room.back + 0.16), 0.07, 0.1, FIRED);
  plant(parts, at(sb - 0.32, up + 0.085, room.back + 0.16), {
    leaves: 13,
    height: 0.1,
    reach: 0.22,
    width: 0.026,
    droop: 0.34,
    seed: random() * 5,
  });
  void wishes;
}

/** One slab with round ends on three bundles of cane: everybody eats here, and whoever comes by. */
function addLongTable({ parts, form }: House, { table }: RoomPlan): void {
  const { floor, wishes } = form;
  const top = floor + table.high;
  const { x, z } = table;
  const slab = wishes.weight === 2 ? 0.08 : 0.045;
  const wood = blend(PALETTE.wood, PALETTE.linen, 0.2);
  parts.add('room', softBox([1.42, slab, 0.74], [x, top - slab / 2, z], 0.02, [0, 0, 0], 2), wood);
  const legs = byWeight(wishes, 0.028, 0.04, 0.085);
  for (const side of [-1, 1])
    for (const dz of [-0.24, 0.24])
      parts.add(
        'room',
        rod(
          at(x + side * (wishes.weight === 2 ? 0.5 : 0.6), floor, z + dz * 1.15),
          at(x + side * 0.46, top - slab, z + dz * 0.8),
          legs,
          10,
        ),
        wishes.weight === 2 ? FIRED : CANE,
      );
  setTable(parts, top, x, z, blend(PALETTE.linen, PALETTE.clay, 0.12));
}

function addSeats({ parts, form, random }: House, { stands }: RoomPlan): void {
  const { floor, room } = form;
  // Stools of coiled reed.
  for (const s of stands.slice(1, 3)) {
    const [x, , z] = s.at;
    parts.add(
      'room',
      turned(
        [
          [0.18, 0],
          [0.19, 0.03],
          [0.145, 0.2],
          [0.195, 0.4],
          [0.19, 0.45],
          [0.1, 0.44],
        ],
        [x, floor, z],
        20,
      ),
      vary(blend(CANE, PALETTE.rope, 0.35), 0.08, random),
    );
    parts.add(
      'room',
      turned(
        [
          [0.165, 0],
          [0.175, 0.012],
          [0.165, 0.028],
        ],
        [x, floor + 0.435, z],
        18,
      ),
      blend(PALETTE.wool, PALETTE.clay, 0.4),
    );
  }
  // A bench along the wall, part of the wall itself.
  const long = 1.75;
  const z = -0.62;
  parts.add(
    'room',
    softBox([0.5, 0.42, long], [room.left + 0.22, floor + 0.2, z], 0.06, [0, 0, 0], 3),
    blend(wallTone(form), FIRED, 0.28),
  );
  parts.add(
    'room',
    softBox([0.46, 0.075, long - 0.12], [room.left + 0.23, floor + 0.425, z], 0.035, [0, 0, 0], 3),
    blend(PALETTE.ink, PALETTE.linen, 0.2),
  );
  addCushion(
    parts,
    [0.44, 0.15, 0.42],
    [room.left + 0.13, floor + 0.66, z - 0.5],
    PALETTE.accent,
    [0, 0, -1.2],
  );
  addCushion(
    parts,
    [0.42, 0.14, 0.4],
    [room.left + 0.13, floor + 0.65, z + 0.55],
    PALETTE.linen,
    [0, 0, -1.2],
  );
}

/** Cloth woven here. Its stripes are the layers of the hill, in the order in which they lie. */
function addWeave(
  parts: House['parts'],
  top: Vector3,
  width: number,
  high: number,
  random: () => number,
): void {
  if (high <= 0) return;
  const tones = [
    PALETTE.linen,
    FIRED,
    PALETTE.rope,
    blend(PALETTE.ink, PALETTE.linen, 0.12),
    PALETTE.accent,
    PALETTE.linen,
    blend(PALETTE.ink, PALETTE.linen, 0.3),
  ];
  parts.add(
    'room',
    rod(
      top.clone().add(at(-width / 2 - 0.07, 0, 0)),
      top.clone().add(at(width / 2 + 0.07, 0, 0)),
      0.015,
      8,
    ),
    CANE,
  );
  let y = top.y;
  const first = Math.floor(random() * tones.length);
  for (let i = 0; i < 7; i += 1) {
    const h = (high / 7) * (0.62 + 0.76 * ((i * 0.618 + 0.3) % 1));
    parts.add(
      'room',
      softBox([width, h, 0.012], [top.x, y - h / 2, top.z], 0.004),
      tones[(first + i) % tones.length]!,
    );
    y -= h;
  }
}

/** She came as four frozen cells and has never seen a bird, but she watches the window all the same. */
function addCat(parts: House['parts'], foot: Vector3, turn: number): void {
  const gray = blend(PALETTE.shellDark, PALETTE.ink, 0.35);
  const body = turned(
    [
      [0.06, 0],
      [0.085, 0.02],
      [0.09, 0.08],
      [0.07, 0.17],
      [0.045, 0.24],
      [0.03, 0.27],
    ],
    [0, 0, 0],
    16,
  );
  body.computeVertexNormals();
  const put = (geometry: BufferGeometry, color: Color = gray): void => {
    parts.add('room', geometry.rotateY(turn).translate(foot.x, foot.y, foot.z), color);
  };
  put(body.scale(1, 1, 1.25));
  put(new SphereGeometry(0.052, 14, 10).scale(1, 0.9, 0.95).translate(0, 0.295, 0.02));
  for (const side of [-1, 1]) {
    put(new ConeGeometry(0.02, 0.05, 6).rotateZ(-side * 0.25).translate(side * 0.03, 0.352, 0.012));
    put(new SphereGeometry(0.02, 8, 6).scale(1, 0.7, 1.5).translate(side * 0.035, 0.012, 0.1));
    put(rod(at(side * 0.028, 0.02, 0.085), at(side * 0.022, 0.15, 0.06), 0.017, 8));
  }
  put(
    cane(
      [at(0.05, 0.02, -0.08), at(0.14, 0.018, -0.05), at(0.15, 0.018, 0.05), at(0.09, 0.02, 0.12)],
      0.014,
      7,
    ),
  );
}
