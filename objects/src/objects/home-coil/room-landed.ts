import { Color, SphereGeometry, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { type PartBin, rod, rope, softBox, turned, webbing } from '../../kit/shapes';
import { addShell, type Room, type RoomReport } from './room';
import {
  addCushion,
  addFruit,
  addMattress,
  addOpenBook,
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
function addGlobeOfEarth(parts: PartBin, at: Vector3): void {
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

/** Three crates from the hold with a board on top. Lids and latches are still on them. */
function addKitchen(parts: PartBin, { at, depth }: Room, random: () => number): void {
  const z = -depth + 0.52;
  const [first, pitch, count] = [-1.42, 0.82, 3];
  for (let i = 0; i < count; i += 1) {
    const x = first + pitch * i;
    parts.add(
      'room',
      softBox([0.79, 0.8, 0.56], at(x, 0.44, z).toArray(), 0.05, [0, 0, 0], 3),
      COOL,
    );
    parts.add(
      'room',
      softBox([0.62, 0.6, 0.03], at(x, 0.44, z + 0.281).toArray(), 0.014, [0, 0, 0], 2),
      shade(COOL, 0.88),
    );
    parts.add(
      'room',
      softBox([0.16, 0.035, 0.03], at(x, 0.66, z + 0.305).toArray(), 0.01),
      PALETTE.accent,
    );
  }
  const middle = first + pitch;
  parts.add(
    'room',
    softBox(
      [pitch * 3 + 0.08, 0.045, 0.64],
      at(middle, 0.865, z + 0.02).toArray(),
      0.014,
      [0, 0, 0],
      2,
    ),
    BIRCH,
  );
  const top = at(0, 0.888, 0).y;
  const on = (x: number, dz: number): [number, number, number] => [
    at(x, 0, 0).x,
    top,
    at(0, 0, z + dz).z,
  ];
  // A kettle, a board with bread, jars.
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
  const [bx, by, bz] = on(0.28, 0.06);
  parts.add('room', softBox([0.36, 0.02, 0.22], [bx, by + 0.01, bz], 0.009), PALETTE.wood);
  parts.add(
    'room',
    softBox([0.2, 0.1, 0.11], [bx + 0.03, by + 0.068, bz], 0.048, [0, 0.2, 0], 3),
    blend(PALETTE.wood, PALETTE.accent, 0.4),
  );
  const colors = [PALETTE.linen, PALETTE.accent, COOL, PALETTE.clay, PALETTE.linen];
  for (let i = 0; i < 4; i += 1) {
    const [x, y, zz] = on(-1.68 + i * 0.14, -0.06 + 0.05 * (i % 2));
    jar(parts, x, y, zz, 0.15 + 0.07 * random(), colors[i]!);
  }
  // Two boards on straps.
  for (const [y, wide] of [
    [1.36, 2.3],
    [1.74, 1.55],
  ] as const) {
    const center = middle - (2.3 - wide) / 2;
    parts.add(
      'room',
      softBox([wide, 0.03, 0.24], at(center, y, -depth + 0.36).toArray(), 0.01),
      BIRCH,
    );
    for (const side of [-0.42, 0.42]) {
      const path = [y + 0.36, y + 0.012, y - 0.02].map((h, i) =>
        at(center + side * wide, h, -depth + (i === 0 ? 0.2 : 0.485)),
      );
      parts.add(
        'room',
        webbing(
          path,
          path.map(() => new Vector3(1, 0, 0)),
          0.03,
          0.006,
        ),
        PALETTE.webbing,
      );
    }
  }
  const shelf = (y: number): number => at(0, y + 0.015, 0).y;
  let x = at(-1.68, 0, 0).x;
  const zShelf = at(0, 0, -depth + 0.36).z;
  const covers = [PALETTE.wool, PALETTE.ink, PALETTE.linen, PALETTE.accent, COOL, PALETTE.clay];
  for (let i = 0; i < 13; i += 1) {
    const [thick, high] = [0.024 + random() * 0.028, 0.2 + random() * 0.09];
    book(
      parts,
      [x + thick / 2, shelf(1.36) + high / 2, zShelf],
      [thick, high, 0.16],
      covers[Math.floor(random() * 6)]!,
    );
    x += thick + 0.004;
  }
  addGlobeOfEarth(parts, new Vector3(at(-0.62, 0, 0).x, shelf(1.36), zShelf));
  for (let i = 0; i < 4; i += 1)
    jar(
      parts,
      at(-0.3 + i * 0.13, 0, 0).x,
      shelf(1.36),
      zShelf,
      0.12 + 0.05 * random(),
      colors[i + 1]!,
    );
  for (let i = 0; i < 5; i += 1)
    jar(
      parts,
      at(-1.62 + i * 0.15, 0, 0).x,
      shelf(1.74),
      zShelf,
      0.13 + 0.06 * random(),
      colors[(i * 2) % 5]!,
    );
  plant(parts, new Vector3(at(-0.62, 0, 0).x, shelf(1.74) + 0.1, zShelf), {
    leaves: 9,
    height: 0.16,
    reach: 0.2,
    width: 0.018,
    droop: 0.22,
    seed: 2,
  });
  pot(parts, new Vector3(at(-0.62, 0, 0).x, shelf(1.74), zShelf), 0.07, 0.11, PALETTE.clay);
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

export function addLandedRoom(parts: PartBin, room: Room, random: () => number): RoomReport {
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
  for (let i = 0; i < 9; i += 1)
    parts.add(
      'room',
      softBox(
        [form.room.left + form.room.right - 0.5, 0.012, 0.42],
        at(-0.6, 0.006, -0.35 - i * 0.44).toArray(),
        0.004,
      ),
      shade(BIRCH, 0.86 + 0.05 * ((i * 7) % 3)),
    );
  addKitchen(parts, room, random);
  addBerth(parts, room);
  // A folding table and stools, as in every camp on Earth.
  const [tx, tz] = [-0.62, -1.75];
  parts.add(
    'room',
    softBox([1.35, 0.04, 0.78], at(tx, 0.72, tz).toArray(), 0.014, [0, 0, 0], 2),
    BIRCH,
  );
  for (const dx of [-0.52, 0.52])
    for (const side of [-1, 1])
      parts.add(
        'room',
        rod(at(tx + dx, 0.01, tz - 0.32 * side), at(tx + dx, 0.7, tz + 0.3 * side), 0.019, 8),
        PALETTE.woodDark,
      );
  parts.add(
    'room',
    rod(at(tx - 0.52, 0.37, tz), at(tx + 0.52, 0.37, tz), 0.014, 8),
    PALETTE.woodDark,
  );
  const top = at(tx, 0.74, tz);
  mug(parts, top.x - 0.5, top.y, top.z + 0.14, PALETTE.linen);
  mug(parts, top.x + 0.42, top.y, top.z - 0.06, PALETTE.ink);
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
      [top.x + 0.12, top.y, top.z - 0.12],
      20,
    ),
    PALETTE.linen,
  );
  for (const [i, [dx, dy, dz]] of (
    [
      [-0.045, 0.062, -0.02],
      [0.045, 0.06, -0.012],
      [0.002, 0.06, 0.048],
      [0.004, 0.112, 0.002],
    ] as const
  ).entries())
    addFruit(parts, new Vector3(top.x + 0.12 + dx, top.y + dy, top.z - 0.12 + dz), 0.041, i);
  addOpenBook(parts, new Vector3(top.x - 0.12, top.y, top.z + 0.16), 0.25);
  addStool(parts, at(-1.35, 0, -1.02), 0.3);
  addStool(parts, at(0.1, 0, -1.02), -0.4);
  // Plants at the window: one tall in its pot on a box, one small on the sill.
  parts.add(
    'room',
    softBox([0.42, 0.4, 0.42], at(-0.86, 0.2, -0.36).toArray(), 0.03, [0, 0, 0], 2),
    COOL,
  );
  pot(parts, at(-0.86, 0.4, -0.36), 0.15, 0.24, PALETTE.linen);
  uprightPlant(parts, at(-0.86, 0.6, -0.36), 0.7);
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
  const lantern = at(-0.5, Math.min(1.86, ceiling - 0.5), -1.65);
  parts.add('room', rod(lantern.clone(), at(-0.5, ceiling - 0.02, -1.65), 0.005, 5), PALETTE.ink);
  const y = 0;
  return {
    lantern,
    lamps: [
      lantern.clone().add(new Vector3(0, -0.1, 0)),
      at(-2.1, 1.5, -2.4),
      at(-0.3, 1.25, -depth + 0.7),
    ],
    stands: [
      { at: at(-0.86, y, -0.86).toArray(), heading: 0.1, seated: false, task: 'plant' },
      { at: at(-0.42, y, -2.55).toArray(), heading: 0.05, seated: false, task: 'table' },
      { at: at(0.1, y, -1.02).toArray(), heading: -0.4, seated: true },
      { at: at(-1.35, y, -1.02).toArray(), heading: 0.6, seated: true },
      { at: at(0.5, y, -0.95).toArray(), heading: 0.1, seated: false, low: true },
      { at: at(-0.35, y, -0.72).toArray(), heading: 0.1, seated: false, low: true },
      { at: at(-1.9, y, -2.3).toArray(), heading: 0.9, seated: true },
      { at: at(-1.35, y, -2.75).toArray(), heading: 0.3, seated: false },
    ],
  };
}
