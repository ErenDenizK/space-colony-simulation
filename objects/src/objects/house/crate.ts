import {
  type BufferGeometry,
  ExtrudeGeometry,
  Path,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import {
  button,
  gridSurface,
  lerp,
  loftLoops,
  orientOutward,
  type PartBin,
  place,
  profileRing,
  rod,
  rope,
  roundedRectangle,
  softBox,
  turned,
  webbing,
} from '../../kit/shapes';
import { sandHeight } from './ground';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';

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
const DOOR = { x: MIDDLE.x, width: 1.02, height: 1.91, z: 1.28 };
const EYE_METERS = FLOOR + 1.5;

const HATCH = { y: 1.3, z: 0, width: 1.36, height: 1.16, radius: 0.18 };
/** Width of the hatch frame around its opening. */
const HATCH_FRAME = 0.085;
/** The two lashing hoops run along the edges of the hatch frame, so they and the hatch share lines. */
const HOOP_HALF_WIDTH = 0.06;
export const HOOP_METERS = HATCH.width / 2 + HATCH_FRAME + HOOP_HALF_WIDTH;
/** The lashing rings sit at the height of the upper edge of the hatch frame. */
export const LASHING_METERS = HATCH.y + HATCH.height / 2 + HATCH_FRAME;

/** Fields pressed into the end wall. They stiffen the sheet and are as high as the hatch frame. */
const FIELD_GAP = 0.16;
const FIELD = {
  width: CRATE.front - 0.13 - 0.1 - (HOOP_METERS + HOOP_HALF_WIDTH + FIELD_GAP / 2),
  height: HATCH.height + HATCH_FRAME * 2,
  radius: 0.16,
};
const FIELD_Z = HOOP_METERS + HOOP_HALF_WIDTH + FIELD_GAP / 2 + FIELD.width / 2;

/** Steps in each rounded corner. The front lip is seen from an arm's length away. */
const SHELL_STEPS = 12;

const SHELL_SHAPE = {
  width: WIDTH,
  height: HEIGHT,
  radius: CORNER_RADIUS,
  cornerSteps: SHELL_STEPS,
};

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
      ],
      alongDepth,
      { orient: false },
    ),
    PALETTE.shell,
  );
  // The flat end wall is a plate with three holes in one row; the rest of the shell bends around.
  const band = roundedRectangle(WIDTH, HEIGHT, CORNER_RADIUS, SHELL_STEPS);
  const cuts = [back + 0.03, front - 0.13] as const;
  parts.add(
    'hard',
    loftLoops(
      cuts.map((z) => band.map((p) => alongDepth(p.x, p.y, z))),
      { closed: false, orient: false },
    ),
    PALETTE.shell,
  );
  const plateMiddle = (cuts[0] + cuts[1]) / 2;
  const plate = new Shape(
    roundedRectangle(cuts[1] - cuts[0], HEIGHT - CORNER_RADIUS * 2, 0.0006, 1),
  );
  // The plate is turned by a quarter, so its x axis runs against z.
  const addHole = (z: number, hole: { width: number; height: number; radius: number }): void => {
    plate.holes.push(
      new Path(
        roundedRectangle(hole.width, hole.height, hole.radius, 14)
          .map((p) => p.add(new Vector2(plateMiddle - z, HATCH.y - MIDDLE.y)))
          .reverse(),
      ),
    );
  };
  addHole(HATCH.z, HATCH);
  for (const side of [-1, 1]) addHole(side * FIELD_Z, FIELD);
  parts.add(
    'hard',
    place(new ShapeGeometry(plate), [CRATE.right, MIDDLE.y, plateMiddle], [0, Math.PI / 2, 0]),
    PALETTE.shell,
  );
  for (const side of [-1, 1])
    parts.add(
      'hard',
      profileRing(
        { ...FIELD, cornerSteps: 14 },
        [
          [0, 0],
          [-0.014, -0.006],
          [-0.082, -0.066],
          [-0.1, -0.072],
        ],
        (x, y, z) => new Vector3(CRATE.right + z, HATCH.y + y, side * FIELD_Z - x),
        { capEnd: true, orient: false },
      ),
      (position) => {
        const depth = (CRATE.right - position.x) / 0.072;
        // Paint wears thin on the rim, and the corners at the foot of the bevel lie in shade.
        return shade(PALETTE.shell, depth < 0.1 ? 1.35 : depth < 0.95 ? 0.86 : 1.12);
      },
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
    'porch',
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
  // Two hoops take the lashing, and the crate stands on their lower ends.
  for (const z of [-HOOP_METERS, HOOP_METERS]) {
    parts.add(
      'hard',
      profileRing(
        SHELL_SHAPE,
        [
          [-0.01, z - HOOP_HALF_WIDTH],
          [0.024, z - HOOP_HALF_WIDTH + 0.003],
          [0.032, z - HOOP_HALF_WIDTH + 0.012],
          [0.032, z + HOOP_HALF_WIDTH - 0.012],
          [0.024, z + HOOP_HALF_WIDTH - 0.003],
          [-0.01, z + HOOP_HALF_WIDTH],
        ],
        alongDepth,
        { closeProfile: true },
      ),
      PALETTE.shellDark,
    );
    const at = new Vector3(CRATE.right + 0.03, LASHING_METERS + 0.06, z);
    const eye = Array.from({ length: 16 }, (_, i) => {
      const angle = (i / 16) * Math.PI * 2;
      return new Vector3(
        at.x + 0.03,
        LASHING_METERS - 0.025 + Math.cos(angle) * 0.05,
        z + Math.sin(angle) * 0.05,
      );
    });
    parts.add('fittings', rope(eye, 0.012, 8, true), PALETTE.steel);
    parts.add(
      'hard',
      softBox([0.05, 0.07, 0.09], [at.x + 0.012, LASHING_METERS - 0.08, z], 0.016, [0, 0, 0], 2),
      PALETTE.fitting,
    );
  }
  addSkid(parts);
}

/**
 * The crate was dragged into place on a skid and then leveled. The skid carries it clear of the
 * sand, and a screw foot on each hoop takes the slope out of the ground.
 */
function addSkid(parts: PartBin): void {
  const [left, right] = [CRATE.left + 0.16, CRATE.right - 0.2];
  const edge = CRATE.front - 0.2;
  const y = 0.115;
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox([right - left, 0.17, 0.12], [(left + right) / 2, y, side * edge], 0.02),
      PALETTE.fitting,
    );
  for (const x of [left + 0.06, right - 0.06])
    parts.add('hard', softBox([0.12, 0.17, edge * 2], [x, y, 0], 0.02), PALETTE.fitting);
  for (const z of [-HOOP_METERS, HOOP_METERS]) {
    const x = CRATE.right + 0.125;
    const ground = sandHeight(x, z);
    // A bracket grips the hoop. The screw turns in it, and its square head takes a wrench.
    parts.add('hard', softBox([0.24, 0.12, 0.13], [x - 0.045, 0.43, z], 0.022), PALETTE.fitting);
    parts.add(
      'hard',
      softBox([0.05, 0.3, 0.13], [CRATE.right + 0.05, 0.5, z], 0.016),
      PALETTE.fitting,
    );
    for (const dy of [0.555, 0.615])
      parts.add(
        'fittings',
        button(new Vector3(CRATE.right + 0.074, dy, z), new Vector3(1, 0, 0), 0.016, 0.012, 6),
        PALETTE.steel,
      );
    parts.add('fittings', rod(at3(x, ground, z), at3(x, 0.56, z), 0.024, 16), PALETTE.steel);
    parts.add('fittings', rod(at3(x, 0.485, z), at3(x, 0.515, z), 0.042, 6), PALETTE.steel);
    parts.add(
      'hard',
      turned(
        [
          [0.17, -0.05],
          [0.17, 0.012],
          [0.158, 0.024],
          [0.07, 0.034],
          [0.055, 0.045],
          [0.05, 0.09],
          [0.036, 0.1],
        ],
        [x, ground, z],
        28,
      ),
      PALETTE.fitting,
    );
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

/** Light for the service bay sits at its opening and shines in on the bottles. */
export const BAY_LAMP = new Vector3(CRATE.right + 0.12, HATCH.y + HATCH.height / 2 - 0.02, HATCH.z);

/** The service hatch: air bottles behind the shell, open where people work on them. */
function addServiceBay(parts: PartBin): void {
  const face = CRATE.right;
  const center = new Vector3(face, HATCH.y, HATCH.z);
  const size = { ...HATCH, cornerSteps: 14 };
  const toSpace = (x: number, y: number, z: number): Vector3 =>
    new Vector3(center.x + z, center.y + y, center.z - x);
  parts.add(
    'bay',
    profileRing(
      size,
      [
        [HATCH_FRAME, 0],
        [HATCH_FRAME - 0.01, 0.028],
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
  // Two bottles, one for each gas, and the hose that fills them where the third one stood.
  for (const [z, color] of [
    [0.42, PALETTE.linen],
    [0.04, PALETTE.shell],
  ] as const) {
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
        24,
      ),
      color,
    );
    parts.add(
      'bay',
      softBox([0.08, 0.055, 0.08], [face - 0.14, 1.59, center.z + z], 0.012),
      PALETTE.steel,
    );
    parts.add(
      'bay',
      button(new Vector3(face - 0.1, 1.59, center.z + z), new Vector3(1, 0, 0), 0.032, 0.03, 12),
      PALETTE.accent,
    );
  }
  addFillingHose(parts, new Vector3(face - 0.16, 1.3, center.z - 0.4));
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
    for (let i = 0; i <= 20; i += 1) {
      const u = i / 20;
      const z = center.z - 0.125 + u * 0.745;
      const nearest = [0.04, 0.42].reduce(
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
        [0.42, 1.665],
        [0.04, 1.665],
        [-0.3, 1.665],
        [-0.37, 1.65],
        [-0.4, 1.6],
        [-0.4, 1.3],
      ].map(([z, y]) => new Vector3(face - 0.14, y!, center.z + z!)),
      0.015,
      8,
    ),
    PALETTE.steel,
  );
}

/** A hose hangs in loops on a round holder, its brass coupling turned to the front. */
function addFillingHose(parts: PartBin, at: Vector3): void {
  parts.add(
    'bay',
    button(at.clone().add(at3(-0.12, 0, 0)), new Vector3(1, 0, 0), 0.1, 0.16, 24),
    PALETTE.fitting,
  );
  parts.add(
    'bay',
    button(at.clone().add(at3(0.03, 0, 0)), new Vector3(1, 0, 0), 0.128, 0.014, 24),
    PALETTE.steel,
  );
  const coil: Vector3[] = [];
  const turns = 3;
  const steps = 22;
  for (let i = 0; i <= turns * steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const loop = i / (turns * steps);
    // Loops hang lower than they rise, because they carry their own weight.
    const down = Math.max(0, -Math.cos(angle));
    coil.push(
      new Vector3(
        at.x - 0.075 + loop * 0.09,
        at.y + Math.cos(angle) * 0.124 - down * (0.17 + 0.05 * loop),
        at.z + Math.sin(angle) * (0.125 + 0.012 * down),
      ),
    );
  }
  const end = coil[coil.length - 1]!;
  coil.push(
    end.clone().add(at3(0.015, -0.03, 0.08)),
    end.clone().add(at3(0.02, -0.13, 0.13)),
    end.clone().add(at3(0.02, -0.24, 0.135)),
  );
  parts.add('bay', rope(coil, 0.017, 8), PALETTE.wool);
  const tail = coil[coil.length - 1]!;
  parts.add('bay', rod(tail.clone().setY(tail.y - 0.09), tail, 0.025, 14), PALETTE.accent);
}

const frontSpace =
  (x: number, y: number, z: number) =>
  (a: number, b: number, c: number): Vector3 =>
    new Vector3(x + a, y + b, z + c);

/**
 * One long lever turns a shaft, and the shaft swings two dogs behind wedges on the frame. They sit
 * opposite the hinges, so the leaf is held at four points and pressed on its seal all around.
 */
function addLatch(parts: PartBin, doorMiddle: number): void {
  const x = DOOR.x + 0.425;
  const z = DOOR.z + 0.075;
  const reach = 0.62;
  const front = new Vector3(0, 0, 1);
  parts.add(
    'fittings',
    rod(
      new Vector3(x, doorMiddle - reach - 0.075, z),
      new Vector3(x, doorMiddle + reach + 0.075, z),
      0.017,
      20,
    ),
    PALETTE.steel,
  );
  for (const dy of [-reach + 0.16, reach - 0.16])
    parts.add(
      'hard',
      softBox([0.075, 0.09, 0.09], [x, doorMiddle + dy, DOOR.z + 0.055], 0.016, [0, 0, 0], 2),
      PALETTE.fitting,
    );
  for (const dy of [-reach, reach]) {
    const y = doorMiddle + dy;
    parts.add(
      'fittings',
      rod(at3(x, y - 0.045, z), at3(x, y + 0.045, z), 0.032, 24),
      PALETTE.steel,
    );
    parts.add(
      'fittings',
      softBox([0.19, 0.05, 0.026], [x + 0.095, y, z + 0.035], 0.01, [0, 0, 0], 2),
      PALETTE.steel,
    );
    // The wedge on the frame, polished where the dog slides up on it.
    parts.add(
      'hard',
      softBox([0.085, 0.13, 0.04], [x + 0.158, y, DOOR.z + 0.078], 0.012, [0, -0.12, 0], 2),
      PALETTE.fitting,
    );
    for (const side of [-1, 1])
      parts.add(
        'fittings',
        button(at3(x + 0.158, y + side * 0.046, DOOR.z + 0.094), front, 0.011, 0.007, 12),
        PALETTE.steel,
      );
  }
  const y = FLOOR + 1.12;
  parts.add('fittings', rod(at3(x, y - 0.05, z), at3(x, y + 0.05, z), 0.036, 24), PALETTE.fitting);
  parts.add(
    'fittings',
    rope(
      [
        [0, 0, 0],
        [-0.03, 0, 0.035],
        [-0.07, 0, 0.052],
        [-0.14, 0, 0.055],
        [-0.36, 0, 0.055],
      ].map(([dx, dy, dz]) => at3(x + dx!, y + dy!, z + dz!)),
      0.013,
      14,
    ),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    rope(
      [
        [-0.15, 0.6],
        [-0.153, 0.95],
        [-0.165, 1],
        [-0.36, 1],
        [-0.375, 0.9],
        [-0.38, 0.4],
      ].map(([dx]) => at3(x + dx!, y, z + 0.055)),
      (u) => (u < 0.1 || u > 0.95 ? 0.014 : 0.022),
      18,
    ),
    PALETTE.rubber,
  );
}

const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** The pressure wall behind the open front, and the door in it. */
function addDoor(parts: PartBin): void {
  const doorMiddle = FLOOR + 0.1 + DOOR.height / 2;
  const inside = {
    width: WIDTH - WALL * 2 + 0.02,
    height: HEIGHT - WALL * 2 + 0.02,
    radius: CORNER_RADIUS - WALL,
  };
  const wall = new Shape(
    roundedRectangle(inside.width, inside.height, inside.radius, SHELL_STEPS).map((p) =>
      p.add(new Vector2(MIDDLE.x, MIDDLE.y)),
    ),
  );
  wall.holes.push(
    new Path(
      roundedRectangle(DOOR.width + 0.1, DOOR.height + 0.1, 0.3, 16)
        .map((p) => p.add(new Vector2(DOOR.x, doorMiddle)))
        .reverse(),
    ),
  );
  parts.add(
    'porch',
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
  const shape = { width: DOOR.width, height: DOOR.height, radius: 0.27, cornerSteps: 13 };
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
  const field = new Shape(roundedRectangle(DOOR.width - 0.38, DOOR.height - 0.38, 0.08, 16));
  const eyeY = EYE_METERS;
  field.holes.push(
    new Path(
      roundedRectangle(0.3, 0.3, 0.15, 14)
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
      softBox([0.27, 0.1, 0.05], [DOOR.x - 0.535, doorMiddle + dy, DOOR.z + 0.075], 0.015),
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
  addLatch(parts, doorMiddle);
  // Boots push the leaf open and scrape it. A plate fills the foot of the pressed field, up to the
  // line of the hinge.
  const kick = { width: DOOR.width - 0.38 - 0.03, height: 0.2, radius: 0.06, cornerSteps: 8 };
  const kickMiddle = doorMiddle - (DOOR.height - 0.38) / 2 + 0.015 + kick.height / 2;
  parts.add(
    'hard',
    profileRing(
      kick,
      [
        [0, -0.014],
        [0, -0.004],
        [-0.005, 0.001],
      ],
      frontSpace(DOOR.x, kickMiddle, DOOR.z),
      { capEnd: true },
    ),
    wornEdges(PALETTE.fitting),
  );
  for (const dx of [-1, 1])
    parts.add(
      'fittings',
      button(
        at3(DOOR.x + dx * (kick.width / 2 - 0.045), kickMiddle + 0.055, DOOR.z),
        new Vector3(0, 0, 1),
        0.011,
        0.005,
        16,
      ),
      PALETTE.steel,
    );

  const eye = frontSpace(DOOR.x, EYE_METERS, DOOR.z);
  const round = { width: 0.3, height: 0.3, radius: 0.15, cornerSteps: 11 };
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
    loftLoops([roundedRectangle(0.3, 0.3, 0.15, 14).map((p) => eye(p.x, p.y, 0.01))], {
      capEnd: true,
      orient: false,
    }),
    PALETTE.linen,
  );
  addLock(parts);
}

export const LOCK_LAMP = new Vector3(DOOR.x - 0.5, 2.6, 0.9);

/** The chamber between two doors, seen through the round light: a padded wall and a suit. */
function addLock(parts: PartBin): void {
  const back = -0.05;
  const front = DOOR.z - 0.17;
  const z = (front + back) / 2;
  const width = WIDTH - 0.86;
  for (const y of [0.36, 2.94])
    parts.add(
      'lock',
      softBox([width, 0.04, front - back], [MIDDLE.x, y, z], 0.01),
      y < 1 ? PALETTE.woodDark : PALETTE.lining,
    );
  for (const side of [-1, 1])
    parts.add(
      'lock',
      softBox([0.04, 2.6, front - back], [MIDDLE.x + (side * width) / 2, 1.65, z], 0.01),
      PALETTE.lining,
    );
  // The far wall is padded in upright fields.
  const fields = 6;
  const rows = Array.from({ length: 2 }, (_, row) =>
    Array.from({ length: fields * 8 + 1 }, (_, column) => {
      const u = column / (fields * 8);
      const across = Math.abs(Math.sin(u * fields * Math.PI)) ** 0.5;
      return new Vector3(MIDDLE.x + (u - 0.5) * width, 0.36 + row * 2.58, back + 0.06 * across);
    }),
  );
  // Darker than the suit, so that the helmet stands out.
  parts.add('lock', gridSurface(rows), shade(PALETTE.lining, 0.6));
  addSuit(parts, new Vector3(DOOR.x + 0.075, EYE_METERS + 0.045, 0.8));
}

/**
 * A suit hangs ready behind the round light. `at` is the middle of its helmet, placed so that the
 * light shows the visor, the neck ring, and a shoulder: outside, one lives in this.
 */
function addSuit(parts: PartBin, at: Vector3): void {
  const turn = 0.12;
  const toWorld = (x: number, y: number, z: number): Vector3 =>
    new Vector3(
      at.x + x * Math.cos(turn) + z * Math.sin(turn),
      at.y + y,
      at.z - x * Math.sin(turn) + z * Math.cos(turn),
    );
  const radius = 0.14;
  const around = 24;
  const ringOf = (point: (angle: number) => Vector3): Vector3[] =>
    Array.from({ length: around }, (_, i) => point((i / around) * Math.PI * 2));
  const helmet = Array.from({ length: 12 }, (_, i) => {
    const tilt = lerp(-1.0, Math.PI / 2, i / 11);
    const wide = Math.max(0.002, Math.cos(tilt) * radius);
    return ringOf((a) =>
      toWorld(Math.cos(a) * wide, Math.sin(tilt) * radius * 1.06, Math.sin(a) * wide),
    );
  });
  parts.add('lock', orientOutward(gridSurface(helmet, { closed: true })), PALETTE.linen);
  // The visor follows the helmet, a little outside of it, and a raised rim holds its edge.
  const onHelmet = (a: number, share: number, lift: number): Vector3 => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const yaw = Math.sign(c) * Math.abs(c) ** 0.75 * 0.98 * share;
    const pitch = 0.04 + Math.sign(s) * Math.abs(s) ** 0.75 * 0.5 * share;
    const r = radius + lift;
    return toWorld(
      Math.sin(yaw) * Math.cos(pitch) * r,
      Math.sin(pitch) * r * 1.06,
      Math.cos(yaw) * Math.cos(pitch) * r,
    );
  };
  const visor = Array.from({ length: 8 }, (_, ring) =>
    ringOf((a) => onHelmet(a, Math.max(0.01, ring / 7), 0.009)),
  );
  // Its upper part mirrors the lamp of the lock.
  parts.add('lock', orientOutward(gridSurface(visor, { closed: true })), (position) => {
    const up = (position.y - at.y) / radius;
    return blend(PALETTE.ink, PALETTE.linen, 0.7 * Math.exp(-(((up - 0.36) / 0.07) ** 2)));
  });
  parts.add(
    'lock',
    rope(
      ringOf((a) => onHelmet(a, 1, 0.007)),
      0.011,
      6,
      true,
    ),
    PALETTE.accent,
  );
  // Neck ring, shoulders, and the upper arms.
  for (const [r, y, thick, color] of [
    [0.117, -0.135, 0.018, PALETTE.steel],
    [0.125, -0.162, 0.014, PALETTE.wool],
  ] as const)
    parts.add(
      'lock',
      rope(
        ringOf((a) => toWorld(Math.cos(a) * r, y, Math.sin(a) * r)),
        thick,
        7,
        true,
      ),
      color,
    );
  const body = Array.from({ length: 9 }, (_, i) => {
    const u = i / 8;
    const y = lerp(-0.165, -0.85, u ** 1.4);
    const full = Math.sin(Math.min(1, 0.32 + u * 2.6) * 1.57);
    return ringOf((a) => toWorld(Math.cos(a) * 0.255 * full, y, Math.sin(a) * 0.165 * full));
  });
  parts.add('lock', orientOutward(gridSurface(body, { closed: true })), PALETTE.lining);
  for (const side of [-1, 1])
    parts.add(
      'lock',
      rope(
        [
          [0.16, -0.23],
          [0.25, -0.245],
          [0.31, -0.32],
          [0.34, -0.45],
          [0.345, -0.62],
          [0.33, -0.8],
        ].map(([x, y]) => toWorld(side * x!, y!, 0)),
        (u) => 0.085 - 0.02 * u,
        10,
      ),
      PALETTE.lining,
    );
}

/** The round head of a joint. */
function ball(center: Vector3, radius: number): BufferGeometry {
  return new SphereGeometry(radius, 18, 12).translate(center.x, center.y, center.z);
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
    curveSegments: 9,
  });
}

/** Dust must not come in: a brush for the suit hangs by the door, at the height of a hand. */
function addThreshold(parts: PartBin): void {
  const right = MIDDLE.x + WIDTH / 2 - WALL;
  addSuitBrush(parts, new Vector3(right - 0.17, 1.82, DOOR.z));
  // A bar on each side of the door, where a gloved hand looks for hold on the last step.
  const inset = DOOR.x - DOOR.width / 2 - 0.13 - 0.12;
  for (const x of [inset, 2 * DOOR.x - inset]) {
    const [low, high, out] = [1.12, 1.82, DOOR.z + 0.085];
    const bar = [
      new Vector3(x, low, DOOR.z - 0.01),
      new Vector3(x, low, out - 0.04),
      new Vector3(x, low + 0.012, out - 0.012),
      new Vector3(x, low + 0.04, out),
      new Vector3(x, (low + high) / 2, out),
      new Vector3(x, high - 0.04, out),
      new Vector3(x, high - 0.012, out - 0.012),
      new Vector3(x, high, out - 0.04),
      new Vector3(x, high, DOOR.z - 0.01),
    ];
    // Its shadow is thinner than the shadow map can draw without breaking.
    parts.add('shadowless', rope(bar, 0.02, 18), PALETTE.accent);
    for (const y of [low, high])
      parts.add(
        'fittings',
        button(new Vector3(x, y, DOOR.z), new Vector3(0, 0, 1), 0.045, 0.012, 28),
        PALETTE.steel,
      );
  }
}

/** A long flat brush on a hook. Its strap goes around a glove; its bristles are worn at the tip. */
function addSuitBrush(parts: PartBin, hook: Vector3): void {
  const { x, y, z } = hook;
  parts.add('fittings', button(hook, new Vector3(0, 0, 1), 0.03, 0.012, 24), PALETTE.steel);
  parts.add(
    'fittings',
    rope(
      [
        [0, 0],
        [0, 0.04],
        [-0.005, 0.062],
        [0.012, 0.078],
        [0.035, 0.08],
      ].map(([dy, dz]) => at3(x, y + dy!, z + dz!)),
      0.0075,
      10,
    ),
    PALETTE.steel,
  );
  const loop = [
    [0, 0.008],
    [0.022, -0.02],
    [0.02, -0.07],
    [0.006, -0.115],
    [-0.006, -0.115],
    [-0.02, -0.07],
    [-0.022, -0.02],
  ].map(([dx, dy]) => at3(x + dx!, y + dy!, z + 0.055));
  parts.add('hard', rope(loop, 0.005, 7, true), PALETTE.webbing);
  // Handle and back are one piece of wood, thin at the neck.
  const outline: [number, number][] = [
    [-0.1, 0.012],
    [-0.108, 0.02],
    [-0.13, 0.024],
    [-0.2, 0.025],
    [-0.26, 0.022],
    [-0.3, 0.027],
    [-0.335, 0.044],
    [-0.36, 0.05],
    [-0.45, 0.052],
    [-0.56, 0.05],
    [-0.59, 0.04],
    [-0.602, 0.018],
  ];
  const wood = outline.map(([dy, half]) =>
    Array.from({ length: 24 }, (_, i) => {
      const angle = (i / 24) * Math.PI * 2;
      return at3(x + Math.cos(angle) * half, y + dy, z + 0.055 + Math.sin(angle) * 0.0135);
    }),
  );
  parts.add('hard', orientOutward(gridSurface(wood, { closed: true })), (position) =>
    // Paler where the hand goes.
    blend(PALETTE.woodDark, PALETTE.wood, position.y > y - 0.3 ? 1 : 0.45),
  );
  // Bristles stand in fine rows, worn round at the corners of the block.
  const count = 27;
  for (let row = 0; row < count; row += 1) {
    const end = Math.abs((row / (count - 1)) * 2 - 1) ** 6;
    parts.add(
      'hard',
      softBox(
        [0.084 - 0.014 * end, 0.0068, 0.052 - 0.01 * end],
        [
          x + 0.0012 * Math.sin(row * 2.1),
          y - 0.348 - row * 0.0088,
          z + 0.062 + 0.026 - 0.005 * end,
        ],
        0.003,
        [0.12, 0, 0],
      ),
      (position) => blend(PALETTE.woodDark, PALETTE.ballast, position.z > z + 0.09 ? 0.8 : 0),
    );
  }
}

export const DOOR_LAMP = new Vector3(DOOR.x, 2.86, 2.36);

function addLid(parts: PartBin): void {
  const length = HEIGHT / 2 - 0.02;
  const z0 = CRATE.front + 0.045;
  // Deck: the lower half, folded down on two feet.
  // Its inner side carries boards with real gaps, so that sand falls through.
  parts.add(
    'hard',
    place(lidHalf(length, 0.07, 0), [MIDDLE.x, 0.312, z0], [Math.PI / 2, 0, 0]),
    PALETTE.shell,
  );
  const boards = 7;
  const pitch = (length - 0.1) / boards;
  for (let i = 0; i < boards; i += 1) {
    const middle = 0.055 + (i + 0.5) * pitch;
    const corner = Math.max(0, CORNER_RADIUS - middle + pitch / 2);
    const shorter = i < 1 ? 2 * (CORNER_RADIUS - Math.sqrt(CORNER_RADIUS ** 2 - corner ** 2)) : 0;
    parts.add(
      'hard',
      softBox([WIDTH - 0.2 - shorter, 0.036, pitch - 0.018], [MIDDLE.x, 0.33, z0 + middle], 0.009),
      // Boots wear a paler path down the middle boards toward the step.
      (position) =>
        blend(
          shade(PALETTE.canvasSoil, 0.62 + 0.07 * Math.sin(i * 2.4)),
          PALETTE.canvasSoil,
          0.55 * Math.exp(-(((position.x - DOOR.x) / 0.5) ** 2)),
        ),
    );
  }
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
    'porch',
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
    parts.add('fittings', rod(foot, foot.clone().lerp(head, 0.55), 0.026, 16), PALETTE.fitting);
    parts.add('fittings', rod(foot.clone().lerp(head, 0.5), head, 0.015, 12), PALETTE.steel);
    parts.add('fittings', ball(foot, 0.046), PALETTE.steel);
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
}
