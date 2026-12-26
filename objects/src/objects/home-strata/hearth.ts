import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, softBox, turned } from '../../kit/shapes';
import type { Cave } from './cave';
import { byWeight, type Colors, type Form } from './form';
import { BAMBOO, from, type Furnisher, REED } from './furniture';
import type { Hole } from './openings';

type Triple = [number, number, number];

/** Where the warm shaft of the house stands. It goes on through the vault to the back of the dune. */
export const STOVE = { x: -0.52, z: -2.86 };
const TOP = 0.74;
const BENCH = 0.42;
const TABLE: [number, number] = [0.52, -1.98];
/** Seats at both ends of the table. A tall window is narrow, so there the right one moves closer. */
const seatsOf = ({ about }: Form): [left: [number, number], right: [number, number]] => [
  [-0.62, -1.62],
  about.weight === 'light' ? [1.08, -1.45] : [1.62, -1.6],
];

/**
 * A room around a warm wall. Air that the machines of the town have heated rises through a shaft of
 * clay, along a bench where one sits with a warm back, below the bed that is cut into the earth. At
 * the long table the harvest is cleaned and hung up to dry.
 */
export function hearthOf(form: Form): Cave {
  const { weight } = form.about;
  const by = byWeight(weight);
  const high = form.ceiling - form.floor;
  // Behind a thick wall the glass lies deeper, and the room begins with it.
  const back = form.about.isFrigid || weight === 'heavy' ? -3.2 : -3.3;
  const [left, right] = seatsOf(form);
  const bed: Hole = {
    s: 1.08,
    a: by(0.86, 0.98, 0.95),
    b: by(0.72, 0.74, 0.46),
    y: by(2.2, 1.24, 0.98),
    power: by(2, 2, 2.4),
    base: by(1.66, 0.68, 0.54),
  };
  return {
    left: -2.1,
    right: 2.55,
    back,
    high,
    table: TABLE,
    lantern: weight === 'heavy' ? from(0.5, high - 0.14, -2.3) : from(1.5, by(2.5, 2.08, 0), -2.75),
    bed,
    well: [0.55, -2.3],
    lamps: [
      [bed.s + bed.a - 0.24, bed.base! + bed.b * 0.8, back - 0.65],
      [STOVE.x, 0.5, STOVE.z + 0.6],
      [1.9, Math.min(1.9, high - 0.5), -1.6],
      [-0.9, Math.min(1.8, high - 0.5), -1.2],
    ],
    stands: [
      { at: [-0.6, -1.0], heading: -0.3, seated: false, task: 'plant' },
      { at: [0.28, -2.48], heading: -0.1, seated: false, task: 'table' },
      { at: right, heading: -0.9, seated: true },
      { at: left, heading: 0.7, seated: true },
      { at: [0.62, -1.0], heading: -0.1, seated: false, low: true },
      { at: [0.98, -2.48], heading: -0.2, seated: false },
      { at: [0.08, -1.02], heading: -0.25, seated: false, low: true },
    ],
  };
}

export function furnishHearth(
  kit: Furnisher,
  form: Form,
  cave: Cave,
  colors: Colors,
  random: () => number,
  front: number,
): void {
  const { weight } = form.about;
  addRug(kit);
  addStove(kit, form, cave, colors);
  addBench(kit, cave, colors);
  addAlcove(kit, form, cave);
  addLongTable(kit, form, colors);
  if (weight === 'heavy') {
    const { x, y, z } = cave.lantern;
    kit.lantern([x, y, z], 0.24, 0.12, 0.04, 3);
  } else {
    addGourds(kit, cave);
    addHarvest(kit, form, cave);
  }
  addSill(kit, form, colors, random);
  addToys(kit, front, colors);
}

/** A round felt, thick, in the colors of the glazes. */
function addRug(kit: Furnisher): void {
  const [x, z] = [0.45, -1.7];
  const rings: [number, Color][] = [
    [1.12, blend(PALETTE.ink, PALETTE.linen, 0.12)],
    [0.98, PALETTE.linen],
    [0.9, blend(PALETTE.leafDark, PALETTE.linen, 0.3)],
    [0.5, PALETTE.linen],
    [0.42, blend(PALETTE.ink, PALETTE.linen, 0.12)],
  ];
  rings.forEach(([r, color], i) =>
    kit.turned(
      [
        [r, 0],
        [r, 0.01 + i * 0.002],
      ],
      [x, 0.012, z],
      color,
      44,
    ),
  );
}

function addStove(kit: Furnisher, { about }: Form, { high }: Cave, { clay }: Colors): void {
  const by = byWeight(about.weight);
  const { x, z } = STOVE;
  const [body, wide] = [by(1.5, 1.12, 0.84), by(0.36, 0.4, 0.46)];
  const lime = blend(PALETTE.linen, clay, 0.06);
  kit.turned(
    [
      [wide + 0.05, 0],
      [wide + 0.05, 0.1],
      [wide, 0.13],
      [wide, body * 0.8],
      [wide * 0.92, body * 0.93],
      [wide * 0.62, body * 1.05],
      [0.17, body * 1.14],
      [0.15, high + 0.15],
    ],
    [x, 0, z],
    lime,
    32,
  );
  for (const y of [body * 0.82, 0.115])
    kit.turned(
      [
        [wide + 0.012, 0],
        [wide + 0.02, 0.02],
        [wide + 0.012, 0.04],
      ],
      [x, y, z],
      PALETTE.ink,
      32,
    );
  // The mouth, through which one sees the warm light and hears the air.
  const turn = 0.25;
  const slot = (dy: number): void => {
    const p = from(Math.sin(turn) * (wide + 0.004), 0.36 + dy, Math.cos(turn) * (wide + 0.004));
    kit.add(
      softBox([0.24, 0.034, 0.03], [0, 0, 0], 0.012, [0, turn, 0], 2).translate(
        x + p.x,
        p.y,
        z + p.z,
      ),
      PALETTE.accent,
      'lantern',
    );
  };
  for (const i of [0, 1, 2, 3]) slot(i * 0.07);
  // A pot keeps warm on its shoulder, where it is flat.
  kit.box([0.5, 0.045, 0.34], [x + 0.32, body * 0.72, z + 0.18], clay, 0.016, [0, 0.4, 0], 2);
  kit.jug([x + 0.38, body * 0.72 + 0.02, z + 0.2], 0.1, 0.2, PALETTE.ink, 0.5);
}

/** The warm bench along the wall, glazed where the calves touch it and worn where one sits. */
function addBench(kit: Furnisher, { right, back }: Cave, { worn, clay }: Colors): void {
  const [x0, x1] = [STOVE.x + 0.36, right - 0.2];
  const deep = 0.55;
  const middle = (x0 + x1) / 2;
  kit.box(
    [x1 - x0, BENCH - 0.05, deep],
    [middle, (BENCH - 0.05) / 2, back + deep / 2 - 0.05],
    clay,
    0.03,
  );
  const count = 9;
  for (let i = 0; i < count; i += 1) {
    const wide = (x1 - x0) / count;
    const glaze = blend(PALETTE.ink, i % 2 ? PALETTE.linen : PALETTE.leafDark, i % 2 ? 0.2 : 0.3);
    kit.box(
      [wide - 0.02, BENCH - 0.12, 0.03],
      [x0 + wide * (i + 0.5), (BENCH - 0.05) / 2, back + deep - 0.05],
      glaze,
      0.011,
    );
  }
  kit.box(
    [x1 - x0 + 0.06, 0.07, deep + 0.06],
    [middle, BENCH - 0.035, back + deep / 2 - 0.04],
    shade(worn, 1.1),
    0.03,
    [0, 0, 0],
    2,
  );
  kit.cushion([0.5, 0.11, 0.42], [1.72, BENCH + 0.045, back + 0.27], PALETTE.linen);
  kit.cushion([0.42, 0.12, 0.36], [2.12, BENCH + 0.2, back + 0.14], PALETTE.wool, [1.2, 0, 0]);
}

/** The bed in the earth, with a curtain for whoever wants to be alone. */
function addAlcove(kit: Furnisher, form: Form, { bed, back }: Cave): void {
  const y = bed.base!;
  const wide = bed.a * 2 - 0.16;
  const quilt = blend(PALETTE.leafDark, PALETTE.linen, 0.25);
  kit.box([wide, 0.13, 0.82], [bed.s, y + 0.07, back - 0.42], PALETTE.linen, 0.055, [0, 0, 0], 2);
  kit.box(
    [wide * 0.62, 0.085, 0.85],
    [bed.s - wide * 0.17, y + 0.14, back - 0.42],
    quilt,
    0.036,
    [0, 0, 0],
    2,
  );
  for (const t of [0.05, -0.12, -0.29])
    kit.box(
      [wide * 0.05, 0.09, 0.855],
      [bed.s + wide * t, y + 0.142, back - 0.42],
      PALETTE.accent,
      0.036,
      [0, 0, 0],
      2,
    );
  kit.cushion(
    [0.36, 0.15, 0.5],
    [bed.s + wide * 0.34, y + 0.2, back - 0.4],
    PALETTE.linen,
    [0, 0, -0.24],
  );
  kit.add(
    softBox(
      [0.1, 0.15, 0.1],
      [bed.s + bed.a - 0.24, y + bed.b * 0.8, back - 0.75],
      0.03,
      [0, 0, 0],
      2,
    ),
    PALETTE.linen,
    'lantern',
  );
  const over = bed.y + bed.b + 0.1;
  const [a, b] = [bed.s - bed.a - 0.08, bed.s + bed.a + 0.1];
  kit.pole([a, over, back + 0.05], [b, over, back + 0.05], 0.018);
  kit.drape(
    [b - 0.55, over, back + 0.06],
    [b - 0.02, over, back + 0.06],
    over - y - 0.02,
    4,
    0.035,
    PALETTE.ink,
  );
  if (form.about.weight !== 'light') return;
  // One hops up from the warm bench, with one foot on a peg.
  kit.box(
    [0.34, 0.07, 0.24],
    [bed.s - 0.62, 1.05, back + 0.1],
    PALETTE.woodDark,
    0.02,
    [0, 0, 0],
    2,
  );
}

function addLongTable(kit: Furnisher, form: Form, colors: Colors): void {
  const by = byWeight(form.about.weight);
  const [x, z] = TABLE;
  const [long, deep, slab] = [1.62, 0.62, by(0.026, 0.05, 0.09)];
  const wood = blend(BAMBOO, PALETTE.woodDark, 0.3);
  // A slab with round ends.
  const outline = (grow: number, y: number): Vector3[] =>
    Array.from({ length: 40 }, (_, i) => {
      const t = (i / 40) * Math.PI * 2;
      const round = (v: number): number => Math.sign(v) * Math.abs(v) ** 0.55;
      return from(
        x + round(Math.cos(t)) * (long / 2 + grow),
        y,
        z + round(Math.sin(t)) * (deep / 2 + grow),
      );
    });
  const rows = [
    outline(-0.3, TOP - slab),
    outline(-0.02, TOP - slab),
    outline(0, TOP - slab * 0.7),
    outline(0, TOP - 0.012),
    outline(-0.014, TOP),
    outline(-0.3, TOP),
  ];
  kit.add(gridSurface(rows, { closed: true, flip: true }), wood);
  kit.box([long - 0.5, 0.012, 0.1], [x, TOP - 0.0062, z], wood, 0.002);
  for (const side of [-1, 1]) {
    const px = x + side * long * 0.3;
    if (form.about.weight === 'light')
      kit
        .pole([px - 0.12, 0, z + 0.2], [px + 0.05, TOP - slab, z], 0.016)
        .pole([px + 0.12, 0, z - 0.2], [px - 0.05, TOP - slab, z], 0.016);
    else
      kit.turned(
        [
          [by(0, 0.16, 0.26), 0],
          [by(0, 0.13, 0.23), TOP * 0.45],
          [by(0, 0.19, 0.3), TOP - slab],
        ],
        [px, 0, z],
        colors.clay,
        24,
      );
  }
  addPicking(kit, form, [x, TOP, z], colors);
  for (const [sx, sz] of seatsOf(form)) {
    // Blocks of rammed soil with a pad: seats that stay where they are.
    kit.turned(
      [
        [0.19, 0],
        [0.21, 0.04],
        [0.21, 0.34],
        [0.19, 0.38],
      ],
      [sx, 0, sz],
      colors.worn,
      26,
    );
    kit.turned(
      [
        [0.2, 0.38],
        [0.225, 0.4],
        [0.225, 0.43],
        [0.19, 0.452],
      ],
      [sx, 0, sz],
      PALETTE.wool,
      26,
    );
  }
}

/** Beans out of their pods, a flat basket of greens, and a heap of roots: tonight and the winter. */
function addPicking(kit: Furnisher, form: Form, [x, y, z]: Triple, { clay }: Colors): void {
  const basket = (bx: number, bz: number, r: number, h: number): unknown =>
    kit.turned(
      [
        [r * 0.72, 0],
        [r * 0.95, h * 0.6],
        [r, h],
        [r * 0.93, h],
        [r * 0.8, h * 0.5],
        [r * 0.6, h * 0.3],
      ],
      [bx, y, bz],
      REED,
      28,
    );
  basket(x - 0.42, z - 0.02, 0.23, 0.09);
  kit.plant([x - 0.42, y + 0.03, z - 0.02], {
    leaves: 15,
    height: 0.13,
    reach: 0.2,
    width: 0.036,
    droop: 0.02,
    seed: 1.1,
  });
  basket(x + 0.06, z + 0.08, 0.17, 0.07);
  for (let i = 0; i < 9; i += 1) {
    const [t, r] = [i * 2.4, 0.035 * Math.sqrt(i)];
    kit.fruit(
      [x + 0.06 + Math.cos(t) * r, y + 0.062 - r * 0.12, z + 0.08 + Math.sin(t) * r],
      0.028,
      i % 3 === 0 ? PALETTE.accent : PALETTE.wool,
    );
  }
  kit.bowl([x + 0.42, y, z - 0.08], 0.11, 0.075, PALETTE.linen);
  kit.turned(
    [
      [0.088, 0],
      [0.05, 0.012],
      [0.002, 0.016],
    ],
    [x + 0.42, y + 0.05, z - 0.08],
    PALETTE.leaf,
    18,
  );
  for (let i = 0; i < 6; i += 1)
    kit.box(
      [0.09, 0.01, 0.016],
      [x + 0.3 + 0.045 * i, y + 0.006, z + 0.14 + 0.03 * Math.sin(i * 2.7)],
      i % 2 ? PALETTE.leaf : blend(PALETTE.leaf, PALETTE.linen, 0.3),
      0.004,
      [0, i * 1.3, 0],
    );
  const roots = { light: 0.17, usual: 0.12, heavy: 0.08 }[form.about.weight];
  for (let i = 0; i < 4; i += 1)
    kit.turned(
      [
        [0.004, 0],
        [0.03, roots * 0.7],
        [0.024, roots],
        [0.004, roots * 1.06],
      ],
      [x + 0.64, y + 0.028 + (i === 3 ? 0.045 : 0), z - 0.02 + 0.06 * (i % 3)],
      blend(PALETTE.accent, clay, 0.4),
      12,
      undefined,
      [0, 0.2 * i, Math.PI / 2],
    );
}

/** Lamps in dried gourds, each at another height. */
function addGourds(kit: Furnisher, { lantern, high }: Cave): void {
  for (const [dx, dy, dz, r] of [
    [0, 0, 0, 0.11],
    [0.34, -0.26, 0.1, 0.085],
    [-0.28, 0.16, 0.12, 0.075],
  ] as const) {
    const [x, y, z] = [lantern.x + dx, lantern.y + dy, lantern.z + dz];
    kit.add(
      turned(
        [
          [r * 0.2, -r * 1.05],
          [r * 0.75, -r * 0.75],
          [r, -r * 0.1],
          [r * 0.8, r * 0.6],
          [r * 0.42, r * 1.05],
        ],
        [x, y, z],
        22,
      ),
      PALETTE.linen,
      'lantern',
    );
    kit.turned(
      [
        [r * 0.44, r],
        [r * 0.36, r * 1.5],
        [r * 0.14, r * 1.9],
      ],
      [x, y, z],
      BAMBOO,
      16,
    );
    kit.bar([x, y + r * 1.8, z], [x, high, z], 0.004, PALETTE.webbing, 5);
  }
}

/** Bundles that dry on a rail below the vault, in the warm air over the bench. */
function addHarvest(kit: Furnisher, form: Form, { high }: Cave): void {
  const y = Math.min(high - 0.42, form.about.weight === 'light' ? 2.9 : 2.3);
  const z = -2.35;
  const [x0, x1] = [-0.75, 1.05];
  kit.pole([x0, y, z], [x1, y, z], 0.017);
  for (const x of [x0 + 0.1, x1 - 0.1]) kit.bar([x, y, z], [x, high, z], 0.004, PALETTE.webbing, 5);
  const kinds = [
    PALETTE.leaf,
    PALETTE.wool,
    blend(PALETTE.leafDark, PALETTE.leaf, 0.4),
    PALETTE.accent,
  ];
  for (let i = 0; i < 6; i += 1) {
    const x = x0 + 0.24 + i * 0.27;
    const long = 0.24 + 0.05 * Math.sin(i * 2.2);
    kit.turned(
      [
        [0.01, 0],
        [0.075, -long * 0.0 - 0.04],
        [0.062, -long * 0.5],
        [0.018, -long * 0.8],
        [0.02, -long],
      ].map(([r, dy]): [number, number] => [r!, dy! + long]),
      [x, y - 2 * long + 0.02, z],
      kinds[i % kinds.length]!,
      12,
    );
    kit.bar([x, y - long * 0.9, z], [x, y, z], 0.005, PALETTE.rope, 4);
  }
}

/** Young plants in a flat pan, and the seat of whoever likes to look out. */
function addSill(kit: Furnisher, form: Form, { clay }: Colors, random: () => number): void {
  const { window, floor, about } = form;
  const bottom = window.y - window.b - floor;
  const lie = (x: number): number =>
    window.y -
    floor -
    (window.b - 0.045) *
      Math.max(0, 1 - Math.abs(x / (window.a - 0.045)) ** window.power) ** (1 / window.power);
  const pad = about.weight === 'light' ? 0.58 : 0.95;
  const cloth = blend(PALETTE.ink, PALETTE.linen, 0.1);
  kit.cushion([pad, 0.12, 0.4], [0.06, bottom + 0.1, -0.3], cloth);
  const x = -window.a * (about.weight === 'heavy' ? 0.7 : 0.62);
  const y = Math.max(lie(x), bottom + 0.05) + 0.02;
  kit.box([0.32, 0.035, 0.32], [x, y, -0.24], clay, 0.012);
  kit.turned(
    [
      [0.11, 0],
      [0.135, 0.06],
      [0.12, 0.06],
      [0.11, 0.045],
    ],
    [x, y + 0.017, -0.23],
    PALETTE.linen,
    22,
  );
  kit.plant([x, y + 0.06, -0.23], {
    leaves: 20,
    height: byWeight(about.weight)(0.34, 0.17, 0.1),
    reach: 0.16,
    width: 0.022,
    droop: 0.05,
    seed: random() * 3,
    color: blend(PALETTE.leaf, PALETTE.accent, 0.2),
  });
}

/** A cart and blocks, on the side where the light falls. */
function addToys(kit: Furnisher, front: number, { clay }: Colors): void {
  const [x, z] = [1.75, front - 0.55];
  const { wool, linen, ink, accent } = PALETTE;
  kit.box([0.26, 0.09, 0.17], [x, 0.13, z], wool, 0.014, [0, 0.5, 0]);
  for (const [dx, dz] of [
    [-0.1, 0.1],
    [0.12, 0.02],
    [-0.12, -0.02],
    [0.1, -0.1],
  ] as const)
    kit.turned(
      [
        [0.055, -0.012],
        [0.055, 0.012],
      ],
      [x + dx, 0.075, z + dz],
      ink,
      16,
      undefined,
      [Math.PI / 2, 0, 0],
    );
  for (const [dx, dz, size, color] of [
    [-0.36, 0.05, 0.11, linen],
    [-0.42, -0.12, 0.09, clay],
    [-0.3, -0.16, 0.1, accent],
  ] as const)
    kit.box([size, size, size], [x + dx, size / 2 + 0.03, z + dz], color, 0.01, [0, dx * 9, 0]);
}
