import type { Vector2 } from 'three';

/** Rounds the corners of an open line with true arcs. A radius of 0 leaves a corner as it is. */
export function roundCorners(
  corners: readonly { at: Vector2; radius: number }[],
  steps = 12,
): Vector2[] {
  return corners.flatMap(({ at, radius }, i) => {
    if (radius === 0) return [at.clone()];
    const before = corners[i - 1]!.at.clone().sub(at).normalize();
    const after = corners[i + 1]!.at.clone().sub(at).normalize();
    const angle = Math.acos(before.dot(after));
    const reach = radius / Math.tan(angle / 2);
    const from = at.clone().addScaledVector(before, reach);
    const to = at.clone().addScaledVector(after, reach);
    // A rational curve with this weight in its middle is a true arc.
    const weight = Math.sin(angle / 2);
    return Array.from({ length: steps + 1 }, (_, k) => {
      const u = k / steps;
      const [p, q, r] = [(1 - u) ** 2, 2 * u * (1 - u) * weight, u ** 2];
      return from
        .clone()
        .multiplyScalar(p)
        .addScaledVector(at, q)
        .addScaledVector(to, r)
        .divideScalar(p + q + r);
    });
  });
}

/** Turns a line into places by the share of its length. Give a closed line its first point twice. */
export function alongLine(points: readonly Vector2[]): (share: number) => Vector2 {
  const lengths = [0];
  for (let i = 1; i < points.length; i += 1)
    lengths.push(lengths[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
  const total = lengths[lengths.length - 1]!;
  return (share) => {
    const wanted = Math.min(1, Math.max(0, share)) * total;
    let [low, high] = [0, points.length - 1];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (lengths[middle]! <= wanted) low = middle;
      else high = middle;
    }
    const part = (wanted - lengths[low]!) / Math.max(1e-9, lengths[high]! - lengths[low]!);
    return points[low]!.clone().lerp(points[high]!, part);
  };
}
