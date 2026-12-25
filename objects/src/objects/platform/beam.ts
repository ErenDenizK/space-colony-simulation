import { BufferGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { stud } from '../../kit/hard-space';
import { PALETTE } from '../../kit/palette';
import {
  gridSurface,
  orientOutward,
  type PartBin,
  rope,
  roundedRectangle,
  smoothstep,
} from '../../kit/shapes';

/** One cut through a beam: its middle, the directions of its width and height, and extra girth. */
export interface Section {
  origin: Vector3;
  side: Vector3;
  up: Vector3;
  grow?: number;
}

/** Sections along a path that lies in one plane. `side` is the normal of that plane. */
export function sectionsAlong(path: readonly Vector3[], side: Vector3): Section[] {
  return path.map((origin, i) => {
    const tangent = path[Math.min(path.length - 1, i + 1)]!.clone()
      .sub(path[Math.max(0, i - 1)]!)
      .normalize();
    return { origin, side, up: tangent.cross(side).normalize() };
  });
}

/**
 * A beam that is round at its corners and along its way. Its faces share their vertices, so the
 * large flat ones stay flat, and only the corners roll through the light.
 */
export function beam(
  sections: readonly Section[],
  width: number,
  height: number,
  radius: number,
  cornerSteps = 2,
): BufferGeometry {
  const rows = sections.map(({ origin, side, up, grow = 0 }) =>
    roundedRectangle(width + grow * 2, height + grow * 2, radius, cornerSteps).map((p) =>
      origin.clone().addScaledVector(side, p.x).addScaledVector(up, p.y),
    ),
  );
  const cap = (row: Vector3[]): BufferGeometry => {
    const geometry = new BufferGeometry().setFromPoints(row);
    geometry.setIndex(row.slice(2).flatMap((_, i) => [0, i + 1, i + 2]));
    geometry.computeVertexNormals();
    return geometry;
  };
  return orientOutward(
    mergeGeometries([
      gridSurface(rows, { closed: true }),
      cap(rows[0]!),
      cap([...rows[rows.length - 1]!].reverse()),
    ]),
  );
}

/** The same stretch with broken edges at both ends, for a sleeve around a beam. */
export function sleeved(sections: readonly Section[], bevel = 0.022): Section[] {
  const [first, second] = [sections[0]!, sections[1]!];
  const [last, before] = [sections[sections.length - 1]!, sections[sections.length - 2]!];
  const inward = (from: Section, to: Section): Section => ({
    ...from,
    origin: from.origin
      .clone()
      .addScaledVector(to.origin.clone().sub(from.origin).normalize(), bevel),
  });
  return [
    { ...first, grow: -bevel },
    inward(first, second),
    ...sections.slice(1, -1),
    inward(last, before),
    { ...last, grow: -bevel },
  ];
}

/** A hexagon large enough to be read from the deck of a ship. */
export function bigBolt(parts: PartBin, at: Vector3, axis: Vector3, radius = 0.04): void {
  parts.add('fittings', stud(at, axis, radius, 0.034, 6), PALETTE.steel);
}

export interface LinkShape {
  /** Where it hangs, the direction of the force, and the direction of its head bar. */
  foot: Vector3;
  pull: Vector3;
  across: Vector3;
  footHalf: number;
  headHalf: number;
  length: number;
  wire: number;
  /** Forged out of plane by this much, so that its legs pass over the bar it hangs in. */
  offset?: Vector3;
  /** Radius of its corners. */
  round?: number;
  steps?: number;
  sides?: number;
}

/** A closed forged link with round corners. Returns the middle of its head bar. */
export function forgedLink(parts: PartBin, link: LinkShape): Vector3 {
  const { foot, pull, across, footHalf, headHalf, length, wire, offset } = link;
  const { round: head = 0.05, steps = 6 } = link;
  const round = Math.min(head, footHalf);
  const corners = [
    [headHalf, length, head],
    [-headHalf, length, head],
    [-footHalf, 0, round],
    [footHalf, 0, round],
  ] as const;
  const at = (a: number, b: number): Vector3 => {
    const point = foot.clone().addScaledVector(across, a).addScaledVector(pull, b);
    return offset ? point.addScaledVector(offset, smoothstep(0, length * 0.42, b)) : point;
  };
  const path = corners.flatMap(([a, b, r], i) => {
    const [u, v] = [Math.sign(a), b > 0 ? 1 : -1];
    const turn = Array.from({ length: steps }, (_, j) => {
      const angle = ((i + j / (steps - 1)) * Math.PI) / 2;
      return at(a - u * r + Math.cos(angle) * r, b - v * r + Math.sin(angle) * r);
    });
    // The legs need a few points of their own to bend over the bar.
    if (!offset || i % 2 === 0) return turn;
    const [from, to] = i === 1 ? [length, 0] : [0, length];
    const next = corners[(i + 1) % 4]![0];
    const legs = [0.35, 0.5, 0.65].map((t) => at(a + (next - a) * t, from + (to - from) * t));
    return [...turn, ...legs];
  });
  parts.add('fittings', rope(path, wire, link.sides ?? 8, true), PALETTE.steel);
  return at(0, length);
}
