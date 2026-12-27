/** The line on the ground that somebody follows: straight pieces joined by round corners. */

export interface Spot {
  x: number;
  z: number;
  /** Angle around y. 0 looks toward +z. */
  heading: number;
  /** Turn per meter, positive to the left. */
  curve: number;
}

interface Piece extends Spot {
  from: number;
  length: number;
}

export interface Way {
  length: number;
  /** Where the walker arrives, before turning around. */
  far: number;
  /** Every bend with its place and its radius. */
  bends: readonly { from: number; to: number; radius: number }[];
  at: (distance: number) => Spot;
}

const wrap = (angle: number): number => angle - Math.PI * 2 * Math.round(angle / (Math.PI * 2));

/**
 * `points` holds x and z of every corner. A walker keeps `aside` meters to the right of that line. With
 * `back`, the way returns on the other side and ends where it began, so that it can go on forever.
 */
export function layWay(points: readonly number[], aside: number, back: boolean): Way {
  const shift = back ? Math.max(0.2, aside) : aside;
  const there = besides(points, shift);
  const corners = [...there];
  if (back) {
    const home: number[] = [];
    for (let i = points.length - 2; i >= 0; i -= 2) home.push(points[i]!, points[i + 1]!);
    corners.push(...besides(home, shift));
  }
  const count = corners.length / 2;
  const legs = Array.from({ length: back ? count : count - 1 }, (_, i) => {
    const j = (i + 1) % count;
    const dx = corners[j * 2]! - corners[i * 2]!;
    const dz = corners[j * 2 + 1]! - corners[i * 2 + 1]!;
    return { length: Math.hypot(dx, dz), heading: Math.atan2(dx, dz) };
  });
  /** What a round corner takes away from both of its legs. */
  const cuts = legs.map((leg, i) => {
    const next = back ? legs[(i + 1) % legs.length]! : legs[i + 1];
    if (!next) return { cut: 0, radius: 0, turn: 0 };
    const turn = wrap(next.heading - leg.heading);
    const tangent = Math.tan(Math.min(Math.abs(turn), 3) / 2);
    if (tangent < 1e-3) return { cut: 0, radius: 0, turn: 0 };
    const cut = Math.min(leg.length / 2, next.length / 2, 1.3 * tangent);
    return { cut, radius: Math.max(0.02, cut / tangent), turn };
  });
  const pieces: Piece[] = [];
  const bends: { from: number; to: number; radius: number }[] = [];
  let length = 0;
  let far = 0;
  let heading = legs[0]!.heading;
  legs.forEach((leg, i) => {
    const before = i > 0 ? cuts[i - 1]!.cut : back ? cuts.at(-1)!.cut : 0;
    const { cut, radius, turn } = cuts[i]!;
    const straight = leg.length - before - cut;
    const [dx, dz] = [Math.sin(leg.heading), Math.cos(leg.heading)];
    const x = corners[i * 2]! + dx * before;
    const z = corners[i * 2 + 1]! + dz * before;
    if (straight > 1e-6) {
      pieces.push({ x, z, heading, curve: 0, from: length, length: straight });
      length += straight;
    }
    if (i === there.length / 2 - 2) far = length;
    if (cut === 0) return;
    const arc = Math.abs(turn) * radius;
    pieces.push({
      x: x + dx * straight,
      z: z + dz * straight,
      heading,
      curve: turn / arc,
      from: length,
      length: arc,
    });
    bends.push({ from: length, to: length + arc, radius });
    length += arc;
    heading += turn;
  });
  return {
    length,
    far,
    bends,
    at: (distance) => {
      let low = 0;
      let high = pieces.length - 1;
      while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (pieces[middle]!.from <= distance) low = middle;
        else high = middle - 1;
      }
      const piece = pieces[low]!;
      const along = distance - piece.from;
      const angle = piece.heading + piece.curve * along;
      if (Math.abs(piece.curve) < 1e-6)
        return {
          x: piece.x + Math.sin(angle) * along,
          z: piece.z + Math.cos(angle) * along,
          heading: angle,
          curve: 0,
        };
      const radius = 1 / piece.curve;
      return {
        x: piece.x + (Math.cos(piece.heading) - Math.cos(angle)) * radius,
        z: piece.z + (Math.sin(angle) - Math.sin(piece.heading)) * radius,
        heading: angle,
        curve: piece.curve,
      };
    },
  };
}

/** The same line, some meters to the right of whoever follows it. */
function besides(points: readonly number[], aside: number): number[] {
  const count = points.length / 2;
  const side = (i: number): readonly [number, number] => {
    const dx = points[i * 2 + 2]! - points[i * 2]!;
    const dz = points[i * 2 + 3]! - points[i * 2 + 1]!;
    const size = Math.hypot(dx, dz) || 1;
    return [-dz / size, dx / size];
  };
  const moved: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const a = side(Math.max(0, i - 1));
    const b = side(Math.min(count - 2, i));
    const [x, z] = [a[0] + b[0], a[1] + b[1]];
    const stretch = (2 * aside) / Math.max(0.5, x * x + z * z);
    moved.push(points[i * 2]! + x * stretch, points[i * 2 + 1]! + z * stretch);
  }
  return moved;
}
