import { type BufferGeometry, Color, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rope, softBox } from '../../kit/shapes';
import type { HomeDescription } from '../../homes/description';
import { byWeight, type Colors, type Form } from './form';
import { BAMBOO, from, Furnisher, REED } from './furniture';
import { furnishHearth, hearthOf } from './hearth';
import { type Hole, outlineOf, spanAt } from './openings';

/** The room of the born: one vault dug into the lift, with its shelves and beds cut out of the wall. */
export interface Cave {
  left: number;
  right: number;
  back: number;
  high: number;
  /** The table, on the floor of the room. */
  table: [x: number, z: number];
  lantern: Vector3;
  bed: Hole;
  /** Middle of the light well. */
  well: [x: number, z: number];
  /** Where the lamps of the residents hang besides the lantern. */
  lamps: readonly [x: number, y: number, z: number][];
  stands: readonly CaveStand[];
}

/** A place for somebody, seen from the floor below the middle of the window. */
export type CaveStand = Omit<HomeDescription['stands'][number], 'at'> & {
  at: [x: number, z: number];
};

export const caveOf = (form: Form): Cave =>
  form.about.plan === 0 ? potteryOf(form) : hearthOf(form);

/** A room around a round table, on which somebody makes pots. */
function potteryOf(form: Form): Cave {
  const { weight } = form.about;
  const by = byWeight(weight);
  const high = form.ceiling - form.floor;
  const table: [number, number] = [-0.42, -2.12];
  const [tx, tz] = table;
  // Behind a thick wall the glass lies deeper, and the room begins with it.
  const { isFrigid } = form.about;
  const back = by(-3.72, -3.72, -3.52) + (isFrigid ? by(0.2, 0.2, 0.1) : 0);
  const bed: Hole = {
    s: by(-1.55, -1.75, -1.55),
    a: by(0.62, 0.92, 0.95),
    b: by(0.62, 0.72, 0.5),
    y: by(2.55, 1.02, 0.86),
    power: by(2, 2, 2.4),
    base: by(2.02, 0.5, 0.42),
  };
  const bench: CaveStand[] =
    weight === 'heavy' ? [{ at: [0.72, back + 0.3], heading: -0.1, seated: true }] : [];
  return {
    left: -3.05,
    right: 1.72,
    back,
    high,
    table,
    lantern:
      weight === 'heavy'
        ? from(-1.35, high - 0.14, tz - 0.25)
        : from(tx - 0.12, by(2.35, 2.04, 0), tz + 0.05),
    bed,
    well: [tx + 0.15, tz - 0.35],
    lamps: [
      [bed.s - bed.a + 0.2, bed.base! + bed.b * 0.8, back - 0.7],
      [0.3, high - 0.35, back + 0.6],
      [-2.2, Math.min(1.9, high - 0.5), -1.6],
      [0.9, Math.min(1.8, high - 0.5), -1.1],
    ],
    stands: [
      { at: [-1.12, -1.02], heading: 0.35, seated: false, task: 'plant' },
      { at: [tx - 0.35, tz - 0.78], heading: 0.1, seated: false, task: 'table' },
      { at: [-1.42, -1.95], heading: 0.9, seated: true },
      { at: [0.4, -1.5], heading: -0.5, seated: true },
      { at: [0.3, -0.98], heading: -0.15, seated: false, low: true },
      { at: [tx + 0.45, tz - 0.78], heading: 0.05, seated: false },
      { at: [-0.32, -1.02], heading: 0.25, seated: false, low: true },
      ...bench,
    ],
  };
}

export interface Paints {
  /** Up to the shoulder, where backs and hands touch the wall. */
  below: Color;
  above: Color;
}

/** Each household burnishes its walls with another earth. */
export function caveColors({ about }: Form, { plaster, clay }: Colors): Paints {
  if (about.plan === 0) return { below: blend(PALETTE.shell, plaster, 0.42), above: plaster };
  return { below: blend(clay, plaster, 0.3), above: blend(plaster, PALETTE.accent, 0.2) };
}

/** A flat wall with holes, cut into upright strips like the outer wall. */
function plate(
  toSpace: (x: number, y: number) => Vector3,
  [left, right]: [number, number],
  [low, high]: [number, (x: number) => number],
  holes: readonly Hole[],
): BufferGeometry {
  const lines = Array.from({ length: 25 }, (_, i) => lerp(left, right, i / 24));
  for (const { s, a } of holes)
    for (let i = 0; i <= 18; i += 1) lines.push(s - a * Math.cos((i / 18) * Math.PI));
  const columns = lines
    // Rounding may put the last line a hair outside, and without it a whole strip would be missing.
    .filter((x) => x > left - 1e-6 && x < right + 1e-6)
    .sort((p, q) => p - q)
    .filter((x, i, all) => i === 0 || x - all[i - 1]! > 1e-4);
  const parts: BufferGeometry[] = [];
  for (let c = 0; c + 1 < columns.length; c += 1) {
    const pair = [columns[c]!, columns[c + 1]!];
    const middle = (pair[0]! + pair[1]!) / 2;
    const cuts = holes
      .filter((hole) => Math.abs(middle - hole.s) < hole.a)
      .sort((p, q) => p.y - q.y);
    const edges = pair.map((x) =>
      [
        low,
        ...cuts.flatMap((hole) => spanAt(hole, Math.min(hole.a, Math.max(-hole.a, x - hole.s)))!),
        high(x),
      ].map((y) => Math.min(high(x), Math.max(low, y))),
    );
    for (let gap = 0; gap <= cuts.length; gap += 1) {
      const isEmpty = edges.every((ys) => ys[gap * 2 + 1]! - ys[gap * 2]! < 1e-5);
      if (isEmpty) continue;
      const rows = Array.from({ length: 7 }, (_, r) =>
        pair.map((x, i) => toSpace(x, lerp(edges[i]![gap * 2]!, edges[i]![gap * 2 + 1]!, r / 6))),
      );
      parts.push(gridSurface(rows));
    }
  }
  return mergeGeometries(parts);
}

/** The outline of the vault: a level floor, walls that lean out a little, and a round back above. */
function sectionOf(cave: Cave, inset: number): Vector2[] {
  const { left, right, high } = cave;
  const [l, r, top] = [left + inset, right - inset, high - inset];
  const middle = (l + r) / 2;
  const half = (r - l) / 2;
  const spring = Math.min(1.25, top * 0.5);
  return [
    new Vector2(middle, 0),
    new Vector2(l, 0),
    ...Array.from({ length: 41 }, (_, i) => {
      const turn = Math.PI - (i / 40) * Math.PI;
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      return new Vector2(
        middle + Math.sign(cos) * half * Math.abs(cos) ** 0.75,
        spring + (top - spring) * Math.abs(sin) ** 0.85,
      );
    }),
    new Vector2(r, 0),
  ];
}

const UP = new Vector2(0, 1);

/** Where a ray from the middle of the window meets the vault. */
function meet(outline: readonly Vector2[], origin: Vector2, direction: Vector2): Vector2 {
  let best = Infinity;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    const edge = b.clone().sub(a);
    const cross = direction.x * edge.y - direction.y * edge.x;
    if (Math.abs(cross) < 1e-9) return;
    const to = a.clone().sub(origin);
    const t = (to.x * edge.y - to.y * edge.x) / cross;
    const u = (to.x * direction.y - to.y * direction.x) / cross;
    if (t > 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) best = Math.min(best, t);
  });
  return origin.clone().addScaledVector(direction, best);
}

const NICHES = (weight: Form['about']['weight']): Hole[] =>
  ({
    light: [
      { s: -0.12, y: 1.62, a: 0.24, b: 0.34, power: 2, base: 1.3 },
      { s: 0.5, y: 1.62, a: 0.24, b: 0.34, power: 2, base: 1.3 },
      { s: 0.2, y: 2.5, a: 0.3, b: 0.4, power: 2, base: 2.2 },
    ],
    usual: [
      { s: -0.35, y: 1.42, a: 0.23, b: 0.24, power: 2, base: 1.16 },
      { s: 0.28, y: 1.42, a: 0.27, b: 0.3, power: 2, base: 1.16 },
      { s: 0.95, y: 1.42, a: 0.23, b: 0.24, power: 2, base: 1.16 },
    ],
    heavy: [
      { s: -0.2, y: 1.2, a: 0.3, b: 0.2, power: 2.4, base: 1.0 },
      { s: 0.62, y: 1.2, a: 0.34, b: 0.2, power: 2.4, base: 1.0 },
    ],
  })[weight];

export function addCave(
  parts: PartBin,
  form: Form,
  colors: Colors,
  random: () => number,
  behind: number,
  flare: number,
): void {
  const cave = caveOf(form);
  const { glass, floor, window, about } = form;
  const { left, right, back, bed } = cave;
  const kit = new Furnisher(parts, from(glass.x, floor, glass.z));
  const { clay } = colors;
  const { below: burnished, above: plaster } = caveColors(form, colors);
  const washHigh = about.weight === 'heavy' ? 0.86 : 1.04;
  const wash = (p: Vector3): Color => (p.y - floor < washHigh ? burnished : plaster);

  // From the horn of the window over the front wall, along the vault, to the wall at its end.
  const steps = 96;
  const horn = outlineOf(window, steps, flare);
  const center = new Vector2(0, window.y - floor);
  const atDepth = (inset: number, z: number): Vector3[] => {
    const outline = sectionOf(cave, inset);
    return horn.map((p) => {
      const q = meet(outline, center, p.clone().normalize());
      return from(q.x, Math.max(0, q.y), z);
    });
  };
  const front = -behind - 0.012;
  const mouth = horn.map((p) => from(p.x, center.y + p.y, front));
  const wallRing = atDepth(0, front);
  kit.add(
    gridSurface(
      [0, 0.33, 0.66, 1].map((t) => mouth.map((p, i) => p.clone().lerp(wallRing[i]!, t))),
      { closed: true, flip: true },
    ),
    wash,
  );
  const depths = Array.from({ length: 13 }, (_, i) => lerp(front, back + 0.45, i / 12));
  const shell = [
    ...depths.map((z) => atDepth(0, z)),
    ...[0.25, 0.5, 0.75, 1].map((t) =>
      atDepth(
        0.45 * (1 - Math.cos((t * Math.PI) / 2)),
        back + 0.45 * (1 - Math.sin((t * Math.PI) / 2)),
      ),
    ),
  ];
  kit.add(gridSurface(shell, { closed: true, flip: true }), wash);

  const end = sectionOf(cave, 0.45);
  // The wall at the end reaches a hand's breadth into the vault around it, so that no gap can open.
  const tuck = 0.1;
  const highAt = (x: number): number =>
    tuck +
    Math.max(
      0.02,
      meet(end, new Vector2(Math.min(right - 0.47, Math.max(left + 0.47, x)), 0.01), UP).y,
    );
  const niches = about.plan === 0 ? NICHES(about.weight) : [];
  const span: [number, number] = [left + 0.45 - tuck, right - 0.45 + tuck];
  const cut = [bed, ...niches];
  kit.add(
    plate((x, y) => from(x, y, back), span, [0, () => washHigh], cut),
    burnished,
  );
  kit.add(
    plate((x, y) => from(x, y, back), span, [washHigh, (x) => Math.max(washHigh, highAt(x))], cut),
    plaster,
  );
  // The earth behind the plaster, a hand's breadth outside the vault. Where two pieces of plaster
  // meet without shared corners, a hairline would show the sky. Here it shows more plaster.
  const behindEnd = back - 0.24;
  kit.add(
    gridSurface(
      [atDepth(-0.05, front - 0.02), atDepth(-0.05, back + 0.4), atDepth(0.38, behindEnd)],
      { closed: true, flip: true },
    ),
    plaster,
  );
  kit.add(
    plate((x, y) => from(x, y, behindEnd), span, [0, highAt], cut),
    plaster,
  );
  for (const hole of [bed, ...niches]) {
    const deep = hole === bed ? 0.95 : 0.26;
    const count = 44;
    const ring = (grow: number, z: number): Vector3[] =>
      outlineOf(hole, count, grow).map((p) => from(hole.s + p.x, hole.y + p.y, back - z));
    const loops = [
      ring(0, 0),
      ring(-0.012, 0.012),
      ring(-0.018, 0.035),
      ring(-0.02, deep * 0.6),
      ring(-0.05, deep * 0.9),
      ring(-0.12, deep),
    ];
    kit.add(gridSurface(loops, { flip: true }), shade(plaster, 0.96));
    const middle = from(hole.s, hole.base!, back - deep);
    const last = loops.at(-1)!;
    kit.add(
      gridSurface(
        [
          last,
          last.map((p) => p.clone().lerp(middle, 0.5)),
          last.map((p) => p.clone().lerp(middle, 0.999)),
        ],
        { flip: true },
      ),
      shade(plaster, 0.94),
    );
    // Its sill is a slab of polished clay that stands out a little.
    kit.box(
      [hole.a * 2 + 0.06, 0.05, deep + 0.05],
      [hole.s, hole.base! - 0.022, back - deep / 2 + 0.025],
      clay,
      0.018,
      [0, 0, 0],
      2,
    );
  }

  addFloor(kit, cave, clay, front);
  if (about.plan === 0) furnishPottery(kit, form, cave, niches, colors, random, front);
  else furnishHearth(kit, form, cave, colors, random, front);
  addWellMouth(kit, form, cave, clay);
}

function furnishPottery(
  kit: Furnisher,
  form: Form,
  cave: Cave,
  niches: readonly Hole[],
  colors: Colors,
  random: () => number,
  front: number,
): void {
  const { weight } = form.about;
  const pale = blend(REED, PALETTE.linen, 0.45);
  const { wool } = PALETTE;
  kit.mat(
    [2.05, 1.5],
    [-0.62, 0.012, -2.05],
    [REED, pale, pale, wool, pale, pale, REED, pale, pale, wool, pale, pale, REED],
    0.04,
  );
  addBed(kit, form, cave);
  addShelves(kit, niches, cave.back, colors, weight);
  addBenches(kit, form, cave, colors.worn, front);
  addTable(kit, form, cave.table, colors);
  addWindowSeat(kit, form, colors, random);
  addPlay(kit, colors, front);
  const { x, y, z } = cave.lantern;
  if (weight === 'heavy') {
    // Nothing hangs over a head here. One lamp clings to the vault, and one stands on the bench.
    kit.lantern([x, y, z], 0.24, 0.12, 0.04, 3);
    kit.lantern([1.12, 0.6, cave.back + 0.34], 0.15, 0.3, 0.001, 6);
  } else kit.lantern([x, y, z], 0.17, 0.3, Math.max(0.1, cave.high - y - 0.2), 6);
}

/** Tiles of fired clay, as large as two hands can carry, laid without much of a joint. */
function addFloor(kit: Furnisher, { left, right, back }: Cave, clay: Color, front: number): void {
  const size = 0.44;
  const [across, deep] = [Math.ceil((right - left) / size), Math.ceil((front - back) / size)];
  for (let i = 0; i < across; i += 1)
    for (let k = 0; k < deep; k += 1) {
      const tone = 0.62 + 0.13 * Math.abs(Math.sin(i * 7.3 + k * 3.7));
      kit.box(
        [size - 0.008, 0.03, size - 0.008],
        [left + size * (i + 0.5), -0.004, front - size * (k + 0.5)],
        shade(blend(clay, PALETTE.linen, 0.12), tone),
        0.009,
      );
    }
}

function addBed(kit: Furnisher, form: Form, { bed, back }: Cave): void {
  const y = bed.base!;
  const wide = bed.a * 2 - 0.14;
  kit.box([wide, 0.13, 0.82], [bed.s, y + 0.07, back - 0.42], PALETTE.linen, 0.055, [0, 0, 0], 2);
  kit.box(
    [wide * 0.62, 0.075, 0.85],
    [bed.s + wide * 0.17, y + 0.14, back - 0.42],
    PALETTE.ink,
    0.034,
    [0, 0, 0],
    2,
  );
  kit.box(
    [wide * 0.12, 0.08, 0.855],
    [bed.s + wide * 0.02, y + 0.143, back - 0.42],
    PALETTE.accent,
    0.034,
    [0, 0, 0],
    2,
  );
  kit.cushion(
    [0.36, 0.15, 0.5],
    [bed.s - wide * 0.34, y + 0.2, back - 0.4],
    PALETTE.linen,
    [0, 0.1, 0.24],
  );
  // A small lamp of oiled paper in the corner of the bed.
  kit.add(
    softBox(
      [0.09, 0.14, 0.09],
      [bed.s - bed.a + 0.2, y + bed.b * 0.8, back - 0.8],
      0.03,
      [0, 0, 0],
      2,
    ),
    PALETTE.linen,
    'lantern',
  );
  if (form.about.weight !== 'light') return;
  // One hops up: two pegs for the feet, one step as high as a knee each, and a bar to catch.
  for (const [dx, h] of [
    [0.18, 0.62],
    [-0.16, 1.28],
  ] as const)
    kit.box([0.34, 0.07, 0.24], [bed.s + dx, h, back + 0.1], PALETTE.woodDark, 0.02, [0, 0, 0], 2);
  kit.pole([bed.s - 0.5, y + 0.34, back + 0.1], [bed.s + 0.5, y + 0.34, back + 0.1], 0.02);
  for (const side of [-1, 1])
    kit.bar(
      [bed.s + side * 0.46, y + 0.34, back + 0.1],
      [bed.s + side * 0.46, y + 0.34, back - 0.05],
      0.012,
      PALETTE.shellDark,
    );
}

function addShelves(
  kit: Furnisher,
  niches: readonly Hole[],
  back: number,
  { clay, plaster }: Colors,
  weight: Form['about']['weight'],
): void {
  const glazes = [PALETTE.ink, PALETTE.linen, PALETTE.leafDark, clay, PALETTE.accent];
  niches.forEach((hole, i) => {
    const y = hole.base! + 0.004;
    const z = back - 0.1;
    // What came out of the kiln, in the colors of their own glazes.
    const fits = { light: 0.052, usual: 0.062, heavy: 0.07 }[weight];
    if (i === 0) {
      vessel(kit, weight, [hole.s - 0.085, y, z], fits, glazes[0]!);
      vessel(kit, weight, [hole.s + 0.095, y, z - 0.02], fits * 0.78, glazes[1]!);
    } else if (i === 1) {
      for (let n = 0; n < 4; n += 1)
        kit.bowl([hole.s - 0.1, y + n * 0.022, z], 0.082, 0.05, n % 2 ? plaster : clay);
      vessel(kit, weight, [hole.s + 0.11, y, z], fits * 0.8, glazes[4]!);
    } else {
      vessel(kit, weight, [hole.s - 0.04, y, z], fits * 1.05, glazes[2]!);
      kit.mug([hole.s + 0.12, y, z + 0.02], glazes[1]!, false);
    }
  });
}

/** Benches of rammed earth grow out of the walls, with a worn edge and mats on them. */
function addBenches(
  kit: Furnisher,
  form: Form,
  { left, right, back, bed }: Cave,
  worn: Color,
  front: number,
): void {
  const isHeavy = form.about.weight === 'heavy';
  const top = 0.42;
  const deep = isHeavy ? 0.62 : 0.5;
  const seat = (p: Vector3, n: Vector3): Color =>
    shade(worn, n.y > 0.7 ? 1.14 : 0.9 + (p.y - form.floor) * 0.15);
  // Along the right side to the front, and below the shelves.
  const start = Math.max(bed.s + bed.a + 0.12, -0.72);
  kit.add(
    softBox(
      [right - start + 0.1, top, deep],
      [(start + right) / 2, top / 2 - 0.01, back + deep / 2 - 0.05],
      0.07,
      [0, 0, 0],
      3,
    ),
    seat,
  );
  if (isHeavy)
    kit.add(
      softBox(
        [deep, top, front - back - 0.9],
        [left + deep / 2 - 0.03, top / 2 - 0.01, (front + back) / 2],
        0.07,
        [0, 0, 0],
        3,
      ),
      seat,
    );
  kit.add(
    softBox(
      [0.42, top, front - back - 0.6],
      [right - 0.15, top / 2 - 0.01, (front + back) / 2 - 0.1],
      0.07,
      [0, 0, 0],
      3,
    ),
    seat,
  );
  kit.box(
    [0.86, 0.035, deep - 0.1],
    [start + 0.62, top + 0.008, back + deep / 2 - 0.03],
    REED,
    0.012,
  );
  kit.cushion([0.44, 0.13, 0.42], [start + 0.45, top + 0.085, back + 0.24], PALETTE.wool);
  kit.cushion(
    [0.42, 0.12, 0.38],
    [start + 0.95, top + 0.24, back + 0.12],
    blend(PALETTE.accent, PALETTE.linen, 0.25),
    [1.2, 0, 0],
  );
}

function addTable(kit: Furnisher, form: Form, [x, z]: [number, number], colors: Colors): void {
  const { clay } = colors;
  const { weight } = form.about;
  const top = 0.74;
  const slab = weight === 'heavy' ? 0.085 : weight === 'light' ? 0.024 : 0.045;
  const radius = 0.62;
  const wood = blend(PALETTE.woodDark, BAMBOO, 0.35);
  // One round slab of pressed bamboo.
  kit.turned(
    [
      [radius - 0.03, top - slab],
      [radius, top - slab * 0.6],
      [radius, top - 0.012],
      [radius - 0.014, top],
    ],
    [x, 0, z],
    blend(BAMBOO, PALETTE.linen, 0.2),
    44,
  );
  if (weight === 'light') {
    // It hangs from the vault on three thin rods, because hanging costs less than standing here.
    for (let i = 0; i < 3; i += 1) {
      const turn = i * 2.094 + 0.75;
      const [dx, dz] = [Math.cos(turn) * (radius - 0.05), Math.sin(turn) * (radius - 0.05)];
      kit.bar(
        [x + dx, top - 0.05, z + dz],
        [x + dx * 0.35, form.ceiling - form.floor, z + dz * 0.35],
        0.006,
        PALETTE.shellDark,
        6,
      );
      kit.turned(
        [
          [0.016, -0.02],
          [0.02, 0],
          [0.016, 0.02],
        ],
        [x + dx, top - slab - 0.02, z + dz],
        PALETTE.accent,
        10,
      );
    }
  } else if (weight === 'heavy') {
    kit.turned(
      [
        [0.36, 0],
        [0.34, 0.1],
        [0.28, 0.35],
        [0.36, top - slab],
      ],
      [x, 0, z],
      clay,
      28,
    );
  } else
    for (let i = 0; i < 3; i += 1) {
      const turn = i * 2.094 + 0.4;
      kit.pole(
        [x + Math.cos(turn) * 0.5, 0, z + Math.sin(turn) * 0.5],
        [x - Math.cos(turn) * 0.24, top - slab, z - Math.sin(turn) * 0.24],
        0.021,
      );
    }
  addClayWork(kit, form, [x, top, z], colors);
  // Low stools, turned on a wheel like the pots, with a pad of woven reed.
  for (const [sx, sz] of [STOOLS.left, STOOLS.right]) {
    if (weight === 'heavy')
      kit.turned(
        [
          [0.2, 0],
          [0.19, 0.06],
          [0.16, 0.2],
          [0.2, 0.4],
        ],
        [sx, 0, sz],
        clay,
        24,
      );
    else
      for (let i = 0; i < 3; i += 1) {
        const turn = i * 2.094 + sx;
        kit.pole(
          [sx + Math.cos(turn) * 0.19, 0, sz + Math.sin(turn) * 0.19],
          [sx + Math.cos(turn) * 0.1, 0.4, sz + Math.sin(turn) * 0.1],
          0.015,
          wood,
        );
      }
    kit.turned(
      [
        [0.18, 0.4],
        [0.2, 0.415],
        [0.2, 0.435],
        [0.185, 0.452],
      ],
      [sx, 0, sz],
      REED,
      26,
    );
  }
}

/**
 * What a pot looks like here. Wet clay sinks under its own weight, so where that is weak a wall can
 * be as thin as a leaf and rise as high as an arm, and where it is strong a vessel stays low and
 * thick, with a wide foot.
 */
function vessel(
  kit: Furnisher,
  weight: Form['about']['weight'],
  at: [number, number, number],
  size: number,
  color: Color,
): void {
  const outline = {
    light: [
      [0.26, 0],
      [0.3, 0.05],
      [0.42, 1.3],
      [0.5, 2.3],
      [0.36, 3.1],
      [0.13, 3.7],
      [0.11, 4.7],
      [0.17, 5],
      [0.14, 4.95],
    ],
    usual: [
      [0.5, 0],
      [0.62, 0.12],
      [0.98, 0.9],
      [0.92, 1.5],
      [0.55, 2.05],
      [0.46, 2.3],
      [0.58, 2.5],
      [0.5, 2.46],
    ],
    heavy: [
      [1.05, 0],
      [1.12, 0.12],
      [1.3, 0.5],
      [1.28, 0.82],
      [1.12, 1],
      [0.92, 0.98],
      [0.88, 0.6],
    ],
  }[weight] as [number, number][];
  // The wheel leaves a round belly, not a row of rings.
  const smooth = outline.slice(1).flatMap(([r1, y1], i): [number, number][] => {
    const [r0, y0] = outline[i]!;
    return [0, 0.5].map((t) => [lerp(r0, r1, t) * (t > 0 && y1 > y0 ? 1.015 : 1), lerp(y0, y1, t)]);
  });
  kit.turned(
    [...smooth, outline.at(-1)!].map(([r, y]): [number, number] => [r * size, y * size]),
    at,
    color,
    22,
  );
}

/** Raw clay is dark and dull. It gets its color in the kiln. */
const RAW = blend(PALETTE.shell, PALETTE.woodDark, 0.45);

/**
 * Somebody makes pots at this table, every evening, from the ground of this world: a pot in work on
 * its turning plate, coil on coil, a lump of clay under a wet cloth, and two that dry.
 */
function addClayWork(
  kit: Furnisher,
  form: Form,
  [x, y, z]: [number, number, number],
  { clay, plaster }: Colors,
): void {
  const { weight } = form.about;
  const wheel: [number, number] = [x + 0.06, z + 0.04];
  kit.turned(
    [
      [0.06, 0],
      [0.06, 0.03],
      [0.17, 0.034],
      [0.172, 0.05],
      [0.166, 0.054],
    ],
    [wheel[0], y, wheel[1]],
    PALETTE.woodDark,
    30,
  );
  // Coils laid by hand, smooth below and still open above.
  const [count, thick, wide] = {
    light: [15, 0.011, 0.062],
    usual: [8, 0.0125, 0.1],
    heavy: [4, 0.019, 0.145],
  }[weight] as [number, number, number];
  for (let i = 0; i < count; i += 1) {
    const v = i / (count - 1);
    const r = wide * (0.72 + 0.34 * Math.sin(Math.PI * (0.12 + 0.66 * v)));
    const loop = Array.from({ length: 26 }, (_, k) => {
      const t = (k / 26) * Math.PI * 2;
      return from(
        wheel[0] + Math.cos(t) * r,
        y + 0.054 + thick * (1 + 1.72 * i),
        wheel[1] + Math.sin(t) * r,
      );
    });
    kit.add(rope(loop, thick, 6, true), shade(RAW, 0.96 + 0.1 * v));
  }
  const end = y + 0.054 + thick * (1 + 1.72 * count);
  kit.turned(
    [
      [wide * 0.8, 0],
      [wide * 0.8, 0.004],
    ],
    [wheel[0], end - thick * 3.2, wheel[1]],
    shade(RAW, 0.5),
    20,
  );
  // The lump, and the bowl of water for the fingers.
  kit.add(
    softBox([0.19, 0.12, 0.15], [x - 0.36, y + 0.058, z + 0.1], 0.05, [0, 0.4, 0], 3),
    shade(RAW, 0.9),
  );
  kit.drape(
    [x - 0.47, y + 0.124, z + 0.16],
    [x - 0.27, y + 0.124, z + 0.17],
    0.1,
    1,
    0.008,
    plaster,
  );
  kit.bowl([x + 0.37, y, z + 0.2], 0.075, 0.05, PALETTE.ink);
  // Two that dry, each a little paler than when it was wet.
  const size = { light: 0.075, usual: 0.082, heavy: 0.088 }[weight];
  vessel(kit, weight, [x - 0.22, y, z - 0.27], size, blend(RAW, plaster, 0.45));
  vessel(kit, weight, [x + 0.33, y, z - 0.24], size * 0.86, blend(RAW, plaster, 0.62));
  kit.mug([x - 0.12, y, z + 0.36], blend(clay, PALETTE.linen, 0.3), false);
}

const STOOLS = { left: [-1.42, -1.95], right: [0.4, -1.5] } as const;

/** The horn of the window is a seat. Somebody sits there every evening, so it has its own cushions. */
function addWindowSeat(kit: Furnisher, form: Form, { clay }: Colors, random: () => number): void {
  const { window, floor, about } = form;
  const bottom = window.y - window.b - floor;
  const lie = (x: number): number =>
    window.y -
    floor -
    (window.b - 0.045) *
      Math.max(0, 1 - Math.abs(x / (window.a - 0.045)) ** window.power) ** (1 / window.power);
  const pad = about.weight === 'light' ? 0.62 : 1.0;
  kit.cushion([pad, 0.12, 0.4], [0.12, bottom + 0.1, -0.3], PALETTE.wool);
  // The plant stands where the light is, on a slab let into the reveal.
  const x = -window.a * (about.weight === 'heavy' ? 0.72 : 0.6);
  const shelf = Math.max(lie(x), bottom + 0.05) + 0.02;
  kit.box([0.3, 0.035, 0.32], [x, shelf, -0.24], clay, 0.012);
  kit.pot([x, shelf + 0.017, -0.23], 0.088, 0.15, blend(clay, PALETTE.linen, 0.5));
  // It stays low, so that whoever sits behind it can be seen, except where stems weigh nothing.
  const isTall = about.weight === 'light';
  kit.plant([x, shelf + 0.15, -0.23], {
    leaves: isTall ? 13 : 17,
    height: isTall ? 0.6 : 0.2,
    reach: isTall ? 0.3 : 0.22,
    width: isTall ? 0.042 : 0.026,
    droop: 0.1,
    seed: 0.4 + random() * 3,
  });
  // Stones that children carried home.
  for (const [i, dx] of [0.0, 0.055, 0.1].entries())
    kit.fruit(
      [x + 0.2 + dx, lie(x + 0.2 + dx) + 0.018, -0.1 - 0.02 * i],
      0.026 - 0.004 * i,
      [PALETTE.shell, clay, PALETTE.linen][i]!,
    );
}

/** A corner as high as a child: a round mat, and a small settlement of clay. */
function addPlay(kit: Furnisher, { clay, plaster }: Colors, front: number): void {
  const [x, z] = [-1.75, front - 0.62];
  kit.turned(
    [
      [0.5, 0],
      [0.52, 0.012],
      [0.5, 0.028],
    ],
    [x, 0.012, z],
    blend(PALETTE.ink, PALETTE.linen, 0.15),
    40,
  );
  kit.turned(
    [
      [0.3, 0.028],
      [0.3, 0.032],
    ],
    [x, 0.012, z],
    blend(PALETTE.accent, PALETTE.linen, 0.3),
    32,
  );
  const dome = (dx: number, dz: number, r: number, color: Color): unknown =>
    kit.turned(
      [
        [r, 0],
        [r * 0.95, r * 0.4],
        [r * 0.7, r * 0.78],
        [r * 0.3, r * 0.97],
        [0.002, r],
      ],
      [x + dx, 0.044, z + dz],
      color,
      16,
    );
  dome(0.1, 0.1, 0.09, clay);
  dome(-0.12, 0.02, 0.07, plaster);
  dome(0.02, -0.14, 0.055, PALETTE.wool);
  dome(0.24, -0.06, 0.05, plaster);
}

/** Where the light well opens into the vault: a clay collar around a pale round of light. */
function addWellMouth(kit: Furnisher, form: Form, { well: [x, z], high }: Cave, clay: Color): void {
  const y = high - 0.03;
  const r = 0.4;
  kit.add(
    gridSurface(
      [
        [r + 0.12, 0.1],
        [r + 0.1, -0.03],
        [r + 0.02, -0.05],
        [r - 0.02, -0.02],
        [r - 0.03, 0.05],
      ].map(([radius, dy]) =>
        Array.from({ length: 36 }, (_, i) =>
          from(
            x + Math.cos((i / 36) * Math.PI * 2) * radius!,
            y + dy!,
            z + Math.sin((i / 36) * Math.PI * 2) * radius!,
          ),
        ),
      ),
      { closed: true, flip: true },
    ),
    clay,
  );
  const disc = [1, 0.5, 0.001].map((share) =>
    Array.from({ length: 36 }, (_, i) =>
      from(
        x + Math.cos((i / 36) * Math.PI * 2) * r * share,
        y - 0.012,
        z + Math.sin((i / 36) * Math.PI * 2) * r * share,
      ),
    ),
  );
  kit.add(gridSurface(disc, { closed: true, flip: true }), PALETTE.linen, 'lantern');
  if (form.about.plan === 1) return;
  // Beans climb the cords toward it.
  const reach = form.about.weight === 'heavy' ? 0.35 : 0.8;
  for (const [i, turn] of [0.9, 2.3, 3.6].entries()) {
    const [dx, dz] = [Math.cos(turn) * r, Math.sin(turn) * r];
    kit.climber(
      [
        [x + dx, y - 0.02, z + dz],
        [x + dx * 1.15, y - reach * 0.5, z + dz * 1.1],
        [x + dx * 1.05, y - reach * (0.8 + 0.2 * (i % 2)), z + dz],
      ],
      i,
      0.06,
    );
  }
}
