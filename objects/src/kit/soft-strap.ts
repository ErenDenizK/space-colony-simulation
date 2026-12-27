import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, shade } from './palette';
import {
  button,
  loftLoops,
  orientOutward,
  type PartBin,
  rod,
  rope,
  smoothstep,
  softBox,
} from './shapes';

/** A place on a surface. The normal points away from it, toward the viewer. */
export interface Spot {
  point: Vector3;
  normal: Vector3;
}

/** The bar a strap runs around: middle, direction, and thickness. */
export interface StrapRing {
  center: Vector3;
  across: Vector3;
  wireRadius: number;
}

interface Frame {
  origin: Vector3;
  side: Vector3;
  up: Vector3;
}

/** Sweeps an outline of [sideways, up] points along frames and closes both ends. */
export function sweepFrames(
  frames: readonly Frame[],
  outline: readonly (readonly [number, number])[],
  closed = false,
): BufferGeometry {
  const at = (frame: Frame, [a, b]: readonly [number, number]): Vector3 =>
    frame.origin.clone().addScaledVector(frame.side, a).addScaledVector(frame.up, b);
  const run = closed ? [...frames, frames[0]!] : frames;
  const loops = [...outline, outline[0]!].map((corner) => run.map((frame) => at(frame, corner)));
  const parts = [loftLoops(loops, { closed: false, orient: false })];
  if (!closed)
    for (const [frame, reverse] of [
      [frames[0]!, false],
      [frames[frames.length - 1]!, true],
    ] as const) {
      const ring = outline.map((corner) => at(frame, corner));
      const cap = new BufferGeometry().setFromPoints(reverse ? ring.reverse() : ring);
      cap.setIndex(ring.slice(2).flatMap((_, i) => [0, i + 1, i + 2]));
      cap.computeVertexNormals();
      parts.push(cap);
    }
  return orientOutward(mergeGeometries(parts));
}

/** Direction of travel at each point of a path. */
export function tangentsOf(points: readonly Vector3[], closed = false): Vector3[] {
  const count = points.length;
  return points.map((_, index) => {
    const before = points[closed ? (index + count - 1) % count : Math.max(0, index - 1)]!;
    const after = points[closed ? (index + 1) % count : Math.min(count - 1, index + 1)]!;
    return after.clone().sub(before).normalize();
  });
}

function framesOf(path: readonly Spot[]): Frame[] {
  const tangents = tangentsOf(path.map(({ point }) => point));
  return path.map(({ point, normal }, index) => ({
    origin: point,
    side: tangents[index]!.clone().cross(normal).normalize(),
    up: normal,
  }));
}

/** Woven tape with soft edges and closed ends. The path is its lower face. */
export function ribbon(path: readonly Spot[], width: number, thickness: number): BufferGeometry {
  const half = width / 2;
  const edge = thickness * 0.3;
  return sweepFrames(framesOf(path), [
    [half - edge, 0],
    [half, edge],
    [half, thickness - edge],
    [half - edge, thickness],
    [edge - half, thickness],
    [-half, thickness - edge],
    [-half, edge],
    [edge - half, 0],
  ]);
}

/** Thread along a path on a surface: short stitches with a ridge, so that each catches light. */
export function stitches(
  parts: PartBin,
  path: readonly Spot[],
  options: {
    /** Moves the row sideways from the path, in meters. */
    sideways?: number;
    /** Height above the path, in meters. */
    above?: number;
    lengthMeters?: number;
    spacingMeters?: number;
    color?: Color;
    group?: string;
  } = {},
): void {
  const {
    sideways = 0,
    above = 0.0005,
    lengthMeters = 0.02,
    spacingMeters = 0.036,
    color = PALETTE.linen,
    group = 'canvas',
  } = options;
  const positions: number[] = [];
  const indices: number[] = [];
  let carried = spacingMeters / 2;
  for (let i = 0; i + 1 < path.length; i += 1) {
    const step = path[i + 1]!.point.clone().sub(path[i]!.point);
    const length = step.length();
    if (length < 1e-6) continue;
    const along = step.divideScalar(length);
    for (; carried < length; carried += spacingMeters) {
      const normal = path[i]!.normal.clone()
        .lerp(path[i + 1]!.normal, carried / length)
        .normalize();
      const across = along.clone().cross(normal).normalize();
      const middle = path[i]!.point.clone()
        .addScaledVector(along, carried)
        .addScaledVector(across, sideways)
        .addScaledVector(normal, above);
      const base = positions.length / 3;
      for (const [a, b, c] of [
        [-0.5, -1, 0],
        [0.5, -1, 0],
        [-0.42, 0, 1],
        [0.42, 0, 1],
        [-0.5, 1, 0],
        [0.5, 1, 0],
      ] as const)
        middle
          .clone()
          .addScaledVector(along, a * lengthMeters)
          .addScaledVector(across, b * 0.0024)
          .addScaledVector(normal, c * 0.0014)
          .toArray(positions, positions.length);
      for (const [a, b, c] of [
        [0, 3, 1],
        [0, 2, 3],
        [2, 5, 3],
        [2, 4, 5],
      ] as const)
        indices.push(base + a, base + b, base + c);
    }
    carried -= length;
  }
  if (positions.length === 0) return;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  parts.add(group, geometry, color);
}

/** Moves geometry built around the origin (x across, y up from the surface, z along) into place. */
function seat(at: Vector3, along: Vector3, normal: Vector3): (g: BufferGeometry) => BufferGeometry {
  const across = normal.clone().cross(along).normalize();
  const up = along.clone().cross(across).normalize();
  const matrix = new Matrix4().makeBasis(across, up, along).setPosition(at);
  return (geometry) => geometry.applyMatrix4(matrix);
}

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** A cam buckle: a steel tray, and an ochre lever that bites the strap. For hand tension. */
export function camBuckle(
  parts: PartBin,
  at: Spot,
  along: Vector3,
  options: { width?: number; group?: string } = {},
): void {
  const { width = 0.07, group = 'fittings' } = options;
  const set = seat(at.point, along, at.normal);
  const side = width / 2 + 0.008;
  for (const x of [-side, side])
    parts.add(group, set(softBox([0.013, 0.036, 0.082], [x, 0.014, 0], 0.009)), PALETTE.steel);
  parts.add(
    group,
    set(softBox([width + 0.02, 0.012, 0.022], [0, 0.0, 0.03], 0.009)),
    PALETTE.steel,
  );
  parts.add(
    group,
    set(rod(v3(-side - 0.009, 0.026, 0.012), v3(side + 0.009, 0.026, 0.012), 0.007, 12)),
    PALETTE.fitting,
  );
  const lever: [number, number, number] = [0.16, 0, 0];
  parts.add(
    group,
    set(softBox([width - 0.002, 0.016, 0.084], [0, 0.031, -0.012], 0.009, lever, 2)),
    PALETTE.accent,
  );
  // The lip under which the thumb goes.
  parts.add(
    group,
    set(softBox([width - 0.002, 0.018, 0.018], [0, 0.042, -0.049], 0.0088, lever, 2)),
    PALETTE.accent,
  );
}

/** A ratchet: two cheeks, the spool with wound webbing, and a lever. For loads that hold a house. */
export function ratchet(
  parts: PartBin,
  at: Spot,
  along: Vector3,
  options: { width?: number; group?: string } = {},
): void {
  const { width = 0.07, group = 'fittings' } = options;
  const set = seat(at.point, along, at.normal);
  const side = width / 2 + 0.011;
  for (const x of [-side, side]) {
    const s = Math.sign(x);
    parts.add(
      group,
      set(softBox([0.012, 0.05, 0.15], [x, 0.026, 0], 0.009, [0, 0, 0], 2)),
      PALETTE.steel,
    );
    // The toothed wheel shows as a round plate on each side of the spool.
    parts.add(
      group,
      set(button(v3(x + s * 0.005, 0.034, 0.045), v3(s, 0, 0), 0.027, 0.009, 24)),
      PALETTE.fitting,
    );
    parts.add(
      group,
      set(button(v3(x + s * 0.012, 0.034, 0.045), v3(s, 0, 0), 0.01, 0.008, 12)),
      PALETTE.steel,
    );
    parts.add(
      group,
      set(softBox([0.009, 0.022, 0.13], [x - s * 0.009, 0.058, -0.018], 0.009, [0.09, 0, 0])),
      PALETTE.steel,
    );
  }
  parts.add(
    group,
    set(rod(v3(-side, 0.034, 0.045), v3(side, 0.034, 0.045), 0.021, 20)),
    shade(PALETTE.webbing, 0.9),
  );
  parts.add(
    group,
    set(rod(v3(-side, 0.026, -0.058), v3(side, 0.026, -0.058), 0.008, 12)),
    PALETTE.steel,
  );
  parts.add(
    group,
    set(softBox([width + 0.012, 0.024, 0.07], [0, 0.066, -0.055], 0.0115, [0.09, 0, 0], 2)),
    PALETTE.accent,
  );
}

/**
 * A forged link, narrow at its foot and as wide as the strap at its head. Returns the head bar for
 * `strap`. `foot` is the point it hangs in, `pull` the direction of the force.
 */
export function deltaRing(
  parts: PartBin,
  options: {
    foot: Vector3;
    pull: Vector3;
    across: Vector3;
    strapWidth?: number;
    heightMeters?: number;
    wireRadius?: number;
    /** 1 for a close look; less for a ring that is only seen from some way off. */
    detail?: number;
    group?: string;
  },
): StrapRing {
  const {
    foot,
    strapWidth = 0.07,
    heightMeters = 0.078,
    wireRadius = 0.0085,
    detail = 1,
    group = 'fittings',
  } = options;
  const bendSteps = Math.max(3, Math.round(7 * detail));
  const pull = options.pull.clone().normalize();
  const across = options.across
    .clone()
    .addScaledVector(pull, -options.across.dot(pull))
    .normalize();
  const head = strapWidth / 2 + 0.005 + wireRadius;
  const corners = [
    [head, heightMeters, 0.018],
    [-head, heightMeters, 0.018],
    [-0.017, 0, 0.016],
    [0.017, 0, 0.016],
  ] as const;
  const path: Vector3[] = [];
  corners.forEach(([x, y, radius], index) => {
    const here = v3(x, y, 0);
    const [bx, by] = corners[(index + 3) % 4]!;
    const [ax, ay] = corners[(index + 1) % 4]!;
    const cut = (toX: number, toY: number): Vector3 => {
      const way = v3(toX, toY, 0).sub(here);
      return here
        .clone()
        .addScaledVector(way.clone().normalize(), Math.min(radius, way.length() / 2.1));
    };
    const [enter, leave] = [cut(bx, by), cut(ax, ay)];
    for (let step = 0; step <= bendSteps; step += 1) {
      const u = step / bendSteps;
      path.push(
        enter
          .clone()
          .multiplyScalar((1 - u) ** 2)
          .addScaledVector(here, 2 * u * (1 - u))
          .addScaledVector(leave, u * u),
      );
    }
  });
  const toSpace = (p: Vector3): Vector3 =>
    foot.clone().addScaledVector(across, p.x).addScaledVector(pull, p.y);
  parts.add(
    group,
    rope(path.map(toSpace), wireRadius, Math.max(6, Math.round(10 * detail)), true),
    PALETTE.steel,
  );
  return { center: toSpace(v3(0, heightMeters, 0)), across, wireRadius };
}

export interface StrapOptions {
  widthMeters?: number;
  thicknessMeters?: number;
  color?: Color;
  group?: string;
  fittingGroup?: string;
  /** Two rows of thread along the edges. Turn off where nobody comes close. */
  stitched?: boolean;
  /** Felt under the strap, in meters, where the surface below is uneven. */
  padMeters?: number;
  /** The strap leaves the surface in a bend, runs around this bar, folds back, and is sewn. */
  ring?: StrapRing;
  /** How far it leaves straight on before it turns to the ring, in meters. */
  bendMeters?: number;
  foldBackMeters?: number;
  buckle?: 'cam' | 'ratchet';
  /** Distance of the buckle from the end of the strap, in meters. */
  buckleMeters?: number;
}

/** Webbing along a path on a surface, with stitches, and with a sewn loop where it ends in a ring. */
export function strap(parts: PartBin, path: readonly Spot[], options: StrapOptions = {}): void {
  const {
    widthMeters: width = 0.07,
    thicknessMeters: thickness = 0.01,
    color = PALETTE.webbing,
    group = 'canvas',
    fittingGroup = 'fittings',
    stitched = true,
    padMeters = 0,
    ring,
    foldBackMeters = 0.17,
    buckle,
    buckleMeters = 0.36,
  } = options;
  const main: Spot[] = path.map(({ point, normal }) => ({
    point: point.clone(),
    normal: normal.clone().normalize(),
  }));
  if (padMeters > 0)
    parts.add(
      group,
      // Only its plain sides show below the strap.
      sweepFrames(
        framesOf(
          main.map(({ point, normal }) => ({
            point: point.clone().addScaledVector(normal, -padMeters),
            normal,
          })),
        ),
        [
          [width / 2 - 0.004, 0],
          [width / 2 - 0.004, padMeters + 0.001],
          [0.004 - width / 2, padMeters + 0.001],
          [0.004 - width / 2, 0],
        ],
      ),
      color,
    );
  const onStrap = main.length;
  const loop: Spot[] = [];
  if (ring) {
    const last = main[main.length - 1]!;
    const leaving = last.point
      .clone()
      .sub(main[main.length - 2]!.point)
      .normalize();
    const reach = last.point.distanceTo(ring.center);
    const bend = last.point
      .clone()
      .addScaledVector(leaving, Math.min(options.bendMeters ?? 0.3, reach * 0.45));
    const pull = ring.center.clone().sub(bend).normalize();
    const startSide = leaving.clone().cross(last.normal).normalize();
    const endSide = ring.across.clone();
    if (endSide.dot(startSide) < 0) endSide.negate();
    const out = endSide.clone().cross(pull).normalize();
    const turn = ring.wireRadius + thickness + 0.001;
    const end = ring.center.clone().addScaledVector(out, -turn);
    const steps = Math.max(8, Math.ceil(reach / 0.035));
    for (let step = 1; step <= steps; step += 1) {
      const u = step / steps;
      const tangent = bend
        .clone()
        .sub(last.point)
        .multiplyScalar(1 - u)
        .addScaledVector(end.clone().sub(bend), u)
        .normalize();
      const side = startSide.clone().lerp(endSide, smoothstep(0, 1, u));
      main.push({
        point: last.point
          .clone()
          .multiplyScalar((1 - u) ** 2)
          .addScaledVector(bend, 2 * u * (1 - u))
          .addScaledVector(end, u * u),
        normal: side.cross(tangent).normalize(),
      });
    }
    // Around the bar, and back on top of itself. Its lower face is now the outer one.
    for (let step = 1; step <= 12; step += 1) {
      const angle = (step / 12) * Math.PI;
      const away = out
        .clone()
        .multiplyScalar(-Math.cos(angle))
        .addScaledVector(pull, Math.sin(angle));
      loop.push({
        point: ring.center.clone().addScaledVector(away, turn),
        normal: away.negate(),
      });
    }
  }
  /** A place on the strap, measured back from its end. */
  const backAt = (meters: number): Spot & { along: Vector3 } => {
    let left = meters;
    for (let i = main.length - 1; i > 0; i -= 1) {
      const [from, to] = [main[i]!, main[i - 1]!];
      const length = from.point.distanceTo(to.point);
      if (left <= length || i === 1) {
        const share = Math.min(1, left / Math.max(length, 1e-6));
        return {
          point: from.point.clone().lerp(to.point, share),
          normal: from.normal.clone().lerp(to.normal, share).normalize(),
          along: from.point.clone().sub(to.point).normalize(),
        };
      }
      left -= length;
    }
    throw new Error('A strap needs at least two points');
  };
  if (ring && foldBackMeters > 0.05) {
    const tail = (meters: number, sideways = 0): Spot => {
      const under = backAt(meters);
      const open = ring.wireRadius * 2 + 0.002;
      // It closes on the strap within a thumb's width, and lies double where its cut end is hemmed.
      const gap = open * (1 - smoothstep(0, 0.055, meters));
      const hem =
        thickness * 0.8 * smoothstep(foldBackMeters - 0.036, foldBackMeters - 0.026, meters);
      return {
        point: under.point
          .addScaledVector(under.normal, thickness * 2 + gap + hem)
          .addScaledVector(under.along.cross(under.normal).normalize(), sideways),
        normal: under.normal,
      };
    };
    const steps = Math.ceil(foldBackMeters / 0.012);
    for (let step = 1; step <= steps; step += 1) {
      const { point, normal } = tail((step / steps) * foldBackMeters);
      loop.push({ point, normal: normal.negate() });
    }
    const hem = [foldBackMeters - 0.024, foldBackMeters - 0.001].map((meters) => {
      const { point, normal } = backAt(meters);
      return {
        point: point.addScaledVector(normal, thickness * 0.98),
        normal,
      };
    });
    parts.add(group, ribbon(hem, width - 0.001, thickness * 0.85), shade(color, 0.9));
    // Sewn as every load-bearing loop is: a box with a cross in it.
    const x = width / 2 - 0.011;
    const [near, far] = [0.066, foldBackMeters - 0.032];
    for (const [a, b] of [
      [
        [near, -x],
        [near, x],
      ],
      [
        [near, x],
        [far, x],
      ],
      [
        [far, x],
        [far, -x],
      ],
      [
        [far, -x],
        [near, -x],
      ],
      [
        [near, -x],
        [far, x],
      ],
      [
        [near, x],
        [far, -x],
      ],
    ] as const) {
      const line = Array.from({ length: 9 }, (_, i) =>
        tail(a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8),
      );
      stitches(parts, line, {
        lengthMeters: 0.0085,
        spacingMeters: 0.0125,
        group,
      });
    }
  }
  parts.add(group, ribbon([...main, ...loop], width, thickness), color);
  if (stitched) {
    const row = main.slice(0, ring ? undefined : onStrap);
    // The rows end under the folded tail.
    const hidden = ring ? Math.ceil(foldBackMeters / 0.035) : 0;
    for (const sideways of [-1, 1])
      stitches(parts, row.slice(0, row.length - hidden), {
        sideways: sideways * (width / 2 - 0.011),
        above: thickness,
        group,
      });
  }
  if (buckle) {
    const at = backAt(buckleMeters);
    const add = buckle === 'cam' ? camBuckle : ratchet;
    add(parts, at, at.along, { width, group: fittingGroup });
  }
}

/** A tensioned rope with a bottle screw, and a fork whose pin goes through the ring at its end. */
export function stay(
  parts: PartBin,
  from: Vector3,
  ring: StrapRing,
  options: {
    radiusMeters?: number;
    color?: Color;
    group?: string;
    /** Distance of the bottle screw from the ring, in meters; about hand height. 0 leaves it out. */
    screwMeters?: number;
    /** Share of the usual triangles, for a line that nobody stands beside. */
    detail?: number;
  } = {},
): void {
  const {
    radiusMeters: radius = 0.02,
    color = PALETTE.webbing,
    group = 'fittings',
    screwMeters = 1.2,
    detail = 1,
  } = options;
  const sides = (full: number): number => Math.max(6, Math.round(full * detail));
  const along = from.clone().sub(ring.center).normalize();
  const at = (meters: number): Vector3 => ring.center.clone().addScaledVector(along, meters);
  const through = along.clone().cross(ring.across).normalize();
  const pinAt = at(-ring.wireRadius - 0.011);
  const beside = ring.wireRadius + 0.009;
  const add = (geometry: BufferGeometry, paint: Color): unknown =>
    parts.add(group, geometry, paint);
  add(rod(from, at(0.13), radius, sides(16)), color);
  add(rod(at(0.045), at(0.17), radius + 0.009, sides(20)), PALETTE.steel);
  add(rod(at(0.17), at(0.18), radius + 0.005, sides(20)), PALETTE.fitting);
  const set = seat(at(0.02), along, through);
  for (const side of [-1, 1]) {
    add(set(softBox([0.03, 0.01, 0.11], [0, side * beside, 0], 0.009)), PALETTE.steel);
    add(
      button(
        pinAt.clone().addScaledVector(through, side * beside),
        through.clone().multiplyScalar(side),
        0.013,
        0.013,
        sides(14),
      ),
      PALETTE.fitting,
    );
  }
  add(
    rod(
      pinAt.clone().addScaledVector(through, -beside),
      pinAt.clone().addScaledVector(through, beside),
      0.008,
      sides(12),
    ),
    PALETTE.steel,
  );
  if (screwMeters <= 0) return;
  const half = 0.16;
  add(
    rod(at(screwMeters - half), at(screwMeters + half), radius + 0.012, sides(20)),
    PALETTE.fitting,
  );
  for (const end of [-1, 1])
    add(
      rod(at(screwMeters + end * half), at(screwMeters + end * (half + 0.03)), radius + 0.02, 6),
      PALETTE.steel,
    );
}
