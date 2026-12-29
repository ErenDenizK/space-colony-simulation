import {
  BufferAttribute,
  type BufferGeometry,
  CatmullRomCurve3,
  Color,
  ExtrudeGeometry,
  LatheGeometry,
  type Matrix4,
  Path,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point3 } from './mesh-writer';

function traceRoundedRect(path: Path, width: number, height: number, radius: number): void {
  const x = width / 2;
  const y = height / 2;
  const r = Math.min(radius, x, y);
  path.moveTo(-x + r, -y);
  path.lineTo(x - r, -y);
  path.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  path.lineTo(x, y - r);
  path.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  path.lineTo(-x + r, y);
  path.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(-x, -y + r);
  path.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
}

export interface Hole {
  x?: number;
  y?: number;
  width: number;
  height: number;
  radius: number;
}

/**
 * A plate in the xy plane with rounded corners, a soft bevel, and holes through its real thickness.
 * Its front lies at z = 0 and its body reaches back to z = -depth.
 */
export function plate(options: {
  width: number;
  height: number;
  radius: number;
  depth: number;
  bevel?: number;
  holes?: readonly Hole[];
  curveSegments?: number;
  /** For parts behind other parts: square edges, few triangles. */
  hidden?: boolean;
}): BufferGeometry {
  const { width, height, radius, depth, holes = [], curveSegments = 3, hidden = false } = options;
  const bevel = hidden ? 0 : Math.min(options.bevel ?? 0.012, depth * 0.45);
  const shape = new Shape();
  traceRoundedRect(shape, width - bevel * 2, height - bevel * 2, radius - bevel);
  for (const hole of holes) {
    const path = new Path();
    traceRoundedRect(path, hole.width + bevel * 2, hole.height + bevel * 2, hole.radius + bevel);
    const points = path
      .getPoints(curveSegments)
      .map((point) => new Vector2(point.x + (hole.x ?? 0), point.y + (hole.y ?? 0)));
    shape.holes.push(new Path(points.reverse()));
  }
  const geometry = new ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: !hidden,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: depth > 0.06 ? 2 : 1,
    curveSegments,
  });
  geometry.translate(0, 0, -(depth - bevel));
  // Smooth around the corners, crisp at the bevels.
  return toCreasedNormals(geometry, 0.35);
}

/** A box with soft edges, placed by its center. */
export function block(
  size: Point3,
  center: Point3 = [0, 0, 0],
  radius = 0.012,
  segments = 1,
): BufferGeometry {
  const limit = Math.min(...size) * 0.49;
  return new RoundedBoxGeometry(
    size[0],
    size[1],
    size[2],
    segments,
    Math.min(radius, limit),
  ).translate(...center);
}

/** A turned body: pairs of radius and height, from bottom to top. */
export function turned(
  profile: readonly (readonly [radius: number, height: number])[],
  center: Point3 = [0, 0, 0],
  segments = 24,
): BufferGeometry {
  return new LatheGeometry(
    profile.map(([radius, height]) => new Vector2(radius, height)),
    segments,
  ).translate(...center);
}

/** A short solid cylinder with bevels, its axis along z, its front at z = 0. */
export function button(
  radius: number,
  depth: number,
  bevel = 0.006,
  segments = 20,
): BufferGeometry {
  return turned(
    [
      [radius, -depth],
      [radius, -bevel],
      [radius - bevel, 0],
      [0, 0],
    ],
    [0, 0, 0],
    segments,
  ).rotateX(Math.PI / 2);
}

/** A bent rod through a few points. */
export function rod(points: readonly Point3[], radius: number, segments = 16, around = 8) {
  const curve = new CatmullRomCurve3(
    points.map((point) => new Vector3(...point)),
    false,
    'centripetal',
  );
  return new TubeGeometry(curve, segments, radius, around, false);
}

/** Gives every vertex of a part one color, so that many parts can share one material and mesh. */
export function paint(geometry: BufferGeometry, color: Color | number): BufferGeometry {
  const { r, g, b } = new Color(color);
  const count = geometry.getAttribute('position').count;
  const values = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) values.set([r, g, b], index * 3);
  geometry.setAttribute('color', new BufferAttribute(values, 3));
  return geometry;
}

/** Paint that has been rubbed thin on every beveled edge of a plate, where hands and boots pass. */
export function wornPaint(
  geometry: BufferGeometry,
  color: Color | number,
  worn: Color | number,
): BufferGeometry {
  paint(geometry, color);
  const normal = geometry.getAttribute('normal');
  const colors = geometry.getAttribute('color');
  const fresh = new Color(color);
  const edge = new Color(worn);
  const mixed = new Color();
  for (let index = 0; index < normal.count; index += 1) {
    const slope = Math.abs(normal.getZ(index));
    if (slope < 0.15 || slope > 0.97) continue;
    mixed.lerpColors(fresh, edge, 0.55);
    colors.setXYZ(index, mixed.r, mixed.g, mixed.b);
  }
  return geometry;
}

/** One geometry from many parts. Missing colors become white; texture coordinates are dropped. */
export function join(parts: readonly BufferGeometry[], transform?: Matrix4): BufferGeometry {
  const ready = parts.map((part) => {
    if (!part.getAttribute('color')) paint(part, 0xffffff);
    if (!part.index) {
      const count = part.getAttribute('position').count;
      part.setIndex(Array.from({ length: count }, (_, index) => index));
    }
    for (const name of Object.keys(part.attributes))
      if (!['position', 'normal', 'color'].includes(name)) part.deleteAttribute(name);
    return part;
  });
  const merged = mergeGeometries(ready);
  if (transform) merged.applyMatrix4(transform);
  return merged;
}
