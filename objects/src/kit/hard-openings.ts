import { Path, Shape, ShapeGeometry, Vector2, Vector3 } from 'three';
import {
  bolt,
  Bench,
  evenlyAround,
  flat,
  OUT,
  type PartOptions,
  stepsFor,
  stud,
} from './hard-space';
import { hinge, pressureGauge, equalizingValve } from './hard-fittings';
import { PALETTE, wornEdges } from './palette';
import {
  type Paint,
  type PartBin,
  profileRing,
  rod,
  rope,
  roundedRectangle,
  softBox,
} from './shapes';

export interface WindowOptions extends PartOptions {
  /** Below 1 round corners get fewer steps, for windows that nobody comes close to. */
  detail?: number;
  /** A frame of few flat faces and plain bolts, for windows that stand in a town by the dozen. */
  isPlain?: boolean;
  /** Clear opening. For a circle, give `radius` half of both. */
  width: number;
  height: number;
  radius: number;
  /** From the plane of the wall to the edge on the room side. */
  depth?: number;
  /** How far the flange reaches beyond the opening. A soft skin that bends needs more. */
  reach?: number;
  /** Height of the flange above the plane of the wall. */
  stand?: number;
  boltPitch?: number;
  /** 1 suits a window as tall as a person; less for a small one. */
  boltScale?: number;
  boltPaint?: Paint;
  /** Rubber bead around the flange, where it presses on a skin. */
  gasket?: boolean;
  /** Places of upright bars, from the middle. */
  mullions?: readonly number[];
  sill?: boolean;
  /** Width of the ring that the reveal lays on the inner wall. */
  innerReach?: number;
  liningPaint?: Paint;
  framePaint?: Paint;
}

/** A hard frame clamped through a wall. Origin: middle of the opening, in the plane of the wall. */
export function clampedWindow(parts: PartBin, options: WindowOptions): void {
  const { width, height, radius } = options;
  const {
    depth = 0.35,
    reach = 0.165,
    stand = 0.012,
    boltPitch = 0.22,
    boltScale = 1,
    boltPaint = PALETTE.steel,
    innerReach = 0.12,
    detail = 1,
    isPlain = false,
  } = options;
  const around = (r: number): number => Math.max(4, Math.round(stepsFor(r) * detail));
  const { gasket = true, mullions = [], sill = false } = options;
  const { liningPaint = PALETTE.shellInside, framePaint = wornEdges(PALETTE.shellDark) } = options;
  const bench = new Bench(parts, options);
  const shape = { width, height, radius, cornerSteps: around(radius + reach) };
  const inner = { ...shape, cornerSteps: around(radius) };
  bench.add(
    'hard',
    profileRing(
      shape,
      isPlain
        ? [
            [reach, -0.12],
            [reach, stand],
            [0.07, stand],
            [0.055, 0.095],
            [0, 0.095],
            [-0.012, -0.03],
          ]
        : [
            [reach, -0.12],
            [reach, stand - 0.017],
            [reach - 0.004, stand - 0.005],
            [reach - 0.016, stand],
            [0.075, stand],
            [0.062, stand + 0.015],
            [0.062, 0.075],
            [0.056, 0.089],
            [0.042, 0.095],
            [0.004, 0.095],
            [-0.007, 0.091],
            [-0.012, 0.08],
            [-0.012, -0.12],
          ],
      flat,
      isPlain ? { orient: false } : { closeProfile: true },
    ),
    framePaint,
  );
  if (gasket && !isPlain)
    // It stands a little higher than the skin's folds, so that the outline of the frame stays even.
    bench.add(
      'hard',
      profileRing(
        shape,
        [
          [reach + 0.024, -0.12],
          [reach + 0.024, stand - 0.01],
          [reach + 0.02, stand + 0.001],
          [reach + 0.012, stand + 0.005],
          [reach + 0.005, stand + 0.001],
          [reach + 0.002, stand - 0.006],
          [reach - 0.005, stand - 0.022],
        ],
        flat,
        { orient: false },
      ),
      PALETTE.rubber,
    );
  // The seal that holds the pane.
  bench.add(
    'hard',
    profileRing(
      inner,
      isPlain
        ? [
            [0, 0.02],
            [-0.026, 0.008],
          ]
        : [
            [0, -0.01],
            [0, 0.02],
            [-0.026, 0.012],
            [-0.026, -0.01],
          ],
      flat,
      isPlain ? { orient: false } : { closeProfile: true },
    ),
    PALETTE.rubber,
  );
  const middle = (reach + 0.07) / 2;
  const bolts = evenlyAround(width + middle * 2, height + middle * 2, radius + middle, boltPitch);
  for (const p of bolts) {
    if (isPlain) {
      const head = new Vector3(p.x, p.y, stand - 0.002);
      bench.add('fittings', stud(head, OUT, 0.017 * boltScale, 0.012, 6), boltPaint);
      continue;
    }
    bench.add(
      'fittings',
      stud(
        new Vector3(p.x, p.y, stand - 0.001),
        OUT,
        0.02 * boltScale,
        0.004,
        Math.max(8, Math.round(12 * detail)),
      ),
      boltPaint,
    );
    bench.add('fittings', bolt(p.x, p.y, stand + 0.003, 0.013 * boltScale), boltPaint);
  }
  bench.add(
    'glass',
    new ShapeGeometry(new Shape(roundedRectangle(width, height, radius, around(radius)))).translate(
      0,
      0,
      0.004,
    ),
    PALETTE.linen,
  );
  bench.add(
    'lining',
    profileRing(
      inner,
      isPlain
        ? [
            [0, -0.02],
            [0.06, -depth],
            [innerReach, -depth],
          ]
        : [
            [0, -0.1],
            [0.05, -depth + 0.02],
            [0.065, -depth],
            [innerReach - 0.012, -depth],
            [innerReach, -depth + 0.012],
            [innerReach, -depth + 0.05],
          ],
      flat,
      { orient: false },
    ),
    liningPaint,
  );
  for (const x of mullions) {
    bench.add('hard', softBox([0.05, height, 0.08], [x, 0, 0.02], 0.012), PALETTE.shellDark);
    // A shoe at each end shows how the bar is held.
    for (const end of [-1, 1]) {
      const y = end * (height / 2 - 0.004);
      bench.add('hard', softBox([0.1, 0.032, 0.07], [x, y, 0.045], 0.01), PALETTE.shellDark);
    }
  }
  if (sill) {
    // The sill throws grit clear of the wall and catches the light from inside. Its fixings and its
    // drip edge show from below.
    const length = width - radius * 2;
    const y = -height / 2 - 0.03;
    bench.add(
      'hard',
      softBox([length, 0.03, 0.13], [0, y, 0.13], 0.012, [0.12, 0, 0], 2),
      PALETTE.shellDark,
    );
    // Its brackets stand midway between two bolts, so that a wrench can reach both.
    const pitch = 2 * Math.min(...bolts.filter((p) => p.y < 0).map((p) => Math.abs(p.x)));
    const bracketAt = pitch * Math.max(0.5, Math.floor((length / 2 - 0.05) / pitch));
    for (const side of [-1, 1])
      bench.add(
        'hard',
        softBox([0.03, 0.05, 0.085], [side * bracketAt, y - 0.034, 0.1], 0.01),
        PALETTE.fitting,
      );
  }
}

export interface DoorOptions extends PartOptions {
  /** Frame and leaf of few flat faces, for doors that stand in a town by the dozen. */
  isPlain?: boolean;
  /** 1 for a look from two meters; 2 for a door that people see from an arm's length, 0.5 far in. */
  detail?: number;
  /** Size of the leaf. */
  width?: number;
  height?: number;
  radius?: number;
  hingeSide?: 'left' | 'right';
  /** Above 0, a painted hood of this depth surrounds the door, so that it stands in shade. */
  depth?: number;
  /** Heights from the middle of the leaf: the round port at the eyes, the lever at the hand. */
  portAt?: number;
  leverAt?: number;
  /** Radius of the port; 0 leaves it out. */
  portRadius?: number;
  gauge?: boolean;
  kickPlate?: boolean;
  /** How far the leaf stands open on its hinges, in radians. Above 0 it also gets its inner face. */
  open?: number;
  /** Pieces that the caller builds itself in more detail. The hole for the port stays. */
  omit?: readonly ('latch' | 'port' | 'innerFace')[];
  /** Reading of the gauge, 0 to 1. */
  reading?: number;
  leafPaint?: Paint;
  framePaint?: Paint;
}

/** Hole to cut in the wall behind a door: the frame covers its edge. */
export const doorHole = (width = 1.02, height = 1.91, radius = 0.27): Vector2[] =>
  roundedRectangle(width + 0.1, height + 0.1, radius + 0.03, 16);

/**
 * The leaf in its frame. Origin: middle of the leaf, on the face of the wall. The frame reaches
 * 13 cm beyond the leaf and 12 cm behind the wall; nothing stands farther out than 18 cm.
 */
export function pressureDoor(parts: PartBin, options: DoorOptions): void {
  const { width = 1.02, height = 1.91, radius = 0.27, depth = 0, portRadius = 0.15 } = options;
  const { portAt = height * 0.233, leverAt = height * 0.034 } = options;
  const {
    isPlain = false,
    gauge = true,
    kickPlate = true,
    open = 0,
    detail = 1,
    omit = [],
    reading,
  } = options;
  const around = (r: number): number => Math.max(4, Math.round(stepsFor(r) * detail));
  const { leafPaint = PALETTE.accent, framePaint = wornEdges(PALETTE.shellDark) } = options;
  const outer = new Bench(parts, options);
  // Built with hinges on the left. The other hand is its mirror image.
  const hand = options.hingeSide === 'right' ? -1 : 1;
  const bench = new Bench(parts, {
    at: (x, y, z) => outer.space(x * hand, y, z),
    groups: outer.groups,
  });
  // The leaf turns around the pins of its hinges.
  const pin = { x: -width / 2 - 0.012, z: 0.087 };
  const [cos, sin] = [Math.cos(open), Math.sin(open)];
  const leaf =
    open > 0
      ? new Bench(
          parts,
          bench.inside(
            (x, y, z) =>
              new Vector3(
                pin.x + (x - pin.x) * cos - (z - pin.z) * sin,
                y,
                pin.z + (x - pin.x) * sin + (z - pin.z) * cos,
              ),
          ),
        )
      : bench;
  const shape = { width, height, radius, cornerSteps: around(radius + 0.13) };
  bench.add(
    'hard',
    profileRing(
      shape,
      isPlain
        ? [
            [0.13, -0.12],
            [0.13, 0.055],
            [0.115, 0.065],
            [0.02, 0.065],
            [0.01, -0.12],
          ]
        : [
            [0.13, -0.12],
            [0.13, 0.05],
            [0.126, 0.061],
            [0.115, 0.065],
            [0.03, 0.065],
            [0.018, 0.061],
            [0.01, 0.045],
            [0.01, -0.12],
          ],
      flat,
      isPlain ? { orient: false } : { closeProfile: true },
    ),
    framePaint,
  );
  // Pressure pushes the leaf from inside against this seal.
  bench.add(
    'hard',
    profileRing(
      shape,
      isPlain
        ? [
            [0.012, 0.01],
            [-0.02, 0.01],
          ]
        : [
            [0.012, -0.03],
            [0.012, 0.01],
            [-0.02, 0.01],
            [-0.02, -0.03],
          ],
      flat,
      isPlain ? { orient: false } : { closeProfile: true },
    ),
    PALETTE.rubber,
  );
  leaf.add(
    'hard',
    profileRing(
      shape,
      isPlain
        ? [
            [-0.012, -0.02],
            [-0.024, 0.02],
            [-0.15, 0.02],
            [-0.19, -0.012],
          ]
        : [
            [-0.012, -0.1],
            [-0.012, 0],
            [-0.017, 0.014],
            [-0.03, 0.02],
            [-0.15, 0.02],
            [-0.19, -0.012],
          ],
      flat,
      { orient: false },
    ),
    leafPaint,
  );
  const inner = { width: width - 0.38, height: height - 0.38 };
  // It reaches a little under the pressed rim, so that no light comes through the seam.
  // Its corners follow the rim, which is tighter on a leaf with smaller corners.
  const field = new Shape(
    roundedRectangle(
      inner.width + 0.006,
      inner.height + 0.006,
      Math.max(0.003, radius - 0.187),
      isPlain ? 3 : 16,
    ),
  );
  if (portRadius > 0)
    field.holes.push(
      new Path(
        roundedRectangle(portRadius * 2, portRadius * 2, portRadius, around(portRadius))
          .map((p) => p.add(new Vector2(0, portAt)))
          .reverse(),
      ),
    );
  leaf.add('hard', new ShapeGeometry(field).translate(0, 0, -0.0125), leafPaint);
  if (portRadius > 0 && !omit.includes('port')) addPort(leaf, portAt, portRadius, around);
  if (open > 0 && !omit.includes('innerFace'))
    addInnerFace(leaf, shape, { portAt, portRadius, leverAt, paint: leafPaint, around });

  // Hinges and dogs share two heights, so the leaf is held at four points.
  const reach = height * 0.325;
  for (const y of [-reach, reach]) {
    const plates = { height: 0.2, leafReach: 0.15, frameReach: 0.095, leafDrop: 0.045 };
    const at = { position: [pin.x, y, 0.065] } as const;
    if (open > 0) {
      hinge(parts, { ...bench.inside(at), ...plates, leafReach: 0 });
      hinge(parts, { ...leaf.inside(at), ...plates, frameReach: 0 });
    } else hinge(parts, { ...bench.inside(at), ...plates });
  }
  if (!omit.includes('latch')) addLatch(bench, leaf, { width, reach, leverAt, detail });

  if (gauge) {
    // On the wedges' own vertical line; the gauge level with the port and the valve with the lever.
    const x = width / 2 + 0.0725;
    const top = portRadius > 0 ? portAt : leverAt + 0.3;
    pressureGauge(parts, {
      ...bench.inside({ position: [x, top, 0.065] }),
      detail: Math.max(1, detail),
      ...(reading !== undefined && { reading }),
    });
    equalizingValve(parts, { ...bench.inside({ position: [x, leverAt, 0.065] }), detail });
    bench.add(
      'fittings',
      rod(new Vector3(x, leverAt + 0.02, 0.079), new Vector3(x, top - 0.04, 0.079), 0.007, 12),
      PALETTE.steel,
    );
  }
  if (kickPlate) {
    // Boots push the leaf open and scrape it. The plate fills the foot of the pressed field.
    const kick = { width: inner.width - 0.03, height: 0.2, radius: 0.06, cornerSteps: 10 };
    const y = -inner.height / 2 + 0.015 + kick.height / 2;
    leaf.add(
      'hard',
      profileRing(
        kick,
        [
          [0, -0.014],
          [0, -0.004],
          [-0.005, 0.001],
        ],
        (px, py, pz) => new Vector3(px, py + y, pz),
        { capEnd: true, orient: false },
      ),
      wornEdges(PALETTE.fitting),
    );
    for (const side of [-1, 1])
      leaf.add(
        'fittings',
        stud(new Vector3(side * (kick.width / 2 - 0.045), y + 0.055, 0), OUT, 0.011, 0.005),
        PALETTE.steel,
      );
  }
  if (depth > 0) addHood(bench, shape, depth, framePaint);
}

/** What one sees of an open leaf: a pale lining, the seal around it, and a handle for the way out. */
function addInnerFace(
  leaf: Bench,
  shape: { width: number; height: number; radius: number; cornerSteps: number },
  door: {
    portAt: number;
    portRadius: number;
    leverAt: number;
    paint: Paint;
    around: (radius: number) => number;
  },
): void {
  const { portAt, portRadius, leverAt, paint, around } = door;
  leaf.add(
    'hard',
    profileRing(
      shape,
      [
        [-0.012, -0.099],
        [-0.016, -0.108],
        [-0.024, -0.112],
        [-0.034, -0.112],
      ],
      flat,
      { orient: false },
    ),
    paint,
  );
  leaf.add(
    'hard',
    profileRing(
      shape,
      [
        [-0.034, -0.108],
        [-0.036, -0.12],
        [-0.044, -0.125],
        [-0.054, -0.12],
        [-0.056, -0.108],
      ],
      flat,
      { orient: false },
    ),
    PALETTE.rubber,
  );
  const field = new Shape(
    roundedRectangle(shape.width - 0.11, shape.height - 0.11, shape.radius - 0.055, 24),
  );
  if (portRadius > 0) {
    const ring = roundedRectangle(
      portRadius * 2,
      portRadius * 2,
      portRadius,
      around(portRadius),
    ).map((p) => p.add(new Vector2(0, portAt)));
    field.holes.push(new Path(ring.reverse()));
    leaf.add(
      'hard',
      profileRing(
        {
          width: portRadius * 2,
          height: portRadius * 2,
          radius: portRadius,
          cornerSteps: around(portRadius),
        },
        [
          [-0.012, -0.02],
          [-0.012, -0.118],
          [-0.006, -0.126],
          [0.026, -0.126],
          [0.034, -0.12],
          [0.034, -0.108],
        ],
        (x, y, z) => new Vector3(x, y + portAt, z),
        { orient: false },
      ),
      PALETTE.fitting,
    );
  }
  leaf.add('lining', new ShapeGeometry(field).translate(0, 0, -0.112), PALETTE.shellInside);
  // The rod of the latch ends in a second lever on this side.
  const at = (dx: number, z: number): Vector3 =>
    new Vector3(shape.width / 2 - 0.13 + dx, leverAt, z);
  leaf.add('fittings', rod(at(0, -0.1), at(0, -0.124), 0.036, 20), PALETTE.steel);
  leaf.add(
    'fittings',
    rope(
      [at(0, -0.12), at(0, -0.15), at(-0.012, -0.17), at(-0.04, -0.178), at(-0.1, -0.18)],
      0.013,
      12,
    ),
    PALETTE.steel,
  );
  leaf.add('grip', rod(at(-0.09, -0.18), at(-0.29, -0.18), 0.021, 16), PALETTE.rubber);
}

function addPort(
  bench: Bench,
  y: number,
  radius: number,
  around: (radius: number) => number,
): void {
  const round = {
    width: radius * 2,
    height: radius * 2,
    radius,
    cornerSteps: around(radius + 0.055),
  };
  const at = (px: number, py: number, pz: number): Vector3 => new Vector3(px, py + y, pz);
  bench.add(
    'hard',
    profileRing(
      round,
      [
        [0.055, -0.03],
        [0.055, 0.035],
        [0.05, 0.046],
        [0.04, 0.05],
        [0, 0.05],
        [-0.008, 0.046],
        [-0.012, 0.035],
        [-0.012, -0.02],
      ],
      at,
      { orient: false },
    ),
    wornEdges(PALETTE.fitting),
  );
  bench.add(
    'glass',
    new ShapeGeometry(
      new Shape(roundedRectangle(radius * 2, radius * 2, radius, around(radius))),
    ).translate(0, y, 0.01),
    PALETTE.linen,
  );
}

/** A hood around the frame with the thick rolled lip of a crate. */
function addHood(
  bench: Bench,
  shape: { width: number; height: number; radius: number },
  depth: number,
  paint: Paint,
): void {
  const [inside, outside] = [0.2, 0.3];
  const ring = { ...shape, cornerSteps: stepsFor(shape.radius + outside) };
  bench.add(
    'hard',
    profileRing(
      ring,
      [
        [outside, -0.02],
        [outside, depth - 0.02],
        [outside - 0.006, depth - 0.006],
        [outside - 0.02, depth],
        [inside + 0.02, depth],
        [inside + 0.006, depth - 0.006],
        [inside, depth - 0.02],
        [inside, depth - 0.06],
      ],
      flat,
      { orient: false },
    ),
    paint,
  );
  bench.add(
    'lining',
    profileRing(
      ring,
      [
        [inside, depth - 0.06],
        [inside, 0.03],
        [inside - 0.03, 0.002],
        [0.12, 0.002],
      ],
      flat,
      { orient: false },
    ),
    PALETTE.shellInside,
  );
}

/**
 * One lever turns a rod, and the rod swings two dogs behind wedges on the frame. They sit opposite
 * the hinges and press the leaf on its seal all around.
 */
function addLatch(
  frame: Bench,
  bench: Bench,
  door: { width: number; reach: number; leverAt: number; detail: number },
): void {
  const { width, reach, leverAt, detail } = door;
  const sides = (full: number): number => Math.max(6, Math.round(full * detail));
  const x = width / 2 - 0.085;
  const z = 0.075;
  const p = (dx: number, y: number, dz = 0): Vector3 => new Vector3(x + dx, y, z + dz);
  bench.add(
    'fittings',
    rod(p(0, -reach - 0.075), p(0, reach + 0.075), 0.017, sides(14)),
    PALETTE.steel,
  );
  for (const y of [-reach + 0.16, reach - 0.16]) {
    bench.add('hard', softBox([0.075, 0.09, 0.09], [x, y, 0.055], 0.016), PALETTE.fitting);
  }
  for (const y of [-reach, reach]) {
    bench.add('fittings', rod(p(0, y - 0.045), p(0, y + 0.045), 0.032, sides(18)), PALETTE.steel);
    bench.add(
      'fittings',
      softBox([0.19, 0.05, 0.026], [x + 0.095, y, z + 0.035], 0.01),
      PALETTE.steel,
    );
    // The wedge on the frame, on which the dog slides up.
    frame.add(
      'hard',
      softBox([0.085, 0.13, 0.04], [x + 0.158, y, 0.078], 0.012, [0, -0.12, 0], 2),
      PALETTE.fitting,
    );
    for (const side of [-1, 1])
      frame.add(
        'fittings',
        stud(new Vector3(x + 0.158, y + side * 0.046, 0.094), OUT, 0.011, 0.007),
        PALETTE.steel,
      );
  }
  bench.add(
    'fittings',
    rod(p(0, leverAt - 0.05), p(0, leverAt + 0.05), 0.036, sides(18)),
    PALETTE.steel,
  );
  const arm = (
    [
      [0, 0],
      [-0.03, 0.035],
      [-0.045, 0.046],
      [-0.07, 0.053],
      [-0.14, 0.055],
      [-0.36, 0.055],
    ] as const
  ).map(([dx, dz]) => p(dx, leverAt, dz));
  bench.add('fittings', rope(arm, 0.013, sides(12)), PALETTE.steel);
  const sleeve = [-0.15, -0.153, -0.165, -0.36, -0.372, -0.38].map((dx) => p(dx, leverAt, 0.055));
  bench.add(
    'grip',
    rope(sleeve, (u) => (u < 0.1 || u > 0.95 ? 0.014 : 0.022), sides(16)),
    PALETTE.rubber,
  );
}
