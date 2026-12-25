import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  type PartBin,
  profileRing,
  rod,
  rope,
  smoothstep,
  softBox,
  sweepInPlane,
  turned,
} from '../../kit/shapes';
import { addGlobe, HERE } from './born';
import { insideRing } from './form';
import { addShell, type Niche, type Room, type RoomReport } from './room';
import { addCushion, addFruit, drape, jar, mug, plant, pot } from './things';

const RAD = Math.PI / 180;

/** A shelf or a seat that the wall itself puts out, with ends that sink back into it. */
function addLedge(
  parts: PartBin,
  room: Room,
  options: {
    from: number;
    to: number;
    top: number;
    depth: number;
    /** Down to the floor when it is 0. */
    under: number;
    paint: Parameters<PartBin['add']>[2];
    ends?: number;
  },
): void {
  const { from, to, top, depth, under, ends = 0.3 } = options;
  const columns = Math.max(12, Math.round((to - from) / 0.045));
  const round = Math.min(0.05, (top - under) * 0.45);
  const edge: [out: number, y: number][] = [
    [under > 0 ? 0 : 0.92, under],
    [under > 0 ? 0.55 : 0.97, under + 0.012],
    [0.985, under + round],
    [1, (top + under) / 2],
    [0.985, top - round],
    [0.95, top - 0.012],
    [0.88, top],
    [0.3, top],
    [-0.15, top],
  ];
  const rows = edge.map(([out, y]) =>
    Array.from({ length: columns + 1 }, (_, c) => {
      const u = c / columns;
      const angle = from + (to - from) * u;
      const grown = Math.sqrt(
        smoothstep(-0.02, ends * 0.5, u * (to - from)) *
          smoothstep(-0.02, ends * 0.5, (1 - u) * (to - from)),
      );
      const p = room.onWall(angle, Math.max(0.02, Math.min(y, top)))(0, 0, depth * out * grown);
      p.y = room.form.floor + y;
      return p;
    }),
  );
  parts.add('room', gridSurface(rows, { flip: true }), options.paint);
}

/** A round hollow in the wall, just large enough for a child with a book, or for two. */
function addHollow(parts: PartBin, room: Room, niche: Niche): Vector3 {
  const { form } = room;
  const space = room.onWall(niche.angle, niche.y);
  const curved = room.onCurve(niche.angle, niche.y);
  let depth = 0.9;
  const fits = (d: number): boolean =>
    [-0.5, 0, 0.5].every((side) => {
      const p = space(side * niche.width, niche.height / 2, -d);
      return (
        insideRing(
          form,
          p.x,
          p.y,
          p.z,
          (form.weight === 2 ? 0.55 : 0.3) + (form.isFrigid ? 0.2 : 0),
        ) < 1
      );
    });
  while (depth > 0.25 && !fits(depth)) depth -= 0.05;
  const shape = {
    width: niche.width,
    height: niche.height,
    radius: Math.min(niche.width, niche.height) * 0.46,
    cornerSteps: 9,
  };
  parts.add(
    'room',
    profileRing(
      shape,
      [
        [0.012, 0.03],
        [0.002, -0.05],
        [-0.02, -depth * 0.7],
        [-0.12, -depth],
      ],
      curved,
      { capEnd: true, orient: false },
    ),
    blend(HERE.plaster, HERE.madder, 0.3),
  );
  parts.add(
    'room',
    profileRing(
      shape,
      [
        [0, -0.05],
        [0, 0.07],
        [0.03, 0.11],
        [0.09, 0.11],
        [0.15, 0.07],
        [0.19, -0.03],
      ],
      curved,
      { orient: false },
    ),
    HERE.clay,
  );
  const seat = space(0, -niche.height / 2 + 0.1, -depth * 0.36);
  const turn = Math.atan2(space(0, 0, 1).x - space(0, 0, 0).x, space(0, 0, 1).z - space(0, 0, 0).z);
  addCushion(parts, [niche.width * 0.74, 0.14, depth * 0.74], seat.toArray(), HERE.indigo, [
    0,
    turn,
    0,
  ]);
  addCushion(
    parts,
    [0.34, 0.13, Math.min(0.32, depth * 0.5)],
    space(-niche.width * 0.24, -niche.height / 2 + 0.3, -depth * 0.35).toArray(),
    HERE.ochre,
    [depth > 0.6 ? 1.1 : 0, turn, 0.25],
  );
  return space(niche.width * 0.2, niche.height * 0.22, -depth * 0.35);
}

/** A round mat of plaited reed: one line again, wound from its middle. */
function addMat(parts: PartBin, room: Room, x: number, z: number, radius: number): void {
  const turns = 9;
  const line = Array.from({ length: turns * 26 }, (_, i) => {
    const t = i / (turns * 26 - 1);
    const angle = t * turns * Math.PI * 2;
    return room.at(x + Math.cos(angle) * radius * t, 0.013, z + Math.sin(angle) * radius * t);
  });
  parts.add('room', rope(line, radius / turns / 1.85, 5), (p) => {
    const away = Math.hypot(p.x - room.at(x, 0, z).x, p.z - room.at(x, 0, z).z) / radius;
    const ring = Math.floor(away * turns);
    return ring === 6 || ring === 3 ? HERE.madder : HERE.mat;
  });
}

/** Bowls and jars were thrown on one wheel, so they belong together. */
function addCrockery(parts: PartBin, room: Room, angles: readonly number[], y: number): void {
  const glazes = [HERE.clay, blend(HERE.indigo, PALETTE.linen, 0.35), PALETTE.linen, HERE.ochre];
  angles.forEach((angle, i) => {
    const p = room.onWall(angle, y)(0, 0, 0.12);
    const color = glazes[(i * 3 + 1) % 4]!;
    if (i % 3 === 0) jar(parts, p.x, p.y, p.z, 0.2 + 0.05 * (i % 2), color);
    else if (i % 3 === 1)
      parts.add(
        'room',
        turned(
          [
            [0.045, 0],
            [0.085, 0.03],
            [0.1, 0.09],
            [0.085, 0.16],
            [0.045, 0.2],
            [0.055, 0.225],
            [0.045, 0.225],
          ],
          p.toArray(),
          16,
        ),
        color,
      );
    else
      for (let k = 0; k < 3; k += 1)
        parts.add(
          'room',
          turned(
            [
              [0.035, 0],
              [0.09, 0.045],
              [0.084, 0.045],
              [0.03, 0.012],
            ],
            [p.x, p.y + k * 0.024, p.z],
            16,
          ),
          k === 1 ? color : shade(color, 0.88),
        );
  });
}

/** A table for this weight: a thin disc on cane where things are light, a drum where they are heavy. */
function addTable(parts: PartBin, room: Room, x: number, z: number): void {
  const { at, form } = room;
  const top = at(x, 0, z);
  const heavy = form.weight === 2;
  const radius = [0.62, 0.6, 0.64][form.weight]!;
  const thick = [0.028, 0.05, 0.1][form.weight]!;
  parts.add(
    'room',
    turned(
      [
        [radius * 0.94, 0.74 - thick],
        [radius * 0.995, 0.74 - thick * 0.6],
        [radius, 0.74 - thick * 0.3],
        [radius * 0.985, 0.74],
      ],
      top.toArray(),
      40,
    ),
    heavy ? shade(HERE.clay, 1.05) : blend(HERE.bamboo, PALETTE.linen, 0.25),
  );
  if (heavy)
    for (let i = 0; i < 6; i += 1)
      parts.add(
        'room',
        turned(
          [
            [0.27, i * 0.106],
            [0.31, i * 0.106 + 0.03],
            [0.31, i * 0.106 + 0.076],
            [0.27, i * 0.106 + 0.106],
          ],
          top.toArray(),
          24,
        ),
        shade(HERE.plaster, 0.9 - 0.04 * (i % 2)),
      );
  else {
    const legs = form.weight === 0 ? 3 : 4;
    for (let i = 0; i < legs; i += 1) {
      const angle = (i / legs) * Math.PI * 2 + 0.5;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      parts.add(
        'room',
        rod(
          at(x + c * 0.44, 0, z + s * 0.44),
          at(x - c * 0.12, 0.74 - thick, z - s * 0.12),
          form.weight === 0 ? 0.015 : 0.024,
          8,
        ),
        HERE.bambooDark,
      );
    }
    parts.add(
      'room',
      rope(
        Array.from({ length: 25 }, (_, i) => {
          const angle = (i / 24) * Math.PI * 4;
          return at(x + Math.cos(angle) * 0.115, 0.5 + 0.0012 * i, z + Math.sin(angle) * 0.115);
        }),
        0.009,
        5,
      ),
      HERE.rope,
    );
  }
  const y = top.y + 0.74;
  mug(parts, top.x - 0.3, y, top.z + 0.2, HERE.clay);
  mug(parts, top.x + 0.34, y, top.z + 0.02, blend(HERE.indigo, PALETTE.linen, 0.3));
  parts.add(
    'room',
    turned(
      [
        [0.06, 0],
        [0.13, 0.03],
        [0.175, 0.085],
        [0.165, 0.085],
        [0.11, 0.035],
      ],
      [top.x + 0.04, y, top.z - 0.1],
      22,
    ),
    HERE.clay,
  );
  for (let i = 0; i < 5; i += 1) {
    const angle = i * 1.9;
    addFruit(
      parts,
      new Vector3(
        top.x + 0.04 + Math.cos(angle) * 0.07,
        y + (i > 3 ? 0.12 : 0.075),
        top.z - 0.1 + Math.sin(angle) * 0.06,
      ),
      0.04,
      i,
    );
  }
}

/** A drum of coils to sit on, with a pad of reed. */
function addDrum(parts: PartBin, room: Room, x: number, z: number, light: boolean): void {
  const top = room.at(x, 0, z).toArray();
  if (light) {
    // Bent cane, two hoops: one finger lifts it.
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const b = a + 0.9;
      parts.add(
        'room',
        rod(
          room.at(x + Math.cos(a) * 0.19, 0.01, z + Math.sin(a) * 0.19),
          room.at(x + Math.cos(b) * 0.17, 0.41, z + Math.sin(b) * 0.17),
          0.01,
          6,
        ),
        HERE.bambooDark,
      );
    }
  } else
    for (let i = 0; i < 4; i += 1)
      parts.add(
        'room',
        turned(
          [
            [0.17, i * 0.1],
            [0.2 - 0.012 * i, i * 0.1 + 0.025],
            [0.2 - 0.012 * i, i * 0.1 + 0.075],
            [0.17, i * 0.1 + 0.1],
          ],
          top,
          22,
        ),
        shade(HERE.clay, 1 - 0.06 * (i % 2)),
      );
  parts.add(
    'room',
    turned(
      [
        [0.18, 0.4],
        [0.2, 0.415],
        [0.2, 0.44],
        [0.17, 0.455],
      ],
      top,
      22,
    ),
    HERE.mat,
  );
}

/** A bed on posts as thin as a wrist. One hop leads up to it: no ladder. */
function addLoft(parts: PartBin, room: Room): void {
  const { at, depth } = room;
  const [y, front, back] = [2.12, -2.55, -depth + 0.35];
  const [left, right] = [-1.75, 1.15];
  const slats = 13;
  for (let i = 0; i < slats; i += 1) {
    const z = front + ((back - front) * i) / (slats - 1);
    parts.add('room', rod(at(left, y, z), at(right, y, z), 0.028, 6), HERE.bamboo);
  }
  for (const x of [left + 0.1, right - 0.1]) {
    parts.add(
      'room',
      rod(at(x, y - 0.05, front + 0.06), at(x, y - 0.05, back), 0.03, 7),
      HERE.bambooDark,
    );
    parts.add(
      'room',
      rod(at(x, 0, front - 0.04), at(x, room.ceiling * 0.8, front - 0.04), 0.024, 8),
      HERE.bamboo,
    );
    parts.add(
      'room',
      rope(
        Array.from({ length: 19 }, (_, k) => {
          const angle = (k / 18) * Math.PI * 6;
          return at(
            x + Math.cos(angle) * 0.036,
            y - 0.09 + k * 0.007,
            front - 0.02 + Math.sin(angle) * 0.036,
          );
        }),
        0.008,
        4,
      ),
      HERE.rope,
    );
  }
  const top = [
    at(left + 0.45, y + 0.13, front + 0.03),
    at(right - 0.75, y + 0.13, front + 0.03),
  ] as [Vector3, Vector3];
  parts.add(
    'room',
    softBox([2.3, 0.12, 1.1], at(-0.35, y + 0.09, front - 0.62).toArray(), 0.05, [0, 0, 0], 2),
    PALETTE.linen,
  );
  parts.add('room', drape(top, new Vector3(0, 0, 1), 0.36, 6, 0.02), HERE.madder);
}

/** Short arches that come down as pillars: under this weight the ceiling wants to be held often. */
function addArches(parts: PartBin, room: Room): void {
  const { form, at, ceiling } = room;
  for (const z of [-1.35, -3.1]) {
    const [left, right] = [-form.room.left + 0.28, form.room.right - 0.22];
    const half = (right - left) / 2;
    const path = Array.from({ length: 29 }, (_, i) => {
      const angle = Math.PI * (1 - i / 28);
      const x = Math.sign(Math.cos(angle)) * Math.abs(Math.cos(angle)) ** 0.32;
      const y = Math.abs(Math.sin(angle)) ** 0.42;
      return at((left + right) / 2 + x * half, y * (ceiling - 0.12), z);
    });
    const [w, h] = [0.15, 0.17];
    parts.add(
      'room',
      sweepInPlane(path, new Vector3(0, 0, 1), [
        [w, h * 0.5],
        [w * 0.6, h],
        [-w, h],
        [-w, -h],
        [w * 0.6, -h],
        [w, -h * 0.5],
      ]),
      shade(HERE.clay, 1.08),
    );
  }
}

export function addBornRoom(parts: PartBin, room: Room): RoomReport {
  const { at, form, ceiling } = room;
  const { weight } = form;
  const wall = form.isIce ? HERE.mat : blend(HERE.plaster, PALETTE.linen, 0.3);
  const niche: Niche = {
    angle: (weight === 0 ? 236 : 233) * RAD,
    y: weight === 2 ? 1.02 : 1.12,
    width: weight === 2 ? 1.2 : 1.12,
    height: weight === 2 ? 0.92 : 1.06,
  };
  const course = weight === 2 ? 0.17 : 0.14;
  addShell(parts, room, {
    wall,
    floor: shade(HERE.clay, 0.86),
    columns: 88,
    rows: weight === 0 ? 74 : weight === 1 ? 60 : 44,
    niches: [niche],
    // The same coils as outside, smoothed by hand. On ice, mats hang there in upright folds.
    relief: (angle, y) => {
      if (form.isIce) {
        const u = Math.abs(Math.sin(angle * 11));
        return { inward: 0.05 * (1 - u ** 0.5), shade: 0.88 + 0.12 * u ** 0.5 };
      }
      const u = Math.abs(Math.sin(((y + (angle / (Math.PI * 2)) * course) / course) * Math.PI));
      return { inward: 0.016 * Math.sqrt(u), shade: 0.9 + 0.1 * u ** 0.5 };
    },
  });
  // Tiles of fired clay under the mat, worn paler where everybody walks.
  addMat(parts, room, -0.35, -1.75, weight === 2 ? 1.15 : 1.3);
  const bench = weight === 2 ? 0.62 : 0.52;
  addLedge(parts, room, {
    from: 128 * RAD,
    to: (weight === 2 ? 318 : 292) * RAD,
    top: 0.42,
    depth: bench,
    under: 0,
    paint: blend(wall, HERE.clay, 0.42),
  });
  const pads: [number, typeof HERE.indigo][] = [
    [268, HERE.indigo],
    [184, HERE.madder],
    [158, HERE.ochre],
  ];
  for (const [degrees, color] of pads) {
    const space = room.onWall(degrees * RAD, 0.42);
    const p = space(0, 0.05, bench * 0.52);
    const q = space(0, 0, 1).sub(space(0, 0, 0));
    addCushion(parts, [0.66, 0.1, bench * 0.8], p.toArray(), color, [0, Math.atan2(q.x, q.z), 0]);
  }
  const hollow = addHollow(parts, room, niche);
  const shelfY = weight === 2 ? 1.22 : 1.4;
  const shelf = blend(wall, HERE.clay, 0.3);
  addLedge(parts, room, {
    from: 146 * RAD,
    to: 199 * RAD,
    top: shelfY,
    depth: 0.27,
    under: shelfY - 0.09,
    paint: shelf,
  });
  addCrockery(
    parts,
    room,
    [152, 158, 164, 170, 176.5, 183, 189, 194].map((d) => d * RAD),
    shelfY,
  );
  if (weight !== 2) {
    addLedge(parts, room, {
      from: 154 * RAD,
      to: 192 * RAD,
      top: shelfY + 0.42,
      depth: 0.23,
      under: shelfY + 0.34,
      paint: shelf,
    });
    addCrockery(
      parts,
      room,
      [160, 167, 174, 181].map((d) => d * RAD),
      shelfY + 0.42,
    );
  }
  const [tx, tz] = [-0.5, -1.8];
  // The round window of a light world shows less at its sides.
  const left = weight === 0 ? -1.1 : -1.38;
  addTable(parts, room, tx, tz);
  addDrum(parts, room, 0.32, -1.12, weight === 0);
  addDrum(parts, room, left, -1.2, weight === 0);
  // Tall leaves at the left of the glass, in a pot of coils.
  const potAt = at(-0.88, 0, -0.42);
  for (let i = 0; i < 5; i += 1)
    parts.add(
      'room',
      turned(
        [
          [0.15 + 0.012 * i, i * 0.095],
          [0.185 + 0.012 * i, i * 0.095 + 0.024],
          [0.185 + 0.012 * i, i * 0.095 + 0.07],
          [0.15 + 0.012 * i, i * 0.095 + 0.095],
        ],
        potAt.toArray(),
        22,
      ),
      shade(HERE.clay, 1 - 0.06 * (i % 2)),
    );
  const leaves = at(-0.88, 0.46, -0.42);
  plant(parts, leaves, {
    leaves: 11,
    height: weight === 0 ? 1.05 : weight === 1 ? 0.62 : 0.4,
    reach: weight === 2 ? 0.42 : 0.36,
    width: weight === 0 ? 0.034 : 0.05,
    droop: weight === 0 ? 0.03 : weight === 1 ? 0.14 : 0.26,
    seed: 1.2,
  });
  // A low round seat at the glass belongs to the children. Pebbles lie on the sill, in a row.
  addCushion(
    parts,
    [0.74, 0.16, 0.66],
    at(0.46, 0.09, -0.6).toArray(),
    HERE.madder,
    [0, 0.3, 0],
    true,
  );
  const sill = form.window.y - form.window.height / 2 - form.floor;
  [0.2, 0.31, 0.4, 0.5].forEach((x, i) =>
    parts.add(
      'room',
      turned(
        [
          [0.02, 0],
          [0.036 - i * 0.004, 0.012],
          [0.022, 0.026],
        ],
        at(x, sill + 0.006, 0.12).toArray(),
        10,
      ),
      blend(HERE.clay, PALETTE.linen, 0.25 * (i % 4)),
    ),
  );
  if (weight === 0) addLoft(parts, room);
  if (weight === 2) {
    addArches(parts, room);
    // A rail along the wall, at the height of a hand.
    const rail = Array.from({ length: 22 }, (_, i) =>
      room.onWall((262 + (i / 21) * 50) * RAD, 0.94)(0, 0, 0.12),
    );
    parts.add('room', rope(rail, 0.03, 7), HERE.bamboo);
  }
  // Something green hangs where the air is light enough to hold still.
  if (weight !== 2) {
    const hang = at(0.55, weight === 0 ? 1.95 : 1.98, -2.6);
    pot(parts, hang, 0.1, 0.13, HERE.clay);
    plant(parts, hang.clone().add(new Vector3(0, 0.1, 0)), {
      leaves: 12,
      height: 0.1,
      reach: 0.26,
      width: 0.02,
      droop: 0.42,
      seed: 3.1,
    });
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * Math.PI * 2;
      parts.add(
        'room',
        rod(
          hang.clone().add(new Vector3(Math.cos(a) * 0.1, 0.12, Math.sin(a) * 0.1)),
          hang.clone().add(new Vector3(0, 0.6, 0)),
          weight === 0 ? 0.0025 : 0.004,
          4,
        ),
        HERE.rope,
      );
    }
    parts.add(
      'room',
      rod(hang.clone().add(new Vector3(0, 0.6, 0)), at(0.55, ceiling * 0.86, -2.6), 0.003, 4),
      HERE.rope,
    );
  }
  // Lamps: cast glass, one large over the table, small ones where somebody sits.
  const lantern = at(tx + 0.1, weight === 2 ? 1.6 : 1.72, tz + 0.05);
  const hook = at(tx + 0.1, weight === 2 ? ceiling - 0.05 : ceiling * 0.93, tz + 0.05);
  parts.add(
    'room',
    rod(lantern.clone().add(new Vector3(0, 0.12, 0)), hook, weight === 2 ? 0.012 : 0.004, 5),
    PALETTE.woodDark,
  );
  parts.add(
    'room',
    turned(
      [
        [0.075, 0.105],
        [0.08, 0.12],
        [0.03, 0.15],
      ],
      lantern.toArray(),
      14,
    ),
    HERE.metal,
  );
  addGlobe(parts, 'lantern', lantern, 0.125);
  addGlobe(parts, 'lantern', hollow, 0.05);
  const small = room.onWall(207 * RAD, shelfY + (weight === 2 ? 0.1 : 0.22))(0, 0, 0.16);
  addGlobe(parts, 'lantern', small, 0.06);
  const seatAt = (degrees: number): Vector3 => {
    const p = room.onWall(degrees * RAD, 0.42)(0, 0, bench * 0.72);
    p.y = form.floor;
    return p;
  };
  return {
    lantern,
    lamps: [lantern.clone().add(new Vector3(0, -0.05, 0)), hollow, small],
    stands: [
      { at: at(-0.86, 0, -0.95).toArray(), heading: 0.1, seated: false, task: 'plant' },
      { at: at(-0.38, 0, -2.72).toArray(), heading: 0.05, seated: false, task: 'table' },
      { at: at(0.32, 0, -1.12).toArray(), heading: -0.45, seated: true },
      { at: at(0.46, 0, -0.92).toArray(), heading: 0.1, seated: false, low: true },
      { at: at(-0.32, 0, -0.75).toArray(), heading: 0.1, seated: false, low: true },
      { at: seatAt(184).toArray(), heading: 0.1, seated: true },
      { at: seatAt(212).toArray(), heading: 0.55, seated: true },
      // Last, because leaves and frame hide half a face there on a light world.
      { at: at(left, 0, -1.2).toArray(), heading: 0.6, seated: true },
    ],
  };
}
