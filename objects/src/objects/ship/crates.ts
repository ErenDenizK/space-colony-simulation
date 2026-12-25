import { ExtrudeGeometry, Path, Shape, Vector2, Vector3 } from 'three';
import { crateShell } from '../../kit/hard-parts';
import { PALETTE, shade } from '../../kit/palette';
import { type PartBin, place, profileRing, rod, roundedRectangle, softBox } from '../../kit/shapes';
import { ribbon, stitches, strap, type Spot } from '../../kit/soft-parts';
import { eyePlate, hookBlock, tie } from './fittings';
import {
  at3,
  BOOM_Y,
  BOX,
  FRONT_Z,
  HOOK,
  HOOP,
  OUTER_X,
  POST,
  STACK_TOP,
  LOWER_MIDDLE,
  STACK_X,
  UPPER_MIDDLE,
} from './layout';

/** The pressed fields of the house's crate, from the middle of the crate. */
const FIELD = { y: -0.34, height: 1.33, radius: 0.16 };

const LID = { width: BOX.width - 0.08, height: BOX.height / 2 - 0.05, gap: 0.022, face: 0.08 };

/** Half of the lid: on the ground it becomes the deck or the hood. Its field is pressed in. */
function lid(parts: PartBin, center: Vector3, side: 1 | -1): void {
  const half = LID.width / 2;
  const height = LID.height;
  const r = BOX.radius - 0.03;
  const shape = new Shape();
  shape.moveTo(-half, LID.gap);
  shape.lineTo(half, LID.gap);
  shape.lineTo(half, height - r);
  shape.absarc(half - r, height - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-half + r, height);
  shape.absarc(-half + r, height - r, r, Math.PI / 2, Math.PI, false);
  shape.closePath();
  const field = { width: LID.width - 0.44, height: height - 0.44, radius: 0.16, cornerSteps: 6 };
  const middle = (LID.gap + height) / 2;
  shape.holes.push(
    new Path(
      roundedRectangle(field.width, field.height, field.radius, 6)
        .map((p) => p.add(new Vector2(0, middle)))
        .reverse(),
    ),
  );
  const plate = new ExtrudeGeometry(shape, {
    depth: 0.034,
    bevelSize: 0.016,
    bevelThickness: 0.016,
    bevelSegments: 1,
    curveSegments: 9,
  });
  const turn = side < 0 ? Math.PI : 0;
  const z = center.z + FRONT_Z;
  parts.add(
    'hard',
    place(plate, [center.x, center.y, z + LID.face - 0.05], [0, 0, turn]),
    PALETTE.shell,
  );
  const to = (x: number, y: number, h: number): Vector3 =>
    at3(center.x + x, center.y + side * middle + y, z + LID.face + h);
  parts.add(
    'hard',
    profileRing(
      field,
      [
        [0.02, -0.006],
        [-0.016, -0.012],
        [-0.05, -0.052],
        [-0.066, -0.056],
      ],
      to,
      { capEnd: true, orient: false },
    ),
    (p, normal) => shade(PALETTE.shell, normal.z > 0.97 && p.z < z + LID.face - 0.05 ? 1.1 : 0.9),
  );
  // Of a closed hinge only the knuckles show, and a pin that runs through them.
  for (const x of [-0.62, 0.62]) {
    const at = (dx: number): Vector3 =>
      at3(center.x + x + dx, center.y + side * (height + 0.015), z + 0.06);
    for (const [from, to] of [
      [-0.16, -0.056],
      [-0.05, 0.05],
      [0.056, 0.16],
    ] as const)
      parts.add('fittings', rod(at(from), at(to), 0.02, 12), PALETTE.steel);
    parts.add('fittings', rod(at(-0.172), at(0.172), 0.011, 8), PALETTE.steel);
  }
}

/** Two over-center latches hold the halves together, in line with the hinges. */
function latches(parts: PartBin, center: Vector3): void {
  for (const x of [-0.62, 0.62]) {
    const at = (dy: number, dz: number): [number, number, number] => [
      center.x + x,
      center.y + dy,
      center.z + FRONT_Z + LID.face + dz,
    ];
    for (const dy of [-0.085, 0.085])
      parts.add('hard', softBox([0.13, 0.07, 0.03], at(dy, 0.01), 0.012), PALETTE.fitting);
    parts.add('hard', softBox([0.075, 0.19, 0.018], at(-0.01, 0.036), 0.0085), PALETTE.accent);
  }
}

/** The wall is welded to the bent top and bottom. The bead also closes the joint for the eye. */
export function sealSeams(parts: PartBin, center: Vector3, side: 1 | -1): void {
  for (const end of [-1, 1])
    parts.add(
      'hard',
      softBox(
        [0.006, 0.016, BOX.depth - 0.27],
        [
          center.x + side * (BOX.width / 2),
          center.y + end * (BOX.height / 2 - BOX.radius),
          center.z,
        ],
        0,
      ),
      shade(PALETTE.shell, 0.8),
    );
}

export function addCrate(parts: PartBin, center: Vector3, outerSide: 1 | -1 | 0): void {
  const width = FRONT_Z - 0.13 - 0.1 - (HOOP.at + HOOP.half + 0.08);
  const z = HOOP.at + HOOP.half + 0.08 + width / 2;
  const fields = [
    { ...FIELD, z: 0, width: (HOOP.at - HOOP.half - 0.08) * 2, isField: true },
    { ...FIELD, z: -z, width, isField: true },
    { ...FIELD, z, width, isField: true },
  ];
  crateShell(parts, {
    at: { position: center },
    ...BOX,
    recess: 0.14,
    bulkhead: { at: 0.12 },
    right: outerSide > 0 ? fields : [],
    left: outerSide < 0 ? fields : [],
    hoops: outerSide === 0 ? [] : [-HOOP.at, HOOP.at],
    hoopHalfWidth: HOOP.half,
  });
  lid(parts, center, 1);
  lid(parts, center, -1);
  latches(parts, center);
  if (outerSide !== 0) sealSeams(parts, center, outerSide);
  // Behind the seam it is dark.
  parts.add(
    'hard',
    softBox([BOX.width - 0.3, 0.12, 0.012], [center.x, center.y, center.z + FRONT_Z + 0.022], 0),
    PALETTE.rubber,
  );
}

/** Heights of the sleeves on the posts, from the middle of a crate. The belts run at both. */
const BELTS = [BOX.height / 2 - 0.62, 0.62 - BOX.height / 2] as const;

const PAD = 0.014;
/** How far a belt turns at the edge of the lid, from the face of the crate toward the post. */
const TURN = 0.62;

/**
 * Two belts run from the rear post around a crate to the front post. Each one is a single length:
 * it bends over a pad on the edge of the lid, runs through the ring on the post, and folds back.
 */
function lash(parts: PartBin, center: Vector3, side: 1 | -1): void {
  const bend = 0.09;
  const x1 = OUTER_X + 0.036;
  const z1 = FRONT_Z + 0.082;
  const clamp = POST.width / 2 + 0.05;
  for (const y of BELTS) {
    const spot = (x: number, z: number, nx: number, nz: number): Spot => ({
      point: at3(side * x, center.y + y, z),
      normal: at3(side * nx, 0, nz),
    });
    const corner = (end: 1 | -1): Spot[] =>
      Array.from({ length: 6 }, (_, i) => {
        const a = ((end > 0 ? i : 5 - i) / 5) * (Math.PI / 2);
        return spot(
          x1 - bend + Math.cos(a) * bend,
          end * (z1 - bend + Math.sin(a) * bend),
          Math.cos(a),
          end * Math.sin(a),
        );
      });
    const round = 0.075;
    const edge = (end: 1 | -1, lift: number): Spot[] => [
      spot(0.76, end * (z1 + lift), 0, end),
      ...Array.from({ length: 6 }, (_, i) => {
        const a = (i / 5) * TURN;
        return spot(
          0.632 - Math.sin(a) * (round + lift),
          end * (z1 - round + Math.cos(a) * (round + lift)),
          -Math.sin(a),
          end * Math.cos(a),
        );
      }),
    ];
    const ring = eyePlate(parts, {
      at: at3(side * clamp, center.y + y, POST.z + 0.135),
      facing: at3(side, 0, 0),
      pull: at3(side * 0.72, 0, 0.6),
      across: at3(0, 1, 0),
      strapWidth: 0.09,
      detail: 0.7,
    });
    const path = [
      spot(clamp + 0.004, -(POST.z + 0.1), -0.6, -0.8),
      spot(clamp + 0.05, -(POST.z + 0.125), -0.6, -0.8),
      ...edge(-1, PAD).reverse(),
      ...corner(-1),
      spot(x1, 0, 1, 0),
      ...corner(1),
      spot(0.86, z1, 0, 1),
      ...edge(1, PAD),
    ];
    parts.add('hard', ribbon(edge(1, 0), 0.17, PAD), PALETTE.rubber);
    strap(parts, path, {
      widthMeters: 0.09,
      stitched: false,
      ring,
      bendMeters: 0.03,
      foldBackMeters: 0.15,
      buckle: center.y < STACK_TOP / 2 || side > 0 ? 'ratchet' : 'cam',
      buckleMeters: 0.95,
    });
    // Only the lowest belt hangs at the height of the eye, and only in front of its crate.
    if (center.y < STACK_TOP / 2 && y < 0)
      for (const sideways of [-0.034, 0.034])
        stitches(parts, [spot(x1 - bend, z1, 0, 1), spot(0.86, z1, 0, 1)], {
          sideways,
          above: 0.0105,
        });
  }
}

export interface Cargo {
  upperRight: boolean;
  upperLeft: boolean;
  lowerLeft: boolean;
  onHook: boolean;
}

/** Unloading order: what is easiest to reach goes first, and the lowest last, so the ship stands. */
export function cargoOf(share: number): Cargo {
  const left = Math.round(share * 3);
  return {
    upperRight: left > 2,
    upperLeft: left > 1,
    lowerLeft: left > 0,
    onHook: left > 0 && left < 3,
  };
}

export const HANGING = new Vector3(HOOK.x, BOX.height / 2 + 1.1, HOOK.z);

export function addCargo(parts: PartBin, cargo: Cargo): void {
  const stow = (x: number, y: number, side: 1 | -1): void => {
    const center = at3(x, y, 0);
    // The cloak hides the outer walls on the left.
    addCrate(parts, center, side > 0 ? 1 : 0);
    lash(parts, center, side);
  };
  if (cargo.upperRight) stow(STACK_X, UPPER_MIDDLE, 1);
  if (cargo.upperLeft) stow(-STACK_X, UPPER_MIDDLE, -1);
  if (cargo.lowerLeft) stow(-STACK_X, LOWER_MIDDLE, -1);
  if (cargo.onHook) {
    addCrate(parts, HANGING, 1);
    addSling(parts, HANGING);
  } else {
    // An empty hook is drawn up under the arm.
    hookBlock(parts, at3(HOOK.x, BOOM_Y - 0.6, HOOK.z), BOOM_Y);
  }
}

/** Every force has its ring: hoop, sling, bar, hook. */
function addSling(parts: PartBin, center: Vector3): void {
  const hoop = center.y + BOX.height / 2 + 0.028;
  const bar = hoop + 1.15;
  parts.add(
    'hard',
    softBox([0.16, 0.18, HOOP.at * 2 + 0.36], [center.x, bar, center.z], 0.03, [0, 0, 0], 2),
    PALETTE.fitting,
  );
  const along = at3(0, 0, 1);
  for (const z of [-HOOP.at, HOOP.at])
    for (const x of [-1, 1]) {
      const low = at3(center.x + x * 0.88, hoop, center.z + z);
      const high = at3(center.x + x * 0.08, bar - 0.02, center.z + z);
      const pull = high.clone().sub(low);
      const scale = 1.25;
      tie(
        parts,
        eyePlate(parts, { at: low, facing: at3(0, 1, 0), pull, across: along, scale }),
        eyePlate(parts, {
          at: high,
          facing: at3(x, 0, 0),
          pull: pull.clone().negate(),
          across: along,
          scale,
        }),
        { radiusMeters: 0.017, detail: 0.3 },
      );
    }
  const eye = eyePlate(parts, {
    at: at3(center.x, bar + 0.09, center.z),
    facing: at3(0, 1, 0),
    pull: at3(0, 1, 0),
    across: at3(1, 0, 0),
    scale: 1.7,
    ringMeters: 0.12,
  });
  hookBlock(parts, eye.center.clone().add(at3(0, 0.455, 0)), BOOM_Y);
}
