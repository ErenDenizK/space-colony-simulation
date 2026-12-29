import { type BufferGeometry, Color, type Matrix4, Vector3 } from 'three';
import { bakeRoomLight, solid } from './bake';
import type { CassetteShape } from './cassette';
import { bar, bentLine, box, type PartBin, panel, rim, roundedRectangle, turned } from './geometry';

/** The small room behind the two ports: a workbench and a hook for yesterday's clothes. */
export const DEN_LAMP = new Vector3(-0.35, 1.98, -2.05);

const LEFT = -1.05;
const RIGHT = 1.2;
const FRONT = -0.95;
const BACK = -2.75;
const FLOOR = 0.2;
const CEILING = 2.3;

const WALL = new Color(0.5, 0.33, 0.2);
const TIMBER = new Color(0.42, 0.24, 0.12);
const CREAM = new Color(0.74, 0.67, 0.55);
const MADDER = new Color(0.44, 0.1, 0.06);
const INDIGO = new Color(0.16, 0.27, 0.36);

export function addDen(
  bin: PartBin,
  place: Matrix4,
  portPlaces: readonly Matrix4[],
  port: CassetteShape,
): void {
  // Each port looks in through a sleeve of plaster as deep as the wall.
  for (const portPlace of portPlaces) {
    const outline = roundedRectangle(port.width, port.height, port.cornerRadius, 0, port.centerY);
    const sleeve = rim(outline, [
      [0, port.glass - 0.03],
      [0.02, FRONT - 0.06],
    ]);
    bin.add('den', sleeve, WALL.clone().multiplyScalar(0.8), { place: portPlace });
  }
  const width = RIGHT - LEFT;
  const depth = FRONT - BACK;
  const height = CEILING - FLOOR;
  const bench = { top: 1.12, depth: 0.55 };
  const shade = bakeRoomLight(
    [
      solid((LEFT + RIGHT) / 2, bench.top - 0.05, BACK + bench.depth / 2, width, 0.05, bench.depth),
      solid(0.15, 1.6, BACK + 0.12, 1.5, 0.03, 0.22),
    ],
    DEN_LAMP,
    0.08,
    0.3,
  );
  const add = (geometry: BufferGeometry, color: Color) =>
    bin.add('den', geometry, color, { place, shade });
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);

  add(panel(at(LEFT, FLOOR, BACK), at(width, 0, 0), at(0, height, 0)), WALL);
  add(panel(at(LEFT, FLOOR, FRONT), at(0, 0, -depth), at(0, height, 0)), WALL);
  add(panel(at(RIGHT, FLOOR, BACK), at(0, 0, depth), at(0, height, 0)), WALL);
  add(panel(at(LEFT, CEILING, BACK), at(width, 0, 0), at(0, 0, depth)), WALL);
  add(panel(at(LEFT, FLOOR, FRONT), at(width, 0, 0), at(0, 0, -depth)), TIMBER);

  add(
    box(width, 0.05, bench.depth, 0.012, 1).translate(
      (LEFT + RIGHT) / 2,
      bench.top - 0.025,
      BACK + bench.depth / 2,
    ),
    TIMBER,
  );
  add(box(1.5, 0.03, 0.22, 0.008, 1).translate(0.15, 1.615, BACK + 0.12), TIMBER);
  // Boxes of parts on the shelf, all of one size because they came packed that way.
  [CREAM, CREAM, INDIGO, CREAM, MADDER].forEach((color, index) => {
    add(box(0.2, 0.15, 0.17, 0.012, 1).translate(-0.4 + index * 0.225, 1.705, BACK + 0.12), color);
  });
  add(box(0.34, 0.2, 0.24, 0.02, 1).translate(0.55, bench.top + 0.1, BACK + 0.28), INDIGO);
  add(
    turned(
      [
        [0, 0],
        [0.05, 0, 0.006],
        [0.055, 0.11, 0.005],
        [0, 0.11],
      ],
      16,
      1,
    ).translate(0.1, bench.top, BACK + 0.3),
    MADDER,
  );
  // The lamp on its arm.
  add(
    bar(
      bentLine(
        [
          at(-0.75, bench.top, BACK + 0.2),
          at(-0.75, 1.75, BACK + 0.24),
          at(DEN_LAMP.x, DEN_LAMP.y + 0.06, DEN_LAMP.z),
        ],
        0.05,
      ),
      0.008,
      12,
      6,
    ),
    CREAM,
  );
  bin.add(
    'paper',
    turned(
      [
        [0, -0.05],
        [0.07, -0.04, 0.02],
        [0.05, 0.05, 0.02],
        [0, 0.06],
      ],
      18,
      2,
    ).translate(DEN_LAMP.x, DEN_LAMP.y, DEN_LAMP.z),
    CREAM,
    { place },
  );
}
