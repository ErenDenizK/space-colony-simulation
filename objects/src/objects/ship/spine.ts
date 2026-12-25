import { ExtrudeGeometry, Shape, Vector3 } from 'three';
import { Bench, bolt, flat, hexagon, smoothTurned, stepsFor, stud } from '../../kit/hard-space';
import { equalizingValve } from '../../kit/hard-parts';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import {
  loftLoops,
  type PartBin,
  profileRing,
  rod,
  rope,
  roundedRectangle,
  softBox,
  turned,
} from '../../kit/shapes';
import { eyePlate, tie } from './fittings';
import {
  at3,
  BOOM_Y,
  COLLAR,
  FRAME,
  GAP_HALF,
  HOOK,
  LOWER_BOTTOM,
  MAST,
  POST,
  UPPER_BOTTOM,
  BOX,
} from './layout';

const DARK = PALETTE.shellDark;

/** The frame that takes the thrust: one closed ring under the load, and a beam under each hoop. */
function addThrustFrame(parts: PartBin): void {
  const middle = (FRAME.bottom + FRAME.top) / 2;
  const half = (FRAME.top - FRAME.bottom) / 2;
  const shape = {
    width: FRAME.halfX * 2,
    height: FRAME.halfZ * 2,
    radius: 0.34,
    cornerSteps: stepsFor(0.34),
  };
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [0, half - 0.03],
        [-0.03, half],
        [-0.3, half],
        [-0.32, half - 0.02],
        [-0.32, -half + 0.02],
        [-0.3, -half],
        [-0.03, -half],
        [0, -half + 0.03],
      ],
      (x, y, z) => at3(x, middle + z, -y),
      { closeProfile: true },
    ),
    wornEdges(DARK),
  );
  for (const x of [-1.84, -POST.width / 2 - 0.1, POST.width / 2 + 0.1, 1.84])
    parts.add('hard', softBox([0.2, 0.3, FRAME.halfZ * 2 - 0.5], [x, middle, 0], 0.02), DARK);
}

/**
 * An arm that steadies a crate at its side. Where the crate is gone, the arm is folded up against
 * the post, out of the way of the next one.
 */
function addArm(parts: PartBin, { x: side, y, z }: Vector3, holds: boolean): void {
  const root = POST.width / 2 + 0.05;
  const pivot = at3(side * (root + 0.05), y, z);
  for (const dz of [-0.075, 0.075])
    parts.add(
      'hard',
      softBox([0.13, 0.12, 0.024], [pivot.x - side * 0.02, y, z + dz], 0.008),
      PALETTE.fitting,
    );
  parts.add(
    'fittings',
    rod(pivot.clone().setZ(z - 0.1), pivot.clone().setZ(z + 0.1), 0.02, 14),
    PALETTE.steel,
  );
  const reach = GAP_HALF - root - 0.08;
  const [arm, pad] = holds
    ? [at3(reach, 0.1, 0.11), at3(0.032, 0.2, 0.2)]
    : [at3(0.1, reach, 0.11), at3(0.13, 0.032, 0.15)];
  const along = holds ? at3(side, 0, 0) : at3(0, 1, 0);
  const at = (meters: number): [number, number, number] =>
    pivot.clone().addScaledVector(along, meters).toArray();
  parts.add('hard', softBox(arm.toArray(), at(reach / 2 - 0.03), 0.02), PALETTE.fitting);
  parts.add('hard', softBox(pad.toArray(), at(reach - 0.004), 0.008), PALETTE.rubber);
}

function addPosts(parts: PartBin, isHeld: (side: 1 | -1, y: number) => boolean): void {
  const height = POST.top - FRAME.bottom;
  for (const side of [-1, 1]) {
    const z = side * POST.z;
    parts.add(
      'hard',
      softBox([POST.width, height, POST.depth], [0, FRAME.bottom + height / 2, z], 0.03, [0, 0, 0]),
      DARK,
    );
    // Bolted sleeves carry the locks that hold the crates.
    for (const bottom of [LOWER_BOTTOM, UPPER_BOTTOM])
      for (const y of [bottom + 0.62, bottom + BOX.height - 0.62]) {
        parts.add(
          'hard',
          softBox([POST.width + 0.1, 0.34, POST.depth + 0.08], [0, y, z], 0.025, [0, 0, 0]),
          PALETTE.fitting,
        );
        const face = new Bench(parts, {
          at: { position: [0, y, z + side * (POST.depth / 2 + 0.04)], facing: [0, 0, side] },
        });
        for (const dx of [-0.19, 0.19])
          for (const dy of [-0.1, 0.1]) face.add('fittings', bolt(dx, dy, 0, 0.022), PALETTE.steel);
        for (const x of [-1, 1] as const) addArm(parts, at3(x, y, z), isHeld(x, y));
      }
  }
  // The crosshead ties both posts and carries the mast.
  parts.add(
    'hard',
    softBox([POST.width, 0.34, POST.z * 2 + POST.depth], [0, POST.top - 0.17, 0], 0.03),
    DARK,
  );
}

/**
 * Fuel stands in the slot between the stacks, where the crates shield it. Both tanks sit in saddles
 * between the posts, and one line leads from their necks down to the engines.
 */
function addTanks(parts: PartBin): void {
  const [bottom, top] = [2.66, 8.25];
  const r = 0.46;
  const paint = blend(PALETTE.shellInside, PALETTE.steel, 0.35);
  const dome = Array.from({ length: 9 }, (_, i): [number, number] => {
    const a = (i / 8) * (Math.PI / 2);
    return [Math.max(0.02, Math.cos(a) * r), Math.sin(a) * r * 0.72];
  });
  const belts = [LOWER_BOTTOM, UPPER_BOTTOM].flatMap((y) => [y + 0.62, y + BOX.height - 0.62]);
  const cross = top + 0.22;
  for (const side of [-1, 1]) {
    const z = side * 0.82;
    const bench = new Bench(parts, { at: { position: [0, 0, z], facing: [0, 1, 0] } });
    bench.add(
      'hard',
      smoothTurned(
        [
          ...dome.map(([radius, h]): [number, number] => [radius, bottom + r * 0.72 - h]).reverse(),
          ...dome.map(([radius, h]): [number, number] => [radius, top - r * 0.72 + h]),
        ],
        30,
      ),
      paint,
    );
    // The weld where the dome meets the wall, and the flange around the neck.
    for (const y of [top - r * 0.72, UPPER_BOTTOM + BOX.height / 2])
      parts.add(
        'hard',
        turned(
          [
            [r - 0.004, -0.012],
            [r + 0.005, -0.005],
            [r + 0.005, 0.005],
            [r - 0.004, 0.012],
          ],
          [0, y, z],
          30,
        ),
        shade(paint, 0.82),
      );
    parts.add('fittings', turned(NECK, [0, top - 0.012, z], 32), PALETTE.steel);
    for (let i = 0; i < 8; i += 1) {
      const angle = ((i + 0.5) / 8) * Math.PI * 2;
      parts.add(
        'fittings',
        hexagon(
          at3(Math.cos(angle) * 0.125, top + 0.026, z + Math.sin(angle) * 0.125),
          at3(0, 1, 0),
          0.015,
          0.014,
        ),
        PALETTE.fitting,
      );
    }
    for (const y of belts) {
      // The saddle grips the tank all around and reaches back to the post.
      parts.add(
        'hard',
        turned(
          [
            [r - 0.004, -0.075],
            [r + 0.024, -0.075],
            [r + 0.032, -0.067],
            [r + 0.032, 0.067],
            [r + 0.024, 0.075],
            [r - 0.004, 0.075],
          ],
          [0, y, z],
          30,
        ),
        PALETTE.fitting,
      );
      parts.add(
        'hard',
        softBox([0.2, 0.13, 0.36], [0, y, side * (0.82 + r + 0.15)], 0.02),
        PALETTE.fitting,
      );
    }
  }
  for (const y of belts) {
    parts.add('hard', softBox([0.12, 0.1, 0.72], [0, y, 0], 0.02), PALETTE.fitting);
    parts.add('hard', softBox([0.14, 0.05, 0.14], [0.1, y, 0], 0.018), PALETTE.steel);
  }
  const elbow = (side: 1 | -1): Vector3[] => {
    const bend = 0.11;
    const turn = (cy: number, cz: number, from: number): Vector3[] =>
      Array.from({ length: 8 }, (_, i) => {
        const a = from + (i / 7) * (Math.PI / 2);
        return at3(0, cy + Math.sin(a) * bend, side * (cz + Math.cos(a) * bend));
      });
    return [at3(0, top, side * 0.82), ...turn(cross - bend, 0.82 - bend, 0), at3(0, cross, 0)];
  };
  for (const side of [-1, 1] as const)
    parts.add('fittings', rope(elbow(side), 0.042, 12), PALETTE.steel);
  const down = [
    at3(0, cross, 0),
    at3(0.05, cross, 0),
    at3(0.085, cross - 0.015, 0),
    at3(0.1, cross - 0.05, 0),
    at3(0.1, cross - 0.2, 0),
    at3(0.1, FRAME.top - 0.1, 0),
  ];
  parts.add('fittings', rope(down, 0.042, 12), PALETTE.steel);
  parts.add('fittings', rod(at3(0, cross, -0.1), at3(0, cross, 0.1), 0.066, 24), PALETTE.fitting);
  equalizingValve(parts, {
    at: { position: [0.142, cross - 0.36, 0], facing: [1, 0, 0] },
    detail: 2,
  });
  parts.add(
    'fittings',
    rod(at3(0.1, cross - 0.47, 0), at3(0.1, cross - 0.25, 0), 0.062, 24),
    PALETTE.fitting,
  );
}

const NECK: readonly (readonly [number, number])[] = [
  [0.15, 0],
  [0.155, 0.006],
  [0.155, 0.032],
  [0.149, 0.038],
  [0.085, 0.04],
  [0.078, 0.05],
  [0.074, 0.1],
  [0.06, 0.108],
];

function addMast(parts: PartBin): void {
  const w = MAST.width;
  const [from, to] = [POST.top - 0.05, MAST.top];
  const steps = stepsFor(0.05);
  const loop = (y: number, size: number): Vector3[] =>
    roundedRectangle(size, size, 0.05, steps).map((p) => at3(p.x, y, -p.y));
  parts.add('hard', loftLoops([loop(from, w), loop(to, w)], { capEnd: true }), DARK);
  for (const [y, h, size] of [
    [POST.top + 0.2, 0.4, w + 0.14],
    [BOOM_Y, 0.5, w + 0.16],
    [MAST.top - 0.06, 0.26, w + 0.16],
  ] as const)
    parts.add('hard', softBox([size, h, size], [0, y, 0], 0.03), PALETTE.fitting);
  for (const side of [-1, 1])
    parts.add(
      'hard',
      rod(
        at3(0, POST.top - 0.1, side * (POST.z - 0.05)),
        at3(0, BOOM_Y - 0.2, side * 0.12),
        0.075,
        20,
      ),
      DARK,
    );
}

/** The bolted collar that grips the gathered top of the cloak. All of its weight hangs here. */
function addCollar(parts: PartBin): void {
  const size = COLLAR.half * 2;
  parts.add(
    'hard',
    softBox([size, COLLAR.height, size], [0, COLLAR.y, 0], 0.035, [0, 0, 0], 3),
    PALETTE.fitting,
  );
  for (const facing of [at3(0, 0, 1), at3(1, 0, 0), at3(0, 0, -1), at3(-1, 0, 0)]) {
    const face = new Bench(parts, {
      at: { position: facing.clone().multiplyScalar(COLLAR.half).setY(COLLAR.y), facing },
    });
    for (const x of [-0.17, 0, 0.17]) face.add('fittings', bolt(x, 0, 0, 0.022), PALETTE.steel);
  }
}

const REACH = HOOK.clone().setY(0).length();
const ALONG = HOOK.clone().setY(0).normalize();
const BOOM_TURN = Math.atan2(-ALONG.z, ALONG.x);

/**
 * The crane: a telescope arm on the mast, held up by a rope from the mast's top, as the house
 * holds its own mast. In flight it hangs folded along the rear post.
 */
function addCrane(parts: PartBin): void {
  const at = (d: number, y: number): [number, number, number] => [ALONG.x * d, y, ALONG.z * d];
  const turn: [number, number, number] = [0, BOOM_TURN, 0];
  const joint = REACH * 0.56;
  parts.add(
    'hard',
    softBox([joint - 0.1, 0.28, 0.24], at(joint / 2 + 0.05, BOOM_Y), 0.03, turn),
    DARK,
  );
  parts.add(
    'hard',
    softBox(
      [REACH + 0.34 - joint + 0.2, 0.2, 0.16],
      at((REACH + 0.34 + joint - 0.2) / 2, BOOM_Y),
      0.025,
      turn,
    ),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    softBox([0.14, 0.34, 0.3], at(joint - 0.02, BOOM_Y), 0.03, turn),
    PALETTE.fitting,
  );
  parts.add(
    'hard',
    softBox([0.2, 0.28, 0.24], at(REACH + 0.34, BOOM_Y), 0.03, turn),
    PALETTE.fitting,
  );
  const aside = at3(-ALONG.z, 0, ALONG.x);
  addWinch(parts, aside);
  const tip = new Vector3(...at(REACH + 0.34, BOOM_Y + 0.14));
  const head = at3(MAST.width / 2 + 0.08, MAST.top - 0.06, -0.07);
  const pull = head.clone().sub(tip);
  tie(
    parts,
    eyePlate(parts, { at: tip, facing: at3(0, 1, 0), pull, across: aside, scale: 1.5 }),
    eyePlate(parts, {
      at: head,
      facing: at3(1, 0, 0),
      pull: pull.clone().negate(),
      across: aside,
      scale: 1.5,
    }),
    { radiusMeters: 0.022, screwMeters: 0.9 },
  );
  addWorkLamp(parts, aside);
}

/** The drum turns between two plates bolted to the arm. Its rope runs over a sheave to the load. */
function addWinch(parts: PartBin, aside: Vector3): void {
  // x along the arm, y up, z to its side.
  const space = (x: number, y: number, z: number): Vector3 =>
    at3(ALONG.x * x + aside.x * z, BOOM_Y + y, ALONG.z * x + aside.z * z);
  const bench = new Bench(parts, { at: space });
  const drum = { x: 0.62, y: 0.33, radius: 0.105, half: 0.125 };
  const cheek = new Shape();
  cheek.moveTo(-0.24, -0.4);
  cheek.lineTo(0.24, -0.4);
  cheek.lineTo(0.24, -0.24);
  cheek.lineTo(0.155, 0.06);
  cheek.absarc(0, 0.02, 0.16, 0.25, Math.PI - 0.25, false);
  cheek.lineTo(-0.24, -0.24);
  cheek.closePath();
  for (const side of [-1, 1]) {
    bench.add(
      'hard',
      new ExtrudeGeometry(cheek, {
        depth: 0.014,
        bevelSize: 0.006,
        bevelThickness: 0.006,
        bevelSegments: 1,
        curveSegments: 14,
      }).translate(drum.x, drum.y, side * 0.14 - 0.007),
      PALETTE.fitting,
    );
    const out = at3(0, 0, side);
    bench.add(
      'fittings',
      stud(at3(drum.x, drum.y, side * 0.152), out, 0.05, 0.03, 24),
      PALETTE.steel,
    );
    for (const x of [-0.19, 0, 0.19])
      bench.add(
        'fittings',
        hexagon(at3(drum.x + x, 0.0, side * 0.152), out, 0.02, 0.016),
        PALETTE.steel,
      );
  }
  const coils = 8;
  const pitch = (drum.half * 2) / coils;
  // The turns of rope on the drum lie side by side.
  const wound = Array.from({ length: coils * 4 + 1 }, (_, i): [number, number] => [
    drum.radius + 0.012 * Math.abs(Math.sin((i / 4) * Math.PI)),
    -drum.half + (i / 4) * pitch,
  ]);
  const roll = new Bench(parts, {
    at: (x, y, z) => space(drum.x + x, drum.y + y, z),
  });
  roll.add('fittings', smoothTurned(wound, 30), PALETTE.webbing);
  // The trolley that carries the load along the arm, with the sheave on its back.
  bench.add('hard', softBox([0.42, 0.3, 0.26], [REACH, -0.06, 0], 0.03), PALETTE.fitting);
  const sheave = { y: 0.24, radius: 0.1 };
  for (const side of [-1, 1]) {
    bench.add(
      'hard',
      softBox([0.2, 0.3, 0.018], [REACH - 0.02, 0.2, side * 0.045], 0.008),
      PALETTE.fitting,
    );
    bench.add(
      'fittings',
      stud(at3(REACH, sheave.y, side * 0.054), at3(0, 0, side), 0.032, 0.018, 18),
      PALETTE.steel,
    );
  }
  bench.add(
    'fittings',
    rod(at3(REACH, sheave.y, -0.02), at3(REACH, sheave.y, 0.02), sheave.radius, 30),
    PALETTE.steel,
  );
  const over = Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 - (i / 9) * (Math.PI / 2);
    const r = sheave.radius + 0.014;
    return space(REACH + Math.cos(a) * r, sheave.y + Math.sin(a) * r, 0);
  });
  parts.add(
    'fittings',
    rope(
      [
        space(drum.x, drum.y + drum.radius + 0.012, 0.05),
        ...over,
        space(REACH + sheave.radius + 0.014, 0.02, 0),
      ],
      0.016,
      8,
    ),
    PALETTE.webbing,
  );
}

/** A lamp sunk into a housing under the arm, on a yoke that is set to look at the load. */
export const WORK_LAMP = {
  position: at3(ALONG.x * REACH * 0.62, BOOM_Y - 0.36, ALONG.z * REACH * 0.62),
  target: at3(HOOK.x, 1.6, HOOK.z),
};

function addWorkLamp(parts: PartBin, aside: Vector3): void {
  const { position, target } = WORK_LAMP;
  const facing = target.clone().sub(position).normalize();
  const bench = new Bench(parts, { at: { position, facing, up: aside } });
  // The body narrows to its back, away from the light.
  const body = { width: 0.24, height: 0.56, radius: 0.1, cornerSteps: 8 };
  bench.add(
    'hard',
    profileRing(
      body,
      [
        [-0.045, -0.2],
        [-0.02, -0.18],
        [0, -0.09],
        [0, 0.05],
        [-0.006, 0.058],
        [-0.018, 0.058],
        [-0.026, -0.03],
      ],
      flat,
      { capStart: true },
    ),
    PALETTE.fitting,
  );
  bench.add(
    'glow',
    profileRing(body, [[-0.024, -0.02]], flat, { capEnd: true, orient: false }),
    PALETTE.linen,
  );
  for (const side of [-1, 1]) {
    const root = position
      .clone()
      .setY(BOOM_Y - 0.1)
      .addScaledVector(aside, side * 0.315);
    const pin = position
      .clone()
      .addScaledVector(aside, side * 0.315)
      .addScaledVector(facing, -0.07);
    parts.add('hard', rod(root, pin, 0.014, 10), PALETTE.fitting);
    parts.add(
      'fittings',
      rod(
        pin.clone().addScaledVector(aside, -side * 0.05),
        pin.clone().addScaledVector(aside, side * 0.025),
        0.03,
        18,
      ),
      PALETTE.steel,
    );
  }
  parts.add(
    'hard',
    rod(
      position
        .clone()
        .setY(BOOM_Y - 0.1)
        .addScaledVector(aside, -0.329),
      position
        .clone()
        .setY(BOOM_Y - 0.1)
        .addScaledVector(aside, 0.329),
      0.02,
      10,
    ),
    PALETTE.fitting,
  );
}

/** `isHeld` tells whether something stands beside a post at a height, for the arms. */
export function addSpine(parts: PartBin, isHeld: (side: 1 | -1, y: number) => boolean): void {
  addThrustFrame(parts);
  addPosts(parts, isHeld);
  addCollar(parts);
  addTanks(parts);
  addMast(parts);
  addCrane(parts);
}
