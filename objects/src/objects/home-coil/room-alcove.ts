import { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { type PartBin, rod, rope, softBox, sweepInPlane, turned } from '../../kit/shapes';
import { addGlobe, HERE } from './born';
import { addShell, type Room, type RoomReport } from './room';
import { addCrockery, addLedge, addMat } from './room-born';
import { addCushion, coiledPot, drape, mug, plant } from './things';

const RAD = Math.PI / 180;

/** The bed of the family under an arch of its own: a small house in the house. */
function addAlcove(parts: PartBin, room: Room): { front: number; middle: number } {
  const { at, form, depth, ceiling } = room;
  const { weight } = form;
  const front = Math.max(-2.55, 1.32 - depth);
  const [left, right] = [-1.35, 0.75];
  const middle = (left + right) / 2;
  const back = -depth + 0.42;
  parts.add(
    'room',
    softBox(
      [right - left, 0.34, front - back],
      at(middle, 0.17, (front + back) / 2).toArray(),
      0.04,
      [0, 0, 0],
      3,
    ),
    HERE.clay,
  );
  parts.add(
    'room',
    softBox(
      [right - left - 0.06, 0.12, front - back],
      at(middle, 0.39, (front + back) / 2 + 0.03).toArray(),
      0.055,
      [0, 0, 0],
      3,
    ),
    PALETTE.linen,
  );
  // The quilt is thrown back to the side where the last one got up.
  parts.add(
    'room',
    softBox(
      [0.95, 0.1, front - back - 0.1],
      at(right - 0.52, 0.43, (front + back) / 2).toArray(),
      0.045,
      [0, 0, 0],
      3,
    ),
    HERE.madder,
  );
  const hem = [at(right - 0.98, 0.46, front + 0.05), at(right - 0.06, 0.46, front + 0.05)] as [
    Vector3,
    Vector3,
  ];
  parts.add('room', drape(hem, new Vector3(0, 0, 1), 0.27, 5, 0.014), HERE.madder);
  for (const [x, color, turn] of [
    [left + 0.32, HERE.indigo, 0.15],
    [middle - 0.1, HERE.ochre, -0.12],
    [right - 0.3, PALETTE.linen, 0.1],
  ] as const)
    addCushion(parts, [0.52, 0.15, 0.42], at(x, 0.64, back + 0.2).toArray(), color, [
      1.15,
      turn,
      0,
    ]);
  const high = Math.min(ceiling * 0.86, [2.25, 2, 1.72][weight]!);
  const half = (right - left) / 2 + 0.1;
  const path = Array.from({ length: 33 }, (_, i) => {
    const angle = Math.PI * (1 - i / 32);
    const x = Math.sign(Math.cos(angle)) * Math.abs(Math.cos(angle)) ** 0.62;
    return at(middle + x * half, Math.abs(Math.sin(angle)) ** 0.62 * high, front);
  });
  const [w, h] = [[0.09, 0.12, 0.17][weight]!, 0.13];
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
    blend(HERE.clay, HERE.plaster, 0.25),
  );
  // Two cloths, drawn aside and tied.
  for (const side of [-1, 1]) {
    const x = middle + side * (half - 0.1);
    const top = [
      at(x - side * 0.26, high * 0.88, front - 0.1),
      at(x, high * 0.78, front - 0.1),
    ] as [Vector3, Vector3];
    parts.add('room', drape(top, new Vector3(0, 0, 1), high * 0.78 - 0.5, 3, 0.03), HERE.indigo);
  }
  return { front, middle };
}

/** A table for people who sit on the floor, and what stood on it at supper. */
function addLowTable(parts: PartBin, room: Room, x: number, z: number): void {
  const top = room.at(x, 0, z);
  parts.add(
    'room',
    turned(
      [
        [0.2, 0],
        [0.22, 0.05],
        [0.17, 0.2],
        [0.28, 0.31],
        [0.5, 0.33],
        [0.52, 0.345],
        [0.51, 0.365],
      ],
      top.toArray(),
      34,
    ),
    blend(HERE.bamboo, HERE.clay, 0.3),
  );
  const on = top.y + 0.365;
  for (const [dx, dz, size, color] of [
    [0, 0, 1.5, HERE.indigo],
    [-0.3, 0.12, 0.8, PALETTE.linen],
    [0.29, 0.16, 0.8, HERE.ochre],
    [0.1, -0.32, 0.8, PALETTE.linen],
  ] as const)
    parts.add(
      'room',
      turned(
        [
          [0.045 * size, 0],
          [0.1 * size, 0.045 * size],
          [0.11 * size, 0.07 * size],
          [0.1 * size, 0.07 * size],
          [0.06 * size, 0.03 * size],
          [0.004, 0.028 * size],
        ],
        [top.x + dx, on, top.z + dz],
        18,
      ),
      color,
    );
  // Dumplings, or what they call so.
  for (let i = 0; i < 7; i += 1) {
    const angle = i * 2.4;
    const away = i === 0 ? 0 : 0.075;
    parts.add(
      'room',
      softBox(
        [0.062, 0.045, 0.05],
        [
          top.x + Math.cos(angle) * away,
          on + 0.085 + (i === 0 ? 0.03 : 0),
          top.z + Math.sin(angle) * away,
        ],
        0.02,
        [0, angle, 0],
        2,
      ),
      PALETTE.lining,
    );
  }
  mug(parts, top.x - 0.16, on, top.z + 0.32, HERE.clay);
}

/**
 * The room of the long house. Its bed stands in the middle of the back, under an arch, because
 * the wall behind it is the one that the kitchen warms. Everything else happens on the floor.
 */
export function addAlcoveRoom(parts: PartBin, room: Room): RoomReport {
  const { at, form, ceiling } = room;
  const { weight } = form;
  const wall = form.isIce
    ? HERE.mat
    : blend(blend(HERE.ochre, HERE.plaster, 0.55), PALETTE.linen, 0.3);
  // Bluer than it looks, because the lamps are warm.
  const night = new Color(0x3a68a0);
  const course = [0.15, 0.17, 0.21][weight]!;
  addShell(parts, room, {
    wall,
    floor: shade(HERE.clay, 0.92),
    columns: 88,
    rows: 0,
    pitch: form.isIce ? 0.12 : course / 4,
    // Behind the bed the clay is stained as dark as the evening.
    paint: (angle, y) => {
      const x = room.wall(angle, y).x - at(0, 0, 0).x;
      return Math.cos(angle) < -0.2 && x > -1.4 && x < 0.8 ? night : wall;
    },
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
  const { front, middle } = addAlcove(parts, room);
  // The sky as one sees it from the roof, set into the wet clay with chips of glaze.
  for (let i = 0; i < 16; i += 1) {
    const x = middle + (((i * 0.618) % 1) - 0.5) * 1.7;
    const y = 1.02 + ((i * 0.377) % 1) * (weight === 2 ? 0.5 : 0.75);
    const size = 0.011 + 0.012 * ((i * 0.71) % 1);
    parts.add(
      'room',
      rod(room.onBack(x, y, 0), room.onBack(x, y, form.isIce ? 0.068 : 0.044), size, 8),
      PALETTE.linen,
    );
  }
  addMat(parts, room, 0.0, -1.42, 1.12);
  addLowTable(parts, room, 0.0, front + 1.05);
  for (const [x, z, color, turn] of [
    [-0.72, -1.28, HERE.madder, 0.5],
    [0.72, -1.36, HERE.ochre, -0.4],
    [0.22, -0.68, HERE.indigo, 0.1],
  ] as const)
    addCushion(parts, [0.56, 0.15, 0.56], at(x, 0.09, z).toArray(), color, [0, turn, 0], true);
  // The counter is a piece of the wall that comes out into the room.
  const [cx, cz] = [1.42, front + 0.35];
  for (let i = 0; i < 4; i += 1)
    parts.add(
      'room',
      softBox(
        [0.86 + 0.02 * (i % 2), 0.175, 0.5 + 0.02 * (i % 2)],
        at(cx, 0.0875 + i * 0.172, cz).toArray(),
        0.07,
        [0, 0, 0],
        3,
      ),
      shade(blend(wall, HERE.clay, 0.45), 1 - 0.05 * (i % 2)),
    );
  parts.add(
    'room',
    softBox([0.94, 0.05, 0.58], at(cx, 0.715, cz).toArray(), 0.022, [0, 0, 0], 2),
    blend(HERE.bamboo, PALETTE.linen, 0.2),
  );
  coiledPot(
    parts,
    at(cx + 0.24, 0.74, cz - 0.06),
    { height: [0.36, 0.26, 0.17][weight]!, coils: 9, sides: 18 },
    (v) => 0.08 + 0.05 * Math.sin(v * 2.7),
    HERE.clay,
  );
  mug(parts, at(cx - 0.12, 0, 0).x, at(0, 0.74, 0).y, at(0, 0, cz + 0.12).z, HERE.indigo);
  const shelfY = weight === 2 ? 1.24 : 1.42;
  for (const [i, y] of (weight === 2 ? [shelfY] : [shelfY, shelfY + 0.42]).entries()) {
    addLedge(parts, room, {
      from: 92 * RAD,
      to: 132 * RAD,
      top: y,
      depth: 0.24,
      under: y - 0.08,
      paint: blend(wall, HERE.clay, 0.3),
      ends: 0.2,
    });
    addCrockery(parts, room, y, [
      [100, 0.9, i],
      [108, 0.6, 2],
      [115, 1, 1 + i],
      [123, 0.7, 0],
    ]);
  }
  // A long narrow-leaved plant leans to the light.
  const jar = at(-0.95, 0, -0.42);
  coiledPot(
    parts,
    jar,
    { height: 0.42, coils: 6, sides: 20 },
    (v) => 0.17 + 0.03 * Math.sin(v * 3.1),
    blend(HERE.indigo, PALETTE.linen, 0.25),
  );
  plant(parts, jar.clone().add(new Vector3(0, 0.36, 0)), {
    leaves: 9,
    height: [1.1, 0.7, 0.42][weight]!,
    reach: 0.32,
    width: 0.055,
    droop: [0.04, 0.14, 0.26][weight]!,
    seed: 0.4,
  });
  // Lamps hang where somebody asked for one, each as high as whoever asked.
  const lamps = (
    [
      [0.28, [1.75, 1.62, 1.4][weight]!, -1.75, 0.1],
      [-0.98, [2.1, 1.85, 1.58][weight]!, -1.75, 0.06],
      [1.72, [1.7, 1.62, 1.46][weight]!, -2.3, 0.07],
    ] as const
  ).map(([x, y, z, size]) => {
    const lamp = at(x, y, z);
    addGlobe(parts, 'lantern', lamp, size);
    parts.add(
      'room',
      rope([lamp.clone().add(new Vector3(0, size, 0)), at(x * 0.8, ceiling * 0.93, z)], 0.005, 4),
      HERE.rope,
    );
    return lamp;
  });
  return {
    lamps: [lamps[0]!.clone().add(new Vector3(0, -0.06, 0.12)), lamps[1]!, lamps[2]!],
    stands: [
      { at: at(-0.45, 0, -0.72).toArray(), heading: -0.4, seated: false, task: 'plant' },
      { at: at(cx - 0.14, 0, cz - 0.6).toArray(), heading: -0.2, seated: false, task: 'table' },
      { at: at(-0.85, 0, front - 0.14).toArray(), heading: 0.2, seated: true },
      { at: at(-0.3, 0, front - 0.14).toArray(), heading: 0, seated: true },
      { at: at(0.25, 0, front - 0.14).toArray(), heading: -0.1, seated: true },
      { at: at(0.24, 0, -0.62).toArray(), heading: 0, seated: false, low: true },
      { at: at(-0.12, 0, -0.62).toArray(), heading: 0, seated: false, low: true },
      { at: at(0.82, 0, -0.9).toArray(), heading: -0.4, seated: false, low: true },
      { at: at(0.8, 0, -1.9).toArray(), heading: -0.2, seated: false },
      { at: at(-0.95, 0, -2.05).toArray(), heading: 0.3, seated: false },
    ],
  };
}
