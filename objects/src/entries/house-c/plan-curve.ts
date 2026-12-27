/** A line in plan with its outward direction, measured in meters along the line. */
export interface PlanPoint {
  x: number;
  z: number;
  /** Unit vector away from the building. */
  nx: number;
  nz: number;
}

export interface PlanCurve {
  lengthMeters: number;
  closed: boolean;
  at: (s: number) => PlanPoint;
  /** Distance along the line of the point nearest to a place in plan. */
  nearest: (x: number, z: number) => number;
}

/**
 * Turns any traced line into one measured by its length. The printer lays material at constant
 * speed, so everything on the wall is placed by distance along the line, not by angle.
 */
export function createPlanCurve(
  trace: (t: number) => { x: number; z: number },
  options: { closed: boolean; outwardSign: 1 | -1; steps?: number },
): PlanCurve {
  const steps = options.steps ?? 720;
  const points = Array.from({ length: steps + 1 }, (_, index) => trace(index / steps));
  const distances = new Float64Array(steps + 1);
  points.forEach((point, index) => {
    const before = points[index - 1];
    if (!before) return;
    distances[index] =
      (distances[index - 1] ?? 0) + Math.hypot(point.x - before.x, point.z - before.z);
  });
  const lengthMeters = distances[steps] ?? 0;

  const position = (s: number): { x: number; z: number } => {
    const wrapped = options.closed
      ? ((s % lengthMeters) + lengthMeters) % lengthMeters
      : Math.min(Math.max(s, 0), lengthMeters);
    let low = 0;
    let high = steps;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if ((distances[middle] ?? 0) <= wrapped) low = middle;
      else high = middle;
    }
    const from = points[low] ?? { x: 0, z: 0 };
    const to = points[high] ?? from;
    const start = distances[low] ?? 0;
    const span = (distances[high] ?? 0) - start || 1;
    const share = (wrapped - start) / span;
    return { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share };
  };

  const at = (s: number): PlanPoint => {
    const here = position(s);
    const reach = 0.06;
    const ahead = position(options.closed ? s + reach : Math.min(s + reach, lengthMeters));
    const behind = position(options.closed ? s - reach : Math.max(s - reach, 0));
    const dx = ahead.x - behind.x;
    const dz = ahead.z - behind.z;
    const length = Math.hypot(dx, dz) || 1;
    return {
      ...here,
      nx: (-dz / length) * options.outwardSign,
      nz: (dx / length) * options.outwardSign,
    };
  };

  return {
    lengthMeters,
    closed: options.closed,
    at,
    nearest: (x, z) => {
      let best = 0;
      let bestDistance = Infinity;
      points.forEach((point, index) => {
        const distance = Math.hypot(point.x - x, point.z - z);
        if (distance >= bestDistance) return;
        bestDistance = distance;
        best = distances[index] ?? 0;
      });
      return best;
    },
  };
}

export type Corner = readonly [x: number, z: number];

/** A smooth line through a few corners of a cubic Bezier curve. */
export function bezierTrace(
  a: Corner,
  b: Corner,
  c: Corner,
  d: Corner,
): (t: number) => { x: number; z: number } {
  return (t) => {
    const u = 1 - t;
    const mix = (i: 0 | 1): number =>
      u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i];
    return { x: mix(0), z: mix(1) };
  };
}

export const clamp01 = (value: number): number => Math.min(Math.max(value, 0), 1);

export function smooth(from: number, to: number, value: number): number {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

export const mix = (a: number, b: number, share: number): number => a + (b - a) * share;
