import { type BufferGeometry, Color, SphereGeometry, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  type PartBin,
  place,
  rod,
  rope,
  softBox,
  turned,
  webbing,
} from '../../kit/shapes';
import { insideRing } from './form';
import { addShell, type Room, type RoomReport } from './room';
import {
  addCushion,
  addMattress,
  addStool,
  book,
  drape,
  jar,
  mug,
  plant,
  pot,
  uprightPlant,
} from './things';

const BIRCH = blend(PALETTE.wood, PALETTE.linen, 0.28);
const COOL = blend(PALETTE.shell, PALETTE.linen, 0.26);
const SEAMS = 18;

/** A sea, some land, some ice: the only round thing in the house that is not a machine. */
export function addGlobeOfEarth(parts: PartBin, at: Vector3): void {
  const radius = 0.12;
  const sea = blend(PALETTE.ink, new Color(0x4f86a0), 0.7);
  const land = blend(PALETTE.leaf, PALETTE.canvasSoil, 0.35);
  parts.add(
    'room',
    new SphereGeometry(radius, 30, 20).rotateZ(0.41).translate(at.x, at.y + 0.2, at.z),
    (p) => {
      const [x, y, z] = [(p.x - at.x) / radius, (p.y - at.y - 0.2) / radius, (p.z - at.z) / radius];
      if (Math.abs(y) > 0.9) return PALETTE.linen;
      const shape =
        Math.sin(x * 3.1 + 1.2) * Math.cos(z * 2.6 + y * 1.7) +
        0.5 * Math.sin(y * 5.3 + x * 4.1 + z * 1.3);
      return shape > 0.28 ? land : sea;
    },
  );
  const ring = Array.from({ length: 17 }, (_, i) => {
    const angle = -Math.PI / 2 + 0.3 + (i / 16) * Math.PI;
    return new Vector3(at.x + Math.cos(angle) * 0.14, at.y + 0.2 + Math.sin(angle) * 0.14, at.z);
  });
  parts.add('room', rope(ring, 0.006, 5), PALETTE.accent);
  parts.add(
    'room',
    turned(
      [
        [0.075, 0],
        [0.07, 0.015],
        [0.014, 0.03],
        [0.012, 0.075],
      ],
      at.toArray(),
      16,
    ),
    PALETTE.woodDark,
  );
}

/** The painted steel of the ship's machines. */
const MACHINE = blend(PALETTE.canvas, PALETTE.steel, 0.35);
/** The soil of the walls, dried on everything that the machine has touched. */
const DRIED = blend(PALETTE.ballast, PALETTE.linen, 0.25);

/**
 * The head of the machine that laid this house. Whoever lives here keeps it running, and mends it
 * where the light is. Its mouth points down, and `place` puts it where its weight lets it be.
 */
function addPrintHead(
  parts: PartBin,
  at: Vector3,
  rotation: [number, number, number] = [0, 0, 0],
): void {
  const add = (geometry: BufferGeometry, color: Color): unknown =>
    parts.add('room', place(geometry, at, rotation), color);
  const zero: [number, number, number] = [0, 0, 0];
  add(
    turned(
      [
        [0.05, 0],
        [0.062, 0.012],
        [0.068, 0.1],
        [0.078, 0.13],
      ],
      zero,
      20,
    ),
    DRIED,
  );
  add(
    turned(
      [
        [0.08, 0.125],
        [0.15, 0.215],
        [0.158, 0.235],
        [0.158, 0.37],
        [0.146, 0.385],
      ],
      zero,
      24,
    ),
    MACHINE,
  );
  for (const y of [0.225, 0.372])
    add(
      turned(
        [
          [0.165, y - 0.015],
          [0.174, y - 0.008],
          [0.174, y + 0.018],
          [0.165, y + 0.025],
        ],
        zero,
        24,
      ),
      PALETTE.shell,
    );
  add(softBox([0.13, 0.16, 0.1], [0.19, 0.31, 0], 0.025, [0, 0, 0], 2), PALETTE.shell);
  add(softBox([0.05, 0.03, 0.05], [0.19, 0.405, 0], 0.012), PALETTE.accent);
  const hose = Array.from({ length: 12 }, (_, i) => {
    const u = i / 11;
    return new Vector3(-0.17 * u ** 2, 0.38 + 0.2 * Math.sin(u * 1.75), 0.03 * u);
  });
  add(rope(hose, 0.052, 10), PALETTE.shellDark);
  for (let i = 2; i < 11; i += 3) {
    const [p, q] = [hose[i]!, hose[i + 1]!];
    add(rod(p, p.clone().lerp(q, 0.5), 0.058, 10), PALETTE.steel);
  }
}

/** What lies on the table while the head is open: its seals by size, a wrench, a wound test piece. */
function addMending(parts: PartBin, top: Vector3): void {
  parts.add(
    'room',
    softBox([0.62, 0.008, 0.5], [top.x + 0.26, top.y + 0.005, top.z + 0.02], 0.004, [0, 0.06, 0]),
    blend(PALETTE.ink, PALETTE.linen, 0.18),
  );
  for (const [i, radius] of [0.075, 0.057, 0.041].entries())
    parts.add(
      'room',
      rope(
        Array.from({ length: 22 }, (_, k) => {
          const angle = (k / 22) * Math.PI * 2;
          return new Vector3(
            top.x + 0.07 + i * 0.145 + Math.cos(angle) * radius,
            top.y + 0.018,
            top.z + 0.16 + Math.sin(angle) * radius,
          );
        }),
        0.0095,
        6,
        true,
      ),
      i === 1 ? PALETTE.accent : PALETTE.shellDark,
    );
  const wrench = place(
    softBox([0.2, 0.014, 0.024], [0, 0, 0], 0.006),
    [top.x + 0.34, top.y + 0.017, top.z - 0.02],
    [0, 0.5, 0],
  );
  parts.add('room', wrench, PALETTE.steel);
  for (const side of [-1, 1])
    parts.add(
      'room',
      place(
        turned(
          [
            [0.026, 0],
            [0.028, 0.008],
            [0.026, 0.016],
          ],
          [side * 0.1, -0.008, 0],
          8,
        ),
        [top.x + 0.34, top.y + 0.017, top.z - 0.02],
        [0, 0.5, 0],
      ),
      PALETTE.steel,
    );
  // Three beads on each other: the first thing it does when it runs again.
  for (let i = 0; i < 3; i += 1)
    parts.add(
      'room',
      softBox(
        [0.2 - 0.012 * i, 0.036, 0.062],
        [top.x + 0.5, top.y + 0.018 + i * 0.033, top.z - 0.13],
        0.017,
        [0, -0.35, 0],
        3,
      ),
      shade(DRIED, 1 - 0.08 * (i % 2)),
    );
}

/** A photograph from home, as large as the bag allowed: hills, a sea, a morning. */
export function addPhotograph(parts: PartBin, room: Room, x: number, y: number): void {
  const { at, depth } = room;
  const [w, h] = [0.86, 0.5];
  const z = -depth + 0.17;
  parts.add('room', softBox([w + 0.05, h + 0.05, 0.02], at(x, y, z).toArray(), 0.006), BIRCH);
  const [columns, rows] = [24, 14];
  const grid = Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: columns + 1 }, (_, c) =>
      at(x + (c / columns - 0.5) * w, y + (r / rows - 0.5) * h, z + 0.0125),
    ),
  );
  parts.add('room', gridSurface(grid), (_p, _n, index) => {
    const [u, v] = [(index % (columns + 1)) / columns, Math.floor(index / (columns + 1)) / rows];
    const near = 0.34 + 0.13 * Math.sin(u * 4 + 0.4);
    const far = 0.6 + 0.1 * Math.sin(u * 6.5 + 2);
    if (v < near) return blend(PALETTE.leaf, PALETTE.leafDark, 0.4 * u);
    if (v < 0.47) return blend(PALETTE.ink, new Color(0x6f9fb0), 0.7);
    if (v < far) return blend(PALETTE.leafDark, PALETTE.ink, 0.45);
    return blend(PALETTE.linen, new Color(0x9ec1cc), v);
  });
}

/** Crates from the hold with a board on top. Lids and latches are still on them. */
function addKitchen(parts: PartBin, room: Room, random: () => number): void {
  const { at, depth, form } = room;
  const { weight } = form;
  const z = -depth + 0.52;
  // Under this weight nobody lifts a crate onto another, and in a light world they go up the wall.
  const [first, pitch, count] = [weight === 0 ? -0.72 : -1.42, 0.82, weight === 0 ? 2 : 3];
  const crate = (x: number, y: number, dz = 0): void => {
    parts.add(
      'room',
      softBox([0.79, 0.8, 0.56], at(x, y, z + dz).toArray(), 0.05, [0, 0, 0], 3),
      COOL,
    );
    parts.add(
      'room',
      softBox([0.62, 0.6, 0.03], at(x, y, z + dz + 0.281).toArray(), 0.014, [0, 0, 0], 2),
      shade(COOL, 0.88),
    );
    parts.add(
      'room',
      softBox([0.16, 0.035, 0.03], at(x, y + 0.22, z + dz + 0.305).toArray(), 0.01),
      PALETTE.accent,
    );
  };
  for (let i = 0; i < count; i += 1) crate(first + pitch * i, 0.44);
  const middle = first + (pitch * (count - 1)) / 2;
  const wide = pitch * count + 0.08;
  parts.add(
    'room',
    softBox([wide, 0.045, 0.64], at(middle, 0.865, z + 0.02).toArray(), 0.014, [0, 0, 0], 2),
    BIRCH,
  );
  const top = at(0, 0.888, 0).y;
  const on = (x: number, dz: number): [number, number, number] => [
    at(x, 0, 0).x,
    top,
    at(0, 0, z + dz).z,
  ];
  const [kx, ky, kz] = on(-0.35, 0.02);
  parts.add(
    'room',
    turned(
      [
        [0.085, 0],
        [0.11, 0.03],
        [0.1, 0.11],
        [0.06, 0.16],
        [0.02, 0.175],
        [0.018, 0.195],
      ],
      [kx, ky, kz],
      20,
    ),
    PALETTE.wool,
  );
  parts.add(
    'room',
    rope(
      Array.from({ length: 11 }, (_, i) => {
        const angle = (i / 10) * Math.PI;
        return new Vector3(kx + Math.cos(angle) * 0.085, ky + 0.13 + Math.sin(angle) * 0.12, kz);
      }),
      0.008,
      5,
    ),
    PALETTE.woodDark,
  );
  parts.add(
    'room',
    rod(new Vector3(kx + 0.08, ky + 0.07, kz), new Vector3(kx + 0.165, ky + 0.14, kz), 0.013, 7),
    PALETTE.wool,
  );
  const colors = [PALETTE.linen, PALETTE.accent, COOL, PALETTE.clay, PALETTE.linen];
  const jars = (x: number, y: number, dz: number, many: number, turn: number): void => {
    let along = x;
    for (let i = 0; i < many; i += 1) {
      jar(
        parts,
        at(along, 0, 0).x,
        y,
        at(0, 0, dz).z,
        0.12 + 0.09 * random(),
        colors[(i * 2 + turn) % 5]!,
      );
      along += 0.115 + 0.05 * random();
    }
  };
  const books = (x: number, y: number, dz: number, many: number): void => {
    let along = at(x, 0, 0).x;
    const covers = [PALETTE.wool, PALETTE.ink, PALETTE.linen, PALETTE.accent, COOL, PALETTE.clay];
    for (let i = 0; i < many; i += 1) {
      const [thick, high] = [0.024 + random() * 0.028, 0.2 + random() * 0.09];
      const spine: [number, number, number] = [along + thick / 2, y + high / 2, at(0, 0, dz).z];
      book(parts, spine, [thick, high, 0.16], covers[Math.floor(random() * 6)]!);
      along += thick + 0.004;
    }
  };
  const back = -depth + 0.36;
  /** A board that hangs on two straps. */
  const board = (x: number, y: number, long: number): number => {
    parts.add('room', softBox([long, 0.03, 0.24], at(x, y, back).toArray(), 0.01), BIRCH);
    for (const side of [-0.42, 0.42]) {
      const path = [y + 0.36, y + 0.012, y - 0.02].map((h, i) =>
        at(x + side * long, h, -depth + (i === 0 ? 0.2 : 0.485)),
      );
      const flat = path.map(() => new Vector3(1, 0, 0));
      parts.add('room', webbing(path, flat, 0.03, 0.006), PALETTE.webbing);
    }
    return at(0, y + 0.015, 0).y;
  };
  if (weight === 2) {
    // Nothing stands above the shoulder: what falls here falls hard. Books are stacked, not stood.
    jars(-1.68, top, z - 0.1, 4, 0);
    for (let i = 0; i < 5; i += 1)
      book(
        parts,
        [at(0.1 + 0.012 * (i % 3), 0, 0).x, top + 0.02 + i * 0.037, at(0, 0, z).z],
        [0.27 - 0.018 * i, 0.034, 0.19],
        [PALETTE.wool, PALETTE.ink, PALETTE.linen, PALETTE.accent, PALETTE.clay][i]!,
        0.08 * Math.sin(i * 2.3),
      );
    addPhotograph(parts, room, -0.5, 1.38);
    return;
  }
  if (weight === 0) {
    // A third crate hangs on the wall, by two straps no wider than a thumb.
    crate(0.1, 1.72, -0.12);
    for (const side of [-0.3, 0.3])
      parts.add(
        'room',
        rod(at(0.1 + side, 2.1, z - 0.2), at(0.1 + side, 3.1, z - 0.26), 0.008, 5),
        PALETTE.webbing,
      );
    const y = board(-0.72, 1.42, 0.8);
    books(-1.08, y, back, 8);
    jars(-0.68, y, back, 3, 1);
    jars(0.02, top, z - 0.04, 3, 2);
    const high = board(-0.72, 1.92, 0.8);
    addGlobeOfEarth(parts, new Vector3(at(-0.85, 0, 0).x, high, at(0, 0, back).z));
    jars(-0.6, high, back, 2, 3);
    return;
  }
  jars(-1.68, top, z - 0.04, 4, 0);
  const [bx, by, bz] = on(0.28, 0.06);
  parts.add('room', softBox([0.36, 0.02, 0.22], [bx, by + 0.01, bz], 0.009), PALETTE.wood);
  parts.add(
    'room',
    softBox([0.2, 0.1, 0.11], [bx + 0.03, by + 0.068, bz], 0.048, [0, 0.2, 0], 3),
    blend(PALETTE.wood, PALETTE.accent, 0.4),
  );
  const low = board(middle, 1.36, 2.3);
  const high = board(middle - 0.37, 1.74, 1.55);
  books(-1.68, low, back, 13);
  addGlobeOfEarth(parts, new Vector3(at(-0.62, 0, 0).x, low, at(0, 0, back).z));
  jars(-0.3, low, back, 4, 1);
  jars(-1.62, high, back, 4, 2);
  const spot = new Vector3(at(-0.62, 0, 0).x, high, at(0, 0, back).z);
  plant(parts, spot.clone().add(new Vector3(0, 0.1, 0)), {
    leaves: 9,
    height: 0.16,
    reach: 0.2,
    width: 0.018,
    droop: 0.22,
    seed: 2,
  });
  pot(parts, spot, 0.07, 0.11, PALETTE.clay);
}

/** A board on trestles, as in every camp on Earth. Where things are heavy, a thick one on crates. */
function addTable(parts: PartBin, { at, form }: Room, x: number, z: number): Vector3 {
  const isHeavy = form.weight === 2;
  const thick = isHeavy ? 0.085 : 0.04;
  parts.add(
    'room',
    softBox(
      [isHeavy ? 1.5 : 1.35, thick, 0.8],
      at(x, 0.74 - thick / 2, z).toArray(),
      isHeavy ? 0.025 : 0.014,
      [0, 0, 0],
      2,
    ),
    BIRCH,
  );
  if (isHeavy) {
    for (const dx of [-0.46, 0.46]) {
      parts.add(
        'room',
        softBox([0.44, 0.64, 0.62], at(x + dx, 0.33, z).toArray(), 0.04, [0, 0, 0], 3),
        COOL,
      );
      parts.add(
        'room',
        softBox([0.3, 0.44, 0.03], at(x + dx, 0.33, z + 0.31).toArray(), 0.014),
        shade(COOL, 0.88),
      );
    }
    return at(x, 0.74, z);
  }
  for (const dx of [-0.52, 0.52])
    for (const side of [-1, 1])
      parts.add(
        'room',
        rod(at(x + dx, 0.01, z - 0.32 * side), at(x + dx, 0.7, z + 0.3 * side), 0.019, 8),
        PALETTE.woodDark,
      );
  parts.add('room', rod(at(x - 0.52, 0.37, z), at(x + 0.52, 0.37, z), 0.014, 8), PALETTE.woodDark);
  return at(x, 0.74, z);
}

/** A seat cut from a crate, with arms: nobody stands up here without pushing. */
function addArmchair(parts: PartBin, position: Vector3, turn: number): void {
  const add = (
    size: [number, number, number],
    center: [number, number, number],
    color: Color,
    round = 0.03,
  ): unknown =>
    parts.add(
      'room',
      place(softBox(size, center, round, [0, 0, 0], 2), position, [0, turn, 0]),
      color,
    );
  add([0.56, 0.36, 0.5], [0, 0.18, 0], COOL);
  for (const side of [-1, 1]) {
    add([0.09, 0.32, 0.5], [side * 0.3, 0.48, 0], COOL);
    add([0.12, 0.045, 0.54], [side * 0.3, 0.65, 0.01], PALETTE.wood, 0.02);
  }
  add([0.68, 0.46, 0.08], [0, 0.58, -0.26], COOL);
  add([0.46, 0.1, 0.44], [0, 0.4, 0.01], PALETTE.wool, 0.045);
}

/** Two jacks and a beam from the hold. The ceiling asked for them after the first winter. */
export function addProps(parts: PartBin, { at, form, ceiling }: Room, z: number): void {
  const y = ceiling * 0.93;
  // No farther out than the vault comes down.
  const left = form.room.left > 2.3 ? -1.95 : -1.42;
  const right = 1.12;
  parts.add(
    'room',
    softBox(
      [right - left + 0.5, 0.17, 0.2],
      at((left + right) / 2, y - 0.02, z).toArray(),
      0.02,
      [0, 0, 0],
      2,
    ),
    PALETTE.wood,
  );
  for (const x of [left, right]) {
    const foot = at(x, 0, z).toArray();
    parts.add(
      'room',
      softBox([0.32, 0.03, 0.32], at(x, 0.016, z).toArray(), 0.01),
      PALETTE.shellDark,
    );
    parts.add(
      'room',
      turned(
        [
          [0.075, 0.02],
          [0.075, 1.16],
          [0.095, 1.17],
          [0.095, 1.25],
          [0.055, 1.26],
          [0.055, y - 0.13],
          [0.12, y - 0.12],
          [0.12, y - 0.1],
        ],
        foot,
        16,
      ),
      (p) => (p.y > at(0, 1.255, 0).y ? PALETTE.steel : MACHINE),
    );
    parts.add('room', rod(at(x - 0.17, 1.21, z), at(x + 0.17, 1.21, z), 0.016, 8), PALETTE.accent);
  }
}

function addBunk(parts: PartBin, { at, depth, ceiling }: Room): void {
  // A bed at the height of the shoulder, and no ladder: one hop, and a loop for the hand.
  const [y, front, back] = [1.62, -1.95, -depth + 0.62];
  const [left, right] = [-2.4, -1.28];
  const long = front - back;
  parts.add(
    'room',
    softBox(
      [right - left, 0.05, long],
      at((left + right) / 2, y, (front + back) / 2).toArray(),
      0.015,
    ),
    BIRCH,
  );
  addMattress(
    parts,
    [right - left - 0.06, 0.12, long - 0.06],
    at((left + right) / 2, y + 0.08, (front + back) / 2).toArray(),
    PALETTE.linen,
  );
  const hem = [
    at(right + 0.01, y + 0.12, front - 0.25),
    at(right + 0.01, y + 0.12, back + 0.5),
  ] as [Vector3, Vector3];
  parts.add(
    'room',
    softBox(
      [right - left, 0.05, long * 0.6],
      at((left + right) / 2, y + 0.125, front - long * 0.42).toArray(),
      0.02,
      [0, 0, 0],
      2,
    ),
    PALETTE.wool,
  );
  parts.add('room', drape(hem, new Vector3(1, 0, 0), 0.3, 4, 0.014), PALETTE.wool);
  for (const [x, z] of [
    [right, front - 0.03],
    [left + 0.1, front - 0.03],
    [right, back],
  ] as const)
    parts.add(
      'room',
      rod(at(x, y - 0.03, z), at(x + (x > -2 ? 0 : 0.1), ceiling * 0.9, z), 0.008, 5),
      PALETTE.webbing,
    );
  parts.add(
    'room',
    rope(
      Array.from({ length: 15 }, (_, i) => {
        const angle = (i / 14) * Math.PI * 2;
        return at(
          right + 0.02,
          y + 0.62 + Math.cos(angle) * 0.09,
          front - 0.03 + Math.sin(angle) * 0.055,
        );
      }),
      0.013,
      6,
    ),
    PALETTE.accent,
  );
  // Under it, a crate to sit on and what nobody has unpacked yet.
  parts.add(
    'room',
    softBox([0.62, 0.42, 0.56], at(-2.14, 0.22, -2.35).toArray(), 0.04, [0, 0, 0], 3),
    COOL,
  );
  parts.add(
    'room',
    softBox([0.6, 0.05, 0.54], at(-2.14, 0.435, -2.35).toArray(), 0.022, [0, 0, 0], 2),
    PALETTE.wool,
  );
  parts.add(
    'room',
    softBox([0.72, 0.62, 0.58], at(-2.05, 0.32, -3.2).toArray(), 0.05, [0, 0.1, 0], 3),
    PALETTE.shell,
  );
}

/** A berth along the left wall, with a blanket from home. */
function addBerth(parts: PartBin, { at }: Room): void {
  const [x, z] = [-2.38, -2.55];
  parts.add('room', softBox([0.86, 0.3, 2.0], at(x, 0.17, z).toArray(), 0.03, [0, 0, 0], 2), BIRCH);
  addMattress(parts, [0.84, 0.14, 1.96], at(x, 0.385, z).toArray(), PALETTE.linen);
  addMattress(parts, [0.88, 0.07, 1.2], at(x, 0.435, z - 0.3).toArray(), PALETTE.wool);
  const top = [at(x + 0.44, 0.45, z - 0.9), at(x + 0.44, 0.45, z + 0.28)] as [Vector3, Vector3];
  parts.add('room', drape(top, new Vector3(1, 0, 0), 0.3, 5, 0.014), PALETTE.wool);
  addCushion(
    parts,
    [0.5, 0.15, 0.42],
    at(x - 0.16, 0.62, z + 0.62).toArray(),
    PALETTE.ink,
    [0, 0.2, -0.9],
  );
  addCushion(
    parts,
    [0.46, 0.14, 0.4],
    at(x - 0.14, 0.62, z + 0.12).toArray(),
    PALETTE.accent,
    [0, -0.1, -0.95],
  );
}

/** The workshop of the tower: on its table lies the head of the machine that printed the house. */
export function addWorkshop(parts: PartBin, room: Room, random: () => number): RoomReport {
  const { at, form, ceiling, depth } = room;
  const pitch = (Math.PI * 2) / SEAMS;
  addShell(parts, room, {
    wall: PALETTE.lining,
    floor: blend(PALETTE.wood, PALETTE.linen, 0.12),
    columns: SEAMS * 6,
    rows: 16,
    // Ship's canvas, pressed outward by the air and held by seams.
    relief: (angle, y) => {
      const u = Math.abs(Math.sin((angle / pitch) * Math.PI));
      const held = Math.min(1, (ceiling - y) / 0.5);
      return { inward: 0.075 * (1 - u ** 0.6) * held, shade: 0.93 + 0.07 * u ** 0.4 };
    },
  });
  // Straps in the seams hold the bag in its shape.
  for (let i = 0; i < SEAMS; i += 1) {
    const angle = i * pitch;
    const path = Array.from({ length: 13 }, (_, k) => {
      const y = (k / 12) * ceiling * 0.97;
      const p = room.onWall(angle, Math.max(0.01, y))(
        0,
        0,
        0.085 * Math.min(1, (ceiling - y) / 0.5),
      );
      return p;
    });
    if (path[0]!.z > at(0, 0, -0.1).z) continue;
    const normal = room
      .onWall(angle, 1)(0, 0, 1)
      .sub(room.onWall(angle, 1)(0, 0, 0));
    parts.add(
      'room',
      webbing(
        path,
        path.map(() => normal),
        0.05,
        0.008,
      ),
      PALETTE.webbing,
    );
  }
  for (let i = 0; i < 9; i += 1) {
    const z = -0.35 - i * 0.44;
    // Each board was cut to the round of the wall.
    const endAt = (side: 1 | -1): number => {
      let x = side * 2.6;
      const isIn = (dz: number): boolean => {
        const p = at(x, 0, z + dz);
        return insideRing(form.main, p.x, p.y, p.z, form.main.thickness[1] * 0.8) < 1;
      };
      while (Math.abs(x) > 0.5 && !(isIn(0.21) && isIn(-0.21))) x -= side * 0.05;
      return x;
    };
    const [from, to] = [endAt(-1), Math.min(endAt(1), form.room.right)];
    parts.add(
      'room',
      softBox([to - from, 0.012, 0.42], at((from + to) / 2, 0.006, z).toArray(), 0.004),
      shade(BIRCH, 0.86 + 0.05 * ((i * 7) % 3)),
    );
  }
  const { weight } = form;
  addKitchen(parts, room, random);
  if (weight === 0) addBunk(parts, room);
  else addBerth(parts, room);
  const [tx, tz] = [weight === 2 ? -0.5 : -0.62, -1.78];
  const top = addTable(parts, room, tx, tz);
  addMending(parts, top);
  mug(parts, top.x + 0.02, top.y, top.z - 0.24, PALETTE.linen);
  if (weight === 0) {
    // On Earth it took two to lift. Here it hangs on a cord, at the height of the hands.
    const head = top.clone().add(new Vector3(-0.42, 0.2, 0.02));
    addPrintHead(parts, head, [0, 0.5, 0]);
    const eye = head.clone().add(new Vector3(0, 0.56, 0));
    parts.add('room', rod(eye, at(tx - 0.42, ceiling * 0.985, tz + 0.02), 0.0055, 5), PALETTE.ink);
    parts.add('room', rod(head.clone().add(new Vector3(0, 0.36, 0)), eye, 0.012, 6), PALETTE.steel);
  } else if (weight === 1)
    addPrintHead(parts, top.clone().add(new Vector3(-0.08, 0.176, -0.02)), [0, 0.28, Math.PI / 2]);
  else {
    addProps(parts, room, tz + 0.02);
    // It takes a hoist to put it there, and a sack to hold it.
    const head = top.clone().add(new Vector3(-0.42, 0.075, 0));
    addPrintHead(parts, head, [0, 0.5, 0]);
    parts.add(
      'room',
      softBox(
        [0.42, 0.13, 0.4],
        head
          .clone()
          .add(new Vector3(0, -0.012, 0))
          .toArray(),
        0.06,
        [0, 0.2, 0],
        3,
      ),
      PALETTE.ballast,
    );
    const high = at(0, ceiling * 0.93 - 0.12, 0).y;
    const hook = head.y + 0.66;
    parts.add(
      'room',
      turned(
        [
          [0.05, 0],
          [0.085, 0.03],
          [0.085, 0.13],
          [0.05, 0.16],
        ],
        [head.x, hook, head.z],
        14,
      ),
      PALETTE.accent,
    );
    for (const side of [-0.05, 0.05])
      parts.add(
        'room',
        rope(
          Array.from(
            { length: 23 },
            (_, i) =>
              new Vector3(
                head.x + side + 0.008 * (i % 2),
                hook + 0.13 + ((high - hook - 0.13) * i) / 22,
                head.z,
              ),
          ),
          (t) => 0.009 + 0.005 * Math.abs(Math.sin(t * 34)),
          6,
        ),
        PALETTE.shellDark,
      );
    parts.add(
      'room',
      rod(new Vector3(head.x, head.y + 0.36, head.z), new Vector3(head.x, hook, head.z), 0.016, 7),
      PALETTE.steel,
    );
  }
  if (weight === 2) {
    addArmchair(parts, at(-1.42, 0, -0.98), 0.6);
    addArmchair(parts, at(0.42, 0, -1.0), -0.45);
  } else {
    addStool(parts, at(-1.35, 0, -1.02), 0.3);
    addStool(parts, at(0.1, 0, -1.02), -0.4);
  }
  // Plants at the window: one tall in its pot on a box, one small on the sill.
  parts.add(
    'room',
    softBox([0.42, 0.4, 0.42], at(-0.86, 0.2, -0.36).toArray(), 0.03, [0, 0, 0], 2),
    COOL,
  );
  pot(parts, at(-0.86, 0.4, -0.36), 0.15, 0.24, PALETTE.linen);
  // It grows as tall as its weight lets it.
  uprightPlant(parts, at(-0.86, 0.6, -0.36), 0.7, [1.55, 1, 0.62][weight]);
  const sill = form.window.y - form.window.height / 2 - form.floor;
  pot(parts, at(0.72, sill, 0.08), 0.06, 0.1, PALETTE.clay);
  plant(parts, at(0.72, sill + 0.09, 0.08), {
    leaves: 8,
    height: 0.15,
    reach: 0.13,
    width: 0.02,
    droop: 0.08,
    seed: 4,
  });
  // For whoever is small: a cushion on the floor, close to the glass.
  addCushion(
    parts,
    [0.72, 0.17, 0.6],
    at(0.5, 0.09, -0.62).toArray(),
    PALETTE.ink,
    [0, 0.3, 0],
    true,
  );
  // A curtain to the sleeping rooms at the right end of the back.
  const door = [at(1.0, 2.05, -depth + 0.62), at(1.5, 2.05, -depth + 0.95)] as [Vector3, Vector3];
  parts.add('room', drape(door, new Vector3(-0.5, 0, 0.85), 1.98, 6, 0.035), PALETTE.ink);
  parts.add('room', rod(door[0], door[1], 0.014, 6), PALETTE.woodDark);
  const lantern = at(weight === 2 ? 0.5 : 0.05, weight === 2 ? 1.5 : 1.8, -1.95);
  parts.add(
    'room',
    rod(lantern.clone(), at(weight === 2 ? 0.5 : 0.05, ceiling - 0.02, -1.95), 0.005, 5),
    PALETTE.ink,
  );
  return {
    paperLantern: lantern,
    lamps: [
      lantern.clone().add(new Vector3(0, -0.1, 0)),
      at(-2.1, 1.5, -2.4),
      at(-0.3, 1.25, -depth + 0.7),
    ],
    stands: [
      { at: at(-0.47, 0, -0.64).toArray(), heading: -0.5, seated: false, task: 'plant' },
      { at: at(tx + 0.3, 0, -2.5).toArray(), heading: 0.1, seated: false, task: 'table' },
      { at: at(weight === 2 ? 0.42 : 0.1, 0, -1.02).toArray(), heading: -0.42, seated: true },
      { at: at(weight === 2 ? -1.42 : -1.35, 0, -1.02).toArray(), heading: 0.6, seated: true },
      { at: at(0.98, 0, -0.62).toArray(), heading: -0.25, seated: false, low: true },
      { at: at(-0.1, 0, -0.56).toArray(), heading: 0.1, seated: false, low: true },
      {
        at: at(-1.99, 0, weight === 2 && !form.isFrigid ? -2.78 : -2.3).toArray(),
        heading: 1.1,
        seated: true,
      },
      { at: at(0.95, 0, -2.3).toArray(), heading: -0.2, seated: false },
    ],
  };
}
