import { ExtrudeGeometry, Path, Shape, ShapeGeometry, Vector2, Vector3 } from 'three';
import { Bench, bolt, flat, type PartOptions, smoothTurned, stepsFor } from './hard-space';
import { PALETTE, shade, wornEdges } from './palette';
import {
  loftLoops,
  type Paint,
  type PartBin,
  place,
  profileRing,
  type RingShape,
  rod,
  rope,
  roundedRectangle,
  softBox,
} from './shapes';

/** An opening or a pressed field in the flat part of a side wall. */
export interface WallCut {
  /** Middle, along the depth and up, from the middle of the crate. */
  z: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  /** A pressed field stiffens the sheet. Otherwise the cut is an open hole for the caller. */
  isField?: boolean;
}

/** A flat pressure wall across the crate. */
export interface Bulkhead {
  /** Its front face, measured from the front lip. */
  at: number;
  /** Outline of its opening from the middle of the crate, for example `doorHole()` moved in place. */
  hole?: readonly Vector2[];
}

export interface CrateShellOptions extends PartOptions {
  width: number;
  height: number;
  /** Along z, from lip to lip. */
  depth: number;
  /** 0.2 to 0.3 for the family look. */
  radius?: number;
  wall?: number;
  front?: 'open' | 'closed' | 'none';
  /** 'none' leaves an end to the caller, for example to round it over. */
  back?: 'open' | 'closed' | 'none';
  /** How deep the pale lining runs behind an open end. Two open ends are lined all through. */
  recess?: number;
  bulkhead?: Bulkhead;
  /** Cuts in the walls at +x and -x. They must stay between the rounded corners. */
  right?: readonly WallCut[];
  left?: readonly WallCut[];
  /** Places along the depth of raised hoops that take lashings. */
  hoops?: readonly number[];
  hoopHalfWidth?: number;
  paint?: Paint;
  rimPaint?: Paint;
  /** Below 1 round corners get fewer steps, for a crate that stands in a town of many. */
  detail?: number;
}

/** The same rims with few faces. */
const PLAIN_RIM = (wall: number): [number, number][] => [
  [0, -0.13],
  [0.028, -0.11],
  [0.024, 0],
  [-wall, 0],
  [-wall, -0.1],
];
const PLAIN_END: [number, number][] = [
  [0, -0.03],
  [-0.03, 0.012],
  [-0.1, 0.014],
  [-0.13, -0.031],
];

/** The rounded crate, its axis along z. Origin: its middle. */
export function crateShell(parts: PartBin, options: CrateShellOptions): void {
  const { width, height, depth, radius = 0.28, wall = 0.13, hoops = [] } = options;
  const { front = 'open', back = 'closed', hoopHalfWidth = 0.06, bulkhead } = options;
  const { paint = PALETTE.shell, rimPaint = wornEdges(PALETTE.shellDark) } = options;
  const { detail = 1 } = options;
  // In a town of many, only the turns stay that one sees from the street.
  const isPlain = detail < 0.5;
  const recess = options.recess ?? (front === 'open' && back === 'open' ? depth / 2 : 0.6);
  const bench = new Bench(parts, options);
  const steps = Math.max(3, Math.round(stepsFor(radius) * detail));
  const shape: RingShape = { width, height, radius, cornerSteps: steps };
  const half = depth / 2;
  const [openCut, closedCut] = [half - 0.13, half - 0.03];

  for (const [side, kind] of [
    [1, front],
    [-1, back],
  ] as const) {
    if (kind === 'none') continue;
    // The far end is the near end turned around, so both keep their outlines facing outward.
    const at = (x: number, y: number, z: number): Vector3 =>
      new Vector3(x * side, y, side * (half + z));
    if (kind === 'open') {
      bench.add(
        'hard',
        profileRing(
          shape,
          isPlain
            ? PLAIN_RIM(wall)
            : [
                [0, -0.13],
                [0.028, -0.115],
                [0.028, -0.024],
                [0.022, -0.007],
                [0.008, 0],
                [-wall + 0.02, 0],
                [-wall + 0.006, -0.006],
                [-wall, -0.02],
                [-wall, -0.1],
                [0, -0.1],
              ],
          at,
          isPlain ? { orient: false } : { closeProfile: true },
        ),
        rimPaint,
      );
      bench.add(
        'lining',
        profileRing(
          shape,
          [
            [-wall, -0.099],
            [-wall, -recess],
          ],
          at,
          { orient: false },
        ),
        PALETTE.shellInside,
      );
    } else {
      // Pressed in, so that the rim protects the plate.
      bench.add(
        'hard',
        profileRing(
          shape,
          isPlain
            ? PLAIN_END
            : [
                [0, -0.03],
                [-0.012, -0.004],
                [-0.035, 0.012],
                [-0.1, 0.014],
                [-0.13, -0.031],
                [-0.42, -0.031],
              ],
          at,
          { capEnd: true, orient: false },
        ),
        paint,
      );
    }
  }

  const cuts = [
    -(back === 'open' ? openCut : closedCut),
    front === 'open' ? openCut : closedCut,
  ] as const;
  // Top and bottom bend around the corners; the two side walls are flat plates between them.
  const outline = roundedRectangle(width, height, radius, steps);
  const perCorner = steps + 1;
  for (const band of [outline.slice(0, perCorner * 2), outline.slice(perCorner * 2)])
    bench.add(
      'hard',
      loftLoops(
        cuts.map((z) => band.map((p) => new Vector3(p.x, p.y, z))),
        { closed: false, orient: false },
      ),
      paint,
    );
  for (const [side, holes] of [
    [1, options.right ?? []],
    [-1, options.left ?? []],
  ] as const)
    addSideWall(bench, {
      side,
      x: width / 2,
      height: height - radius * 2,
      cuts,
      holes,
      paint,
      detail,
    });

  if (bulkhead) {
    const plate = new Shape(
      roundedRectangle(width - wall * 2 + 0.02, height - wall * 2 + 0.02, radius - wall, steps),
    );
    if (bulkhead.hole) plate.holes.push(new Path([...bulkhead.hole].reverse()));
    bench.add(
      'lining',
      new ExtrudeGeometry(plate, { depth: 0.16, bevelEnabled: false }).translate(
        0,
        0,
        half - bulkhead.at - 0.16,
      ),
      PALETTE.shellInside,
    );
  }
  for (const z of hoops) addHoop(bench, shape, z, hoopHalfWidth, isPlain);
}

function addSideWall(
  bench: Bench,
  side: {
    side: 1 | -1;
    x: number;
    height: number;
    cuts: readonly [number, number];
    holes: readonly WallCut[];
    paint: Paint;
    detail: number;
  },
): void {
  const cornerSteps = Math.max(2, Math.round(14 * side.detail));
  const middle = (side.cuts[0] + side.cuts[1]) / 2;
  const toWall = (x: number, y: number, z: number): Vector3 =>
    new Vector3(side.side * (side.x + z), y, -side.side * x);
  const plate = new Shape(
    roundedRectangle(side.cuts[1] - side.cuts[0], side.height, 0.0006, 1).map((p) =>
      p.add(new Vector2(-side.side * middle, 0)),
    ),
  );
  for (const cut of side.holes)
    plate.holes.push(
      new Path(
        roundedRectangle(cut.width, cut.height, cut.radius, cornerSteps)
          .map((p) => p.add(new Vector2(-side.side * cut.z, cut.y)))
          .reverse(),
      ),
    );
  bench.add(
    'hard',
    place(new ShapeGeometry(plate), [side.side * side.x, 0, 0], [0, (side.side * Math.PI) / 2, 0]),
    side.paint,
  );
  for (const cut of side.holes) {
    if (!cut.isField) continue;
    bench.add(
      'hard',
      profileRing(
        { ...cut, cornerSteps },
        [
          [0, 0],
          [-0.014, -0.006],
          [-0.082, -0.066],
          [-0.1, -0.072],
        ],
        (x, y, z) => toWall(x - side.side * cut.z, y + cut.y, z),
        { capEnd: true, orient: false },
      ),
      (position, normal, index) => {
        const base =
          typeof side.paint === 'function' ? side.paint(position, normal, index) : side.paint;
        const share = (side.x - Math.abs(position.x)) / 0.072;
        // Paint wears thin on the rim, and the corners at the foot of the bevel lie in shade.
        return shade(base, share < 0.1 ? 1.35 : share < 0.95 ? 0.86 : 1.12);
      },
    );
  }
}

function addHoop(bench: Bench, shape: RingShape, z: number, half: number, isPlain: boolean): void {
  bench.add(
    'hard',
    profileRing(
      shape,
      isPlain
        ? [
            [-0.01, z - half],
            [0.032, z - half + 0.008],
            [0.032, z + half - 0.008],
            [-0.01, z + half],
          ]
        : [
            [-0.01, z - half],
            [0.024, z - half + 0.003],
            [0.032, z - half + 0.012],
            [0.032, z + half - 0.012],
            [0.024, z + half - 0.003],
            [-0.01, z + half],
          ],
      flat,
      isPlain ? { orient: false } : { closeProfile: true },
    ),
    PALETTE.shellDark,
  );
}

export interface RadiatorOptions extends PartOptions {
  width: number;
  height: number;
  /** How far the fins stand out. */
  depth?: number;
  pitch?: number;
}

/** Fins between two header pipes that carry heat out of a crate. Origin: its middle, on the wall. */
export function radiator(parts: PartBin, options: RadiatorOptions): void {
  const { width, height, depth = 0.13, pitch = 0.085 } = options;
  const bench = new Bench(parts, options);
  const pipe = 0.042;
  const axis = 0.02 + depth / 2;
  const headerAt = height / 2 - pipe;
  const inner = width - 0.27;
  const count = Math.round(inner / pitch);
  const finHeight = headerAt * 2 - pipe * 1.2;
  for (let i = 0; i <= count; i += 1) {
    const x = (i / count - 0.5) * inner;
    // Pale fins shed heat and stay cool in the sun. They darken toward the wall, so gaps read.
    bench.add('hard', softBox([0.02, finHeight, depth], [x, 0, axis], 0.0085), (position) =>
      shade(PALETTE.shellInside, 0.42 + 0.68 * Math.min(1, position.z / (depth * 0.9))),
    );
    // Each fin carries a tube from header to header.
    if (i < count)
      bench.add(
        'fittings',
        rod(
          new Vector3(x + inner / count / 2, -headerAt, axis - depth * 0.18),
          new Vector3(x + inner / count / 2, headerAt, axis - depth * 0.18),
          0.011,
          7,
        ),
        shade(PALETTE.steel, 0.8),
      );
  }
  for (const side of [-1, 1]) {
    const y = side * headerAt;
    const end = width / 2;
    bench.add(
      'hard',
      rod(new Vector3(-end + 0.03, y, axis), new Vector3(end - 0.03, y, axis), pipe, 24),
      PALETTE.shellDark,
    );
    for (const hand of [-1, 1]) {
      // Round caps, and the clamps that hold the headers to the wall.
      bench.add(
        'hard',
        place(
          smoothTurned(
            [
              [pipe, -0.002],
              [pipe * 0.94, 0.014],
              [pipe * 0.7, 0.026],
              [pipe * 0.36, 0.032],
              [0.001, 0.033],
            ],
            24,
          ),
          [hand * (end - 0.031), y, axis],
          [0, (hand * Math.PI) / 2, 0],
        ),
        PALETTE.shellDark,
      );
      const x = hand * (end - 0.09);
      bench.add(
        'hard',
        softBox(
          [0.05, pipe * 2 + 0.024, axis + pipe * 0.4],
          [x, y, (axis + pipe * 0.4) / 2],
          0.012,
        ),
        PALETTE.fitting,
      );
      bench.add(
        'hard',
        softBox([0.05, pipe * 2 + 0.11, 0.016], [x, y, 0.007], 0.009),
        PALETTE.fitting,
      );
      for (const dy of [-1, 1])
        bench.add('fittings', bolt(x, y + dy * (pipe + 0.034), 0.015, 0.011), PALETTE.steel);
    }
    // Hot coolant enters above on one side and leaves cooled below on the other.
    const x = side * (end - 0.2);
    const outward = side * (pipe + 0.075);
    bench.add(
      'fittings',
      rope(
        [
          new Vector3(x, y, axis),
          new Vector3(x, y + outward - side * 0.035, axis),
          new Vector3(x, y + outward - side * 0.01, axis - 0.01),
          new Vector3(x, y + outward, axis - 0.035),
          new Vector3(x, y + outward, -0.02),
        ],
        0.019,
        12,
      ),
      PALETTE.steel,
    );
    bench.add(
      'fittings',
      rod(
        new Vector3(x, y + side * pipe, axis),
        new Vector3(x, y + side * (pipe + 0.02), axis),
        0.029,
        6,
      ),
      PALETTE.steel,
    );
    bench.add(
      'fittings',
      rod(new Vector3(x, y + outward, -0.004), new Vector3(x, y + outward, 0.012), 0.036, 24),
      PALETTE.steel,
    );
  }
}
