import { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import { gridSurface, type PartBin, rope, softBox } from '../../objects/src/kit/shapes';
import { Nook } from '../hall-parts/nook';
import { v } from '../power-kit/plain';
import { FRONT, MOUTH, RAIL, TOWER } from './form';

const BRICK = new Color(0x6f5342);
const IRON = new Color(0x4a4744);
const FLOOR = 0.62;

/** Where the metal falls into the casting box. */
const POUR = { x: -1.72, z: 0.3 } as const;
export const FIRE = v(POUR.x + 0.1, 1.75, POUR.z + 0.5);
/** Every one belongs to the fire. */
export const LAMPS: readonly Vector3[] = [
  FIRE,
  v(-0.9, 2.1, 1.0),
  v(-3.1, 1.5, 1.1),
  v(-2.0, 3.0, 0.3),
];

/** A plate that hangs from the rail by two hooks. `group` tells how hot it still is. */
export function addPlate(
  parts: PartBin,
  x: number,
  group: string,
  paint: Color,
  wide = 0.92,
): void {
  const hang = new Nook(parts, 'hard', [x, RAIL.y, RAIL.z]);
  for (const side of [-1, 1]) {
    hang.bar([side * 0.3, 0.02, 0], [side * 0.3, -0.62, 0], 0.018, PALETTE.fitting, 6);
    hang.box([0.1, 0.12, 0.16], [side * 0.3, 0.02, 0], PALETTE.fitting);
  }
  hang.box([0.78, 0.05, 0.06], [0, -0.06, 0], PALETTE.fitting);
  new Nook(parts, group, [x, RAIL.y, RAIL.z], 0).box([wide, 1.2, 0.09], [0, -1.2, 0], paint, 0.02);
}

/** What one sees through the mouth: a pot that pours, a box that catches, and plates that leave. */
export function addHearth(parts: PartBin): void {
  const room = new Nook(parts, 'room');
  const back = TOWER.z - TOWER.depth / 2 + 0.5;
  const [left, right] = [TOWER.x - TOWER.width / 2 + 0.3, TOWER.x + TOWER.width / 2 - 0.3];
  // Large bricks, course by course.
  for (let row = 0; row < 6; row += 1)
    for (let i = 0; i < 6; i += 1) {
      const x = left + (i + (row % 2 ? 0.25 : 0.75)) * 0.86;
      room.box(
        [0.84, 0.6, 0.2],
        [x, FLOOR + 0.3 + row * 0.62, back + 0.03 * Math.sin(i * 3 + row * 5)],
        shade(BRICK, 0.8 + 0.3 * ((i * 0.37 + row * 0.61) % 1)),
        0.02,
      );
    }
  for (const x of [left, right])
    room.box([0.16, 4.2, FRONT - back], [x, FLOOR + 2, (FRONT + back) / 2 - 0.1], BRICK);
  room.box(
    [right - left, 0.16, FRONT - back - 0.3],
    [TOWER.x, FLOOR - 0.08, (FRONT + back) / 2],
    IRON,
  );
  for (let i = 0; i < 5; i += 1)
    room.box(
      [right - left, 0.02, 0.05],
      [TOWER.x, FLOOR + 0.01, back + 0.6 + i * 0.8],
      shade(IRON, 0.6),
    );

  // The pot hangs between two arms and is tipped toward the box.
  const pot = room.nook([-2.78, 2.78, 0.05], [0, 0.12, -0.62]);
  pot.lathe(
    [
      [0.34, -1.02],
      [0.62, -0.98],
      [0.78, -0.76],
      [0.86, 0.42],
      [0.94, 0.46],
      [0.94, 0.58],
      [0.76, 0.58],
      [0.74, 0.3],
    ],
    [0, 0, 0],
    shade(IRON, 0.8),
    26,
  );
  for (const y of [-0.55, 0.05])
    pot.lathe(
      [
        [0.8, y - 0.06],
        [0.93, y - 0.045],
        [0.93, y + 0.045],
        [0.84, y + 0.06],
      ],
      [0, 0, 0],
      shade(IRON, 0.55),
      26,
    );
  // A lip on the lower side of the rim.
  pot.box([0.34, 0.09, 0.32], [1.0, 0.54, 0], shade(IRON, 0.7), 0.02, [0, 0, 0.2]);
  const fill = new Nook(parts, 'melt', [-2.78, 2.78, 0.05], [0, 0.12, -0.62]);
  fill.lathe(
    [
      [0.75, 0.36],
      [0.75, 0.52],
    ],
    [0, 0, 0],
    PALETTE.linen,
    22,
  );
  fill.box([0.36, 0.05, 0.17], [0.98, 0.585, 0], PALETTE.linen);
  for (const z of [-0.95, 1.05]) room.bar([-2.78, 2.85, z], [-2.78, 4.4, z], 0.07, IRON, 9);
  room.bar([-2.78, 2.78, -1.0], [-2.78, 2.78, 1.1], 0.08, IRON, 10);

  // Metal: over the lip, down, and into the box.
  const from = fill.place([1.13, 0.57, 0]);
  const fall = Array.from({ length: 10 }, (_, i): Vector3 => {
    const u = i / 9;
    return v(
      from.x + (POUR.x - from.x) * u ** 0.6,
      from.y - (from.y - 1.12) * u ** 1.7,
      from.z + (POUR.z - from.z) * u ** 0.6,
    );
  });
  parts.add(
    'melt',
    rope(fall, (t) => 0.09 - 0.03 * t, 9),
    PALETTE.linen,
  );
  const pool = (x: number, y: number, z: number, wide: number, deep: number): void => {
    parts.add(
      'melt',
      gridSurface(
        [
          [v(x - wide / 2, y, z - deep / 2), v(x + wide / 2, y, z - deep / 2)],
          [v(x - wide / 2, y, z + deep / 2), v(x + wide / 2, y, z + deep / 2)],
        ],
        { flip: true },
      ),
      PALETTE.linen,
    );
  };
  pool(POUR.x, 1.13, POUR.z, 1.1, 0.42);
  // The box: thick walls with an open top, and slits in front in which the next plate stands.
  for (const [w, d, dx, dz] of [
    [1.36, 0.16, 0, 0.29],
    [1.36, 0.16, 0, -0.29],
    [0.16, 0.42, 0.6, 0],
    [0.16, 0.42, -0.6, 0],
  ] as const)
    room.box([w, 0.3, d], [POUR.x + dx, 1.08, POUR.z + dz], BRICK, 0.03);
  room.box([1.24, 0.5, 0.66], [POUR.x, 0.75, POUR.z], IRON, 0.04);
  for (let i = 0; i < 4; i += 1)
    parts.add(
      'hot',
      softBox([0.19, 0.055, 0.03], [POUR.x - 0.42 + i * 0.28, 0.8, POUR.z + 0.335], 0.004),
      PALETTE.linen,
    );
  // The rail and the plates on it, from yellow to red.
  room.box([4.2, 0.16, 0.12], [-0.5, RAIL.y + 0.12, RAIL.z], IRON, 0.02);
  addPlate(parts, -0.62, 'hot', PALETTE.linen, 0.8);
  addPlate(parts, 0.4, 'ember', PALETTE.linen);

  // Traces of whoever works here: a long rod, a hook, and a coat of pale cloth.
  const tools = room.nook([MOUTH.x - 1.72, FLOOR, 1.5]);
  tools.bar([0, 0, 0], [-0.12, 2.3, -0.5], 0.022, PALETTE.steel, 6);
  tools.bar([0.16, 0, 0], [0.02, 2.1, -0.5], 0.022, PALETTE.steel, 6);
  tools.box([0.2, 0.05, 0.12], [-0.12, 2.3, -0.5], PALETTE.steel);
  room.box([0.62, 0.42, 0.5], [-3.35, FLOOR + 0.2, 1.35], blend(BRICK, IRON, 0.4), 0.03);
}
