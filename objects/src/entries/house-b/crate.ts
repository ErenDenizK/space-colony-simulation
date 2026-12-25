import {
  type BufferGeometry,
  ExtrudeGeometry,
  Path,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
} from 'three';
import {
  button,
  gridSurface,
  loftLoops,
  type PartBin,
  place,
  profileRing,
  rod,
  rope,
  roundedRectangle,
  softBox,
  turned,
  webbing,
} from './geometry';
import { clothRoll } from './roll';
import { PALETTE, shade, wornEdges } from './palette';

/**
 * The crate is the only hard volume. It carried the folded house, and it stays as the airlock.
 * It is one bent shell, open at the front like a trunk: its lid split into a deck and a hood.
 */
export const CRATE = { left: 3.2, right: 5.78, back: -1.98, front: 1.98, bottom: 0.18, top: 3.1 };
const WIDTH = CRATE.right - CRATE.left;
const HEIGHT = CRATE.top - CRATE.bottom;
const MIDDLE = new Vector3(
  (CRATE.left + CRATE.right) / 2,
  (CRATE.bottom + CRATE.top) / 2,
  (CRATE.back + CRATE.front) / 2,
);
const CORNER_RADIUS = 0.34;
const WALL = 0.13;
const FLOOR = 0.36;
const DOOR = { x: MIDDLE.x, width: 1.02, height: 2.1, z: 1.28 };

const HATCH = { y: 1.3, z: -0.1, width: 1.36, height: 1.16, radius: 0.18 };

const SHELL_SHAPE = { width: WIDTH, height: HEIGHT, radius: CORNER_RADIUS, cornerSteps: 9 };

/** Space of the shell's section: x and y as in the world, height along the depth of the crate. */
const alongDepth = (x: number, y: number, z: number): Vector3 =>
  new Vector3(MIDDLE.x + x, MIDDLE.y + y, z);

function addShell(parts: PartBin): void {
  const { front, back } = CRATE;
  // Outside, over a rolled lip, and back inside: the lip shows how thick the wall is.
  parts.add(
    'hard',
    profileRing(
      SHELL_SHAPE,
      [
        [-0.1, back - 0.03],
        [-0.035, back - 0.02],
        [0, back + 0.03],
        [0, HATCH.z - 0.8],
      ],
      alongDepth,
      { orient: false },
    ),
    PALETTE.shell,
  );
  // Around the service hatch, the flat right face is a plate with a hole; the rest bends around.
  const band = roundedRectangle(WIDTH, HEIGHT, CORNER_RADIUS, 9);
  const cuts = [HATCH.z - 0.8, HATCH.z + 0.8] as const;
  parts.add(
    'hard',
    loftLoops(
      cuts.map((z) => band.map((p) => alongDepth(p.x, p.y, z))),
      { closed: false, orient: false },
    ),
    PALETTE.shell,
  );
  const plate = new Shape(roundedRectangle(1.6, HEIGHT - CORNER_RADIUS * 2, 0.0006, 1));
  plate.holes.push(
    new Path(
      roundedRectangle(HATCH.width, HATCH.height, HATCH.radius, 7)
        .map((p) => p.add(new Vector2(0, HATCH.y - MIDDLE.y)))
        .reverse(),
    ),
  );
  parts.add(
    'hard',
    place(new ShapeGeometry(plate), [CRATE.right, MIDDLE.y, HATCH.z], [0, Math.PI / 2, 0]),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    profileRing(
      SHELL_SHAPE,
      [
        [0, HATCH.z + 0.8],
        [0, front - 0.13],
      ],
      alongDepth,
      { orient: false },
    ),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    profileRing(
      SHELL_SHAPE,
      [
        [0, front - 0.13],
        [0.028, front - 0.115],
        [0.028, front - 0.02],
        [0.008, front],
        [-WALL + 0.02, front],
        [-WALL, front - 0.02],
        [-WALL, front - 0.1],
        [0, front - 0.1],
      ],
      alongDepth,
      { closeProfile: true },
    ),
    wornEdges(PALETTE.shellDark),
  );
  parts.add(
    'hard',
    profileRing(
      SHELL_SHAPE,
      [
        [-WALL, front - 0.099],
        [-WALL, DOOR.z - 0.1],
      ],
      alongDepth,
      { orient: false },
    ),
    PALETTE.shellInside,
  );
  // The back is pressed in, so that the rim protects it.
  const behind = (x: number, y: number, z: number): Vector3 =>
    new Vector3(MIDDLE.x - x, MIDDLE.y + y, back - 0.03 - z);
  parts.add(
    'hard',
    profileRing(
      SHELL_SHAPE,
      [
        [-0.1, 0],
        [-0.13, -0.045],
        [-0.42, -0.045],
        [-0.46, -0.015],
      ],
      behind,
      { capEnd: true, orient: false },
    ),
    PALETTE.shell,
  );
  // Two hoops take the lashing. Their feet are where the crate stands.
  for (const z of [-1.05, 0.86]) {
    parts.add(
      'hard',
      profileRing(
        SHELL_SHAPE,
        [
          [-0.01, z - 0.075],
          [0.032, z - 0.06],
          [0.032, z + 0.06],
          [-0.01, z + 0.075],
        ],
        alongDepth,
        { closeProfile: true },
      ),
      PALETTE.shellDark,
    );
    for (const x of [CRATE.left + 0.42, CRATE.right - 0.42]) {
      parts.add('hard', softBox([0.42, 0.24, 0.34], [x, 0.1, z], 0.035), PALETTE.fitting);
      parts.add('hard', softBox([0.62, 0.05, 0.5], [x, 0.015, z], 0.018), PALETTE.fitting);
    }
    for (const y of [0.72, 2.6]) {
      const at = new Vector3(CRATE.right + 0.03, y, z);
      parts.add('fittings', button(at, new Vector3(1, 0, 0), 0.036, 0.03, 10), PALETTE.steel);
      const ring = Array.from({ length: 14 }, (_, i) => {
        const angle = (i / 14) * Math.PI * 2;
        return new Vector3(
          at.x + 0.024,
          at.y - 0.06 + Math.cos(angle) * 0.062,
          at.z + Math.sin(angle) * 0.05,
        );
      });
      parts.add('fittings', rope(ring, 0.011, 6, true), PALETTE.steel);
    }
  }
}

/** Heat leaves through a pleated radiator, folded like everything else that traveled here. */
function addRadiator(parts: PartBin): void {
  const folds = 11;
  const width = WIDTH - 1.02;
  const height = HEIGHT - 1.02;
  const z = CRATE.back - 0.02;
  for (let fold = 0; fold < folds; fold += 1) {
    const x0 = MIDDLE.x - width / 2 + (fold / folds) * width;
    const step = width / folds;
    const column = (x: number, depth: number): Vector3[] =>
      [-1, 1].map((end) => new Vector3(x, MIDDLE.y + (end * height) / 2, z - depth));
    for (const [from, to, tone] of [
      [column(x0, 0), column(x0 + step * 0.5, 0.11), 1],
      [column(x0 + step * 0.5, 0.11), column(x0 + step, 0), 0.6],
    ] as const)
      parts.add('hard', gridSurface([from, to]), shade(PALETTE.shellInside, tone));
  }
  for (const y of [-1, 1])
    parts.add(
      'hard',
      softBox(
        [width + 0.12, 0.09, 0.12],
        [MIDDLE.x, MIDDLE.y + y * (height / 2 + 0.03), z - 0.04],
        0.02,
      ),
      PALETTE.shellDark,
    );
  parts.add(
    'fittings',
    rope(
      [
        new Vector3(MIDDLE.x + 0.3, MIDDLE.y - height / 2, z - 0.06),
        new Vector3(MIDDLE.x + 0.3, 0.62, z - 0.07),
        new Vector3(MIDDLE.x - 0.6, 0.6, z - 0.07),
        new Vector3(MIDDLE.x - 0.95, 0.62, z + 0.02),
      ],
      0.02,
      8,
    ),
    PALETTE.steel,
  );
}

/** Spare canvas rides on the roof, tied to the lashing points like a bedroll on a trunk. */
function addRoofRolls(parts: PartBin): void {
  const roof = CRATE.top;
  for (const [z, radius, length] of [
    [-0.5, 0.235, 2.0],
    [-0.9, 0.165, 1.85],
  ] as const) {
    const center = new Vector3(MIDDLE.x + 0.06, roof + radius - 0.015, z);
    parts.add('canvas', clothRoll(center, length, radius, [-0.55, 0.55]), PALETTE.ballast);
    for (const x of [-0.55, 0.55]) {
      const path: Vector3[] = [];
      const normals: Vector3[] = [];
      const add = (dz: number, y: number, nz: number, ny: number): void => {
        path.push(new Vector3(center.x + x, y, z + dz));
        normals.push(new Vector3(0, ny, nz).normalize());
      };
      const r = radius * 0.955;
      add(-r * 1.25, roof + 0.004, -1, 0.6);
      for (let i = 0; i <= 12; i += 1) {
        const angle = Math.PI * (1.06 - 1.12 * (i / 12));
        add(Math.cos(angle) * r, center.y + Math.sin(angle) * r, Math.cos(angle), Math.sin(angle));
      }
      add(r * 1.25, roof + 0.004, 1, 0.6);
      parts.add('canvas', webbing(path, normals, 0.06, 0.01), PALETTE.webbing);
    }
  }
}

/** Light for the service bay sits at its opening and shines in on the bottles. */
export const BAY_LAMP = new Vector3(CRATE.right + 0.12, HATCH.y + HATCH.height / 2 - 0.02, HATCH.z);

/** The service hatch: air bottles behind the shell, open where people work on them. */
function addServiceBay(parts: PartBin): void {
  const face = CRATE.right;
  const center = new Vector3(face, HATCH.y, HATCH.z);
  const size = { ...HATCH, cornerSteps: 7 };
  const toSpace = (x: number, y: number, z: number): Vector3 =>
    new Vector3(center.x + z, center.y + y, center.z - x);
  parts.add(
    'bay',
    profileRing(
      size,
      [
        [0.085, 0],
        [0.075, 0.024],
        [0.02, 0.024],
        [0, 0.004],
      ],
      toSpace,
      { orient: false },
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'bay',
    profileRing(
      size,
      [
        [0, 0.004],
        [-0.02, -0.3],
        [-0.05, -0.33],
      ],
      toSpace,
      { capEnd: true, orient: false },
    ),
    shade(PALETTE.shellInside, 0.8),
  );
  for (const z of [-0.42, 0, 0.42]) {
    parts.add(
      'bay',
      turned(
        [
          [0.1, 0],
          [0.145, 0.03],
          [0.155, 0.08],
          [0.155, 0.62],
          [0.14, 0.7],
          [0.09, 0.76],
          [0.042, 0.79],
          [0.042, 0.85],
        ],
        [face - 0.15, 0.74, center.z + z],
        18,
      ),
      PALETTE.linen,
    );
    parts.add(
      'bay',
      softBox([0.08, 0.055, 0.08], [face - 0.14, 1.59, center.z + z], 0.012),
      PALETTE.steel,
    );
    parts.add(
      'bay',
      button(new Vector3(face - 0.1, 1.59, center.z + z), new Vector3(1, 0, 0), 0.032, 0.03, 8),
      PALETTE.accent,
    );
  }
  // A strip under the top edge, so that a bottle can be changed at night.
  parts.add(
    'glow',
    softBox(
      [0.03, 0.025, HATCH.width * 0.5],
      [face - 0.07, HATCH.y + HATCH.height / 2 - 0.035, HATCH.z],
      0.006,
    ),
    PALETTE.linen,
  );
  // Its cover folds down and becomes a shelf for tools.
  const shelf = HATCH.y - HATCH.height / 2 - 0.04;
  parts.add(
    'bay',
    softBox([0.5, 0.05, HATCH.width - 0.06], [face + 0.29, shelf, HATCH.z], 0.02),
    PALETTE.shell,
  );
  for (const side of [-1, 1]) {
    const z = HATCH.z + side * (HATCH.width / 2 - 0.12);
    const from = new Vector3(face + 0.03, shelf + 0.62, HATCH.z + side * (HATCH.width / 2 + 0.045));
    const to = new Vector3(face + 0.5, shelf + 0.03, z);
    const outward = new Vector3(0, 0, side);
    parts.add('bay', webbing([from, to], [outward, outward], 0.035, 0.008), PALETTE.webbing);
    parts.add(
      'bay',
      rod(
        new Vector3(face + 0.035, shelf, z - 0.1),
        new Vector3(face + 0.035, shelf, z + 0.1),
        0.022,
        8,
      ),
      PALETTE.steel,
    );
  }
  for (const y of [0.92, 1.3]) {
    const path: Vector3[] = [];
    const normals: Vector3[] = [];
    for (let i = 0; i <= 48; i += 1) {
      const u = i / 48;
      const z = center.z - 0.62 + u * 1.24;
      const nearest = [-0.42, 0, 0.42].reduce(
        (best, offset) => Math.min(best, Math.abs(z - center.z - offset)),
        1,
      );
      const out = nearest < 0.155 ? Math.sqrt(0.155 ** 2 - nearest ** 2) : 0;
      path.push(new Vector3(face - 0.147 + Math.max(out, 0.045), y, z));
      normals.push(new Vector3(1, 0, 0));
    }
    parts.add('bay', webbing(path, normals, 0.05, 0.008), PALETTE.webbing);
  }
  parts.add(
    'bay',
    rope(
      [
        [-0.42, 1.66],
        [0, 1.67],
        [0.42, 1.67],
        [0.52, 1.66],
        [0.57, 1.6],
        [0.58, 1.4],
        [0.58, 0.76],
      ].map(([z, y]) => new Vector3(face - 0.14, y!, center.z + z!)),
      0.015,
      8,
    ),
    PALETTE.steel,
  );
}

const frontSpace =
  (x: number, y: number, z: number) =>
  (a: number, b: number, c: number): Vector3 =>
    new Vector3(x + a, y + b, z + c);

/** The pressure wall behind the open front, and the door in it. */
function addDoor(parts: PartBin): void {
  const doorMiddle = FLOOR + 0.1 + DOOR.height / 2;
  const inside = {
    width: WIDTH - WALL * 2 + 0.02,
    height: HEIGHT - WALL * 2 + 0.02,
    radius: CORNER_RADIUS - WALL,
  };
  const wall = new Shape(
    roundedRectangle(inside.width, inside.height, inside.radius, 9).map((p) =>
      p.add(new Vector2(MIDDLE.x, MIDDLE.y)),
    ),
  );
  wall.holes.push(
    new Path(
      roundedRectangle(DOOR.width + 0.1, DOOR.height + 0.1, 0.3, 8)
        .map((p) => p.add(new Vector2(DOOR.x, doorMiddle)))
        .reverse(),
    ),
  );
  parts.add(
    'hard',
    place(new ExtrudeGeometry(wall, { depth: 0.16, bevelEnabled: false }), [0, 0, DOOR.z - 0.16]),
    PALETTE.shellInside,
  );
  const depth = CRATE.front - DOOR.z;
  parts.add(
    'hard',
    softBox([inside.width - 0.1, 0.05, depth], [MIDDLE.x, FLOOR - 0.025, DOOR.z + depth / 2], 0.01),
    PALETTE.fitting,
  );

  const at = frontSpace(DOOR.x, doorMiddle, DOOR.z);
  const shape = { width: DOOR.width, height: DOOR.height, radius: 0.27, cornerSteps: 8 };
  // Frame ring with a dark seal, then the leaf, which pressure pushes against it from inside.
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [0.13, 0],
        [0.13, 0.05],
        [0.115, 0.065],
        [0.03, 0.065],
        [0.01, 0.045],
        [0.01, -0.12],
        [0.13, -0.12],
      ],
      at,
      { closeProfile: true },
    ),
    wornEdges(PALETTE.shellDark),
  );
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [0.012, -0.03],
        [0.012, 0.01],
        [-0.02, 0.01],
        [-0.02, -0.03],
      ],
      at,
      { closeProfile: true },
    ),
    PALETTE.rubber,
  );
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [-0.012, -0.1],
        [-0.012, 0],
        [-0.03, 0.02],
        [-0.15, 0.02],
        [-0.19, -0.012],
      ],
      at,
    ),
    PALETTE.accent,
  );
  // The field of the leaf has a real hole, and a lit lock behind it.
  const field = new Shape(roundedRectangle(DOOR.width - 0.38, DOOR.height - 0.38, 0.08, 8));
  const eyeY = FLOOR + 1.7;
  field.holes.push(
    new Path(
      roundedRectangle(0.3, 0.3, 0.15, 7)
        .map((p) => p.add(new Vector2(0, eyeY - doorMiddle)))
        .reverse(),
    ),
  );
  parts.add(
    'hard',
    place(new ShapeGeometry(field, 7), [DOOR.x, doorMiddle, DOOR.z - 0.012]),
    PALETTE.accent,
  );
  for (const dy of [-0.62, 0.62]) {
    parts.add(
      'hard',
      softBox([0.34, 0.1, 0.05], [DOOR.x - 0.5, doorMiddle + dy, DOOR.z + 0.075], 0.015),
      PALETTE.fitting,
    );
    parts.add(
      'fittings',
      rod(
        new Vector3(DOOR.x - 0.62, doorMiddle + dy - 0.1, DOOR.z + 0.09),
        new Vector3(DOOR.x - 0.62, doorMiddle + dy + 0.1, DOOR.z + 0.09),
        0.03,
        10,
      ),
      PALETTE.steel,
    );
  }
  const lever = new Vector3(DOOR.x + 0.34, FLOOR + 1.12, DOOR.z + 0.02);
  parts.add('fittings', button(lever, new Vector3(0, 0, 1), 0.06, 0.05, 16), PALETTE.fitting);
  parts.add(
    'fittings',
    rope(
      [
        [0, 0, 0.06],
        [-0.03, 0.02, 0.085],
        [-0.26, 0.03, 0.085],
      ].map(([x, y, z]) => lever.clone().add(new Vector3(x!, y!, z!))),
      0.016,
      8,
    ),
    PALETTE.steel,
  );

  const eye = frontSpace(DOOR.x, FLOOR + 1.7, DOOR.z);
  const round = { width: 0.3, height: 0.3, radius: 0.15, cornerSteps: 7 };
  parts.add(
    'hard',
    profileRing(
      round,
      [
        [0.055, -0.03],
        [0.055, 0.035],
        [0.04, 0.05],
        [0, 0.05],
        [-0.012, 0.035],
        [-0.012, -0.02],
        [0.055, -0.03],
      ],
      eye,
    ),
    PALETTE.fitting,
  );
  parts.add(
    'glass',
    loftLoops([roundedRectangle(0.3, 0.3, 0.15, 7).map((p) => eye(p.x, p.y, 0.01))], {
      capEnd: true,
      orient: false,
    }),
    PALETTE.linen,
  );
  addLock(parts);
}

export const LOCK_LAMP = new Vector3(DOOR.x - 0.5, 2.6, 0.9);

/** The chamber between two doors, seen only through the round light: a bench, a suit, a far door. */
function addLock(parts: PartBin): void {
  const back = -0.55;
  const front = DOOR.z - 0.17;
  const depth = front - back;
  const z = (front + back) / 2;
  parts.add(
    'lock',
    softBox([WIDTH - 0.84, 2.6, 0.04], [MIDDLE.x, 1.65, back], 0.01),
    PALETTE.woodDark,
  );
  for (const side of [-1, 1])
    parts.add(
      'lock',
      softBox([0.04, 2.6, depth], [MIDDLE.x + side * (WIDTH / 2 - 0.42), 1.65, z], 0.01),
      PALETTE.shellInside,
    );
  parts.add(
    'lock',
    softBox([WIDTH - 0.84, 0.04, depth], [MIDDLE.x, 2.9, z], 0.01),
    PALETTE.woodDark,
  );
  parts.add(
    'lock',
    softBox([0.95, 0.4, 0.4], [DOOR.x - 0.55, 1.3, back + 0.2], 0.08),
    PALETTE.wood,
  );
  parts.add(
    'lock',
    turned(
      [
        [0.1, 0],
        [0.17, 0.07],
        [0.19, 0.17],
        [0.16, 0.28],
        [0.08, 0.34],
      ],
      [DOOR.x + 0.02, 1.98, back + 1.05],
      16,
    ),
    PALETTE.linen,
  );
  parts.add(
    'lock',
    turned(
      [
        [0.12, 0],
        [0.24, 0.08],
        [0.23, 0.5],
        [0.15, 0.6],
      ],
      [DOOR.x + 0.02, 1.4, back + 1.05],
      14,
    ),
    PALETTE.linen,
  );
}

/** Half of the lid. It keeps the round corners of the opening it closed. */
function lidHalf(length: number, thickness: number, inset: number): BufferGeometry {
  const half = WIDTH / 2 - 0.04 - inset;
  const r = CORNER_RADIUS - inset;
  const shape = new Shape();
  shape.moveTo(-half, length - inset);
  shape.lineTo(half, length - inset);
  shape.lineTo(half, r + inset);
  shape.quadraticCurveTo(half, inset, half - r, inset);
  shape.lineTo(-half + r, inset);
  shape.quadraticCurveTo(-half, inset, -half, r + inset);
  shape.closePath();
  return new ExtrudeGeometry(shape, {
    depth: thickness - 0.03,
    bevelSize: 0.015,
    bevelThickness: 0.015,
    bevelSegments: 2,
    curveSegments: 8,
  });
}

/** Things that live by a door on a dusty world: boots, a brush, and a safety line on its hook. */
function addThreshold(parts: PartBin): void {
  const left = MIDDLE.x - WIDTH / 2 + WALL;
  for (const [x, turn] of [
    [left + 0.24, 0.15],
    [left + 0.4, -0.1],
  ] as const) {
    const z = 1.62;
    parts.add(
      'hard',
      softBox([0.115, 0.075, 0.3], [x, FLOOR + 0.06, z + 0.05], 0.036, [0, turn, 0], 2),
      PALETTE.rubber,
    );
    parts.add(
      'hard',
      softBox([0.125, 0.035, 0.32], [x, FLOOR + 0.018, z + 0.05], 0.014, [0, turn, 0]),
      PALETTE.steel,
    );
    parts.add(
      'hard',
      turned(
        [
          [0.052, 0],
          [0.056, 0.06],
          [0.062, 0.2],
          [0.07, 0.21],
          [0.07, 0.27],
          [0.056, 0.27],
          [0.05, 0.12],
        ],
        [x, FLOOR + 0.06, z - 0.05],
        14,
      ),
      PALETTE.webbing,
    );
  }
  // The brush leans in the corner on the other side.
  const right = MIDDLE.x + WIDTH / 2 - WALL;
  const foot = new Vector3(right - 0.2, FLOOR + 0.16, 1.62);
  const head = new Vector3(right - 0.035, FLOOR + 1.35, 1.44);
  parts.add('hard', rod(foot, head, 0.013, 8), PALETTE.wood);
  parts.add(
    'hard',
    softBox([0.28, 0.045, 0.06], [foot.x, foot.y, foot.z], 0.012, [0.1, 0, 0.12]),
    PALETTE.wood,
  );
  parts.add(
    'hard',
    softBox([0.27, 0.13, 0.05], [foot.x + 0.01, foot.y - 0.08, foot.z], 0.012, [0.1, 0, 0.12]),
    PALETTE.canvasSoil,
  );
  // The line hangs in loops from a peg.
  const peg = new Vector3(left + 0.29, 1.95, DOOR.z);
  parts.add('fittings', button(peg, new Vector3(0, 0, 1), 0.028, 0.11, 10), PALETTE.steel);
  for (let turn = 0; turn < 4; turn += 1) {
    const loop = Array.from({ length: 26 }, (_, i) => {
      const angle = (i / 26) * Math.PI * 2;
      const width = 0.1 + turn * 0.008;
      const drop = 0.24 + turn * 0.012;
      return new Vector3(
        peg.x + Math.sin(angle) * width * (0.72 + 0.28 * Math.cos(angle / 2) ** 2),
        peg.y + 0.02 - drop + Math.cos(angle) * drop,
        peg.z + 0.03 + turn * 0.017,
      );
    });
    parts.add('canvas', rope(loop, 0.009, 5, true), turn === 3 ? PALETTE.accent : PALETTE.rope);
  }
}

export const DOOR_LAMP = new Vector3(DOOR.x, 2.86, 2.36);

function addLid(parts: PartBin): void {
  const length = HEIGHT / 2 - 0.02;
  const z0 = CRATE.front + 0.045;
  // Deck: the lower half, folded down on two feet.
  parts.add(
    'hard',
    place(lidHalf(length, 0.09, 0), [MIDDLE.x, 0.345, z0], [Math.PI / 2, 0, 0]),
    PALETTE.shell,
  );
  for (let i = 0; i < 6; i += 1)
    parts.add(
      'hard',
      softBox(
        [WIDTH - (i === 0 ? 0.75 : 0.34), 0.018, 0.115],
        [MIDDLE.x, 0.352, z0 + 0.2 + i * 0.205],
        0.007,
      ),
      PALETTE.fitting,
    );
  for (const side of [-1, 1]) {
    const x = MIDDLE.x + side * (WIDTH / 2 - 0.2);
    parts.add(
      'hard',
      softBox([0.08, 0.28, 0.08], [x, 0.13, z0 + length - 0.16], 0.015),
      PALETTE.fitting,
    );
    parts.add(
      'hard',
      softBox([0.26, 0.04, 0.26], [x, 0.012, z0 + length - 0.16], 0.014),
      PALETTE.fitting,
    );
  }
  // Hood: the upper half, held open by two struts. It leans down a little and sheds dust.
  const tilt = 0.1;
  const hinge = new Vector3(MIDDLE.x, CRATE.top - 0.015, z0);
  const along = new Vector3(0, Math.sin(tilt), Math.cos(tilt));
  const below = new Vector3(0, -Math.cos(tilt), Math.sin(tilt));
  parts.add(
    'hard',
    place(lidHalf(length, 0.09, 0), hinge.toArray(), [Math.PI / 2 - tilt, 0, 0]),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    place(lidHalf(length, 0.045, 0.09), hinge.clone().addScaledVector(below, 0.055).toArray(), [
      Math.PI / 2 - tilt,
      0,
      0,
    ]),
    PALETTE.shellInside,
  );
  for (const side of [-1, 1]) {
    const x = MIDDLE.x + side * (WIDTH / 2 - 0.12);
    const foot = new Vector3(x, 2.25, CRATE.front + 0.02);
    const head = hinge.clone().addScaledVector(along, 0.95).addScaledVector(below, 0.1).setX(x);
    parts.add('fittings', rod(foot, foot.clone().lerp(head, 0.55), 0.026, 10), PALETTE.fitting);
    parts.add('fittings', rod(foot.clone().lerp(head, 0.5), head, 0.015, 8), PALETTE.steel);
    parts.add(
      'fittings',
      button(foot.clone().add(new Vector3(0, 0, -0.03)), new Vector3(0, 0, 1), 0.045, 0.05, 10),
      PALETTE.steel,
    );
  }
  for (const side of [-1, 1])
    for (const y of [CRATE.top - 0.02, 0.3])
      parts.add(
        'fittings',
        rod(
          new Vector3(MIDDLE.x + side * 0.62 - 0.16, y, z0 - 0.02),
          new Vector3(MIDDLE.x + side * 0.62 + 0.16, y, z0 - 0.02),
          0.03,
          10,
        ),
        PALETTE.steel,
      );
  // Step.
  parts.add(
    'hard',
    softBox([1.25, 0.06, 0.38], [DOOR.x, 0.17, z0 + length + 0.22], 0.02, [0, 0, 0], 2),
    PALETTE.shell,
  );
  for (const dx of [-0.5, 0.5])
    parts.add(
      'hard',
      softBox([0.07, 0.2, 0.32], [DOOR.x + dx, 0.05, z0 + length + 0.22], 0.015),
      PALETTE.fitting,
    );

  const lamp = hinge
    .clone()
    .addScaledVector(along, 0.34)
    .addScaledVector(below, 0.135)
    .setX(DOOR.x);
  parts.add(
    'hard',
    softBox([0.56, 0.05, 0.15], lamp.toArray(), 0.02, [tilt, 0, 0]),
    PALETTE.fitting,
  );
  parts.add(
    'glow',
    softBox([0.46, 0.02, 0.09], lamp.clone().addScaledVector(below, 0.022).toArray(), 0.008, [
      tilt,
      0,
      0,
    ]),
    PALETTE.linen,
  );
}

export function addCrate(parts: PartBin): void {
  addShell(parts);
  addServiceBay(parts);
  addDoor(parts);
  addLid(parts);
  addThreshold(parts);
  addRadiator(parts);
  addRoofRolls(parts);
}
