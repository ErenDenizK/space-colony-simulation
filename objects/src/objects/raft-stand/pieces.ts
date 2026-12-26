/** Pieces that both the landing and the breakwater are built from, and that the shared kit lacks. */
import { type BufferGeometry, type Color, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type SeaPlace, seaworn, tube, type Weathering } from '../../kit/sea';
import { gridSurface, lerp, loftLoops, type PartBin } from '../../kit/shapes';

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

/**
 * Bamboo from one point to another, with a ring at each node. `rubbed` works as in `seaworn`.
 */
export function bamboo(
  parts: PartBin,
  from: Vector3,
  to: Vector3,
  shape: { radius: number; tone: Color; step?: number; sides?: number },
  place: SeaPlace,
  options: Weathering = {},
): void {
  const { radius, tone, step = 0.42, sides = 8 } = shape;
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
  const line = shares.map((t) => from.clone().lerp(to, t));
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
  // The way around the rim runs against the way that the front faces.
  const hem = gridSurface([rim(front), rim(back)], { closed: true });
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

/** Something turned around an axis: each point of the outline is a radius and a way along it. */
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
  return loftLoops(loops);
}
