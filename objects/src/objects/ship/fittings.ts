import { ExtrudeGeometry, Path, Shape, Vector3 } from 'three';
import { Bench, bolt } from '../../kit/hard-space';
import { PALETTE } from '../../kit/palette';
import { button, type PartBin, rod, rope, smoothstep, softBox } from '../../kit/shapes';
import { deltaRing, type Spot, stay, type StrapRing } from '../../kit/soft-parts';
import { at3 } from './layout';

/** An ear welded to a bolted plate, with a ring in its hole. Returns the bar of the ring. */
export function eyePlate(
  parts: PartBin,
  options: {
    at: Vector3;
    /** Direction out of the face that the plate is bolted to. */
    facing: Vector3;
    pull: Vector3;
    across: Vector3;
    strapWidth?: number;
    /** 1 fits a strap; a rope that carries a crate needs more. */
    scale?: number;
    ringMeters?: number;
    detail?: number;
  },
): StrapRing {
  const { at, facing, pull, across, strapWidth = 0.05, scale = 1, detail = 0.5 } = options;
  const bench = new Bench(parts, { at: { position: at, facing, up: across } });
  const s = scale;
  bench.add('hard', softBox([0.068 * s, 0.15 * s, 0.014], [0, 0, 0.006], 0), PALETTE.fitting);
  for (const y of [-0.053, 0.053])
    bench.add('fittings', bolt(0, y * s, 0.013, 0.012 * s), PALETTE.steel);
  const [r, stand] = [0.026 * s, 0.046 * s];
  const ear = new Shape();
  ear.moveTo(-r * 1.3, 0);
  ear.lineTo(r * 1.3, 0);
  ear.lineTo(r, stand);
  ear.absarc(0, stand, r, 0, Math.PI, false);
  ear.closePath();
  const hole = new Path();
  hole.absarc(0, stand, 0.0125 * s, 0, Math.PI * 2, true);
  ear.holes.push(hole);
  const plate = new ExtrudeGeometry(ear, {
    depth: 0.012 * s,
    bevelEnabled: false,
    curveSegments: 5,
  });
  // The outline lies in the plane that is square to the bar of the ring.
  plate
    .translate(0, 0, -0.006 * s)
    .rotateX(Math.PI / 2)
    .translate(0, 0, 0.01);
  bench.add('hard', plate, PALETTE.fitting);
  return deltaRing(parts, {
    foot: at.clone().addScaledVector(facing.clone().normalize(), stand + 0.01),
    pull,
    across,
    strapWidth,
    heightMeters: options.ringMeters ?? 0.078 * s,
    wireRadius: 0.0085 * s,
    detail,
  });
}

/** A rope that is pinned to a ring at both ends, so that the force runs through without a gap. */
export function tie(
  parts: PartBin,
  a: StrapRing,
  b: StrapRing,
  options: { radiusMeters?: number; screwMeters?: number; detail?: number } = {},
): void {
  const { radiusMeters = 0.02, screwMeters = 0, detail = 0.5 } = options;
  const middle = a.center.clone().lerp(b.center, 0.5);
  stay(parts, middle, a, { radiusMeters, screwMeters, detail });
  stay(parts, middle, b, { radiusMeters, screwMeters: 0, detail });
}

/**
 * Leads a strap in four steps from the end of its path to a hand's width before its ring. The kit
 * bends the last part finely, which a straight run of a meter or more does not need.
 */
export function leadTo(path: readonly Spot[], ring: StrapRing, bendMeters: number): Spot[] {
  const last = path[path.length - 1]!;
  const before = path[path.length - 2]!;
  const reach = last.point.distanceTo(ring.center);
  if (reach < 0.5) return [...path];
  const leaving = last.point.clone().sub(before.point).normalize();
  const bend = last.point.clone().addScaledVector(leaving, bendMeters);
  const startSide = leaving.clone().cross(last.normal).normalize();
  const endSide = ring.across.clone();
  if (endSide.dot(startSide) < 0) endSide.negate();
  const steps = 4;
  const lead = Array.from({ length: steps }, (_, i): Spot => {
    const u = ((i + 1) / steps) * (1 - 0.26 / reach);
    const tangent = bend
      .clone()
      .sub(last.point)
      .multiplyScalar(1 - u)
      .addScaledVector(ring.center.clone().sub(bend), u)
      .normalize();
    const point = last.point
      .clone()
      .multiplyScalar((1 - u) ** 2)
      .addScaledVector(bend, 2 * u * (1 - u))
      .addScaledVector(ring.center, u * u);
    const side = startSide.clone().lerp(endSide, smoothstep(0, 1, u));
    return { point, normal: side.cross(tangent).normalize() };
  });
  return [...path, ...lead];
}

const SHEAVE = 0.1;

/**
 * The hook block: both falls of the rope run around one sheave between two cheeks. Returns the
 * inside of the hook. `at` is the axle.
 */
export function hookBlock(parts: PartBin, at: Vector3, ropeTop: number): Vector3 {
  const x = at3(1, 0, 0);
  const move = (dx: number, dy: number, dz = 0): Vector3 => at.clone().add(at3(dx, dy, dz));
  for (const side of [-1, 1]) {
    parts.add(
      'hard',
      softBox([0.022, 0.36, 0.25], move(side * 0.052, -0.03).toArray(), 0.0105, [0, 0, 0], 2),
      PALETTE.fitting,
    );
    parts.add(
      'fittings',
      button(move(side * 0.062, 0), x.clone().multiplyScalar(side), 0.036, 0.018, 20),
      PALETTE.steel,
    );
    parts.add(
      'fittings',
      rod(move(0, 0, side * SHEAVE), at3(at.x, ropeTop, at.z + side * SHEAVE), 0.016, 12),
      PALETTE.webbing,
    );
    parts.add(
      'fittings',
      rod(move(side * 0.018, 0), move(side * 0.034, 0), SHEAVE + 0.02, 28),
      PALETTE.steel,
    );
  }
  parts.add('fittings', rod(move(-0.018, 0), move(0.018, 0), SHEAVE - 0.012, 20), PALETTE.steel);
  // The hook turns in a collar at the foot of the block.
  parts.add('hard', softBox([0.13, 0.07, 0.13], move(0, -0.2).toArray(), 0.02), PALETTE.fitting);
  parts.add('fittings', rod(move(0, -0.27), move(0, -0.2), 0.034, 20), PALETTE.steel);
  const eye = move(0, -0.4);
  const bend = Array.from({ length: 19 }, (_, i) => {
    const angle = Math.PI / 2 - (i / 18) * Math.PI * 1.55;
    return eye.clone().add(at3(0, Math.sin(angle) * 0.07, Math.cos(angle) * 0.07));
  });
  parts.add(
    'fittings',
    rope([move(0, -0.25), move(0, -0.3), ...bend], (t) => 0.024 - 0.012 * t * t, 12),
    PALETTE.steel,
  );
  return eye;
}
