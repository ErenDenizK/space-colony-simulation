import { BufferAttribute, BufferGeometry, type Color, Shape, ShapeGeometry, Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import {
  gridSurface,
  type Paint,
  type PartBin,
  profileRing,
  rope,
  roundedRectangle,
} from '../../kit/shapes';
import type { Opening } from './form';
import { at } from './things';

type Quad = readonly [Vector3, Vector3, Vector3, Vector3];

/** Flat faces, each with its own normal. Corners run counterclockwise, seen from outside. */
export function facets(quads: readonly Quad[]): BufferGeometry {
  const positions = new Float32Array(quads.length * 12);
  const normals = new Float32Array(quads.length * 12);
  const indices: number[] = [];
  quads.forEach((quad, q) => {
    const normal = quad[2].clone().sub(quad[0]).cross(quad[3].clone().sub(quad[1])).normalize();
    quad.forEach((corner, c) => {
      corner.toArray(positions, (q * 4 + c) * 3);
      normal.toArray(normals, (q * 4 + c) * 3);
    });
    indices.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** A tube through points, smoothed, for bent canes and ropes. */
export function cane(points: Vector3[], radius: number, sides = 8, steps = 5): BufferGeometry {
  const path: Vector3[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [a, b, c, d] = [
      points[i - 1] ?? points[i]!,
      points[i]!,
      points[i + 1]!,
      points[i + 2] ?? points[i + 1]!,
    ];
    for (let k = 0; k < steps; k += 1) {
      const t = k / steps;
      path.push(
        b
          .clone()
          .multiplyScalar(2)
          .addScaledVector(c.clone().sub(a), t)
          .addScaledVector(
            a.clone().multiplyScalar(2).addScaledVector(b, -5).addScaledVector(c, 4).sub(d),
            t * t,
          )
          .addScaledVector(b.clone().multiplyScalar(3).sub(a).addScaledVector(c, -3).add(d), t ** 3)
          .multiplyScalar(0.5),
      );
    }
  }
  path.push(points.at(-1)!.clone());
  return rope(path, radius, sides);
}

/** Several turns of cord around a bar, where two of them meet. */
export function lashing(
  parts: PartBin,
  group: string,
  middle: Vector3,
  axis: Vector3,
  radius: number,
  color: Color,
  turns = 3,
): void {
  const along = axis.clone().normalize();
  const side = Math.abs(along.y) > 0.9 ? at(1, 0, 0) : at(0, 1, 0);
  const u = side.addScaledVector(along, -side.dot(along)).normalize();
  const v = along.clone().cross(u);
  for (let turn = 0; turn < turns; turn += 1) {
    const center = middle.clone().addScaledVector(along, (turn - (turns - 1) / 2) * 0.026);
    const ring = Array.from({ length: 10 }, (_, i) => {
      const angle = (i / 10) * Math.PI * 2;
      return center
        .clone()
        .addScaledVector(u, Math.cos(angle) * (radius + 0.007))
        .addScaledVector(v, Math.sin(angle) * (radius + 0.007));
    });
    parts.add(group, rope(ring, 0.014, 4, true), color);
  }
}

/** Reach of an opening with its frame, for layers of a wall that have to stop there. */
export interface Hole {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export const holeOf = ({ x, y, width, height }: Opening, grow = 0): Hole => ({
  x0: x - width / 2 - grow,
  x1: x + width / 2 + grow,
  y0: y - height / 2 - grow,
  y1: y + height / 2 + grow,
});

/** The stretches between two ends that no hole touches at a height. */
export function freeSpans(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  holes: readonly Hole[],
): [number, number][] {
  let spans: [number, number][] = [[x0, x1]];
  for (const hole of holes) {
    if (hole.y1 <= y0 + 0.01 || hole.y0 >= y1 - 0.01) continue;
    spans = spans.flatMap(([a, b]): [number, number][] =>
      hole.x1 <= a || hole.x0 >= b
        ? [[a, b]]
        : [
            [a, hole.x0],
            [hole.x1, b],
          ],
    );
  }
  return spans.filter(([a, b]) => b - a > 0.04);
}

/** Evenly divides a stretch and always hits the given places. */
export function ticks(
  from: number,
  to: number,
  step: number,
  through: readonly number[] = [],
): number[] {
  const marks = [from, ...through.filter((m) => m > from + 0.01 && m < to - 0.01), to].sort(
    (a, b) => a - b,
  );
  return marks.flatMap((mark, i) => {
    const next = marks[i + 1];
    if (next === undefined) return [mark];
    const count = Math.max(1, Math.round((next - mark) / step));
    return Array.from({ length: count }, (_, k) => mark + ((next - mark) * k) / count);
  });
}

/** A smooth sheet with rectangular holes, such as a plastered wall. `lay` places each point. */
export function sheet(
  xs: number[],
  ys: number[],
  holes: readonly Hole[],
  lay: (x: number, y: number) => Vector3,
  flip = false,
): BufferGeometry {
  return gridSurface(
    ys.map((y) => xs.map((x) => lay(x, y))),
    {
      flip,
      keep: (r, c) => {
        const x = (xs[c]! + xs[c + 1]!) / 2;
        const y = (ys[r]! + ys[r + 1]!) / 2;
        return holes.every((h) => x < h.x0 || x > h.x1 || y < h.y0 || y > h.y1);
      },
    },
  );
}

/** A pane in a frame of one round profile, set deep in a wall that looks along +z. */
export function framedPane(
  parts: PartBin,
  opening: Opening,
  options: {
    /** Outer face of the wall, and how thick it is. */
    z: number;
    depth: number;
    /** Width of the frame that shows outside, and how far it stands out. */
    face: number;
    stand: number;
    paint: Paint;
    lining: Paint;
    /** Reach of the ring on the inner wall. */
    inner?: number;
    steps?: number;
    /** How far the outer side of the frame reaches back into the wall. */
    back?: number;
  },
): void {
  const { x, y, width, height, radius } = opening;
  const { z, depth, face, stand, paint, lining, inner = 0.09, steps = 6, back = 0.08 } = options;
  const shape = { width, height, radius, cornerSteps: steps };
  const lay = (px: number, py: number, pz: number): Vector3 => at(x + px, y + py, z + pz);
  const soft = Math.min(0.03, face * 0.3);
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [face, -back],
        [face, stand - soft],
        [face - soft * 0.3, stand - soft * 0.3],
        [face - soft, stand],
        [soft, stand],
        [soft * 0.3, stand - soft * 0.3],
        [0, stand - soft],
        [0, -0.1],
      ],
      lay,
      { orient: false },
    ),
    paint,
  );
  // A thin dark seal, so that glass never touches wood.
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [0.004, -0.075],
        [-0.02, -0.075],
        [-0.02, -0.105],
      ],
      lay,
      { orient: false },
    ),
    PALETTE.rubber,
  );
  parts.add(
    'room',
    profileRing(
      shape,
      [
        [0, -0.1],
        [0.012, -depth + 0.02],
        [0.03, -depth - 0.008],
        [inner, -depth - 0.012],
        [inner + 0.01, -depth + 0.02],
      ],
      lay,
      { orient: false },
    ),
    lining,
  );
  parts.add(
    'glass',
    new ShapeGeometry(new Shape(roundedRectangle(width, height, radius, steps))).translate(
      x,
      y,
      z - 0.09,
    ),
    PALETTE.linen,
  );
}
