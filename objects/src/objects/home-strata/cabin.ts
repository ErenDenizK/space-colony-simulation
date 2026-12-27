import { type BufferGeometry, type Color, SphereGeometry, Vector3 } from 'three';
import type { HomeDescription } from '../../homes/description';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  type PartBin,
  place,
  profileRing,
  rod,
  rope,
  softBox,
  turned,
} from '../../kit/shapes';
import { byWeight, type LandedForm } from './form';
import { BIRCH, from, Furnisher } from './furniture';

/** The room of the landed is a box, as rooms are on Earth, lined with boards of crates. */
export const ROOM = { left: -3.0, right: 1.75, front: -0.5, back: -3.7 };
const COOL = blend(PALETTE.shell, PALETTE.linen, 0.26);
const TABLE_TOP = 0.74;

type Stand = HomeDescription['stands'][number];

export interface Cabin {
  left: number;
  back: number;
  high: number;
  table: [x: number, z: number];
  lamp: [number, number, number];
  /** Seats, with the way that they face. */
  chairs: { left: [x: number, z: number]; right: [x: number, z: number] };
  stands: (Omit<Stand, 'at'> & { at: [x: number, z: number] })[];
}

export const cabinOf = (form: LandedForm): Cabin =>
  form.about.plan === 0 ? supperOf(form) : workshopOf(form);

function supperOf({ about, ceiling, floor }: LandedForm): Cabin {
  const isHeavy = about.weight === 'heavy';
  const high = ceiling - floor;
  const table: Cabin['table'] = [-0.25, -2.0];
  const [tx, tz] = table;
  const chairs: Cabin['chairs'] = { left: [-1.26, -1.72], right: [0.78, -1.62] };
  return {
    left: ROOM.left,
    back: ROOM.back,
    high,
    table,
    // Nobody hangs a lamp over a head under strong weight. It is screwed to a beam.
    lamp: [tx - 0.05, isHeavy ? high - 0.2 : 1.92, isHeavy ? -1.62 : tz + 0.05],
    chairs,
    stands: [
      { at: [-1.02, -0.98], heading: 0.3, seated: false, task: 'plant' },
      { at: chairs.right, heading: -0.75, seated: true },
      { at: [tx - 0.15, tz - 0.8], heading: 0.1, seated: false, task: 'table' },
      { at: chairs.left, heading: 1.1, seated: true },
      { at: [-0.12, -0.98], heading: 0.1, seated: false, low: true },
      { at: [tx + 0.62, tz - 0.8], heading: -0.05, seated: false },
      { at: [0.5, -0.98], heading: -0.2, seated: false, low: true },
    ],
  };
}

/**
 * They knew one room, and built it everywhere. So its weight shows in what does not work: under weak
 * weight everything is out of reach or hangs, under strong weight nothing stays on the wall.
 */
export function addCabin(parts: PartBin, form: LandedForm, random: () => number): Vector3 {
  const { glass, floor, about } = form;
  const origin = from(glass.x, floor, glass.z);
  const kit = new Furnisher(parts, origin);
  const cabin = cabinOf(form);
  addLining(kit, form, cabin);
  if (about.plan === 0) {
    addTable(kit, form, cabin);
    addKitchen(kit, form, cabin);
    if (about.weight === 'light') addHammock(kit, cabin);
    else addBunk(kit, about.weight === 'heavy');
    addSill(kit, form, random);
    if (about.weight === 'light') addLine(kit, cabin);
    if (about.weight === 'heavy') addPosts(kit, cabin);
    addRammers(kit, about.weight === 'heavy');
    addLamp(kit, cabin);
  } else {
    addWorkshop(kit, form, cabin);
    if (about.weight === 'heavy') addPosts(kit, cabin);
    addSill(kit, form, random);
  }
  const [x, y, z] = cabin.lamp;
  return origin.clone().add(from(x, y - 0.06, z));
}

/** A room where things are mended and raised, because the next ship is years away. */
function workshopOf({ about, ceiling, floor }: LandedForm): Cabin {
  const high = ceiling - floor;
  const by = byWeight(about.weight);
  const table: Cabin['table'] = [0.5, -2.12];
  const chairs: Cabin['chairs'] = { left: [-0.62, -1.72], right: [1.22, -1.58] };
  return {
    left: ROOM.left,
    back: ROOM.back,
    high,
    table,
    lamp: [table[0] - 0.2, by(2.0, 1.78, high - 0.16), table[1] - 0.05],
    chairs,
    stands: [
      { at: [-1.02, -0.98], heading: 0.3, seated: false, task: 'plant' },
      { at: chairs.right, heading: -0.8, seated: true },
      { at: [table[0] - 0.2, table[1] - 0.72], heading: -0.1, seated: false, task: 'table' },
      { at: chairs.left, heading: 0.7, seated: true },
      { at: [0.2, -0.98], heading: -0.1, seated: false, low: true },
      { at: [table[0] + 0.5, table[1] - 0.72], heading: -0.2, seated: false },
      { at: [0.75, -0.98], heading: -0.2, seated: false, low: true },
    ],
  };
}

function addWorkshop(kit: Furnisher, form: LandedForm, cabin: Cabin): void {
  const { weight } = form.about;
  const by = byWeight(weight);
  const { back, high, chairs } = cabin;
  const [x, z] = cabin.table;
  const green = blend(PALETTE.shell, PALETTE.leafDark, 0.2);
  // The lower half of the walls is painted with what was left of the paint for the hull.
  const [wide, dado] = [ROOM.right - ROOM.left, Math.min(1.15, high * 0.5)];
  kit.box(
    [wide, dado, 0.012],
    [(ROOM.left + ROOM.right) / 2, dado / 2, back + 0.007],
    green,
    0.003,
  );
  kit.box([0.012, dado, 3.2], [ROOM.left + 0.007, dado / 2, -2.1], green, 0.003);
  kit.box([wide, 0.05, 0.03], [(ROOM.left + ROOM.right) / 2, dado, back + 0.016], BIRCH, 0.008);
  // A bench on two crates, and on it a helmet that is being mended.
  const top = TABLE_TOP;
  kit.box(
    [1.62, by(0.04, 0.06, 0.09), 0.66],
    [x, top - by(0.02, 0.03, 0.045), z],
    BIRCH,
    0.014,
    [0, 0, 0],
    2,
  );
  for (const dx of [-0.55, 0.55])
    kit.box(
      [0.36, top - 0.06, 0.52],
      [x + dx, (top - 0.06) / 2, z],
      shade(COOL, 1 + dx * 0.1),
      0.035,
      [0, 0, 0],
      2,
    );
  addHelmet(kit, [x - 0.32, top, z + 0.02]);
  kit.box([0.3, 0.012, 0.24], [x + 0.18, top + 0.007, z + 0.06], PALETTE.wool, 0.003, [0, 0.12, 0]);
  for (let i = 0; i < 4; i += 1)
    kit.bar(
      [x + 0.09 + i * 0.06, top + 0.022, z - 0.02],
      [x + 0.09 + i * 0.06 + 0.02, top + 0.022, z + 0.14],
      0.008,
      i % 2 ? PALETTE.steel : PALETTE.woodDark,
    );
  kit.mug([x + 0.5, top, z - 0.12], PALETTE.linen);
  kit.bowl([x + 0.52, top, z + 0.12], 0.08, 0.05, PALETTE.ink);
  for (const [at, turn] of [
    [chairs.left, 0.7],
    [chairs.right, -0.8],
  ] as const) {
    kit.box([0.42, 0.37, 0.42], [at[0], 0.185, at[1]], COOL, 0.03, [0, turn, 0], 2);
    kit.cushion([0.42, 0.09, 0.42], [at[0], 0.405, at[1]], PALETTE.accent, [0, turn, 0]);
  }
  addToolWall(kit, back, weight === 'heavy');
  addSeedlings(kit, form, high);
  // A strip of the ship on two cords, or against the ceiling where nothing should hang.
  const [lx, ly, lz] = cabin.lamp;
  kit.box([1.1, 0.05, 0.14], [lx, ly + 0.03, lz], PALETTE.shell, 0.02, [0, 0, 0], 2);
  kit.add(softBox([1.02, 0.03, 0.1], [lx, ly, lz], 0.012), PALETTE.linen, 'lantern');
  if (weight !== 'heavy')
    for (const dx of [-0.45, 0.45])
      kit.bar([lx + dx, ly + 0.05, lz], [lx + dx, high, lz], 0.004, PALETTE.ink, 5);
}

/** It lies open on the bench with its ring beside it: the same helmet has to last for a life. */
function addHelmet(kit: Furnisher, [x, y, z]: [number, number, number]): void {
  const r = 0.15;
  kit.turned(
    [
      [0.125, 0],
      [0.135, 0.012],
      [0.135, 0.035],
      [0.118, 0.045],
    ],
    [x, y, z],
    PALETTE.steel,
    28,
  );
  kit.add(
    new SphereGeometry(r, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.72).translate(x, y + 0.155, z),
    (p) => {
      const local = p.clone().sub(from(x, y + 0.165, z));
      const isVisor = local.z > 0.055 && Math.abs(local.y) < 0.085;
      return isVisor ? PALETTE.ink : PALETTE.linen;
    },
  );
  kit.box([0.32, 0.04, 0.05], [x, y + 0.27, z - 0.03], PALETTE.accent, 0.018, [0, 0, 0], 2);
}

function addToolWall(kit: Furnisher, back: number, isLow: boolean): void {
  // Trays of screws and parts, each in its place, over a long shelf.
  const colors = [PALETTE.accent, PALETTE.canvas, COOL, PALETTE.wool, PALETTE.canvas, COOL];
  const shelf = isLow ? 1.12 : 1.5;
  kit.box([2.5, 0.035, 0.24], [0.42, shelf, back + 0.13], BIRCH, 0.01);
  for (let i = 0; i < 7; i += 1)
    kit.box(
      [0.28, 0.15 + 0.05 * (i % 2), 0.19],
      [-0.62 + i * 0.345, shelf + 0.095 + 0.025 * (i % 2), back + 0.13],
      colors[i % 6]!,
      0.02,
      [0, 0, 0],
      2,
    );
  const y = isLow ? 1.02 : 1.36;
  for (let i = 0; i < 7; i += 1) {
    const x = -0.55 + i * 0.32;
    const long = 0.22 + 0.09 * Math.abs(Math.sin(i * 1.9));
    kit.bar(
      [x, y, back + 0.05],
      [x, y - long, back + 0.05],
      0.011,
      i % 3 ? PALETTE.woodDark : PALETTE.steel,
      8,
    );
    kit.box(
      [0.05 + 0.05 * (i % 3), 0.05, 0.03],
      [x, y - (i % 2 ? 0 : long), back + 0.055],
      i % 3 ? PALETTE.steel : PALETTE.accent,
      0.012,
    );
  }
}

/** Seedlings on racks beside the wall, each row below its own strip of light. */
function addSeedlings(kit: Furnisher, form: LandedForm, high: number): void {
  const [x, z] = [ROOM.left + 0.36, -2.55];
  const tall = byWeight(form.about.weight)(0.3, 0.2, 0.1);
  const step = byWeight(form.about.weight)(0.72, 0.6, 0.45);
  const rows = Math.min(3, Math.floor((high - 0.35) / step));
  for (const dx of [-0.24, 0.24])
    for (const dz of [-0.8, 0.8])
      kit.bar([x + dx, 0, z + dz], [x + dx, 0.32 + rows * step, z + dz], 0.018, PALETTE.steel, 8);
  for (let row = 0; row < rows; row += 1) {
    const y = 0.32 + row * step;
    kit.box([0.52, 0.03, 1.66], [x, y, z], PALETTE.shell, 0.01);
    kit.box(
      [0.44, 0.09, 1.52],
      [x, y + 0.06, z],
      blend(PALETTE.woodDark, PALETTE.shell, 0.2),
      0.02,
    );
    for (let i = 0; i < 6; i += 1)
      kit.plant([x + 0.05 * Math.sin(i * 4 + row), y + 0.1, z - 0.64 + i * 0.256], {
        leaves: 8,
        height: tall * (0.8 + 0.35 * Math.abs(Math.sin(i * 1.7 + row))),
        reach: 0.13,
        width: 0.032,
        droop: 0.03,
        seed: i + row * 7,
        color: (i + row) % 4 === 3 ? blend(PALETTE.leaf, PALETTE.accent, 0.25) : PALETTE.leaf,
      });
    kit.add(
      softBox([0.05, 0.025, 1.4], [x + 0.2, y + step - 0.045, z], 0.01),
      PALETTE.linen,
      'lantern',
    );
  }
  kit.box([0.52, 0.03, 1.66], [x, 0.32 + rows * step, z], PALETTE.shell, 0.01);
}

/** An enamel shade, as over any kitchen table at home. */
function addLamp(kit: Furnisher, { lamp: [x, y, z], high }: Cabin): void {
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
  if (high - y > 0.25) kit.bar([x, y + 0.2, z], [x, high, z], 0.005, PALETTE.ink, 5);
}

function addLining(kit: Furnisher, form: LandedForm, { high }: Cabin): void {
  const { left, right, front, back } = ROOM;
  const { weight } = form.about;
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
  // The boards were one size, so a tall room needed a second row of them.
  if (weight === 'light')
    kit.box([w, 0.07, 0.022], [(left + right) / 2, 2.42, back + 0.011], shade(wall, 0.9), 0.006);
  kit.box([w, 0.1, 0.024], [(left + right) / 2, 0.05, back + 0.012], BIRCH, 0.008);
  kit.box([0.024, 0.1, d], [left + 0.012, 0.05, (front + back) / 2], BIRCH, 0.008);
  const beams = { light: [-2.2], usual: [-1.3, -2.45], heavy: [-0.95, -1.62, -2.3, -2.95] }[weight];
  const thick = { light: 0.09, usual: 0.13, heavy: 0.2 }[weight];
  for (const z of beams)
    kit.box(
      [w, thick, thick * 0.9],
      [(left + right) / 2, high - thick * 0.42, z],
      PALETTE.shell,
      0.02,
    );
  for (let i = 0; i < 12; i += 1)
    kit.box(
      [w, 0.05, d / 12 - 0.005],
      [(left + right) / 2, -0.025, back + (d * (i + 0.5)) / 12],
      shade(BIRCH, 0.62 + 0.09 * Math.sin(i * 2.7)),
      0.006,
    );
  kit.box([2.5, 0.014, 1.6], [-0.4, 0.007, -1.95], PALETTE.wool, 0.006);
  kit.box([2.3, 0.016, 1.4], [-0.4, 0.008, -1.95], blend(PALETTE.linen, PALETTE.wool, 0.18), 0.006);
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

function addTable(kit: Furnisher, form: LandedForm, { table: [x, z], chairs }: Cabin): void {
  const { weight } = form.about;
  const top = TABLE_TOP;
  // The lid of a crate, turned over, with its rim still on.
  kit.box([1.4, 0.04, 0.8], [x, top - 0.02, z], BIRCH, 0.014, [0, 0, 0], 2);
  kit.box([1.3, 0.05, 0.7], [x, top - 0.06, z], PALETTE.shell, 0.012);
  if (weight === 'heavy')
    // Its legs gave way in the first winter. Two boxes do not.
    for (const dx of [-0.42, 0.42])
      kit.box(
        [0.46, top - 0.09, 0.6],
        [x + dx, (top - 0.09) / 2, z],
        shade(COOL, dx > 0 ? 0.92 : 1.02),
        0.035,
        [0, 0, 0],
        2,
      );
  else
    for (const dx of [-0.6, 0.6])
      for (const dz of [-0.29, 0.29])
        kit.box(
          [0.055, top - 0.05, 0.055],
          [x + dx, (top - 0.05) / 2, z + dz],
          shade(BIRCH, 0.86),
          0.01,
        );
  addSupper(kit, form, [x, top, z]);
  const seats = [
    [chairs.left, 1.1],
    [chairs.right, -0.75],
  ] as const;
  for (const [at, turn] of seats) {
    if (weight !== 'heavy') {
      addChair(kit, at, turn, BIRCH);
      continue;
    }
    kit.box([0.46, 0.36, 0.42], [at[0], 0.18, at[1]], COOL, 0.03, [0, turn, 0], 2);
    kit.cushion([0.46, 0.11, 0.42], [at[0], 0.405, at[1]], PALETTE.wool, [0, turn, 0]);
  }
}

/**
 * Bread and soup. The bread is the first thing that this world changed: the same dough climbs like a
 * hat where it weighs little, and stays as flat as a stone where it weighs much.
 */
function addSupper(kit: Furnisher, form: LandedForm, [x, y, z]: [number, number, number]): void {
  const { weight } = form.about;
  const [wide, high] = { light: [0.115, 0.31], usual: [0.15, 0.135], heavy: [0.2, 0.055] }[
    weight
  ] as [number, number];
  const crust = blend(PALETTE.accent, PALETTE.woodDark, 0.45);
  const [bx, bz] = [x + 0.02, z - 0.02];
  kit.box([0.56, 0.022, 0.32], [bx + 0.05, y + 0.011, bz], PALETTE.woodDark, 0.008);
  const at = y + 0.022;
  // How far the loaf reaches out at a share of its height.
  const belly = (v: number): number =>
    wide *
    (weight === 'heavy' ? (1 - v ** 3.2) ** 0.5 : Math.sin(Math.PI * (0.3 + 0.7 * v)) ** 0.62);
  const loaf = Array.from({ length: 13 }, (_, i) => {
    const v = 1 - (1 - i / 12) ** 1.4;
    const r = i === 12 ? 0.002 : belly(v);
    return Array.from({ length: 28 }, (_c, k) => {
      const t = (k / 28) * Math.PI * 2;
      return from(bx + Math.cos(t) * r * 1.12, at + high * v, bz + Math.sin(t) * r * 0.88);
    });
  });
  kit.add(gridSurface(loaf, { closed: true, flip: true }), blend(crust, PALETTE.canvas, 0.2));
  // The cuts of the knife have opened in the oven.
  for (const d of [-0.42, 0.05, 0.5]) {
    const cut = Array.from({ length: 9 }, (_, i) => {
      const u = -0.62 + (i / 8) * 1.24;
      const side = Math.hypot(d, u * 0.7);
      let v = 0.02;
      while (v < 0.99 && belly(v) / wide > side) v += 0.02;
      return from(bx + d * wide * 1.12, at + high * Math.min(0.985, v), bz + u * 0.7 * wide * 0.88);
    });
    if (weight !== 'light') kit.add(rope(cut, 0.008, 5), blend(PALETTE.canvas, crust, 0.25));
  }
  // Two slices, and the knife beside them.
  for (const [i, dx] of [0.06, 0.1].entries())
    kit.box(
      [0.15, 0.02, 0.12],
      [bx + wide * 1.12 + dx, at + 0.014 + i * 0.026, bz + 0.03 - i * 0.03],
      i === 0 ? shade(PALETTE.canvas, 0.94) : PALETTE.canvas,
      0.008,
      [0, 0.3 * i, i * 0.2],
    );
  kit.box(
    [0.2, 0.004, 0.022],
    [bx - 0.02, at + 0.004, bz + 0.135],
    PALETTE.steel,
    0.001,
    [0, 0.06, 0],
  );
  kit.box(
    [0.09, 0.016, 0.022],
    [bx - 0.165, at + 0.008, bz + 0.143],
    PALETTE.shellDark,
    0.007,
    [0, 0.06, 0],
  );
  // Two bowls of soup, and the pot between those who eat.
  for (const [dx, dz] of [
    [-0.46, 0.12],
    [0.5, 0.17],
  ] as const) {
    kit.bowl([x + dx, y, z + dz], 0.088, 0.06, dx < 0 ? PALETTE.linen : PALETTE.ink);
    kit.turned(
      [
        [0.074, 0],
        [0.002, 0.001],
      ],
      [x + dx, y + 0.045, z + dz],
      blend(PALETTE.accent, PALETTE.wool, 0.45),
      18,
    );
  }
  kit.turned(
    [
      [0.115, 0],
      [0.125, 0.012],
      [0.125, 0.125],
      [0.132, 0.13],
      [0.128, 0.138],
      [0.05, 0.158],
      [0.018, 0.16],
      [0.02, 0.182],
      [0.004, 0.188],
    ],
    [x - 0.42, y, z - 0.2],
    blend(PALETTE.ink, PALETTE.shell, 0.3),
    26,
  );
  for (const side of [-1, 1])
    kit.box(
      [0.05, 0.016, 0.06],
      [x - 0.42 + side * 0.145, y + 0.1, z - 0.2],
      PALETTE.fitting,
      0.007,
    );
}

function addKitchen(kit: Furnisher, form: LandedForm, { back }: Cabin): void {
  const { weight } = form.about;
  const z = back + 0.25;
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
  // The kettle came in the first hold.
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
    [-0.62, top, z],
    PALETTE.wool,
  );
  kit.bar([-0.53, top + 0.06, z + 0.02], [-0.46, top + 0.14, z + 0.04], 0.012, PALETTE.wool);
  if (weight === 'heavy') {
    // Two boards came down, one after the other. Since then the books lie, and the sea leans.
    addPicture(kit, [0.12, top + 0.24, back + 0.05]);
    addPile(kit, [0.72, top, z - 0.04]);
    addPile(kit, [1.08, top, z - 0.02]);
    for (const x of [0.5, 1.25])
      kit.box([0.03, 0.16, 0.05], [x, 1.62, back + 0.03], PALETTE.shellDark, 0.008);
    return;
  }
  const shelf = weight === 'light' ? 2.12 : 1.48;
  kit.box([1.5, 0.03, 0.21], [0.45, shelf - 0.015, back + 0.12], BIRCH, 0.008);
  for (const x of [-0.2, 1.1])
    kit.box([0.03, 0.16, 0.18], [x, shelf - 0.1, back + 0.1], PALETTE.shellDark, 0.008);
  let x = -0.18;
  for (const [thick, height, color] of BOOKS) {
    kit.book([x + thick / 2, shelf + height / 2, back + 0.12], [thick, height, 0.15], color);
    x += thick + 0.004;
  }
  kit.book([x + 0.05, shelf + 0.105, back + 0.12], [0.03, 0.22, 0.15], PALETTE.linen, [0, 0, 0.24]);
  kit
    .mug([0.74, shelf, back + 0.12], PALETTE.linen)
    .mug([0.88, shelf, back + 0.12], PALETTE.wool)
    .mug([1.02, shelf, back + 0.12], PALETTE.ink);
  addPicture(kit, weight === 'light' ? [0.3, 1.52, back + 0.024] : [-1.12, 1.62, back + 0.024]);
}

const BOOKS: readonly (readonly [thick: number, height: number, color: Color])[] = [
  [0.034, 0.23, PALETTE.ink],
  [0.024, 0.2, PALETTE.wool],
  [0.04, 0.25, PALETTE.linen],
  [0.028, 0.22, PALETTE.leafDark],
  [0.022, 0.19, PALETTE.accent],
  [0.036, 0.24, PALETTE.clay],
  [0.03, 0.21, PALETTE.ink],
  [0.026, 0.23, PALETTE.shell],
];

function addPile(kit: Furnisher, [x, y, z]: [number, number, number]): void {
  let at = y;
  BOOKS.slice(x > 0.9 ? 4 : 0, x > 0.9 ? 8 : 4).forEach(([thick, long, color], i) => {
    kit.book([x, at + thick / 2, z], [long, thick, 0.16], color, [0, 0.12 * Math.sin(i * 2.6), 0]);
    at += thick;
  });
}

/** Sea, a shore, and a sun behind haze, painted by somebody who has seen them. */
function addPicture(kit: Furnisher, [x, y, z]: [number, number, number]): void {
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

/** A bed of two crates along the wall. Under strong weight it stands on the floor without them. */
function addBunk(kit: Furnisher, isLow: boolean): void {
  const [x, z] = [-2.38, -2.78];
  const top = isLow ? 0.3 : 0.46;
  kit.box([1.2, top - 0.16, 1.8], [x, (top - 0.16) / 2, z], COOL, 0.04, [0, 0, 0], 2);
  kit.box([1.16, 0.17, 1.78], [x, top - 0.085, z], PALETTE.linen, 0.07, [0, 0, 0], 2);
  kit.box([1.21, 0.1, 1.12], [x, top - 0.035, z + 0.33], PALETTE.ink, 0.045, [0, 0, 0], 2);
  kit.box([1.215, 0.105, 0.09], [x, top - 0.033, z + 0.5], PALETTE.accent, 0.045, [0, 0, 0], 2);
  kit.cushion([0.6, 0.17, 0.38], [x, top + 0.08, z - 0.6], PALETTE.linen, [0.25, 0, 0]);
  addCards(kit, -2.72, 1.5);
}

/** Pictures from people who stayed behind. */
function addCards(kit: Furnisher, x: number, y: number): void {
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
      [x + i * 0.17, y - 0.03 * Math.sin((i / 4) * Math.PI), ROOM.back + 0.02],
      color,
      0.001,
      [0, 0, 0.08 * Math.sin(i * 2.4)],
    );
}

/** Two straps and a cloth from the ship: here a bed weighs nothing, so it hangs above the heads. */
function addHammock(kit: Furnisher, { back, left }: Cabin): void {
  const [a, b] = [from(left + 0.02, 2.2, -1.55), from(-0.95, 2.28, back + 0.02)];
  const way = b.clone().sub(a);
  const across = from(-way.z, 0, way.x).normalize();
  const middle = (u: number): Vector3 =>
    a
      .clone()
      .addScaledVector(way, u)
      .add(from(0, -0.62 * (1 - (2 * u - 1) ** 2), 0));
  const [first, last] = [0.16, 0.84];
  const rows = (lift: number): Vector3[][] =>
    Array.from({ length: 21 }, (_, i) => {
      const u = lerp(first, last, i / 20);
      const open = Math.sin(Math.PI * (0.06 + 0.88 * (i / 20))) ** 0.55;
      return Array.from({ length: 13 }, (_c, k) => {
        const v = (k / 12) * 2 - 1;
        return middle(u)
          .addScaledVector(across, 0.42 * open * v)
          .add(from(0, 0.24 * open * v * v + lift, 0));
      });
    });
  const cloth = blend(PALETTE.wool, PALETTE.accent, 0.3);
  kit.add(gridSurface(rows(0)), cloth);
  kit.add(gridSurface(rows(-0.008), { flip: true }), shade(cloth, 0.86));
  const hold = (u: number): Vector3 => middle(u);
  for (const [end, inner] of [
    [a, first],
    [b, last],
  ] as const) {
    for (const v of [-0.6, -0.2, 0.2, 0.6]) {
      const open = Math.sin(Math.PI * 0.06) ** 0.55;
      const edge = hold(inner)
        .addScaledVector(across, 0.42 * open * v)
        .add(from(0, 0.24 * open * v * v, 0));
      kit.bar([edge.x, edge.y, edge.z], [end.x, end.y, end.z], 0.006, PALETTE.webbing, 5);
    }
    kit.add(new SphereGeometry(0.028, 10, 8).translate(end.x, end.y, end.z), PALETTE.shellDark);
  }
  const head = middle(0.66);
  kit.cushion([0.34, 0.14, 0.46], [head.x, head.y + 0.1, head.z], PALETTE.linen, [0, 0.7, 0.2]);
  const feet = middle(0.38);
  kit.cushion([0.62, 0.12, 0.5], [feet.x, feet.y + 0.08, feet.z], PALETTE.ink, [0, 0.7, -0.12]);
  addCards(kit, -2.8, 1.35);
}

/** Washing hangs where on Earth nobody would reach. One hop is enough. */
function addLine(kit: Furnisher, { back }: Cabin): void {
  const [a, b] = [from(-0.62, 2.78, back + 0.1), from(ROOM.right - 0.02, 2.72, -2.2)];
  const at = (u: number): Vector3 =>
    a
      .clone()
      .lerp(b, u)
      .add(from(0, -0.07 * Math.sin(Math.PI * u), 0));
  kit.add(
    rope(
      Array.from({ length: 13 }, (_, i) => at(i / 12)),
      0.005,
      5,
    ),
    PALETTE.rope,
  );
  const cloths: [number, number, number, Color][] = [
    [0.14, 0.27, 0.42, PALETTE.linen],
    [0.31, 0.38, 0.2, PALETTE.wool],
    [0.4, 0.47, 0.2, PALETTE.wool],
    [0.53, 0.7, 0.46, blend(PALETTE.ink, PALETTE.linen, 0.35)],
  ];
  for (const [u0, u1, drop, color] of cloths)
    kit.drape(at(u0).toArray(), at(u1).toArray(), drop, 1, 0.012, color);
}

/** The ceiling has sunk by a hand's breadth, so two legs of the lander stand below it. */
function addPosts(kit: Furnisher, { high }: Cabin): void {
  for (const x of [-1.62, 1.28]) {
    const z = -2.3;
    kit.box([0.34, 0.03, 0.34], [x, 0.015, z], PALETTE.shellDark, 0.01);
    kit.bar([x, 0.03, z], [x, 1.05, z], 0.068, PALETTE.shell, 18);
    kit.turned(
      [
        [0.085, 0],
        [0.09, 0.015],
        [0.09, 0.07],
        [0.08, 0.085],
      ],
      [x, 0.98, z],
      PALETTE.fitting,
    );
    kit.bar([x, 1.05, z], [x, high - 0.2, z], 0.045, PALETTE.steel, 16);
    kit.box([0.42, 0.035, 0.24], [x, high - 0.2, z], PALETTE.shellDark, 0.01);
  }
}

/** The tools that made this house lean in the corner: a long pole, a heavy foot. */
function addRammers(kit: Furnisher, isLow: boolean): void {
  const back = ROOM.back;
  for (const [x, long, lean] of isLow
    ? ([[1.5, 1.25, 0.04]] as const)
    : ([
        [1.42, 1.5, 0.05],
        [1.6, 1.38, -0.03],
      ] as const)) {
    kit.bar([x, 0.1, back + 0.34], [x + lean * 2, long, back + 0.03], 0.018, BIRCH, 10);
    kit.box([0.15, 0.11, 0.15], [x - 0.01, 0.07, back + 0.36], PALETTE.shellDark, 0.012);
  }
}

/** Seedlings in half a crate at the window: what they eat begins here. */
function addSill(kit: Furnisher, form: LandedForm, random: () => number): void {
  const { window, floor, about } = form;
  const low = window.y - window.b - floor;
  const long = 0.78;
  const x0 = -window.a + 0.3;
  const z = -0.27;
  kit.box([long, 0.13, 0.2], [x0 + long / 2, low + 0.066, z], PALETTE.shell, 0.018, [0, 0, 0], 2);
  kit.box([long - 0.05, 0.012, 0.15], [x0 + long / 2, low + 0.128, z], PALETTE.woodDark, 0.003);
  const tall = { light: 0.24, usual: 0.17, heavy: 0.09 }[about.weight];
  const seed = random() * 3;
  for (let i = 0; i < 6; i += 1)
    kit.plant([x0 + 0.09 + i * ((long - 0.18) / 5), low + 0.13, z + 0.02 * Math.sin(i * 3)], {
      leaves: 6,
      height: tall * (0.85 + 0.3 * Math.abs(Math.sin(i * 2 + seed))),
      reach: { light: 0.08, usual: 0.1, heavy: 0.12 }[about.weight],
      width: 0.024,
      droop: 0.03,
      seed: seed + i,
      color: i % 3 === 2 ? blend(PALETTE.leaf, PALETTE.accent, 0.3) : PALETTE.leaf,
    });
  kit
    .book([0.62, low + 0.016, -0.24], [0.2, 0.03, 0.15], PALETTE.wool, [0, 0.3, 0])
    .mug([0.62, low + 0.031, -0.24], PALETTE.linen);
  // Low things in front: a crate of toys for whoever is still small.
  kit.box([0.42, 0.3, 0.32], [-1.95, 0.15, -0.95], COOL, 0.03, [0, 0.2, 0], 2);
  kit.box([0.36, 0.02, 0.26], [-1.95, 0.296, -0.95], shade(COOL, 0.45), 0.004, [0, 0.2, 0]);
  kit
    .fruit([-2.0, 0.34, -0.98], 0.075, PALETTE.wool)
    .box([0.09, 0.09, 0.09], [-1.85, 0.33, -0.92], PALETTE.accent, 0.008, [0.3, 0.5, 0.2]);
}

/**
 * A shallow bay behind each small window, with a lamp and one thing that somebody holds dear.
 * Returns the lamp of the first one.
 */
export function addStores(parts: PartBin, form: LandedForm, panes: readonly Vector3[]): Vector3 {
  const lamps = form.small.map((hole, i) => {
    const kit = new Furnisher(parts, panes[i]!.clone().add(from(0, 0, -0.3)), 'den');
    const [w, h, deep] = [hole.a + 0.1, hole.b + 0.1, 0.62];
    const paint = blend(i === 0 ? PALETTE.leafDark : PALETTE.accent, PALETTE.lining, 0.45);
    const face = (a: Vector3, b: Vector3, c: Vector3, color: Color): unknown =>
      kit.add(
        gridSurface(
          Array.from({ length: 5 }, (_, r) =>
            Array.from({ length: 5 }, (_c, k) =>
              a
                .clone()
                .addScaledVector(b, k / 4)
                .addScaledVector(c, r / 4),
            ),
          ),
        ),
        color,
      );
    const pale = blend(PALETTE.lining, PALETTE.linen, 0.3);
    face(from(-w, -h, -deep), from(2 * w, 0, 0), from(0, 2 * h, 0), paint);
    face(from(-w, -h, 0), from(0, 0, -deep), from(0, 2 * h, 0), pale);
    face(from(w, -h, -deep), from(0, 0, deep), from(0, 2 * h, 0), pale);
    face(from(-w, h, -deep), from(2 * w, 0, 0), from(0, 0, deep), pale);
    face(from(-w, -h, 0), from(2 * w, 0, 0), from(0, 0, -deep), BIRCH);
    addKeepsake(kit, form, i, { w: hole.a, h: hole.b, low: -h });
    const lamp: [number, number, number] = [w * 0.5, h * 0.55, -0.24];
    const globe = Math.min(0.07, h * 0.24);
    kit.add(new SphereGeometry(globe, 16, 12).translate(...lamp), PALETTE.linen, 'lantern');
    kit.bar(lamp, [lamp[0], h, lamp[2]], 0.005, PALETTE.ink, 5);
    return kit.origin.clone().add(from(...lamp));
  });
  return lamps[0]!;
}

function addKeepsake(
  kit: Furnisher,
  { about }: LandedForm,
  index: number,
  { w, h, low }: { w: number; h: number; low: number },
): void {
  if (index > 0) {
    // Below the roof, a loft: bedding rolled up for the day.
    kit.cushion([w * 1.3, 0.2, 0.3], [-0.04, low + 0.12, -0.3], PALETTE.linen);
    kit.cushion([w * 1.1, 0.16, 0.28], [-0.08, low + 0.28, -0.3], PALETTE.accent);
    return;
  }
  if (about.plan === 0) {
    // A globe of the world that they left, and a curtain, although nobody passes by.
    const r = Math.min(0.24, h * 0.52);
    const y = low + r + 0.12;
    const x = -w * 0.18;
    kit.turned(
      [
        [r * 0.6, 0],
        [r * 0.55, 0.03],
        [0.02, 0.05],
        [0.018, 0.14],
      ],
      [x, low, -0.3],
      PALETTE.woodDark,
    );
    kit.add(new SphereGeometry(r, 36, 26).translate(x, y, -0.3), (p) => {
      const q = p
        .clone()
        .sub(kit.origin)
        .sub(from(x, y, -0.3))
        .divideScalar(r);
      const land =
        Math.sin(q.x * 3.1 + 1.2) +
        Math.sin(q.y * 3.7 - 0.6 + q.x * 2) +
        0.6 * Math.sin(q.z * 5 + q.y * 4);
      return Math.abs(q.y) > 0.9 ? PALETTE.linen : land > 0.9 ? PALETTE.leaf : PALETTE.ink;
    });
    for (const side of [-1, 1])
      kit.drape(
        [side * (w - 0.02), h + 0.06, -0.05],
        [side * (w - 0.24), h + 0.06, -0.05],
        h * 2 + 0.08,
        2,
        0.025,
        PALETTE.linen,
      );
    return;
  }
  // A plant from home in the pot that crossed the dark with it.
  kit.pot([-w * 0.2, low, -0.3], w * 0.42, h * 0.75, PALETTE.linen);
  kit.plant([-w * 0.2, low + h * 0.7, -0.3], {
    leaves: 13,
    height: h * 0.95,
    reach: w * 0.7,
    width: 0.036,
    droop: 0.05,
    seed: 4,
  });
}
