import { type BufferGeometry, type Color, ExtrudeGeometry, Path, Shape, Vector3 } from 'three';
import { type Space, toSpace } from '../../kit/hard-space';
import {
  gridSurface,
  loftLoops,
  type PartBin,
  profileRing,
  roundedRectangle,
} from '../../kit/shapes';
import { facePoint, liftedHeight, type Opening, unliftedHeight } from './printed-wall';
import type { ShellPlan } from './shell';

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const smooth = (u: number): number => u * u * (3 - 2 * u);

/** Space of an opening: x to the right, y up from `height`, z out of the wall. */
export function openingSpace(
  plan: ShellPlan,
  opening: Opening,
  height: number,
  inwardMeters: number,
): Space {
  const { nx, nz } = plan.ring.at(opening.center);
  const y = Math.min(height, opening.spring - 0.25);
  const [x, , z] = facePoint(plan.wall, opening.center, y, inwardMeters);
  return toSpace({ position: [x, height, z], facing: [nx, 0, nz] });
}

/** Moves a finished part into a space that only turns and shifts. */
export function carry(geometry: BufferGeometry, space: Space): BufferGeometry {
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const [p, n] = [new Vector3(), new Vector3()];
  for (let i = 0; i < position.count; i += 1) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(normal, i).add(p);
    const at = space(p.x, p.y, p.z);
    n.copy(space(n.x, n.y, n.z)).sub(at);
    position.setXYZ(i, at.x, at.y, at.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

/** The plastered or padded field that closes an opening behind the coils, up to their arch. */
export function closingWall(
  plan: ShellPlan,
  opening: Opening,
  middleY: number,
  space: Space,
  hole: { y: number; width: number; height: number; radius: number },
  depth = 0.06,
): BufferGeometry {
  const reach = opening.halfWidth + 0.16;
  const shape = new Shape();
  const low = Math.max(opening.sill, 0.02) - 0.12 - middleY;
  shape.moveTo(-reach, low);
  shape.lineTo(reach, low);
  for (let i = 0; i <= 14; i += 1) {
    const x = reach * (1 - (i / 14) * 2);
    // Right as seen from outside is farther along the line.
    shape.lineTo(x, liftedHeight(plan.wall, opening.center + x, opening.spring) + 0.1 - middleY);
  }
  shape.closePath();
  shape.holes.push(
    new Path(
      roundedRectangle(hole.width, hole.height, hole.radius, 9)
        .map((p) => p.clone().setY(p.y + hole.y))
        .reverse(),
    ),
  );
  const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(
    0,
    0,
    -depth,
  );
  return carry(geometry, space);
}

/** What leads from the edge of the closing wall to the coils, on both sides and under the arch. */
export function doorReveal(
  plan: ShellPlan,
  opening: Opening,
  middleY: number,
  space: Space,
): BufferGeometry {
  const { wall } = plan;
  const reach = opening.halfWidth + 0.1;
  const low = Math.max(opening.sill, 0.02);
  const path: [number, number, number][] = [];
  const [up, over] = [10, 22];
  const high = opening.spring - 0.002;
  for (let i = 0; i < up; i += 1) path.push([-reach, low + ((high - low) * i) / up, 0]);
  for (let i = 0; i <= over; i += 1)
    path.push([reach * ((2 * i) / over - 1), opening.spring + 0.002, 0.05]);
  for (let i = up - 1; i >= 0; i -= 1) path.push([reach, low + ((high - low) * i) / up, 0]);
  const rows = path.map(([x, y, above]) => {
    const s = opening.center + x;
    const [fx, fy, fz] = facePoint(wall, s, y, wall.thickness(s, y) * 0.72);
    const front = new Vector3(fx, fy + above, fz);
    const back = space(x, fy + above - middleY, -0.03);
    return [back, back.clone().lerp(front, 0.5), front];
  });
  return gridSurface(rows);
}

/**
 * A small lit place behind a small window, so that it has depth instead of a painted glow. It lies
 * in its own group, because every group knows one lamp. Returns where that lamp hangs.
 */
export function addNook(
  parts: PartBin,
  group: string,
  space: Space,
  size: { width: number; height: number; depth: number },
  colors: { wall: Color; cloth: Color; floor: Color },
): Vector3 {
  const { width, height, depth } = size;
  parts.add(
    group,
    profileRing(
      { width, height, radius: 0.12, cornerSteps: 4 },
      [
        [0, 0],
        [0, -depth],
      ],
      space,
      { capEnd: true, orient: false },
    ),
    (p) => (p.y < space(0, -height * 0.4, 0).y ? colors.floor : colors.wall),
  );
  // A cloth drawn half aside, with folds.
  const rows = [0.48, 0, -0.42].map((v) =>
    Array.from({ length: 21 }, (_, i) => {
      const u = i / 20;
      return space(
        width * (0.12 + 0.36 * u),
        v * height,
        -0.12 + 0.028 * Math.sin(u * 26) * (1 + (0.5 - v) * 0.5),
      );
    }),
  );
  parts.add(group, gridSurface(rows), colors.cloth);
  return space(-width * 0.16, height * 0.24, -depth * 0.45);
}

/**
 * What closes the recess of the large window behind the coils: plaster, mats, or padded canvas. It
 * keeps a hand of distance to the coils and bends back with them at both ends.
 */
export function windowField(plan: ShellPlan, options: { z: number; pads: number }): BufferGeometry {
  const { window } = plan.form;
  const opening = plan.windowOpening;
  const reach = opening.halfWidth + 0.3;
  const low = opening.sill - 0.2 - window.y;
  const [columns, rowsUp] = [56, 34];
  // Up to the arch, and a little behind it.
  const highAt = (c: number): number =>
    liftedHeight(plan.wall, opening.center + reach * (2 * (c / columns) - 1), opening.spring) +
    0.14 -
    window.y;
  const place = (r: number, c: number): [number, number] => [
    reach * (2 * (c / columns) - 1),
    low + ((highAt(c) - low) * r) / rowsUp,
  ];
  // Below 0 inside the round-cornered opening.
  const beyond = (x: number, y: number): number => {
    const { width, height, radius } = window;
    const [dx, dy] = [Math.abs(x) - width / 2 + radius, Math.abs(y) - height / 2 + radius];
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius;
  };
  const seam = (v: number, pitch: number): number =>
    Math.abs(Math.sin((v / pitch) * Math.PI)) ** 0.6;
  const rows = Array.from({ length: rowsUp + 1 }, (_, r) =>
    Array.from({ length: columns + 1 }, (_, c) => {
      const [x, y] = place(r, c);
      const s = opening.center + x;
      const at = unliftedHeight(plan.wall, s, window.y + y, opening.spring - 0.002);
      const face = facePoint(plan.wall, s, at)[2] - Math.max(0.3, plan.wall.thickness(s, at) * 0.8);
      const free = Math.min(1, Math.max(0, beyond(x, y) - 0.12) / 0.16);
      const puff = options.pads * free * seam(x, 0.56) * seam(y + 0.1, 0.44);
      const p = new Vector3(window.x + x, window.y + y, Math.min(options.z, face) + puff);
      // At its ends it lies inside the coils and turns with them.
      const inside = clamp01((Math.abs(x) - opening.halfWidth + 0.24) / 0.3);
      const [wx, , wz] = facePoint(plan.wall, s, at, plan.wall.thickness(s, at) * 0.62);
      return p.lerp(new Vector3(wx, p.y, wz), smooth(inside));
    }),
  );
  // Under the arch it comes forward, and the coils rest on it.
  const brow = rows[rowsUp]!.map((p, c) => {
    const s = opening.center + place(rowsUp, c)[0];
    const y = opening.spring + 0.002;
    const [x, high, z] = facePoint(plan.wall, s, y, plan.wall.thickness(s, y) * 0.55);
    return new Vector3(x, high + 0.05, Math.max(z, p.z));
  });
  rows.push(
    rows[rowsUp]!.map((p, c) => p.clone().lerp(brow[c]!, 0.5)),
    brow,
  );
  return gridSurface(rows, {
    keep: (r, c) => r >= rowsUp || beyond(...place(r + 0.5, c + 0.5)) > 0.075,
  });
}

/** The underside of a house that stands on feet: a slab a hand above the arches. */
export function floorSlab(plan: ShellPlan): BufferGeometry {
  const { ring, wall, form } = plan;
  const count = 64;
  const loop = (y: number): Vector3[] =>
    Array.from({ length: count }, (_, i) => {
      const s = (i / count) * ring.lengthMeters;
      // It stays behind the doors, which reach down to their own steps.
      const near = Math.max(
        ...[plan.doorOpening, plan.backOpening].map((opening) =>
          smooth(clamp01((opening.halfWidth + 0.7 - Math.abs(s - opening.center)) / 0.5)),
        ),
      );
      const [x, , z] = facePoint(wall, s, y, form.thickness[0] * 0.7 + near * (form.recess + 0.1));
      return new Vector3(x, y, z);
    });
  const [low, high] = [form.lift + 0.02, form.lift + 0.14];
  return loftLoops([loop(high), loop(low)], { capEnd: true });
}
