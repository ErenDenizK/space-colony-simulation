/** Pieces that both the landing and the breakwater are built from, and that the shared kit lacks. */
import { type BufferGeometry, type Color, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  type BeamShape,
  helix,
  oldSteel,
  type RopeLook,
  SEA,
  type SeaPlace,
  seaworn,
  tube,
  type Weathering,
} from '../../kit/sea';
import {
  gridSurface,
  lerp,
  loftLoops,
  orientOutward,
  type PartBin,
  roundedRectangle,
} from '../../kit/shapes';

export const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
export const UP = v3(0, 1, 0);

/** Pieces of a bent solid, side by side. */
const joined = (parts: BufferGeometry[]): BufferGeometry => mergeGeometries(parts);

/**
 * A board with a soft upper edge, cut to any convex outline. `outline` gives x and z of its corners.
 */
export function board(
  outline: readonly (readonly [x: number, z: number])[],
  top: number,
  thick: number,
  soften = 0.006,
): BufferGeometry {
  const middle = outline.reduce(([a, b], [x, z]) => [a + x, b + z], [0, 0] as [number, number]);
  const [cx, cz] = [middle[0] / outline.length, middle[1] / outline.length];
  const ring = (inset: number, y: number): Vector3[] =>
    outline.map(([x, z]) => {
      const [dx, dz] = [x - cx, z - cz];
      return v3(
        x - Math.sign(dx) * Math.min(inset, Math.abs(dx)),
        y,
        z - Math.sign(dz) * Math.min(inset, Math.abs(dz)),
      );
    });
  return loftLoops([ring(0, top - thick), ring(0, top - soften), ring(soften, top)], {
    capStart: true,
    capEnd: true,
  });
}

export interface Cane {
  radius: number;
  tone: Color;
  /** About so far from one node to the next, in meters. */
  step?: number;
  sides?: number;
  bend?: (point: Vector3) => Vector3;
}

/**
 * Bamboo from one point to another, with a ring at each node. `rubbed` works as in `seaworn`, and
 * `bend` moves each of its points, for a pole that a load has bent.
 */
export function bamboo(
  parts: PartBin,
  from: Vector3,
  to: Vector3,
  shape: Cane,
  place: SeaPlace,
  options: Weathering = {},
): void {
  const { radius, tone, step = 0.42, sides = 7, bend = (p) => p } = shape;
  const long = from.distanceTo(to);
  const count = Math.max(1, Math.round(long / step));
  const shares = [0];
  for (let i = 0; i < count; i += 1) {
    // Nodes lie closer together toward the root.
    const node = ((i + 0.5) / count) ** 1.12;
    const near = Math.min(0.016, long * 0.02) / long;
    shares.push(node - near, node, node + near);
  }
  shares.push(1);
  const line = shares.map((t) => bend(from.clone().lerp(to, t)));
  const last = shares.length - 1;
  const girth = (t: number): number => {
    const i = Math.round(t * last);
    return radius * (i % 3 === 2 && i < last ? 1.13 : 1) * lerp(1.05, 0.93, shares[i]!);
  };
  parts.add('wood', tube(line, girth, sides), seaworn(tone, place, options));
}

/**
 * Cloth with both of its sides, so that each of them faces outward. The rows give its middle.
 */
export function thickCloth(rows: readonly Vector3[][], thick = 0.012): BufferGeometry {
  const middle = gridSurface(rows as Vector3[][]);
  const { position, normal } = middle.attributes;
  const columns = rows[0]!.length;
  const side = (sign: number): Vector3[][] =>
    rows.map((row, r) =>
      row.map((_, c) => {
        const i = r * columns + c;
        const isHem = r === 0 || c === 0 || r === rows.length - 1 || c === columns - 1;
        return new Vector3()
          .fromBufferAttribute(position!, i)
          .addScaledVector(
            new Vector3().fromBufferAttribute(normal!, i),
            (sign * thick * (isHem ? 0.6 : 1)) / 2,
          );
      }),
    );
  const [front, back] = [side(1), side(-1)];
  const rim = (sheet: Vector3[][]): Vector3[] => [
    ...sheet[0]!,
    ...sheet.slice(1, -1).map((row) => row.at(-1)!),
    ...sheet.at(-1)!.toReversed(),
    ...sheet
      .slice(1, -1)
      .toReversed()
      .map((row) => row[0]!),
  ];
  const hem = gridSurface([rim(front), rim(back)], { closed: true, flip: true });
  return joined([gridSurface(front), gridSurface(back, { flip: true }), hem]);
}

/** A flat casting: an outline in a plane, given a thickness, with soft edges on both faces. */
export function plate(
  outline: readonly Vector3[],
  normal: Vector3,
  thick: number,
  soften = 0.006,
): BufferGeometry {
  const center = outline.reduce((sum, p) => sum.add(p), v3(0, 0, 0)).divideScalar(outline.length);
  const ring = (inset: number, high: number): Vector3[] =>
    outline.map((p) => {
      const inward = center.clone().sub(p);
      return p.clone().addScaledVector(inward.normalize(), inset).addScaledVector(normal, high);
    });
  const half = thick / 2;
  return loftLoops(
    [ring(soften, -half), ring(0, soften - half), ring(0, half - soften), ring(soften, half)],
    { capStart: true, capEnd: true },
  );
}

/**
 * A cast strut between two things, wider where it meets them, as a mold makes it. That also gives it
 * corners in the open. Those of a plain beam all lie in the shade of what it is fixed to, and then the
 * page draws all of it dark.
 */
export function strut(from: Vector3, to: Vector3, shape: BeamShape): BufferGeometry {
  const { width, height, soften = 0.012, taper = 1, up = UP } = shape;
  const axis = to.clone().sub(from).normalize();
  const side = axis.clone().cross(up).normalize();
  const high = side.clone().cross(axis);
  const long = from.distanceTo(to);
  const foot = Math.min(0.11, long * 0.28);
  const loops = (
    [
      [0, 1.1],
      [0.008, 1.22],
      [foot * 0.45, 1.13],
      [foot, 1],
      [long - foot, 1],
      [long - foot * 0.45, 1.13],
      [long - 0.008, 1.22],
      [long, 1.1],
    ] as const
  ).map(([along, wide]) => {
    const size = wide * lerp(1, taper, along / long);
    return roundedRectangle(width * size, height * size, soften, 1).map(({ x, y }) =>
      from.clone().addScaledVector(axis, along).addScaledVector(side, x).addScaledVector(high, y),
    );
  });
  const ends = [
    loftLoops(loops.slice(0, 2), { capStart: true, orient: false }),
    loftLoops(loops.slice(-2), { capEnd: true, orient: false }),
  ];
  return orientOutward(joined([gridSurface(loops.slice(1, -1), { closed: true }), ...ends]));
}

/** Where an outline turns by more than this, in radians, an edge stays crisp. */
const CRISP = 0.6;

/**
 * Something turned around an axis: each point of the outline is a radius and a way along it. It shades
 * smoothly where the outline bends gently, and has an edge where it turns.
 */
export function wheel(
  outline: readonly (readonly [radius: number, along: number])[],
  center: Vector3,
  axis: Vector3,
  sides = 24,
): BufferGeometry {
  const y = axis.clone().normalize();
  const x = Math.abs(y.y) > 0.9 ? v3(1, 0, 0) : UP.clone().cross(y).normalize();
  const z = y.clone().cross(x);
  const loops = outline.map(([radius, along]) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return center
        .clone()
        .addScaledVector(y, along)
        .addScaledVector(x, Math.cos(angle) * radius)
        .addScaledVector(z, Math.sin(angle) * radius);
    }),
  );
  const way = (i: number): number =>
    Math.atan2(outline[i]![1] - outline[i - 1]![1], outline[i]![0] - outline[i - 1]![0]);
  const runs = [[loops[0]!, loops[1]!]];
  for (let i = 2; i < loops.length; i += 1) {
    const bend = Math.abs(Math.sin((way(i) - way(i - 1)) / 2)) * 2;
    if (bend > CRISP) runs.push([loops[i - 1]!, loops[i]!]);
    else runs.at(-1)!.push(loops[i]!);
  }
  // Closed over its axis, the outline runs one way around or the other, and that tells what is outside.
  // The volume would not do: most of these are open at an end.
  const round = [[0, outline[0]![1]], ...outline, [0, outline.at(-1)![1]]] as const;
  const area = round.reduce((sum, [radius, along], i) => {
    const [before, from] = round.at(i - 1)!;
    return sum + before * along - radius * from;
  }, 0);
  return joined(runs.map((run) => gridSurface(run, { closed: true, flip: area < 0 })));
}

/**
 * Turns of rope around a bar, as `lashing` of the kit makes them, but with about a third of its triangles.
 * There are dozens of them here, and nobody comes closer to one than two meters.
 */
export function bind(
  parts: PartBin,
  at: { center: Vector3; axis: Vector3; radius: number; turns?: number },
  look: RopeLook = { radius: 0.007 },
): void {
  const { center, axis, radius, turns = 3 } = at;
  const pitch = look.radius * 1.95;
  const steps = Math.min(10, Math.round(5 + 45 * radius));
  const start = center.clone().addScaledVector(axis.clone().normalize(), (-turns / 2) * pitch);
  // Straight pieces cut the corners of a circle, so the turns lie a little farther out.
  const wide = (radius + look.radius * 0.8) / Math.cos(Math.PI / steps);
  const path = helix({ start, axis, radius: wide, turns, pitch, steps });
  parts.add(look.group ?? 'rope', tube(path, look.radius, 3), look.color ?? SEA.rope);
}

/** The round head of a steel bolt. That of the kit has a washer and six sides, for a look from close by. */
export function stud(parts: PartBin, at: Vector3, facing: Vector3, radius = 0.014): void {
  const outline = [
    [radius * 1.5, -0.002],
    [radius * 1.25, 0.009],
    [0, 0.017],
  ] as const;
  parts.add('steel', wheel(outline, at, facing, 7), oldSteel);
}

/** Two bars that cross, bound over both of their diagonals. `toward` leads from one to the other. */
export function bindCross(
  parts: PartBin,
  center: Vector3,
  [first, second]: readonly [Vector3, Vector3],
  radius: number,
): void {
  for (const sign of [-1, 1])
    bind(
      parts,
      { center, axis: first.clone().addScaledVector(second, sign), radius, turns: 1 },
      { radius: 0.0095 },
    );
}

/** Half of the room that a loop has to reach around, up and to the side. */
export interface Around {
  up: number;
  side: number;
  /** The same at its top, where only the upper thing is in the way. */
  top?: number;
}

/** Turns of rope around things that lie side by side, or one on the other. `along` is level. */
export function bindOval(
  parts: PartBin,
  center: Vector3,
  along: Vector3,
  around: Around,
  look: RopeLook & { turns?: number },
): void {
  const { radius, turns = 3, color = SEA.rope } = look;
  const steps = 10;
  const aside = along.clone().normalize().cross(UP);
  const bent = (value: number): number => Math.sign(value) * Math.abs(value) ** 0.62;
  const path = Array.from({ length: turns * steps + 1 }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    const wide = lerp(around.side, around.top ?? around.side, Math.max(0, Math.sin(angle)));
    return center
      .clone()
      .addScaledVector(along, (i / steps - turns / 2) * radius * 1.95)
      .addScaledVector(aside, bent(Math.cos(angle)) * (wide + radius * 0.85))
      .addScaledVector(UP, bent(Math.sin(angle)) * (around.up + radius * 0.85));
  });
  parts.add(look.group ?? 'rope', tube(path, radius, 3), color);
}
