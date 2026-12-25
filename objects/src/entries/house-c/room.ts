import { BufferGeometry, DoubleSide, Group, Mesh, Vector3 } from 'three';
import type { BuildContext } from '../../contract';
import { WINDOW } from './window-size';
import { MeshWriter, type Point3 } from './mesh-writer';
import { block, join, paint, plate, rod, turned } from './shapes';

/** The living room of the pressure vessel, in the space of the house. */
export const ROOM = {
  left: -3.72,
  right: 0,
  floor: 0.28,
  ceiling: 2.52,
  back: -1.35,
  front: 1.95,
} as const;

/** Where the light that leaves the window comes from: behind the pendant, near the ceiling. */
export const WINDOW_LAMP = new Vector3(-2.05, 2.15, -0.2);
/** A paper lantern on the table. Its light goes up through the pane and grazes the printed hood. */
export const LANTERN = new Vector3(-2.16, ROOM.floor + 0.84, 1.38);
export const PENDANT = new Vector3(-2.15, 1.98, 0.8);

const PALETTE = {
  wall: 0xdccdb4,
  ceiling: 0xe6dac4,
  floor: 0x8a6848,
  wood: 0xa9794e,
  paleWood: 0xc79c6c,
  cream: 0xe8ddc8,
  rust: 0xa34f30,
  ochre: 0xc58b3c,
  slate: 0x56615f,
  leaf: 0x55734a,
  paleLeaf: 0x7f9a5e,
  soil: 0x3d2c22,
  clay: 0xb4663f,
  ink: 0x3a3a3c,
} as const;

/** Floor, walls, and ceiling as one smooth lining, seen from inside. */
function lining(): BufferGeometry {
  const { left, right, floor, ceiling, back, front } = ROOM;
  const radius = 0.55;
  const outline: [number, number][] = [];
  const corner = (cx: number, cy: number, r: number, from: number): void => {
    for (let i = 0; i <= 6; i += 1) {
      const angle = from + ((i / 6) * Math.PI) / 2;
      outline.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]);
    }
  };
  corner(right - 0.12, floor + 0.12, 0.12, -Math.PI / 2);
  corner(right - radius, ceiling - radius, radius, 0);
  corner(left + radius, ceiling - radius, radius, Math.PI / 2);
  corner(left + 0.12, floor + 0.12, 0.12, Math.PI);
  outline.push(outline[0] ?? [0, 0]);
  const writer = new MeshWriter();
  const ring = (z: number): Point3[] => outline.map(([x, y]) => [x, y, z]);
  writer.strip([ring(back), ring(front)], 1, true);
  return writer.build();
}

/** Top of the deep sill inside the window collar. */
const SILL_METERS = WINDOW.y - WINDOW.height / 2 + 0.002;

/** One long leaf that bends under its own weight, with a folded middle. */
function leaf(
  root: Point3,
  turn: number,
  length: number,
  width: number,
  droop: number,
  color: number,
): BufferGeometry {
  const writer = new MeshWriter();
  const steps = 7;
  const rows: Point3[][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const out = length * (0.15 + 0.85 * t) * Math.sin(0.5 + t * droop * 0.7);
    const up = length * t * Math.cos(t * droop) * 0.9;
    const half = width * Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)) ** 0.8 * (1 - t * 0.25);
    const at = (side: number, fold: number): Point3 => [
      root[0] + Math.cos(turn) * out - Math.sin(turn) * side,
      root[1] + up + fold,
      root[2] + Math.sin(turn) * out + Math.cos(turn) * side,
    ];
    rows.push([at(-half, half * 0.28), at(0, 0), at(half, half * 0.28)]);
  }
  writer.strip(rows);
  return paint(writer.build(), color);
}

function pottedPlant(base: Point3, size: number, random: () => number): BufferGeometry[] {
  const [x, y, z] = base;
  const parts = [
    paint(
      turned(
        [
          [0, 0],
          [0.1 * size, 0],
          [0.115 * size, 0.02 * size],
          [0.15 * size, 0.2 * size],
          [0.165 * size, 0.205 * size],
          [0.165 * size, 0.24 * size],
          [0.14 * size, 0.24 * size],
          [0.135 * size, 0.21 * size],
        ],
        base,
      ),
      PALETTE.clay,
    ),
    paint(
      turned(
        [
          [0.14 * size, 0.205 * size],
          [0, 0.215 * size],
        ],
        base,
      ),
      PALETTE.soil,
    ),
  ];
  const leaves = 11;
  for (let i = 0; i < leaves; i += 1) {
    const inner = i / leaves;
    parts.push(
      leaf(
        [x, y + 0.2 * size, z],
        i * 2.4 + random() * 0.4,
        size * (0.95 - inner * 0.25) * (0.85 + random() * 0.3),
        size * 0.075,
        1.5 - inner * 1.1,
        i % 3 === 0 ? PALETTE.paleLeaf : PALETTE.leaf,
      ),
    );
  }
  return parts;
}

/** A small tree in a pot: a bent stem, a few twigs, and flat oval leaves that throw clear shadows. */
function youngTree(base: Point3, height: number, random: () => number): BufferGeometry[] {
  const [x, y, z] = base;
  const parts = [
    paint(
      turned(
        [
          [0, 0],
          [0.075, 0],
          [0.1, 0.15],
          [0.108, 0.155],
          [0.108, 0.175],
          [0.094, 0.175],
          [0.09, 0.15],
          [0, 0.152],
        ],
        base,
        20,
      ),
      PALETTE.cream,
    ),
  ];
  const stem = (t: number): Point3 => [
    x + 0.05 * Math.sin(t * 4) - 0.03 * t,
    y + 0.14 + t * (height - 0.14),
    z + 0.04 * Math.sin(t * 3 + 1) - 0.034,
  ];
  parts.push(paint(rod([0, 0.33, 0.66, 1].map(stem), 0.007, 10, 5), PALETTE.wood));
  const leaves = 15;
  for (let i = 0; i < leaves; i += 1) {
    const t = 0.28 + (i / (leaves - 1)) * 0.74;
    const turn = i * 2.4 + random() * 0.5;
    const reach = 0.05 + (1.1 - t) * 0.13;
    const from = stem(Math.min(t, 1));
    const root: Point3 = [
      from[0] + Math.cos(turn) * reach,
      from[1] + 0.05,
      from[2] + Math.sin(turn) * reach,
    ];
    parts.push(
      paint(rod([from, root], 0.0032, 1, 4), PALETTE.wood),
      leaf(
        root,
        turn,
        0.15 + random() * 0.05,
        0.042,
        1.7,
        i % 4 === 0 ? PALETTE.paleLeaf : PALETTE.leaf,
      ),
    );
  }
  return parts;
}

/** A woven cloth on the end wall: the brightest thing in the room, and the only pattern. */
function wallHanging(): BufferGeometry[] {
  const x = ROOM.left + 0.02;
  const madder = 0x8c4b38;
  const stripes: readonly (readonly [number, number])[] = [
    [0.1, madder],
    [0.05, PALETTE.cream],
    [0.16, PALETTE.paleWood],
    [0.05, PALETTE.slate],
    [0.05, PALETTE.cream],
    [0.05, PALETTE.slate],
    [0.2, madder],
    [0.05, PALETTE.cream],
    [0.1, PALETTE.paleWood],
  ];
  const parts = [
    paint(
      rod(
        [
          [x + 0.02, 2.04, -0.02],
          [x + 0.02, 2.04, 0.92],
        ],
        0.012,
        1,
      ),
      PALETTE.wood,
    ),
  ];
  let y = 2.03;
  for (const [height, color] of stripes) {
    parts.push(
      paint(block([0.014, height, 0.8], [x + 0.018, y - height / 2, 0.45], 0.005, 1), color),
    );
    y -= height;
  }
  return parts;
}

function books(x: number, y: number, z: number, count: number, random: () => number) {
  const covers = [PALETTE.rust, PALETTE.cream, PALETTE.slate, PALETTE.ochre, PALETTE.wood];
  const parts: BufferGeometry[] = [];
  let at = x;
  for (let i = 0; i < count; i += 1) {
    const thick = 0.022 + random() * 0.03;
    const height = 0.19 + random() * 0.09;
    const book = block([thick, height, 0.15], [0, height / 2, 0], 0.005, 1);
    if (i === count - 1) book.rotateZ(0.2).translate(0.03, 0, 0);
    parts.push(
      paint(
        book.translate(at + thick / 2, y, z),
        covers[Math.floor(random() * covers.length)] ?? PALETTE.cream,
      ),
    );
    at += thick + 0.003;
  }
  return parts;
}

function mug(x: number, y: number, z: number, color: number): BufferGeometry[] {
  return [
    paint(
      turned(
        [
          [0, 0.004],
          [0.034, 0],
          [0.042, 0.012],
          [0.043, 0.09],
          [0.038, 0.09],
          [0.036, 0.02],
          [0, 0.016],
        ],
        [x, y, z],
        18,
      ),
      color,
    ),
    paint(
      rod(
        [
          [x + 0.04, y + 0.075, z],
          [x + 0.078, y + 0.062, z],
          [x + 0.072, y + 0.03, z],
          [x + 0.04, y + 0.022, z],
        ],
        0.0065,
        10,
        6,
      ),
      color,
    ),
  ];
}

function stool(x: number, z: number): BufferGeometry[] {
  const { floor } = ROOM;
  const parts = [paint(block([0.4, 0.035, 0.38], [x, floor + 0.46, z], 0.016), PALETTE.paleWood)];
  for (const [dx, dz] of [
    [-0.16, -0.15],
    [0.16, -0.15],
    [-0.16, 0.15],
    [0.16, 0.15],
  ] as const)
    parts.push(
      paint(
        rod(
          [
            [x + dx * 1.15, floor, z + dz * 1.15],
            [x + dx, floor + 0.45, z + dz],
          ],
          0.016,
          1,
        ),
        PALETTE.wood,
      ),
    );
  // A bent back rest that shows above the table.
  parts.push(
    paint(
      rod(
        [
          [x - 0.18, floor + 0.45, z - 0.16],
          [x - 0.19, floor + 0.8, z - 0.2],
          [x, floor + 0.88, z - 0.24],
          [x + 0.19, floor + 0.8, z - 0.2],
          [x + 0.18, floor + 0.45, z - 0.16],
        ],
        0.015,
        22,
      ),
      PALETTE.wood,
    ),
    paint(block([0.34, 0.1, 0.02], [x, floor + 0.76, z - 0.215], 0.01), PALETTE.paleWood),
  );
  return parts;
}

export function buildRoom({ surfaces, random }: BuildContext, brightness: number): Group {
  const { left, right, floor, ceiling, back, front } = ROOM;
  const group = new Group();
  const middle = (left + right) / 2;
  const light = {
    position: PENDANT.clone().add(new Vector3(0, -0.06, 0)),
    color: surfaces.world.worldDust.value.clone().setRGB(1, 0.72, 0.43),
    intensity: brightness,
  };

  const shellParts: BufferGeometry[] = [
    paint(lining(), PALETTE.wall),
    // The back wall is a plate with a round-headed opening into the sleeping rooms.
    paint(
      plate({
        width: right - left,
        height: ceiling - floor,
        radius: 0.4,
        depth: 0.14,
        bevel: 0.03,
        holes: [{ x: 1.15, y: -0.22, width: 0.82, height: 1.86, radius: 0.36 }],
      }).translate(middle, (floor + ceiling) / 2, back + 0.1),
      PALETTE.wall,
    ),
    paint(
      block([right - left - 0.05, 0.03, front - back], [middle, floor, (front + back) / 2]),
      PALETTE.floor,
    ),
  ];

  const tableY = floor + 0.74;
  const things: BufferGeometry[] = [
    // Front wall of the room, seen only from inside. It keeps the lamp light in, except at the pane.
    paint(
      plate({
        width: right - left + 0.2,
        height: ceiling - floor + 0.2,
        radius: 0.1,
        depth: 0.04,
        holes: [
          {
            x: WINDOW.x - middle,
            y: WINDOW.y - (floor + ceiling) / 2,
            width: WINDOW.width + 0.08,
            height: WINDOW.height + 0.08,
            radius: 0.36,
          },
        ],
      }).translate(middle, (floor + ceiling) / 2, front - 0.05),
      PALETTE.wall,
    ),
    // Table: a thick top with round ends and two trestles, under the window.
    paint(
      plate({ width: 1.75, height: 0.72, radius: 0.2, depth: 0.04, bevel: 0.012 })
        .rotateX(-Math.PI / 2)
        .translate(-2.3, tableY, 1.18),
      PALETTE.paleWood,
    ),
    paint(block([0.06, 0.7, 0.5], [-2.95, floor + 0.35, 1.18]), PALETTE.wood),
    paint(block([0.06, 0.7, 0.5], [-1.65, floor + 0.35, 1.18]), PALETTE.wood),
    ...stool(-2.55, 0.52),
    ...stool(-1.75, 0.55),
    ...mug(-1.88, tableY, 1.08, PALETTE.cream),
    ...mug(-2.5, tableY, 1.33, PALETTE.rust),
    ...youngTree([-2.84, tableY, 1.3], 0.82, random),
    ...wallHanging(),
    // An open book, left where someone stopped reading.
    paint(block([0.15, 0.018, 0.21], [-1.76, tableY + 0.012, 1.3], 0.006), PALETTE.cream),
    paint(block([0.15, 0.018, 0.21], [-1.61, tableY + 0.012, 1.3], 0.006), 0xcabfa8),
    paint(
      turned(
        [
          [0, 0.01],
          [0.06, 0],
          [0.13, 0.06],
          [0.15, 0.085],
          [0.143, 0.085],
          [0.12, 0.06],
          [0, 0.02],
        ],
        [-2.46, tableY, 0.98],
      ),
      PALETTE.slate,
    ),
    ...(
      [
        [-2.5, 0.075, 0.97, PALETTE.ochre],
        [-2.41, 0.075, 1.02, PALETTE.rust],
        [-2.45, 0.075, 0.93, PALETTE.ochre],
        [-2.45, 0.13, 0.98, PALETTE.ochre],
      ] as const
    ).map(([x, y, z, color]) =>
      paint(
        turned(
          [
            [0, -0.042],
            [0.03, -0.034],
            [0.045, 0],
            [0.032, 0.034],
            [0.008, 0.036],
            [0, 0.03],
          ],
          [x, tableY + y, z],
          12,
        ),
        color,
      ),
    ),
    // Shelf along the back wall.
    paint(block([1.75, 0.035, 0.24], [-3.0, 1.62, back + 0.24]), PALETTE.wood),
    paint(block([0.03, 0.18, 0.2], [-3.7, 1.53, back + 0.23]), PALETTE.wood),
    paint(block([0.03, 0.18, 0.2], [-2.3, 1.53, back + 0.23]), PALETTE.wood),
    ...books(-3.35, 1.638, back + 0.24, 9, random),
    paint(
      turned(
        [
          [0, 0],
          [0.07, 0],
          [0.1, 0.08],
          [0.06, 0.18],
          [0.035, 0.22],
          [0.045, 0.25],
          [0.035, 0.25],
          [0.02, 0.2],
        ],
        [-2.72, 1.638, back + 0.25],
      ),
      PALETTE.cream,
    ),
    ...pottedPlant([-2.38, 1.638, back + 0.25], 0.42, random),
    // A bench with cushions under the shelf.
    paint(block([1.9, 0.4, 0.62], [-3.0, floor + 0.2, back + 0.45], 0.03), PALETTE.wood),
    paint(block([1.86, 0.12, 0.6], [-3.0, floor + 0.46, back + 0.47], 0.05, 3), PALETTE.slate),
    paint(
      block([0.46, 0.4, 0.14], [0, 0, 0], 0.065, 3)
        .rotateX(-0.25)
        .translate(-3.5, floor + 0.72, back + 0.3),
      PALETTE.ochre,
    ),
    paint(
      block([0.44, 0.38, 0.14], [0, 0, 0], 0.065, 3)
        .rotateX(-0.28)
        .rotateZ(0.12)
        .translate(-3.02, floor + 0.71, back + 0.31),
      PALETTE.rust,
    ),
    // Drawings pinned to the wall by the smallest of the four: a sun, a house, a hill.
    ...(
      [
        [-1.86, 1.62, 0.18, 0.22, 0xf2ead8],
        [-1.6, 1.52, 0.24, 0.17, 0xf2ead8],
        [-1.88, 1.68, 0.06, 0.06, PALETTE.ochre],
        [-1.86, 1.555, 0.13, 0.045, PALETTE.leaf],
        [-1.62, 1.49, 0.08, 0.06, PALETTE.rust],
        [-1.54, 1.505, 0.04, 0.09, PALETTE.slate],
      ] as const
    ).map(([x, y, width, height, color], index) =>
      paint(
        block([width, height, 0.006], [x, y, back + (index < 2 ? 0.113 : 0.117)], 0.002, 1),
        color,
      ),
    ),
    // Pendant lamp: cord and a turned shade; the glowing bulb is a mesh of its own.
    paint(
      rod(
        [
          [PENDANT.x, ceiling, PENDANT.z],
          [PENDANT.x, PENDANT.y + 0.15, PENDANT.z],
        ],
        0.005,
        1,
        6,
      ),
      PALETTE.ink,
    ),
  ];
  // Close to the pane, so that its leaves draw a clear shadow on the ground outside at night.
  things.push(...pottedPlant([-1.5, SILL_METERS, 2.07], 0.62, random));
  things.push(
    paint(
      turned(
        [
          [0.17, 0],
          [0.19, 0.02],
          [0.16, 0.4],
          [0.18, 0.42],
          [0, 0.42],
        ],
        [-1.28, floor, 1.3],
      ),
      PALETTE.wood,
    ),
  );

  const roomSurface = surfaces.createSurface({
    vertexColors: true,
    roughness: 0.85,
    dust: 0,
    variation: 0,
    room: light,
    side: DoubleSide,
  });
  const lined = new Mesh(join(shellParts), roomSurface);
  lined.castShadow = lined.receiveShadow = true;
  const furniture = new Mesh(join(things), roomSurface);
  furniture.castShadow = furniture.receiveShadow = true;

  // The shade lets some light through, so it shines softly instead of being lit from outside.
  const shade = new Mesh(
    join([
      turned(
        [
          [0.2, -0.05],
          [0.17, 0.05],
          [0.09, 0.13],
          [0.03, 0.155],
          [0.0, 0.156],
        ],
        [PENDANT.x, PENDANT.y, PENDANT.z],
        32,
      ),
      turned(
        [
          [0.03, -0.095],
          [0.055, -0.075],
          [0.068, -0.02],
          [0.066, 0.03],
          [0.05, 0.07],
          [0.03, 0.082],
        ],
        [LANTERN.x, LANTERN.y, LANTERN.z],
        18,
      ),
    ]),
    surfaces.createGlow(0xffb469, 1.2),
  );
  shade.material.side = DoubleSide;
  const bulb = new Mesh(
    turned(
      [
        [0, -0.05],
        [0.035, -0.035],
        [0.045, 0],
        [0.03, 0.04],
        [0, 0.05],
      ],
      [PENDANT.x, PENDANT.y, PENDANT.z],
      16,
    ),
    surfaces.createGlow(0xffd9a0, 6),
  );
  // The passage to the sleeping rooms has its own small lamp, so the house goes on behind the wall.
  const passage = { x: middle + 1.15, from: back + 0.05, to: back - 0.75 };
  const beyond = new Mesh(
    join([
      paint(block([1.5, 2.3, 0.05], [passage.x, 1.4, passage.to]), PALETTE.wall),
      paint(block([0.05, 2.3, 0.8], [passage.x - 0.55, 1.4, back - 0.38]), PALETTE.wall),
      paint(block([0.05, 2.3, 0.8], [passage.x + 0.55, 1.4, back - 0.38]), PALETTE.ceiling),
      paint(block([1.5, 0.05, 0.8], [passage.x, floor, back - 0.38]), PALETTE.floor),
      paint(block([1.5, 0.05, 0.8], [passage.x, 2.45, back - 0.38]), PALETTE.ceiling),
      // A work coat on its hook.
      paint(
        rod(
          [
            [passage.x - 0.1, 1.86, passage.to + 0.03],
            [passage.x - 0.1, 1.86, passage.to + 0.1],
          ],
          0.012,
          1,
        ),
        PALETTE.wood,
      ),
      paint(
        turned(
          [
            [0.17, -0.62],
            [0.16, -0.3],
            [0.17, -0.08],
            [0.08, 0],
            [0.03, 0.02],
          ],
          [0, 0, 0],
          14,
        )
          .scale(1, 1, 0.42)
          .translate(passage.x - 0.1, 1.84, passage.to + 0.1),
        PALETTE.slate,
      ),
    ]),
    surfaces.createSurface({
      vertexColors: true,
      roughness: 0.85,
      dust: 0,
      room: {
        position: new Vector3(passage.x + 0.2, 2.1, back - 0.4),
        color: light.color,
        intensity: brightness * 0.75,
      },
    }),
  );
  group.add(lined, furniture, shade, bulb, beyond);
  return group;
}
