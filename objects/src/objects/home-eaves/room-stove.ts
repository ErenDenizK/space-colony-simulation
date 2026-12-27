import { SphereGeometry, type Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, rod, softBox, turned } from '../../kit/shapes';
import { byWeight, type House } from './form';
import { addDryBundle, addPapyrus, bowl } from './made-here';
import { type RoomPlan, STOVE } from './room-plan';
import { addBoards, addSweepShell, print } from './room-shell';
import { cane, type Hole, sheet, ticks } from './shapes';
import { addCushion, addMattress, at, drape, mug } from './things';
import { basket } from './things-outside';
import { CANE, CORD, EARTH, FIRED, REED_NEW, vary } from './tints';

/**
 * The short house has one fire, and everything turns toward it: the warm ledge, the pots that dry in
 * the wall, and the round table. Its walls are the red soil of the pit, polished with a stone.
 */
export function addStoveRoom(house: House, plan: RoomPlan): void {
  const { parts, form, random } = house;
  const { room, floor, window, wishes } = form;
  const w = window.x;
  const { table, lamp } = plan;
  const wall = blend(blend(EARTH[0], FIRED, 0.62), PALETTE.wool, 0.12);
  addBoards(house, blend(EARTH[1], PALETTE.linen, 0.25), 0.42, [
    print(table.x, table.z, 0.3, 0.3, 0.5),
    print(w + 0.2, room.back + 0.3, 1.5, 0.3, 0.6),
    print(w + STOVE, room.back + 0.5, 0.5, 0.5, 0.5),
    print(w + 1.02, 0.4, 0.15, 0.15, 0.5),
  ]);
  const under = addSweepShell(house, wall);
  addNiches(house, plan, wall, under);
  addStove(house, under);
  addRoundTable(house, plan);
  // A lamp in a basket: its light falls in stripes.
  parts.add(
    'lantern',
    new SphereGeometry(0.075, 16, 12).translate(lamp.x, lamp.y, lamp.z),
    PALETTE.linen,
  );
  for (let i = 0; i < 18; i += 1) {
    const angle = (i / 18) * Math.PI * 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const rib = [
      [0.1, 0.19],
      [0.23, 0.08],
      [0.27, -0.05],
      [0.24, -0.15],
    ].map(([r, dy]) => at(lamp.x + c * r!, lamp.y + dy!, lamp.z + s * r!));
    parts.add('room', cane(rib, 0.007, 4, 2), i % 3 ? CANE : REED_NEW);
  }
  for (const [r, dy] of [
    [0.24, -0.15],
    [0.272, -0.05],
    [0.23, 0.08],
    [0.1, 0.19],
  ] as const) {
    const ring = Array.from({ length: 25 }, (_, i) =>
      at(
        lamp.x + Math.cos((i / 24) * Math.PI * 2) * r,
        lamp.y + dy,
        lamp.z + Math.sin((i / 24) * Math.PI * 2) * r,
      ),
    );
    parts.add('room', cane(ring, 0.009, 5, 1), CANE);
  }
  parts.add(
    'room',
    rod(at(lamp.x, lamp.y + 0.19, lamp.z), at(lamp.x, under(lamp.x, lamp.z), lamp.z), 0.006, 5),
    PALETTE.ink,
  );
  addPapyrus(
    parts,
    at(w + 1.02, floor, 0.42),
    wishes.weight,
    byWeight(wishes, 1.1, 0.88, 0.62),
    random,
  );
  // The way to the beds, behind cloth.
  const dx = room.right - 0.06;
  const head = Math.min(1.95, under(dx, -1.5) - floor - 0.12);
  parts.add('room', rod(at(dx, floor + head, -1.7), at(dx, floor + head, -0.62), 0.016, 7), CANE);
  parts.add(
    'room',
    drape(
      [at(dx, floor + head, -1.66), at(dx, floor + head, -0.68)],
      at(-1, 0, 0),
      head - 0.05,
      5,
      0.035,
    ),
    blend(PALETTE.ink, PALETTE.linen, 0.22),
  );
  // Low stools of clay and a mat for the small ones, with a cart and two houses.
  for (const { at: spot } of plan.stands.filter(({ seated }) => seated).slice(1)) {
    const [x, , z] = spot;
    parts.add(
      'room',
      turned(
        [
          [0.17, 0],
          [0.19, 0.03],
          [0.14, 0.2],
          [0.2, 0.4],
          [0.19, 0.42],
          [0.001, 0.42],
        ],
        [x, floor, z],
        22,
      ),
      FIRED,
    );
    addCushion(parts, [0.36, 0.07, 0.36], [x, floor + 0.45, z], PALETTE.linen);
  }
  const [mx, mz] = [w + 0.1, 0.36];
  parts.add(
    'room',
    turned(
      [
        [0.5, 0],
        [0.51, 0.008],
        [0.48, 0.016],
        [0.001, 0.016],
      ],
      [mx, floor + 0.002, mz],
      30,
    ),
    blend(PALETTE.linen, REED_NEW, 0.4),
  );
  for (const [i, [px, pz]] of (
    [
      [-0.34, 0.1],
      [-0.26, 0.24],
      [0.3, 0.18],
    ] as const
  ).entries()) {
    parts.add(
      'room',
      softBox([0.1, 0.08, 0.08], [mx + px, floor + 0.058, mz + pz], 0.015, [0, i, 0]),
      i ? FIRED : PALETTE.accent,
    );
    parts.add(
      'room',
      turned(
        [
          [0.085, 0],
          [0.001, 0.06],
        ],
        [mx + px, floor + 0.098, mz + pz],
        4,
      ),
      REED_NEW,
    );
  }
  // On the sill: cups that wait for the next firing.
  const sill = window.y - window.height / 2 + 0.005;
  for (const [i, dx0] of [-0.36, -0.22, -0.07].entries())
    bowl(
      parts,
      at(w + dx0 * window.width, sill, room.front + 0.14),
      0.06,
      [PALETTE.linen, FIRED, PALETTE.clay][i]!,
    );
}

/** The back wall is as deep as an arm. In it stand the pots, each room of theirs with its own light. */
function addNiches(
  { parts, form, random }: House,
  plan: RoomPlan,
  wall: ReturnType<typeof shade>,
  under: (x: number, z: number) => number,
): void {
  const { room, floor } = form;
  const z = room.back;
  const deep = 0.3;
  const top = Math.min(...ticks(room.left, room.right, 0.3).map((x) => under(x, z)));
  const lights = plan.lamps.slice(2, 4);
  const high = Math.min(0.86, top - floor - 1.12);
  const niches: Hole[] = lights.map(({ x }) => ({
    x0: x - 0.32,
    x1: x + 0.32,
    y0: floor + 1.0,
    y1: floor + 1.0 + high,
  }));
  parts.add(
    'room',
    sheet(
      ticks(
        room.left,
        room.right,
        0.3,
        niches.flatMap(({ x0, x1 }) => [x0, x1]),
      ),
      ticks(
        floor,
        top,
        0.3,
        niches.flatMap(({ y0, y1 }) => [y0, y1]),
      ),
      niches,
      (x, y) => at(x, y, z),
    ),
    wall,
  );
  parts.add(
    'room',
    gridSurface(
      [0, 1].map((v) =>
        ticks(room.left, room.right, 0.3).map((x) => at(x, lerp(top, under(x, z) + 0.05, v), z)),
      ),
    ),
    wall,
  );
  const pale = blend(wall, PALETTE.linen, 0.55);
  for (const [i, { x0, x1, y0, y1 }] of niches.entries()) {
    const [cx, half] = [(x0 + x1) / 2, (x1 - x0) / 2];
    // An arch that sits in a square hole, with a rim that hands made round.
    const loop = (grow: number, dz: number, square = false): Vector3[] =>
      Array.from({ length: 33 }, (_, k) => {
        const t = k / 32;
        if (square) {
          const angle = t * Math.PI * 2 - Math.PI / 4 - Math.PI / 2;
          const m = 1 / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
          return at(
            cx + Math.cos(angle) * m * (half + grow),
            (y0 + y1) / 2 + Math.sin(angle) * m * ((y1 - y0) / 2 + grow),
            z + dz,
          );
        }
        const angle = t * Math.PI * 2 - Math.PI / 4 - Math.PI / 2;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        const power = s > 0 ? 2.1 : 9;
        const k2 = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power);
        return at(
          cx + c * k2 * (half + grow),
          (y0 + y1) / 2 + s * k2 * ((y1 - y0) / 2 + grow),
          z + dz,
        );
      });
    parts.add(
      'room',
      gridSurface([loop(0.012, 0.001, true), loop(-0.03, 0.014), loop(-0.055, 0)], { flip: true }),
      shade(wall, 1.1),
    );
    parts.add(
      'room',
      gridSurface(
        [loop(-0.055, 0), loop(-0.05, -deep * 0.6), loop(-0.09, -deep), loop(-0.3, -deep)],
        { flip: true },
      ),
      pale,
    );
    parts.add(
      'room',
      softBox([half * 1.9, y1 - y0, 0.01], [cx, (y0 + y1) / 2, z - deep - 0.004], 0.002),
      pale,
    );
    parts.add(
      'lantern',
      new SphereGeometry(0.035, 12, 9).translate(cx + 0.17, y1 - 0.22, z - 0.12),
      PALETTE.linen,
    );
    const foot = y0 + 0.055;
    const shapes = [
      [
        [0.06, 0],
        [0.12, 0.09],
        [0.12, 0.17],
        [0.05, 0.27],
        [0.05, 0.33],
        [0.065, 0.36],
        [0.05, 0.36],
      ],
      [
        [0.07, 0],
        [0.15, 0.1],
        [0.15, 0.18],
        [0.1, 0.24],
        [0.11, 0.26],
        [0.09, 0.26],
      ],
    ] as const;
    parts.add(
      'room',
      turned(
        shapes[i % 2]!.map(([r, h]) => [r * 0.95, h * Math.min(1, high / 0.7)] as const),
        [cx - 0.07, foot, z - 0.14],
        20,
      ),
      i ? PALETTE.linen : vary(FIRED, 0.1, random),
    );
    bowl(
      parts,
      at(cx + 0.14, foot, z - 0.11),
      0.075,
      i ? FIRED : blend(PALETTE.ink, PALETTE.linen, 0.4),
    );
  }
}

/** The stove, built up by hand in one summer. A ledge beside it takes the warmth along the wall. */
function addStove(house: House, under: (x: number, z: number) => number): void {
  const { parts, form, random } = house;
  const { floor, room, window, wishes } = form;
  const w = window.x;
  const x = w + STOVE;
  const z = room.back + 0.42;
  const clay = blend(PALETTE.linen, EARTH[1], 0.4);
  const wide = byWeight(wishes, 0.4, 0.48, 0.56);
  const high = byWeight(wishes, 1.5, 1.24, 0.98);
  const roof = under(x, z - 0.05);
  const body = (v: number): number => {
    // A foot, a belly, shoulders, and a neck.
    const belly = 1 + 0.1 * Math.sin(Math.min(1, v / 0.7) * Math.PI);
    return wide * (v < 0.72 ? belly : lerp(1, 0.34, ((v - 0.72) / 0.28) ** 1.3));
  };
  const mouth = { y: 0.52, half: wide * 0.52, high: 0.4 };
  const rows = ticks(0, 1, 0.05).map((v) =>
    Array.from({ length: 41 }, (_, i) => {
      const angle = (i / 40) * Math.PI * 2 - Math.PI / 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const k = (Math.abs(c) ** 3 + Math.abs(s) ** 3) ** (-1 / 3);
      return at(x + c * k * body(v), floor + v * high, z + s * k * body(v) * 0.86);
    }),
  );
  parts.add('room', gridSurface(rows, { flip: true }), clay);
  parts.add(
    'room',
    rod(at(x, floor + high - 0.05, z), at(x, roof + 0.1, z - 0.04), wide * 0.36, 16),
    clay,
  );
  for (const v of [0.05, 0.73])
    parts.add(
      'room',
      cane(
        rows[Math.round(v * 20)]!.map((p) => p.clone()),
        0.028,
        7,
        1,
      ),
      FIRED,
    );
  // The mouth: an arch of fired clay, and the fire behind it.
  const front = z + wide * 0.99 * 0.86;
  const arch = (r: number, dz: number, lift = 0): Vector3[] =>
    Array.from({ length: 17 }, (_, i) => {
      const angle = (i / 16) * Math.PI;
      return at(
        x + Math.cos(angle) * mouth.half * r,
        floor + mouth.y - 0.1 + lift + Math.sin(angle) ** 0.8 * mouth.high * r,
        front + dz,
      );
    });
  parts.add(
    'room',
    gridSurface([arch(1.22, -0.1), arch(1.22, 0.05), arch(1, 0.06), arch(0.96, -0.02)]),
    FIRED,
  );
  const floorLine = arch(0.97, 0.018).map(({ x: px }) =>
    at(px, floor + mouth.y - 0.1, front + 0.018),
  );
  parts.add('room', gridSurface([arch(0.97, 0.018), floorLine]), shade(PALETTE.woodDark, 0.5));
  for (const [i, dx] of [-0.5, -0.18, 0.16, 0.46].entries()) {
    const tall = [0.13, 0.23, 0.19, 0.1][i]!;
    parts.add(
      'lantern',
      turned(
        [
          [0.02, 0],
          [0.045, tall * 0.25],
          [0.03, tall * 0.6],
          [0.001, tall],
        ],
        [x + dx * mouth.half, floor + mouth.y - 0.09, front + 0.03],
        9,
      ),
      blend(PALETTE.accent, PALETTE.linen, 0.35),
    );
  }
  parts.add(
    'room',
    softBox(
      [mouth.half * 2.7, 0.06, 0.2],
      [x, floor + mouth.y - 0.12, front + 0.06],
      0.025,
      [0, 0, 0],
      2,
    ),
    FIRED,
  );
  // The ledge: warm as a cat, and wide enough for one who is ill or in love.
  const [from, to] = [room.left + 0.02, x - wide * 0.8];
  parts.add(
    'room',
    softBox(
      [to - from, 0.41, 0.6],
      [(from + to) / 2, floor + 0.2, room.back + 0.3],
      0.05,
      [0, 0, 0],
      3,
    ),
    clay,
  );
  addMattress(
    parts,
    [to - from - 0.14, 0.07, 0.54],
    [(from + to) / 2, floor + 0.43, room.back + 0.31],
    blend(PALETTE.accent, PALETTE.clay, 0.45),
  );
  addCushion(
    parts,
    [0.42, 0.15, 0.4],
    [from + 0.34, floor + 0.58, room.back + 0.14],
    PALETTE.linen,
    [1.2, 0, 0],
  );
  addCushion(
    parts,
    [0.4, 0.14, 0.38],
    [to - 0.28, floor + 0.57, room.back + 0.14],
    blend(PALETTE.ink, PALETTE.linen, 0.2),
    [1.2, 0, 0],
  );
  // Wood is dear here. What burns are reed ends and dried stalks, in a basket by the fire.
  basket(house, at(x + wide + 0.18, floor, z + 0.38), 0.15, 0.32, 'room');
  for (let i = 0; i < 9; i += 1) {
    const [a, b] = [i * 2.4, 0.09 * ((i * 0.618) % 1)];
    parts.add(
      'room',
      rod(
        at(x + wide + 0.18 + Math.cos(a) * b, floor + 0.15, z + 0.38 + Math.sin(a) * b),
        at(
          x + wide + 0.18 + Math.cos(a) * b * 1.7,
          floor + 0.46 + 0.05 * (i % 3),
          z + 0.38 + Math.sin(a) * b * 1.7,
        ),
        0.012,
        5,
      ),
      i % 2 ? REED_NEW : CANE,
    );
  }
  // Herbs on a line from the neck of the stove to the wall.
  const line = floor + Math.min(high + 0.42, roof - floor - 0.3);
  parts.add('room', rod(at(room.left, line, z + 0.05), at(x, line, z + 0.05), 0.006, 5), CORD);
  const tones = [
    REED_NEW,
    blend(PALETTE.leafDark, PALETTE.webbing, 0.3),
    blend(PALETTE.wool, PALETTE.woodDark, 0.2),
  ];
  for (let i = 0; i < 6; i += 1)
    addDryBundle(
      parts,
      at(lerp(room.left + 0.9, x - 0.5, i / 5), line, z + 0.05),
      byWeight(wishes, 0.32, 0.24, 0.17) * (0.8 + 0.4 * random()),
      byWeight(wishes, 0.034, 0.042, 0.052),
      tones[i % 3]!,
    );
}

/** A round table on one foot of clay. What stands on it was thrown, painted, and fired here. */
function addRoundTable({ parts, form }: House, { table }: RoomPlan): void {
  const { floor, wishes } = form;
  const { x, z, high } = table;
  const top = floor + high;
  const slab = byWeight(wishes, 0.03, 0.045, 0.08);
  const r = 0.54;
  parts.add(
    'room',
    turned(
      [
        [r * 0.4, -slab],
        [r, -slab],
        [r + 0.015, -slab * 0.6],
        [r + 0.012, -0.01],
        [r, 0],
        [0.001, 0],
      ],
      [x, top, z],
      40,
    ),
    blend(PALETTE.wood, PALETTE.linen, 0.12),
  );
  const leg = byWeight(wishes, 0.06, 0.1, 0.18);
  parts.add(
    'room',
    turned(
      [
        [leg * 2.4, 0],
        [leg * 2.2, 0.05],
        [leg, 0.22],
        [leg * 1.05, 0.48],
        [leg * 2.1, high - slab],
      ],
      [x, floor, z],
      24,
    ),
    FIRED,
  );
  // One jar half painted, the brush beside it.
  const tall = byWeight(wishes, 0.36, 0.27, 0.17);
  parts.add(
    'room',
    turned(
      Array.from({ length: 13 }, (_, i) => {
        const v = i / 12;
        return [
          0.05 + 0.075 * Math.sin(Math.min(1, v * 1.25) * Math.PI) ** 0.8 + (v > 0.92 ? 0.012 : 0),
          v * tall,
        ] as const;
      }),
      [x + 0.12, top, z - 0.06],
      26,
    ),
    (p) => {
      const v = (p.y - top) / tall;
      const wave = v + 0.05 * Math.sin(Math.atan2(p.z - z + 0.06, p.x - x - 0.12) * 6);
      return wave > 0.28 && wave < 0.42
        ? PALETTE.ink
        : wave > 0.5 && wave < 0.58
          ? FIRED
          : PALETTE.linen;
    },
  );
  bowl(parts, at(x - 0.24, top, z + 0.1), 0.095, FIRED);
  bowl(parts, at(x - 0.12, top, z - 0.26), 0.055, PALETTE.ink);
  parts.add(
    'room',
    rod(at(x - 0.06, top + 0.008, z + 0.24), at(x + 0.13, top + 0.008, z + 0.19), 0.006, 6),
    CANE,
  );
  mug(parts, x + 0.34, top, z + 0.14, PALETTE.linen);
}
