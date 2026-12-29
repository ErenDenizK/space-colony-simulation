import { type Color, Vector3 } from 'three';
import { PALETTE, shade } from './palette';
import { button, clamp01, gridSurface, lerp, type PartBin, rope, smoothstep } from './shapes';
import { type Spot, stitches, sweepFrames, tangentsOf } from './soft-strap';

/** Points on a path at even distances. */
function evenly(points: readonly Vector3[], count: number, closed: boolean): { at: number }[] {
  const lengths = [0];
  const segments = closed ? points.length : points.length - 1;
  for (let i = 0; i < segments; i += 1)
    lengths.push(lengths[i]! + points[i]!.distanceTo(points[(i + 1) % points.length]!));
  const total = lengths[segments]!;
  let segment = 0;
  return Array.from({ length: count }, (_, i) => {
    const wanted = ((i + (closed ? 0 : 0.5)) / count) * total;
    while (lengths[segment + 1]! < wanted) segment += 1;
    const length = Math.max(1e-9, lengths[segment + 1]! - lengths[segment]!);
    return { at: segment + (wanted - lengths[segment]!) / length };
  });
}

function lengthOf(points: readonly Vector3[], closed: boolean): number {
  const last = closed ? points[points.length - 1]!.distanceTo(points[0]!) : 0;
  return points.reduce((sum, p, i) => (i > 0 ? sum + p.distanceTo(points[i - 1]!) : 0), 0) + last;
}

/**
 * The one joint of skin and hard part: the skin ends in a hem over a cord, and a bolted bar grips
 * the cord. The path is the edge of the skin where it meets the hard part. Let an open path run
 * below the ground at both ends, so that no end shows.
 */
export function clampRing(
  parts: PartBin,
  path: readonly Vector3[],
  options: {
    /** Direction from the skin to the hard part. */
    toHard: Vector3 | ((index: number) => Vector3);
    /** Any point on the inner side of the ring; tells which side the bolts face. */
    inside: Vector3;
    closed?: boolean;
    barWidthMeters?: number;
    barHeightMeters?: number;
    /** How far the bar reaches inward from the edge of the skin, to where it is bolted on. */
    barDepthMeters?: number;
    hemMeters?: number;
    /** A row of thread along the hem. Leave it out where the swelling skin covers the hem. */
    stitched?: boolean;
    boltSpacingMeters?: number;
    /** No bolts below this height, where soil lies against the ring. */
    boltsAboveMeters?: number;
    barColor?: Color;
    clothColor?: Color | ((position: Vector3) => Color);
    group?: string;
    clothGroup?: string;
    fittingGroup?: string;
  },
): void {
  const {
    toHard,
    inside,
    closed = false,
    barWidthMeters: width = 0.06,
    barHeightMeters: height = 0.045,
    barDepthMeters = 0.03,
    stitched = true,
    boltSpacingMeters = 0.24,
    boltsAboveMeters = -Infinity,
    barColor = PALETTE.fitting,
    clothColor = PALETTE.canvas,
    group = 'hard',
    clothGroup = 'canvas',
    fittingGroup = 'fittings',
  } = options;
  const tangents = tangentsOf(path, closed);
  const frames = path.map((origin, index) => {
    const side = (toHard instanceof Vector3 ? toHard : toHard(index)).clone().normalize();
    const up = tangents[index]!.clone().cross(side).normalize();
    // Decided per point only by the first one, so that the ring cannot flip on its way.
    return { origin, side, up };
  });
  const outer = frames.reduce(
    (sum, { origin, up }) => sum + origin.clone().sub(inside).normalize().dot(up),
    0,
  );
  if (outer < 0) for (const frame of frames) frame.up.negate();
  const c = Math.min(width, height) * 0.24;
  const [low, high] = [-barDepthMeters, height];
  parts.add(
    group,
    sweepFrames(
      frames,
      [
        [0, low],
        [0, high - c],
        [c * 0.3, high - c * 0.3],
        [c, high],
        [width - c, high],
        [width - c * 0.3, high - c * 0.3],
        [width, high - c],
        [width, low],
      ],
      closed,
    ),
    barColor,
  );
  // The hem: a turned edge, a flat with one row of thread, and the cord swelling under the cloth.
  const cord = height * 0.42;
  // Never narrower than the cord it holds.
  const hemMeters = Math.max(options.hemMeters ?? 0.09, cord * 2.5 + 0.012);
  const hem: [number, number][] = [
    [-hemMeters, -0.02],
    [-hemMeters, 0.002],
    [-hemMeters + 0.004, 0.007],
    [-cord * 2.5, 0.008],
    ...Array.from({ length: 9 }, (_, i): [number, number] => {
      const angle = Math.PI * (0.95 - (i / 8) * 0.95);
      return [-cord + Math.cos(angle) * cord, 0.006 + Math.sin(angle) * cord * 1.15];
    }),
    [0.004, -0.02],
  ];
  // One soft sheet, so its rows share their vertices and shade smoothly.
  const run = closed ? [...frames, frames[0]!] : frames;
  parts.add(
    clothGroup,
    gridSurface(
      hem.map(([a, b]) =>
        run.map(({ origin, side, up }) =>
          origin.clone().addScaledVector(side, a).addScaledVector(up, b),
        ),
      ),
      { flip: outer > 0 },
    ),
    clothColor,
  );
  const flat = -(hemMeters + cord * 2.5) / 2 - 0.004;
  const thread = frames.map(({ origin, side, up }) => ({
    point: origin.clone().addScaledVector(side, flat).addScaledVector(up, 0.0078),
    normal: up,
  }));
  if (stitched)
    stitches(parts, closed ? [...thread, thread[0]!] : thread, {
      group: clothGroup,
    });
  const count = Math.max(3, Math.round(lengthOf(path, closed) / boltSpacingMeters));
  for (const { at } of evenly(path, count, closed)) {
    const index = Math.floor(at);
    const [a, b] = [frames[index]!, frames[(index + 1) % frames.length]!];
    const up = a.up
      .clone()
      .lerp(b.up, at - index)
      .normalize();
    const bolt = a.origin
      .clone()
      .lerp(b.origin, at - index)
      .addScaledVector(a.side, width / 2)
      .addScaledVector(up, high - 0.001);
    if (bolt.y < boltsAboveMeters) continue;
    parts.add(fittingGroup, button(bolt, up, 0.0165, 0.004, 16), PALETTE.steel);
    parts.add(
      fittingGroup,
      button(bolt.addScaledVector(up, 0.003), up, 0.0105, 0.009, 6),
      PALETTE.steel,
    );
  }
}

/**
 * One cord that zigzags from hole to hole between two edges: from[0], to[0], from[1], to[1], and so
 * on. Holes are eyelets or, on a hard part, pins.
 */
export function lacing(
  parts: PartBin,
  from: readonly Spot[],
  to: readonly Spot[],
  options: {
    cordRadius?: number;
    color?: Color;
    fromHoles?: 'eyelet' | 'pin' | 'none';
    toHoles?: 'eyelet' | 'pin' | 'none';
    /** Leads the cord over something between the edges: a point for a share of one leg, or none. */
    drape?: (a: Vector3, b: Vector3, share: number, leg: number) => Vector3 | null;
    /** Below 1 the cord and its eyelets get fewer sides, for where nobody comes close. */
    detail?: number;
    group?: string;
    fittingGroup?: string;
  } = {},
): void {
  const {
    cordRadius: radius = 0.01,
    color = shade(PALETTE.rope, 0.92),
    fromHoles = 'eyelet',
    toHoles = 'eyelet',
    drape,
    detail = 1,
    group = 'canvas',
    fittingGroup = 'fittings',
  } = options;
  const order: { spot: Spot; hole: string }[] = [];
  for (let i = 0; i < Math.max(from.length, to.length); i += 1) {
    if (from[i]) order.push({ spot: from[i]!, hole: fromHoles });
    if (to[i]) order.push({ spot: to[i]!, hole: toHoles });
  }
  const path: Vector3[] = [];
  const above = ({ spot, hole }: (typeof order)[number]): Vector3 =>
    spot.point.clone().addScaledVector(spot.normal, hole === 'pin' ? radius * 1.05 : radius * 0.8);
  order.forEach((stop, index) => {
    const { spot, hole } = stop;
    const here = above(stop);
    const before = order[index - 1];
    const after = order[index + 1];
    const toward = (other: (typeof order)[number], meters: number): Vector3 =>
      here.clone().addScaledVector(above(other).sub(here).normalize(), meters);
    if (before) path.push(toward(before, radius * 1.9));
    // Through an eyelet the cord dives; around a pin it lies flat.
    path.push(hole === 'eyelet' ? here.clone().addScaledVector(spot.normal, -radius * 2) : here);
    if (!after) return;
    path.push(toward(after, radius * 1.9));
    if (drape)
      for (const share of [0.2, 0.4, 0.6, 0.8]) {
        const point = drape(here, above(after), share, index);
        if (point) path.push(point);
      }
  });
  const sides = (full: number): number => Math.max(4, Math.round(full * detail));
  parts.add(group, rope(path, radius, sides(7)), color);
  for (const { spot, hole } of order) {
    if (hole === 'none') continue;
    const axis = spot.normal.clone().normalize();
    if (hole === 'pin') {
      // The cord runs under the head of the pin.
      parts.add(
        fittingGroup,
        button(spot.point, axis, radius * 0.9, radius * 2.4, sides(10)),
        PALETTE.steel,
      );
      const head = spot.point.clone().addScaledVector(axis, radius * 2.2);
      parts.add(
        fittingGroup,
        button(head, axis, radius * 1.7, radius * 0.7, sides(14)),
        PALETTE.steel,
      );
      continue;
    }
    const aside = new Vector3(0, 1, 0).cross(axis);
    if (aside.lengthSq() < 0.01) aside.set(1, 0, 0);
    aside.normalize();
    const other = axis.clone().cross(aside);
    const around = sides(14);
    const ring = Array.from({ length: around }, (_, i) => {
      const angle = (i / around) * Math.PI * 2;
      return spot.point
        .clone()
        .addScaledVector(aside, Math.cos(angle) * radius * 1.95)
        .addScaledVector(other, Math.sin(angle) * radius * 1.95);
    });
    parts.add(fittingGroup, rope(ring, radius * 0.45, sides(5), true), PALETTE.steel);
    const hollow = spot.point.clone().addScaledVector(axis, -radius * 0.2);
    parts.add(
      fittingGroup,
      button(hollow, axis, radius * 1.8, radius * 0.3, around),
      PALETTE.rubber,
    );
  }
}

/** Half a strap and a little more. Up to here the cloth lies flat. */
const PRESSED_METERS = 0.045;

/** 0 at a restraint, then swelling steeply and flattening: how pressed cloth leaves a strap. */
const leave = (meters: number, reach: number): number =>
  (1 - (1 - clamp01((meters - PRESSED_METERS) / Math.max(0.01, reach - PRESSED_METERS))) ** 2) **
  0.5;

/** The nearest restraint and half the distance between the two around a place. */
function between(
  value: number,
  lines: readonly number[],
): { away: number; reach: number; bay: number } {
  let bay = 0;
  while (bay < lines.length - 2 && value >= lines[bay + 1]!) bay += 1;
  const [low, high] = [lines[bay]!, lines[bay + 1]!];
  return {
    away: Math.min(value - low, high - value),
    reach: (high - low) / 2,
    bay,
  };
}

/** Grid lines that crowd toward each restraint, with one along each edge of its strap. */
function gridLines(lines: readonly number[], meters: number, perMeter: number): number[] {
  const pinch = PRESSED_METERS / meters;
  const stops: number[] = [lines[0]!];
  for (let bay = 0; bay + 1 < lines.length; bay += 1) {
    const [low, high] = [lines[bay]!, lines[bay + 1]!];
    const steps = Math.max(8, Math.round((high - low) * meters * perMeter));
    for (let step = 0; step <= steps; step += 1) {
      const u = step / steps;
      stops.push(
        lerp(low + pinch, high - pinch, u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.5),
      );
    }
    stops.push(high);
  }
  return stops;
}

/**
 * A pillow of skin between straps, on any surface given as a function to space. Returns that
 * surface with its swelling, so that straps, patches, and hems can lie on it.
 */
export function quilt(
  parts: PartBin,
  surface: (u: number, v: number) => Spot,
  options: {
    /** Size of the panel along u and along v, in meters. */
    sizeMeters: readonly [number, number];
    /** Where straps press on it, as shares of u and of v. The edges are always held. */
    strapsU?: readonly number[];
    strapsV?: readonly number[];
    /** How far it stands out between two straps. The language asks for 0.05 to 0.1. */
    swellMeters?: number;
    /** Depth of the short folds beside a strap. */
    foldMeters?: number;
    perMeter?: number;
    /** A cord sewn into the edge gives the cloth a visible thickness. 0 leaves it out. */
    hemRadius?: number;
    color?: Color;
    seed?: number;
    group?: string;
    hemGroup?: string;
  },
): (u: number, v: number, liftMeters?: number) => Spot {
  const {
    sizeMeters: [sizeU, sizeV],
    strapsU = [],
    strapsV = [],
    swellMeters = 0.08,
    foldMeters = 0.01,
    perMeter = 14,
    hemRadius = 0.018,
    color = PALETTE.canvas,
    seed = 1,
    group = 'canvas',
    hemGroup = group,
  } = options;
  const linesU = [0, ...strapsU, 1];
  const linesV = [0, ...strapsV, 1];
  const measure = (u: number, v: number): { height: number; crease: number } => {
    const alongU = between(clamp01(u), linesU);
    const alongV = between(clamp01(v), linesV);
    const [du, dv] = [alongU.away * sizeU, alongV.away * sizeV];
    // A long bay is flat in its middle; only the first half meter beside a strap curves.
    const puff =
      leave(du, Math.min(0.62, alongU.reach * sizeU)) *
      leave(dv, Math.min(0.62, alongV.reach * sizeV));
    const phase = alongU.bay * 2.1 + alongV.bay * 3.7 + seed;
    const [mu, mv] = [u * sizeU, v * sizeV];
    const folds =
      Math.exp(-du / 0.14) *
        smoothstep(0.045, 0.12, du) *
        smoothstep(0, 0.12, dv) *
        Math.sin(mv * 24 + 1.6 * Math.sin(mv * 5 + phase)) +
      Math.exp(-dv / 0.14) *
        smoothstep(0.045, 0.12, dv) *
        smoothstep(0, 0.12, du) *
        Math.sin(mu * 24 + 1.6 * Math.sin(mu * 5 + phase));
    const uneven = 1 + 0.1 * Math.sin(phase * 5.3);
    return {
      height: swellMeters * puff * uneven + foldMeters * folds,
      crease: Math.max(Math.exp(-du / 0.05), Math.exp(-dv / 0.05)),
    };
  };
  const at = (u: number, v: number, liftMeters = 0): Spot => {
    const { point, normal } = surface(u, v);
    const unit = normal.clone().normalize();
    return {
      point: point.clone().addScaledVector(unit, measure(u, v).height + liftMeters),
      normal: unit,
    };
  };
  const [us, vs] = [gridLines(linesU, sizeU, perMeter), gridLines(linesV, sizeV, perMeter)];
  const middle = surface(0.5, 0.5);
  const alongU = surface(0.51, 0.5).point.sub(middle.point);
  const alongV = surface(0.5, 0.51).point.sub(middle.point);
  parts.add(
    group,
    gridSurface(
      us.map((u) => vs.map((v) => at(u, v).point)),
      { flip: alongV.cross(alongU).dot(middle.normal) < 0 },
    ),
    (_position, _normal, index) =>
      shade(
        color,
        1 - 0.15 * measure(us[Math.floor(index / vs.length)]!, vs[index % vs.length]!).crease,
      ),
  );
  if (hemRadius > 0) {
    const edge = [
      ...us.map((u) => at(u, 0).point),
      ...vs.slice(1).map((v) => at(1, v).point),
      ...us
        .slice(0, -1)
        .reverse()
        .map((u) => at(u, 1).point),
      ...vs
        .slice(1, -1)
        .reverse()
        .map((v) => at(0, v).point),
    ];
    parts.add(hemGroup, rope(edge, hemRadius, 8, true), PALETTE.rope);
  }
  return at;
}
