import { BufferGeometry, type Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, loftLoops, type Paint, type PartBin } from '../../kit/shapes';
import { AXLE_HEIGHT, TREAD, WHEEL } from './form';

/**
 * A wheel for no air: a hub, two rows of swept leaf springs, and a band of overlapping plates
 * between two rolled rims. Under load the springs give, so the band lies flat on hard ground.
 */
export interface WheelPlace {
  center: Vector3;
  /** Direction along the axle, away from the vehicle. */
  outward: Vector3;
  /** How far below the axle the ground stops the band; nothing for a wheel that hangs free. */
  groundBelow?: number;
  roll: number;
  dust: number;
  wear: number;
  /** The spare is only the wheel; motors stay on the axles. */
  hasMotor?: boolean;
}

const LEAVES = 10;
const BAND = 0.034;
/** Middle of each row of leaves, from the middle of the wheel. */
const ROW = 0.104;
const LEAF_WIDTH = 0.088;

const smoothMin = (a: number, b: number, softness: number): number => {
  const h = Math.max(softness - Math.abs(a - b), 0) / softness;
  return Math.min(a, b) - h * h * softness * 0.25;
};

/** Angle from straight down, between -PI and PI. */
const fromDown = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/**
 * How far the ground presses the band toward the hub at an angle from straight down, in meters.
 * The length of the band does not change, so what the flat takes away swells out on both sides.
 */
function pressedAt(angle: number, groundBelow: number | undefined): number {
  if (groundBelow === undefined || groundBelow > WHEEL.radius || Math.cos(angle) < 0.4) return 0;
  const a = Math.abs(fromDown(angle));
  const swollen = WHEEL.radius + 0.006 * Math.exp(-(((a - 0.36) / 0.15) ** 2));
  return WHEEL.radius - smoothMin(swollen, groundBelow / Math.cos(angle), 0.03);
}

/** Angles around the band, closer together where it leaves the ground. */
const AROUND: readonly number[] = Array.from({ length: 76 }, (_, i) => {
  const a = -Math.PI + (i / 76) * Math.PI * 2;
  return a - 0.42 * Math.sin(a) * Math.exp(-((a / 1.1) ** 2));
});

/** A bolt head with six flat faces. Wheels have hundreds, so it is only what one sees of it. */
function nut(at: Vector3, axis: Vector3, radius: number, height: number): BufferGeometry {
  const aside = new Vector3(axis.y, axis.z, axis.x).cross(axis).normalize();
  const other = axis.clone().cross(aside);
  const corner = (i: number, h: number): Vector3 =>
    at
      .clone()
      .addScaledVector(aside, Math.cos((i * Math.PI) / 3) * radius)
      .addScaledVector(other, Math.sin((i * Math.PI) / 3) * radius)
      .addScaledVector(axis, h);
  const top = at.clone().addScaledVector(axis, height);
  const points = Array.from({ length: 6 }, (_, i) => {
    const [a, b, c, d] = [corner(i, 0), corner(i + 1, 0), corner(i + 1, height), corner(i, height)];
    return [a, b, c, a, c, d, d, c, top];
  }).flat();
  const geometry = new BufferGeometry().setFromPoints(points);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A block between two radii, two angles, and two places along the axle, with flat faces. The face
 * that lies on the drum (`hub`) or on the band (`band`) is left out.
 */
function block(
  at: (r: number, angle: number, z: number) => Vector3,
  [r0, r1]: readonly [number, number],
  [a0, a1]: readonly [number, number],
  [z0, z1]: readonly [number, number],
  liesOn: 'hub' | 'band',
): BufferGeometry {
  const p = (i: number): Vector3 => at(i & 1 ? r1 : r0, i & 2 ? a1 : a0, i & 4 ? z1 : z0);
  const faces = [
    liesOn === 'hub' ? [1, 3, 7, 5] : [0, 4, 6, 2],
    [2, 6, 7, 3],
    [0, 1, 5, 4],
    [4, 5, 7, 6],
    [0, 2, 3, 1],
  ] as const;
  const points = faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].map(p));
  const geometry = new BufferGeometry().setFromPoints(points);
  geometry.computeVertexNormals();
  return geometry;
}

export function addWheel(parts: PartBin, place: WheelPlace): void {
  const { center, outward, groundBelow, roll } = place;
  const up = new Vector3(0, 1, 0);
  const forward = up.clone().cross(outward).normalize();
  // The tread points the same way on both sides of the vehicle, so it is mirrored on one.
  const hand = forward.x < 0 ? -1 : 1;
  const { radius, width, hub } = WHEEL;
  /** Radius, angle on the wheel (0 is down before it rolls), and distance outward from its middle. */
  const at = (r: number, angle: number, z: number): Vector3 => {
    const a = angle + roll;
    const share = Math.max(0, (r - hub) / (radius - hub));
    const pressed = pressedAt(a, groundBelow);
    const reach = r - pressed * share ** 1.4;
    return center
      .clone()
      .addScaledVector(up, -Math.cos(a) * reach)
      .addScaledVector(forward, Math.sin(a) * reach)
      .addScaledVector(outward, z * (1 + 6 * Math.max(0, pressed) * share ** 3));
  };
  const ring = (r: number, z: number, sides: number): Vector3[] =>
    Array.from({ length: sides }, (_, i) => at(r, (i / sides) * Math.PI * 2, z));
  const hoop = (r: number, z: number): Vector3[] => AROUND.map((a) => at(r, a - roll, z));
  const lathe = (
    outline: readonly (readonly [number, number])[],
    sides: number,
    paint: Paint,
  ): void => {
    parts.add(
      'hard',
      loftLoops(
        outline.map(([r, z]) => ring(r, z, sides)),
        { orient: false },
      ),
      paint,
    );
  };

  // Dust stays in the band and is rubbed off the cleats.
  const band = blend(PALETTE.fitting, PALETTE.canvasSoil, 0.05 + place.dust * 0.22);
  const cleat = shade(
    blend(PALETTE.steel, PALETTE.canvasSoil, 0.12 + place.dust * 0.3),
    0.78 + place.wear * 0.3,
  );
  // Two rolled rims, thick as a thumb, joined by the sheet that carries the plates.
  const half = width / 2;
  const rim = [
    [0.003, half - 0.016],
    [0.001, half - 0.004],
    [-0.012, half],
    [-0.038, half],
    [-BAND, half - 0.024],
  ] as const;
  // The rim toward the vehicle is seen from farther away and gets fewer steps.
  const far = [rim[4], rim[2], rim[0]].map(([r, z]) => [r, -z] as const);
  const section = [...rim, ...far, rim[0]];
  parts.add(
    'hard',
    gridSurface(
      section.map(([r, z]) => hoop(radius + r, z)),
      { closed: true },
    ),
    (_p, _n, index) => {
      const [r, z] = section[Math.floor(index / AROUND.length)]!;
      // The rims are worn bright where they run through gravel.
      return Math.abs(z) > half - 0.015 && r > -0.02 ? shade(band, 1.1) : band;
    },
  );
  addPlates(parts, at, hand, band, cleat);

  addLeaves(parts, at, hoop, { hand, outward, center });
  addHub(parts, at, lathe, outward);
  if (place.hasMotor ?? true) addMotor(parts, at, lathe, outward);
}

/**
 * Two rows of leaf springs that stand behind each other, so that they read as one pattern. Each
 * leaf sits in a clamp on the drum, sweeps round until it runs along the band, and is held there
 * by a plate with a bolt.
 */
function addLeaves(
  parts: PartBin,
  at: (r: number, angle: number, z: number) => Vector3,
  hoop: (r: number, z: number) => Vector3[],
  options: { hand: number; outward: Vector3; center: Vector3 },
): void {
  const { hand, outward, center } = options;
  const { radius, hub } = WHEEL;
  // Glass fiber, sand-colored as the webbing.
  const paint: Paint = (p) => {
    const r = p.distanceTo(center) / radius;
    // Where a leaf goes into its clamp it lies in shade.
    return shade(PALETTE.ballast, 0.6 + 0.45 * Math.min(1, Math.max(0, (r - 0.46) * 4)));
  };
  const seat = radius - BAND;
  for (const side of [1, -1]) {
    const isOuter = side > 0;
    const [z0, z1] = [side * ROW - LEAF_WIDTH / 2, side * ROW + LEAF_WIDTH / 2];
    // The rim band under the feet.
    if (isOuter)
      parts.add(
        'hard',
        gridSurface(
          [
            [0, z0 - 0.012],
            [0.006, z0 - 0.008],
            [0.006, z1 + 0.008],
            [0, z1 + 0.012],
          ].map(([d, z]) => hoop(seat - d!, z!)),
          { closed: true },
        ),
        PALETTE.fitting,
      );
    for (let i = 0; i < LEAVES; i += 1) {
      const root = (i / LEAVES) * Math.PI * 2;
      parts.add('hard', leafSpring(at, root, side * ROW, hand, isOuter), paint);
      const end = root + hand * SWEEP;
      parts.add(
        'hard',
        block(
          at,
          [hub - 0.01, hub + 0.03],
          [root - 0.1, root + 0.115],
          [z0 - 0.007, z1 + 0.007],
          'hub',
        ),
        PALETTE.shellDark,
      );
      // The folded foot lies on the band, and a plate with a bolt presses it down.
      parts.add(
        'hard',
        block(at, [seat - 0.017, seat - 0.001], [end - 0.075, end + 0.075], [z0, z1], 'band'),
        shade(PALETTE.ballast, 0.95),
      );
      // Behind the outer row nobody sees the plates and the bolts of the inner one.
      if (!isOuter) continue;
      parts.add(
        'hard',
        block(
          at,
          [seat - 0.024, seat - 0.015],
          [end - 0.034, end + 0.034],
          [z0 + 0.012, z1 - 0.012],
          'band',
        ),
        PALETTE.fitting,
      );
      const inward = at(seat - 0.1, end, 0)
        .sub(at(seat, end, 0))
        .normalize();
      parts.add(
        'fittings',
        nut(at(seat - 0.023, end, side * ROW), inward, 0.014, 0.01),
        PALETTE.steel,
      );
      parts.add(
        'fittings',
        nut(at(hub + 0.007, root, z1 + 0.006), outward, 0.009, 0.008),
        PALETTE.steel,
      );
    }
  }
}

/** Angle from the clamp of a leaf on the drum to its foot on the band. */
const SWEEP = 0.86;

/** A leaf that leaves the drum upright, bends round, and lies down on the band. */
function leafSpring(
  at: (r: number, angle: number, z: number) => Vector3,
  root: number,
  z: number,
  hand: number,
  isOuter: boolean,
): BufferGeometry {
  const [from, to] = [WHEEL.hub - 0.012, WHEEL.radius - BAND - 0.0095];
  const steps = isOuter ? 17 : 10;
  // A quarter of an ellipse in radius and angle: square to the drum, then along the band.
  const line = Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * (Math.PI / 2);
    return {
      r: from + (to - from) * Math.sin(t) ** 1.12,
      a: hand * SWEEP * (1 - Math.cos(t)),
      t: i / steps,
    };
  });
  const half = LEAF_WIDTH / 2;
  // Rounded edges on the row that is seen; the one behind it shows only its faces.
  const outline = isOuter
    ? ([
        [half - 0.005, 1],
        [half, 0],
        [half - 0.005, -1],
        [-half, -1],
        [-half, 1],
      ] as const)
    : ([
        [half, 1],
        [half, -1],
        [-half, -1],
        [-half, 1],
      ] as const);
  const loops: Vector3[][] = outline.map(() => []);
  line.forEach(({ r, a, t }, i) => {
    const before = line[Math.max(0, i - 1)]!;
    const after = line[Math.min(steps, i + 1)]!;
    const [along, around] = [after.r - before.r, (after.a - before.a) * r];
    const length = Math.hypot(along, around);
    const thick = 0.0125 - 0.005 * t;
    outline.forEach(([w, side], corner) => {
      const b = side * thick;
      loops[corner]!.push(
        at(r - (b * around) / length, root + a + (b * along) / length / r, z + w),
      );
    });
  });
  return loftLoops([...loops, loops[0]!], { closed: false });
}

/**
 * The tread: plates that overlap like scales, each with one cleat pressed out of the same sheet.
 * Plate and cleat are one surface, so nothing can lie loose or fight for the same place.
 */
function addPlates(
  parts: PartBin,
  at: (r: number, angle: number, z: number) => Vector3,
  hand: number,
  band: Color,
  cleat: Color,
): void {
  const { plates, slant, across } = TREAD;
  for (let i = 0; i < plates; i += 1)
    for (const side of [-1, 1]) {
      const start = i + (side > 0 ? 0.5 : 0);
      // The row toward the vehicle is seen from farther away and keeps only the shape of the cleat.
      const along = TREAD.along.filter((_, k) => side > 0 || (k !== 1 && k !== 4));
      const rows = across.map(({ z, pressed }) =>
        along.map(([u, lift, isCleat]) =>
          at(
            WHEEL.radius +
              (isCleat ? 0.003 + (lift - 0.003) * pressed : lift) -
              (z < 0.01 ? 0.004 : 0),
            hand * (((start + u) / plates) * Math.PI * 2 + (z * slant) / WHEEL.radius),
            side * z,
          ),
        ),
      );
      parts.add('hard', gridSurface(rows, { flip: side * hand < 0 }), (_p, _n, index) => {
        const column = index % along.length;
        const { pressed } = across[Math.floor(index / along.length)]!;
        if (along[column]![2] && pressed > 0) return cleat;
        // The joint lies in the shade of the next plate.
        return shade(band, along[column]![1] < 0 ? 0.4 : 1.12);
      });
    }
}

function addHub(
  parts: PartBin,
  at: (r: number, angle: number, z: number) => Vector3,
  lathe: (outline: readonly (readonly [number, number])[], sides: number, paint: Paint) => void,
  outward: Vector3,
): void {
  const { hub } = WHEEL;
  // The drum that holds the leaves, and a pressed cover with a rim like the crate's.
  lathe(
    [
      [hub, -0.16],
      [hub, 0.146],
      [hub - 0.006, 0.156],
      [hub - 0.018, 0.16],
      [hub - 0.04, 0.16],
    ],
    44,
    PALETTE.shellDark,
  );
  lathe(
    [
      [hub - 0.04, 0.16],
      [hub - 0.055, 0.146],
      [0.115, 0.138],
      [0.098, 0.152],
      [0.092, 0.196],
      [0.084, 0.206],
      [0.07, 0.208],
      [0.001, 0.208],
    ],
    32,
    PALETTE.shell,
  );
  for (let i = 0; i < 6; i += 1)
    parts.add(
      'fittings',
      nut(at(0.148, ((i + 0.5) / 6) * Math.PI * 2, 0.139), outward, 0.017, 0.018),
      PALETTE.steel,
    );
}

/**
 * The motor behind the drum: a flange, a round can, and a boot over the joint to the upright. It
 * stands in the shade between wheel and frame, so it has few steps.
 */
function addMotor(
  parts: PartBin,
  at: (r: number, angle: number, z: number) => Vector3,
  lathe: (outline: readonly (readonly [number, number])[], sides: number, paint: Paint) => void,
  outward: Vector3,
): void {
  lathe(
    [
      [WHEEL.hub, -0.16],
      [0.208, -0.172],
      [0.2, -0.19],
      [0.156, -0.19],
      [0.156, -0.25],
      [0.09, -0.256],
    ],
    22,
    PALETTE.shell,
  );
  lathe(
    [
      [0.092, -0.254],
      [0.092, -0.262],
      [0.07, -0.274],
      [0.086, -0.288],
      [0.06, -0.304],
      [0.06, -0.33],
    ],
    12,
    PALETTE.rubber,
  );
  for (let i = 0; i < 8; i += 1)
    parts.add(
      'fittings',
      nut(at(0.183, (i / 8) * Math.PI * 2, -0.189), outward.clone().negate(), 0.012, 0.01),
      PALETTE.steel,
    );
}

/**
 * Where the ground stops the band, below the axle. Hard ground is met by the cleats, which bite a
 * little, and the leaves give. Loose soil gives before they do, so there the wheel stays round.
 */
export const groundBelowAxle = (footing: Footing): number =>
  footing === 'soil' ? Infinity : AXLE_HEIGHT - 0.0105;
