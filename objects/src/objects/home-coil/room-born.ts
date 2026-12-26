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
import { addCushion, coiledPot, drape, mug, plant, pot } from './things';

const RAD = Math.PI / 180;
/** The top of a bench. With its pad, one sits at 0.45 m. */
const SEAT = 0.365;

/** A shelf or a seat that the wall itself puts out, with ends that sink back into it. */
export function addLedge(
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
export function addHollow(parts: PartBin, room: Room, niche: Niche): Vector3 {
  const { form } = room;
  const space = room.onWall(niche.angle, niche.y);
  const curved = room.onCurve(niche.angle, niche.y);
  // A thick wall and the gap behind the lining of an ice house leave less room for it.
  let depth = 0.9 - (form.isFrigid ? 0.25 : 0) - (form.isIce ? 0.2 : 0);
  const fits = (d: number): boolean =>
    [-0.5, 0, 0.5].every((side) => {
      const p = space(side * niche.width, niche.height / 2, -d);
      return (
        insideRing(
          form.main,
          p.x,
          p.y,
          p.z,
          (form.weight === 2 ? 0.55 : 0.3) + (form.isFrigid ? 0.2 : 0) + (form.isIce ? 0.2 : 0),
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
export function addMat(parts: PartBin, room: Room, x: number, z: number, radius: number): void {
  const turns = 9;
  const line = Array.from({ length: turns * 26 }, (_, i) => {
    const t = i / (turns * 26 - 1);
    const angle = t * turns * Math.PI * 2;
    return room.at(x + Math.cos(angle) * radius * t, 0.013, z + Math.sin(angle) * radius * t);
  });
  const plait = rope(line, radius / turns / 1.85, 5);
  // Reed lies flat: a foot does not feel it.
  const floor = room.form.floor;
  plait
    .translate(0, -floor, 0)
    .scale(1, 0.11, 1)
    .translate(0, floor + 0.011, 0);
  parts.add('room', plait, (p) => {
    const away = Math.hypot(p.x - room.at(x, 0, z).x, p.z - room.at(x, 0, z).z) / radius;
    const ring = Math.floor(away * turns);
    return ring === 6 || ring === 3 ? HERE.madder : HERE.mat;
  });
}

/**
 * The shape of vessels follows the weight as the shape of the houses does: a long neck where clay
 * carries itself, a jar, and a wide low bowl where a high wall would slump before it is fired.
 */
function vesselOutline(weight: 0 | 1 | 2, radius: number): (v: number) => number {
  if (weight === 0)
    return (v) =>
      radius *
        (0.55 + 0.45 * Math.sin(Math.min(1, v * 1.9) * Math.PI * 0.72)) *
        (1 - 0.72 * smoothstep(0.42, 0.82, v)) +
      0.012 * smoothstep(0.86, 1, v);
  if (weight === 1)
    return (v) =>
      radius *
      (0.62 + 0.38 * Math.sin(Math.min(1, v * 1.25) * Math.PI * 0.8)) *
      (1 - 0.34 * smoothstep(0.62, 0.95, v));
  return (v) => radius * (0.66 + 0.34 * Math.sin(Math.min(1, v * 1.05) * Math.PI * 0.62));
}

const VESSEL = [
  { radius: 0.088, height: 0.4, coils: 17 },
  { radius: 0.105, height: 0.25, coils: 10 },
  { radius: 0.15, height: 0.145, coils: 5 },
] as const;

/** Every vessel was wound here. They stand as they were put back, not in a row. */
export function addCrockery(
  parts: PartBin,
  room: Room,
  y: number,
  places: readonly (readonly [degrees: number, size: number, glaze: number])[],
): void {
  const { weight } = room.form;
  const glazes = [HERE.clay, blend(HERE.indigo, PALETTE.linen, 0.35), PALETTE.linen, HERE.ochre];
  for (const [degrees, size, glaze] of places) {
    const { radius, height, coils } = VESSEL[weight];
    const p = room.onWall(degrees * RAD, y)(0, 0, 0.13);
    coiledPot(
      parts,
      p,
      { height: height * size, coils: Math.max(4, Math.round(coils * size)), sides: 16 },
      vesselOutline(weight, radius * size ** 0.7),
      glazes[glaze]!,
    );
  }
}

/** A pot that somebody is winding, with the roll of clay still hanging from its last turn. */
function addWinding(parts: PartBin, at: Vector3, weight: 0 | 1 | 2): void {
  const { radius, height, coils } = VESSEL[weight];
  const [big, share] = [weight === 0 ? 1.15 : 1.3, 0.62];
  const outline = vesselOutline(weight, radius * big);
  const wet = blend(HERE.clay, HERE.plaster, 0.35);
  const base = at.clone().add(new Vector3(0, 0.03, 0));
  parts.add(
    'room',
    turned(
      [
        [radius * big + 0.05, 0],
        [radius * big + 0.062, 0.008],
        [radius * big + 0.062, 0.022],
        [radius * big + 0.05, 0.03],
      ],
      at.toArray(),
      26,
    ),
    HERE.bambooDark,
  );
  coiledPot(
    parts,
    base,
    { height: height * big * share, coils: Math.round(coils * share), sides: 24 },
    (v) => outline(v * share),
    wet,
  );
  const thick = (height * big) / coils / 2;
  const top = base.y + height * big * share + thick * 0.7;
  const rim = outline(share);
  // Three quarters of the next turn lie on the rim, then the roll runs down and over the table.
  const roll: Vector3[] = [];
  for (let i = 0; i <= 20; i += 1) {
    const angle = -2.3 + (i / 20) * 4.6;
    roll.push(new Vector3(base.x + Math.sin(angle) * rim, top, base.z + Math.cos(angle) * rim));
  }
  const last = roll.at(-1)!;
  const low = at.y + thick;
  const reach = 0.24;
  for (let i = 1; i <= 16; i += 1) {
    const u = i / 16;
    const fall = smoothstep(0, 0.45, u);
    roll.push(
      new Vector3(
        last.x + reach * (0.35 * Math.sin(u * 1.9) + 0.55 * u),
        top + (low - top) * fall,
        last.z + 0.05 * u + 0.2 * smoothstep(0.3, 1, u),
      ),
    );
  }
  parts.add(
    'room',
    rope(roll, (t) => thick * (t > 0.96 ? 0.7 : 1), 8),
    wet,
  );
  // Clay in a heap under a damp cloth, and a bowl of water for the hands.
  parts.add(
    'room',
    softBox([0.19, 0.1, 0.15], [at.x + 0.36, at.y + 0.05, at.z - 0.14], 0.045, [0, 0.5, 0], 3),
    wet,
  );
  parts.add(
    'room',
    turned(
      [
        [0.04, 0],
        [0.075, 0.02],
        [0.085, 0.05],
        [0.078, 0.05],
        [0.068, 0.036],
      ],
      [at.x - 0.33, at.y, at.z + 0.06],
      18,
    ),
    blend(HERE.indigo, PALETTE.linen, 0.3),
  );
}

/**
 * One line, laid by a finger's breadth of clay into the wet wall. It comes up from the bench, winds
 * in to its middle, as the house does when one looks down on it. The small discs are the neighbors,
 * each where their house stands.
 */
function addRelief(parts: PartBin, room: Room, middle: number, y: number, radius: number): void {
  const wall = (x: number, dy: number, z: number): Vector3 => room.onBack(middle + x, y + dy, z);
  const paint = blend(HERE.madder, HERE.plaster, 0.22);
  // Mats hang in folds, and the line lies on the highest of them.
  const raised = room.form.isIce ? 0.058 : 0.022;
  const line: Vector3[] = [];
  const point = (x: number, dy: number): Vector3 => wall(x, dy, raised);
  const turns = 4;
  const steps = 200;
  const foot = 0.44 - y;
  // Up from the bench.
  for (let i = 0; i < 14; i += 1) {
    const u = i / 14;
    line.push(point(-radius * (1.55 - 0.55 * u ** 2), foot * (1 - u) ** 1.6));
  }
  // In, on the way that starts at the left.
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const turn = Math.PI - u * turns * Math.PI * 2;
    // In to the middle, and out between its own turns.
    const r = radius * Math.max(0.09, 1 - u * 1.0);
    line.push(point(Math.cos(turn) * r, Math.sin(turn) * r));
  }
  parts.add(
    'room',
    rope(line, (t) => 0.026 * (1 - 0.45 * smoothstep(0.75, 1, t)), 7),
    paint,
  );
  const homes: [number, number, number][] = [
    [1.22, 0.42, 0],
    [1.52, 0.2, 1],
    [1.62, 0.62, 2],
    [-1.12, 0.62, 1],
    [-1.28, 0.2, 0],
  ];
  for (const [x, dy, glaze] of homes) {
    const [low, high] = [
      wall(x * radius, dy * radius, 0),
      wall(x * radius, dy * radius, raised + 0.012),
    ];
    parts.add('room', rod(low, high, 0.034, 14), [HERE.indigo, HERE.ochre, PALETTE.linen][glaze]!);
  }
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
  addWinding(parts, top.clone().add(new Vector3(0, 0.74, 0)), form.weight);
  mug(parts, top.x + 0.2, top.y + 0.74, top.z + 0.3, HERE.clay);
}

/** A drum of coils to sit on, with a pad of reed. */
export function addDrum(parts: PartBin, room: Room, x: number, z: number, light: boolean): void {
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
    at(left + 0.5, y + 0.14, front + 0.085),
    at(right - 1.05, y + 0.14, front + 0.085),
  ] as [Vector3, Vector3];
  parts.add(
    'room',
    softBox([2.3, 0.12, 1.1], at(-0.35, y + 0.09, front - 0.62).toArray(), 0.05, [0, 0, 0], 2),
    PALETTE.linen,
  );
  parts.add('room', drape(top, new Vector3(0, 0, 1), 0.27, 5, 0.012), HERE.madder);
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

/** The potter's room of the round house: a table with a wet pot, and a bench along the wall. */
export function addPottery(parts: PartBin, room: Room): RoomReport {
  const { at, form, ceiling } = room;
  const { weight } = form;
  const wall = form.isIce ? HERE.mat : blend(HERE.plaster, PALETTE.linen, 0.3);
  const niche: Niche = {
    angle: (weight === 0 ? 222 : 220) * RAD,
    y: weight === 2 ? 1.02 : 1.12,
    width: weight === 2 ? 1.2 : 1.12,
    height: weight === 2 ? 0.92 : 1.06,
  };
  const course = weight === 2 ? 0.21 : weight === 1 ? 0.17 : 0.15;
  addShell(parts, room, {
    wall,
    floor: shade(HERE.clay, 0.86),
    columns: 88,
    rows: 0,
    pitch: form.isIce ? 0.12 : course / 4,
    niches: [niche],
    // The same coils as outside, smoothed by hand. On ice, mats hang there in upright folds.
    relief: (angle, y) => {
      if (form.isIce) {
        const u = Math.abs(Math.sin(angle * 11));
        return { inward: 0.05 * (1 - u ** 0.5), shade: 0.88 + 0.12 * u ** 0.5 };
      }
      const u = Math.abs(Math.sin((y / course) * Math.PI));
      return { inward: 0.034 * u ** 0.6, shade: 0.86 + 0.14 * u ** 0.5 };
    },
  });
  // Tiles of fired clay under the mat, worn paler where everybody walks.
  addMat(parts, room, -0.35, -1.75, weight === 2 ? 1.15 : 1.3);
  const bench = weight === 2 ? 0.62 : 0.52;
  addLedge(parts, room, {
    from: 128 * RAD,
    to: (weight === 2 ? 318 : 292) * RAD,
    top: SEAT,
    depth: bench,
    under: 0,
    paint: blend(wall, HERE.clay, 0.42),
  });
  const pads: [number, typeof HERE.indigo][] = [
    [268, HERE.indigo],
    [178, HERE.madder],
    [150, HERE.ochre],
  ];
  for (const [degrees, color] of pads) {
    const space = room.onWall(degrees * RAD, SEAT);
    const p = space(0, 0.05, bench * 0.52);
    const q = space(0, 0, 1).sub(space(0, 0, 0));
    addCushion(parts, [0.66, 0.1, bench * 0.8], p.toArray(), color, [0, Math.atan2(q.x, q.z), 0]);
  }
  const hollow = addHollow(parts, room, niche);
  const shelfY = weight === 2 ? 1.22 : 1.4;
  const shelf = blend(wall, HERE.clay, 0.3);
  addLedge(parts, room, {
    from: 126 * RAD,
    to: 163 * RAD,
    top: shelfY,
    depth: 0.27,
    under: shelfY - 0.09,
    paint: shelf,
    ends: 0.2,
  });
  addCrockery(parts, room, shelfY, [
    [134, 0.7, 0],
    [142, 1, 1],
    [149, 0.72, 2],
    [152.5, 0.55, 3],
    [159, 0.85, 0],
  ]);
  if (weight !== 2) {
    addLedge(parts, room, {
      from: 132 * RAD,
      to: 158 * RAD,
      top: shelfY + 0.44,
      depth: 0.23,
      under: shelfY + 0.36,
      paint: shelf,
      ends: 0.2,
    });
    addCrockery(parts, room, shelfY + 0.44, [
      [138, 0.6, 2],
      [145, 0.8, 3],
      [148.5, 0.5, 0],
    ]);
  }
  const reliefY = weight === 2 ? 1.2 : 1.42;
  addRelief(parts, room, -0.42, reliefY, weight === 2 ? 0.4 : 0.47);
  // How tall the children were, year by year, in lines drawn with a finger into the clay.
  [0.7, 0.81, 0.9, 0.98, 1.09, 1.17, 1.29, 1.36, 1.5].forEach((height, i) => {
    const paint = [HERE.indigo, HERE.madder, HERE.ochre][(i * 2) % 3]!;
    const wide = 0.05 + 0.02 * (i % 3);
    parts.add(
      'room',
      rod(
        room.onBack(-1.42 - wide, height, form.isIce ? 0.06 : 0.036),
        room.onBack(-1.42 + wide, height, form.isIce ? 0.06 : 0.036),
        0.011,
        6,
      ),
      paint,
    );
  });
  const [tx, tz] = [-0.5, -1.8];
  // The round window of a light world shows less at its sides.
  const left = weight === 0 ? -1.1 : -1.38;
  addTable(parts, room, tx, tz);
  addDrum(parts, room, 0.38, -1.16, weight === 0);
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
  // A low round seat at the glass belongs to the children.
  addCushion(
    parts,
    [0.74, 0.16, 0.66],
    at(0.74, 0.09, -0.56).toArray(),
    HERE.madder,
    [0, 0.3, 0],
    true,
  );
  const sill = form.window.y - form.window.height / 2 - form.floor;
  // Houses, wound by hands that are four years old.
  for (const [x, size, glaze] of [
    [0.2, 0.75, 0],
    [0.34, 1, 1],
    [0.47, 0.6, 2],
  ] as const) {
    const { form: name } = room;
    const high = [0.12, 0.085, 0.055][name.weight]! * size;
    const wide = [0.036, 0.046, 0.055][name.weight]! * size;
    coiledPot(
      parts,
      at(x, sill + 0.004, 0.1),
      { height: high, coils: name.weight === 2 ? 4 : 6, sides: 12 },
      (v) => (name.weight === 0 ? vesselOutline(0, wide)(v) : wide * (1 - 0.72 * v ** 1.5)),
      blend(HERE.clay, PALETTE.linen, 0.24 * glaze),
    );
  }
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
  const [lx, lz] = [0.36, -2.05];
  const lantern = at(lx, weight === 2 ? 1.46 : 1.74, lz);
  const hook = at(lx, weight === 2 ? ceiling - 0.05 : ceiling * 0.93, lz);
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
  const small = room.onWall(166 * RAD, shelfY + (weight === 2 ? 0.1 : 0.16))(0, 0, 0.16);
  addGlobe(parts, 'lantern', small, 0.06);
  const seatAt = (degrees: number): Vector3 => {
    const p = room.onWall(degrees * RAD, SEAT)(0, 0, bench * 0.72);
    p.y = form.floor;
    return p;
  };
  return {
    lamps: [lantern.clone().add(new Vector3(0, -0.05, 0)), hollow, small],
    stands: [
      { at: at(-0.86, 0, -0.95).toArray(), heading: 0.1, seated: false, task: 'plant' },
      { at: at(-0.38, 0, -2.72).toArray(), heading: 0.05, seated: false, task: 'table' },
      { at: at(0.38, 0, -1.16).toArray(), heading: -0.45, seated: true },
      { at: at(0.1, 0, -0.6).toArray(), heading: 0.1, seated: false, low: true },
      { at: at(-0.4, 0, -0.62).toArray(), heading: 0.1, seated: false, low: true },
      { at: seatAt(178).toArray(), heading: 0.1, seated: true },
      { at: seatAt(204).toArray(), heading: 0.45, seated: true },
      // Last, because leaves and frame hide half a face there on a light world.
      { at: at(left, 0, -1.2).toArray(), heading: 0.6, seated: true },
    ],
  };
}
