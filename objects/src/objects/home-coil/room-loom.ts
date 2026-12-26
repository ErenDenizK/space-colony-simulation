import { type BufferGeometry, type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, type PartBin, place, rod, rope, softBox, turned } from '../../kit/shapes';
import { addGlobe, HERE } from './born';
import { addShell, type Niche, type Room, type RoomReport } from './room';
import { addCrockery, addDrum, addHollow, addLedge, addMat } from './room-born';
import { addCushion, coiledPot, plant } from './things';

const RAD = Math.PI / 180;
const SEAT = 0.365;
/** What can be dyed here: rust, iron and weld, the blue of the vats, and the wool as it is. */
const YARNS = [HERE.madder, PALETTE.linen, HERE.indigo, HERE.ochre, HERE.madder, PALETTE.linen];

/** A standing loom with half a cloth on it. The threads above it wait. */
function addLoom(parts: PartBin, room: Room, x: number, z: number, turn: number): void {
  const { weight } = room.form;
  const [wide, high] = [1.36, [2.15, 1.82, 1.5][weight]!];
  const thick = [0.028, 0.038, 0.055][weight]!;
  const origin = room.at(x, 0, z);
  const add = (geometry: BufferGeometry, color: Color): unknown =>
    parts.add('room', place(geometry, origin, [0, turn, 0]), color);
  const p = (px: number, py: number, pz = 0): Vector3 => new Vector3(px, py, pz);
  for (const side of [-1, 1]) {
    const edge = (side * wide) / 2;
    add(rod(p(edge, 0, 0.12), p(edge, high, -0.12), thick, 9), HERE.bamboo);
    add(rod(p(edge, 0.01, -0.36), p(edge, high * 0.72, -0.06), thick * 0.7, 7), HERE.bambooDark);
  }
  const lean = (y: number): number => 0.12 - (0.24 * y) / high + 0.03;
  const [low, top] = [0.42, high - 0.08];
  for (const y of [low, top])
    add(
      rod(p(-wide / 2 - 0.1, y, lean(y)), p(wide / 2 + 0.1, y, lean(y)), thick * 1.15, 10),
      HERE.bambooDark,
    );
  // The cloth: bands as wide as the mood of the day, and one row of small steps.
  const done = low + (top - low) * 0.56;
  const half = wide / 2 - 0.1;
  const bands = [3, 1, 1, 4, 1, 2, 1, 3, 2, 1, 4, 1];
  const rows: number[] = [];
  bands.forEach((count, i) => rows.push(...Array.from({ length: count }, () => i)));
  const columns = 24;
  const face = rows.length;
  const cloth: Vector3[][] = [];
  const paints: Color[] = [];
  rows.forEach((band, r) => {
    for (const v of [r / face, (r + 0.999) / face]) {
      const y = low + (done - low) * v;
      cloth.push(
        Array.from({ length: columns + 1 }, (_, c) => {
          const u = c / columns;
          const isStep = band === 3 && (c >> 1) % 2 === r % 2;
          paints.push(isStep ? HERE.ochre : YARNS[band % YARNS.length]!);
          return p((u * 2 - 1) * half * (1 - 0.02 * Math.sin(v * 9)), y, lean(y) + 0.02);
        }),
      );
    }
  });
  parts.add(
    'room',
    place(gridSurface(cloth), origin, [0, turn, 0]),
    (_p, _n, i) => paints[i] ?? PALETTE.linen,
  );
  const threads = 26;
  for (let i = 0; i <= threads; i += 1) {
    const at = (i / threads) * 2 - 1;
    add(
      rod(p(at * half, done, lean(done) + 0.02), p(at * half, top, lean(top) + 0.02), 0.0032, 3),
      PALETTE.linen,
    );
  }
  // The sword that beats the threads down rests on the edge of the cloth.
  add(
    softBox([wide + 0.12, 0.05, 0.014], [0.05, done + 0.05, lean(done) + 0.045], 0.006),
    HERE.bambooDark,
  );
}

/** Hanks that dry on a pole along the wall. */
function addHanks(parts: PartBin, room: Room, from: number, to: number, y: number): void {
  const pole = Array.from({ length: 12 }, (_, i) =>
    room.onWall((from + ((to - from) * i) / 11) * RAD, y)(0, 0, 0.14),
  );
  parts.add('room', rope(pole, 0.016, 7), HERE.bamboo);
  for (let i = 0; i < 6; i += 1) {
    const p = room.onWall((from + ((to - from) * (i + 0.6)) / 6.2) * RAD, y)(0, 0, 0.14);
    const long = 0.36 + 0.07 * ((i * 2) % 3);
    parts.add(
      'room',
      turned(
        [
          [0.02, 0.022],
          [0.036, 0],
          [0.04, -long * 0.4],
          [0.055, -long * 0.85],
          [0.03, -long],
        ],
        p.toArray(),
        9,
      ),
      YARNS[(i * 2 + 1) % 5]!,
    );
  }
}

/** A flat basket, wound like everything here, with balls of yarn. */
function addBasket(parts: PartBin, at: Vector3, size: number): void {
  coiledPot(
    parts,
    at,
    { height: 0.16 * size, coils: 5, sides: 18 },
    (v) => (0.14 + 0.05 * v) * size,
    HERE.mat,
  );
  for (const [i, [x, y, z]] of [
    [0.06, 0.15, 0.03],
    [-0.07, 0.15, 0.05],
    [0.0, 0.16, -0.08],
    [0.0, 0.23, 0.0],
  ].entries())
    parts.add(
      'room',
      turned(
        Array.from({ length: 7 }, (_, k) => {
          const angle = -Math.PI / 2 + ((k + 0.3) / 6.6) * Math.PI;
          return [Math.cos(angle) * 0.07 * size, Math.sin(angle) * 0.07 * size] as const;
        }),
        at
          .clone()
          .add(new Vector3(x!, y!, z!).multiplyScalar(size))
          .toArray(),
        12,
      ),
      YARNS[i]!,
    );
}

/**
 * The room of the two that grew together. The well above it is the best light in the settlement,
 * so the loom stands under it, and whoever has time sits down beside the weaver.
 */
export function addLoomRoom(parts: PartBin, room: Room): RoomReport {
  const { at, form, ceiling } = room;
  const { weight } = form;
  const upper = form.isIce ? HERE.mat : blend(HERE.plaster, PALETTE.linen, 0.55);
  const lower = blend(HERE.madder, HERE.plaster, 0.38);
  const course = [0.15, 0.17, 0.21][weight]!;
  const line = weight === 2 ? 0.95 : 1.12;
  const niche: Niche = {
    angle: 136 * RAD,
    y: weight === 2 ? 1 : 1.08,
    width: 1.08,
    height: weight === 2 ? 0.88 : 0.98,
  };
  addShell(parts, room, {
    wall: upper,
    floor: shade(HERE.clay, 0.8),
    columns: 88,
    rows: 0,
    pitch: form.isIce ? 0.12 : course / 4,
    niches: [niche],
    // As high as hands and shoulders reach, the wall is rubbed with red clay and wax.
    paint: (angle, y) => (y < line + 0.05 * Math.sin(angle * 5) ? lower : upper),
    relief: (angle, y) => {
      const u = form.isIce
        ? Math.abs(Math.sin(angle * 11))
        : Math.abs(Math.sin((y / course) * Math.PI));
      return {
        inward: (form.isIce ? 0.05 : 0.034) * (form.isIce ? 1 - u ** 0.5 : u ** 0.6),
        shade: 0.87 + 0.13 * u ** 0.5,
      };
    },
  });
  addMat(parts, room, 0.1, -1.5, 1.05);
  const bench = weight === 2 ? 0.6 : 0.5;
  addLedge(parts, room, {
    from: 158 * RAD,
    to: 252 * RAD,
    top: SEAT,
    depth: bench,
    under: 0,
    paint: blend(lower, HERE.clay, 0.5),
  });
  for (const [degrees, color] of [
    [172, HERE.ochre],
    [196, HERE.indigo],
  ] as const) {
    const space = room.onWall(degrees * RAD, SEAT);
    const facing = space(0, 0, 1).sub(space(0, 0, 0));
    addCushion(parts, [0.64, 0.1, bench * 0.8], space(0, 0.05, bench * 0.52).toArray(), color, [
      0,
      Math.atan2(facing.x, facing.z),
      0,
    ]);
  }
  const hollow = addHollow(parts, room, niche);
  addLoom(parts, room, -1.12, -2.25, 0.5);
  addHanks(parts, room, 206, 172, weight === 2 ? 1.5 : 1.72);
  // Weights of fired clay for the threads, and what is left of the yarn.
  addBasket(parts, at(-0.42, 0, -1.72), 1.05);
  const [tx, tz] = [0.62, -2.1];
  const top = at(tx, 0, tz);
  const radius = 0.46;
  const heavy = weight === 2;
  parts.add(
    'room',
    turned(
      [
        [radius * 0.94, 0.68],
        [radius, 0.7],
        [radius, 0.73],
        [radius * 0.98, 0.74],
      ],
      top.toArray(),
      34,
    ),
    blend(HERE.bamboo, PALETTE.linen, 0.25),
  );
  parts.add(
    'room',
    turned(
      heavy
        ? [
            [0.3, 0],
            [0.31, 0.06],
            [0.24, 0.36],
            [0.31, 0.68],
          ]
        : [
            [0.22, 0],
            [0.22, 0.03],
            [0.05, 0.12],
            [0.045, 0.56],
            [0.16, 0.68],
          ],
      top.toArray(),
      22,
    ),
    heavy ? HERE.clay : HERE.bambooDark,
  );
  addBasket(parts, top.clone().add(new Vector3(-0.1, 0.74, 0.02)), 0.72);
  parts.add(
    'room',
    softBox([0.3, 0.07, 0.24], [top.x + 0.22, top.y + 0.78, top.z + 0.08], 0.03, [0, 0.3, 0], 3),
    HERE.indigo,
  );
  addDrum(parts, room, 0.88, -1.36, weight === 0);
  addDrum(parts, room, -0.12, -1.22, weight === 0);
  // Fern in a tall jar beside the glass.
  const jar = at(-1.0, 0, -0.42);
  coiledPot(
    parts,
    jar,
    { height: 0.52, coils: 7, sides: 20 },
    (v) => 0.13 + 0.07 * Math.sin(v * 2.6),
    HERE.ochre,
  );
  plant(parts, jar.clone().add(new Vector3(0, 0.46, 0)), {
    leaves: 15,
    height: [0.72, 0.42, 0.26][weight]!,
    reach: 0.4,
    width: 0.024,
    droop: [0.1, 0.24, 0.34][weight]!,
    seed: 2.3,
  });
  addCushion(
    parts,
    [0.7, 0.16, 0.62],
    at(0.5, 0.09, -0.62).toArray(),
    HERE.indigo,
    [0, -0.3, 0],
    true,
  );
  const shelfY = weight === 2 ? 1.28 : 1.42;
  addLedge(parts, room, {
    from: 84 * RAD,
    to: 112 * RAD,
    top: shelfY,
    depth: 0.25,
    under: shelfY - 0.09,
    paint: upper,
    ends: 0.2,
  });
  addCrockery(parts, room, shelfY, [
    [90, 0.8, 1],
    [98, 1, 0],
    [106, 0.65, 2],
  ]);
  // Three small lamps instead of one large: nobody weaves in the shadow of a hand.
  const lamps = (
    [
      [0.5, [1.95, 1.72, 1.45][weight]!, -1.95, 0.085],
      [-0.42, [2.4, 1.98, 1.62][weight]!, -2.15, 0.07],
      [0.98, [2.6, 2.1, 1.68][weight]!, -2.5, 0.065],
    ] as const
  ).map(([x, y, z, size]) => {
    const lamp = at(x, y, z);
    addGlobe(parts, 'lantern', lamp, size);
    parts.add(
      'room',
      rod(
        lamp.clone().add(new Vector3(0, size, 0)),
        at(x * 0.6, ceiling * 0.95, z * 0.94),
        0.004,
        4,
      ),
      PALETTE.woodDark,
    );
    return lamp;
  });
  addGlobe(parts, 'lantern', hollow, 0.05);
  const seatAt = (degrees: number): Vector3 =>
    room
      .onWall(degrees * RAD, SEAT)(0, 0, bench * 0.8)
      .setY(form.floor);
  return {
    lamps: [lamps[0]!.clone().add(new Vector3(-0.2, -0.05, 0.15)), hollow, lamps[1]!],
    stands: [
      { at: at(-0.5, 0, -0.74).toArray(), heading: -0.45, seated: false, task: 'plant' },
      { at: at(0.68, 0, -2.86).toArray(), heading: 0, seated: false, task: 'table' },
      { at: at(-0.12, 0, -1.22).toArray(), heading: 0.1, seated: true },
      { at: at(0.88, 0, -1.36).toArray(), heading: -0.5, seated: true },
      { at: at(0.5, 0, -0.62).toArray(), heading: 0.1, seated: false, low: true },
      { at: at(0.12, 0, -0.62).toArray(), heading: 0, seated: false, low: true },
      { at: at(-0.2, 0, -2.3).toArray(), heading: 0.3, seated: false },
      { at: seatAt(172).toArray(), heading: 0, seated: true },
    ],
  };
}
