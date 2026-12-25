/** A small set of solids for stand-ins. Edges are beveled, because bare edges look like paper. */

import { Matrix4, ShapeUtils, Vector2, Vector3 } from 'three';
import type { Rgb } from '../look.ts';
import { normalBytes, paintBytes, traitBytes } from './corners.ts';
import { FINISH, meshOf, type Finish, type ObjectMesh } from './model.ts';

export type Point = readonly [number, number, number];

export interface Paint {
  color: Rgb;
  finish?: Finish;
  /** 0 is chalk, 1 is polished. */
  gloss?: number;
  /** Window slot that lights this surface, for rooms, lamps, and membranes. */
  slot?: number;
  /** Height up to which soil clings to the surface, in meters. */
  soiled?: number;
}

export class Shape {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly paints: number[] = [];
  private readonly traits: number[] = [];
  private readonly indices: number[] = [];
  private paint: Paint = { color: [0.5, 0.5, 0.5] };
  private matrix = new Matrix4();

  /** Sets the surface for everything that follows. */
  use(paint: Paint): this {
    this.paint = paint;
    return this;
  }

  /** Moves everything that follows. `turn` is an angle around y. */
  at(x: number, y: number, z: number, turn = 0): this {
    this.matrix = new Matrix4().makeRotationY(turn).setPosition(x, y, z);
    return this;
  }

  /** Applies any transform to everything that follows. */
  transform(matrix: Matrix4): this {
    this.matrix = matrix.clone();
    return this;
  }

  vertex(p: Point, n: Point): number {
    const position = new Vector3(...p).applyMatrix4(this.matrix);
    const normal = new Vector3(...n).transformDirection(this.matrix);
    this.positions.push(position.x, position.y, position.z);
    this.normals.push(normal.x, normal.y, normal.z);
    const { color, finish = FINISH.solid, gloss = 0.15, slot = 0, soiled = 0 } = this.paint;
    this.paints.push(color[0], color[1], color[2], finish);
    this.traits.push(gloss, slot, soiled, 0);
    return this.positions.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): this {
    this.indices.push(a, b, c);
    return this;
  }

  /** A flat polygon with corners in counterclockwise order, seen from outside. */
  face(points: readonly Point[]): this {
    const [a, b, c] = points as [Point, Point, Point];
    const u = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const v = new Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = u.cross(v).normalize();
    const ids = points.map((p) => this.vertex(p, [n.x, n.y, n.z]));
    for (let i = 1; i < ids.length - 1; i += 1) this.triangle(ids[0]!, ids[i]!, ids[i + 1]!);
    return this;
  }

  /** A box with beveled edges, or sharp ones for small things. `center` is the middle of its underside. */
  box(center: Point, size: Point, bevel = 0.05): this {
    const [cx, cy, cz] = center;
    const hx = size[0] / 2;
    const hy = size[1] / 2;
    const hz = size[2] / 2;
    const wanted = Math.min(bevel, hx * 0.9, hy * 0.9, hz * 0.9);
    // Bevels thinner than this are never seen.
    const b = wanted < 0.0075 ? 0 : wanted;
    const y = cy + hy;
    const corner = (sx: number, sy: number, sz: number, axis: 0 | 1 | 2): Point => [
      cx + sx * (axis === 0 ? hx : hx - b),
      y + sy * (axis === 1 ? hy : hy - b),
      cz + sz * (axis === 2 ? hz : hz - b),
    ];
    const signs = [-1, 1];
    for (const s of signs) {
      const order = (points: Point[]): Point[] => (s > 0 ? points : points.reverse());
      this.face(order([corner(s, -1, 1, 0), corner(s, -1, -1, 0), corner(s, 1, -1, 0), corner(s, 1, 1, 0)]));
      this.face(order([corner(-1, s, 1, 1), corner(1, s, 1, 1), corner(1, s, -1, 1), corner(-1, s, -1, 1)]));
      this.face(order([corner(-1, -1, s, 2), corner(1, -1, s, 2), corner(1, 1, s, 2), corner(-1, 1, s, 2)]));
    }
    if (b === 0) return this;
    for (const a of signs)
      for (const c of signs) {
        const flip = a * c > 0;
        const order = (points: Point[]): Point[] => (flip ? points : points.reverse());
        // Edges along z, y, and x.
        this.face(order([corner(a, c, 1, 0), corner(a, c, -1, 0), corner(a, c, -1, 1), corner(a, c, 1, 1)]));
        this.face(order([corner(a, -1, c, 2), corner(a, -1, c, 0), corner(a, 1, c, 0), corner(a, 1, c, 2)]));
        this.face(order([corner(-1, a, c, 2), corner(1, a, c, 2), corner(1, a, c, 1), corner(-1, a, c, 1)]));
      }
    for (const a of signs)
      for (const c of signs)
        for (const d of signs) {
          const points = [corner(a, c, d, 0), corner(a, c, d, 1), corner(a, c, d, 2)];
          this.face(a * c * d > 0 ? points : points.reverse());
        }
    return this;
  }

  /** Turns a profile of [radius, height] points around the y axis. */
  lathe(profile: readonly (readonly [number, number])[], segments = 24, center: Point = [0, 0, 0]): this {
    const slopes = profile.map((_, i) => {
      const a = profile[Math.max(0, i - 1)]!;
      const b = profile[Math.min(profile.length - 1, i + 1)]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[1] - a[1]) / length, -(b[0] - a[0]) / length] as const;
    });
    const rows = profile.map(([radius, height], i) =>
      Array.from({ length: segments + 1 }, (_, j) => {
        const angle = (j / segments) * Math.PI * 2;
        const [out, up] = slopes[i]!;
        return this.vertex(
          [center[0] + Math.sin(angle) * radius, center[1] + height, center[2] + Math.cos(angle) * radius],
          [Math.sin(angle) * out, up, Math.cos(angle) * out],
        );
      }),
    );
    for (let i = 0; i < rows.length - 1; i += 1)
      for (let j = 0; j < segments; j += 1) {
        const a = rows[i]![j]!;
        const b = rows[i]![j + 1]!;
        const c = rows[i + 1]![j]!;
        const d = rows[i + 1]![j + 1]!;
        this.triangle(a, b, d).triangle(a, d, c);
      }
    return this;
  }

  /** A round bar between two points. */
  bar(from: Point, to: Point, radius: number, segments = 8, endRadius = radius): this {
    const start = new Vector3(...from);
    const axis = new Vector3(...to).sub(start);
    const length = axis.length();
    axis.normalize();
    const side = new Vector3(0, 1, 0);
    if (Math.abs(axis.y) > 0.9) side.set(1, 0, 0);
    side.cross(axis).normalize();
    const other = new Vector3().crossVectors(axis, side);
    const ring = (t: number, r: number): number[] =>
      Array.from({ length: segments + 1 }, (_, j) => {
        const angle = (j / segments) * Math.PI * 2;
        const n = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(other, Math.sin(angle));
        const p = start.clone().addScaledVector(axis, t * length).addScaledVector(n, r);
        const id = this.vertex([p.x, p.y, p.z], [n.x, n.y, n.z]);
        // From afar, the picture keeps thin bars a pixel wide and fades them instead.
        if (r < 0.2) this.traits[id * 4 + 3] = r;
        return id;
      });
    const a = ring(0, radius);
    const b = ring(1, endRadius);
    for (let j = 0; j < segments; j += 1)
      this.triangle(a[j]!, a[j + 1]!, b[j + 1]!).triangle(a[j]!, b[j + 1]!, b[j]!);
    const cap = (center: Vector3, ids: number[], n: Vector3, flip: boolean): void => {
      const middle = this.vertex([center.x, center.y, center.z], [n.x, n.y, n.z]);
      const rim = ids.map((id) => {
        const inverse = new Vector3().fromArray(this.positions, id * 3);
        this.positions.push(inverse.x, inverse.y, inverse.z);
        const nn = n.clone().transformDirection(this.matrix);
        this.normals.push(nn.x, nn.y, nn.z);
        this.paints.push(...this.paints.slice(middle * 4, middle * 4 + 4));
        this.traits.push(...this.traits.slice(middle * 4, middle * 4 + 4));
        return this.positions.length / 3 - 1;
      });
      for (let j = 0; j < segments; j += 1)
        if (flip) this.triangle(middle, rim[j + 1]!, rim[j]!);
        else this.triangle(middle, rim[j]!, rim[j + 1]!);
    };
    cap(start, a, axis.clone().negate(), true);
    cap(start.clone().addScaledVector(axis, length), b, axis, false);
    return this;
  }

  /** A ball, or an ellipsoid with three radii. */
  ball(center: Point, radii: number | Point, segments = 20): this {
    const [rx, ry, rz] = typeof radii === 'number' ? [radii, radii, radii] : radii;
    const rows = Math.max(6, Math.round(segments / 2));
    const grid = Array.from({ length: rows + 1 }, (_, i) => {
      const lat = (i / rows - 0.5) * Math.PI;
      return Array.from({ length: segments + 1 }, (_, j) => {
        const lon = (j / segments) * Math.PI * 2;
        const x = Math.cos(lat) * Math.sin(lon);
        const y = Math.sin(lat);
        const z = Math.cos(lat) * Math.cos(lon);
        const n = new Vector3(x / rx, y / ry, z / rz).normalize();
        return this.vertex(
          [center[0] + x * rx, center[1] + y * ry, center[2] + z * rz],
          [n.x, n.y, n.z],
        );
      });
    });
    for (let i = 0; i < rows; i += 1)
      for (let j = 0; j < segments; j += 1) {
        const a = grid[i]![j]!;
        const b = grid[i]![j + 1]!;
        const c = grid[i + 1]![j]!;
        const d = grid[i + 1]![j + 1]!;
        this.triangle(a, b, d).triangle(a, d, c);
      }
    return this;
  }

  /**
   * An arched hall along z, with walls that have thickness.
   * The arch is half an ellipse. Its ends stay open, so that a wall can sit inside them.
   */
  vault(width: number, height: number, length: number, thickness: number, segments = 22): this {
    const w = width / 2;
    const inner = { w: w - thickness, h: height - thickness };
    const z0 = -length / 2;
    const z1 = length / 2;
    const arch = (a: number, rw: number, rh: number): readonly [number, number] => [
      -Math.cos(a) * rw,
      Math.sin(a) * rh,
    ];
    const normal = (a: number, rw: number, rh: number): readonly [number, number] => {
      const x = -Math.cos(a) / rw;
      const y = Math.sin(a) / rh;
      const l = Math.hypot(x, y);
      return [x / l, y / l];
    };
    const b = Math.min(thickness * 0.35, 0.12);
    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI;
      const a1 = ((i + 1) / segments) * Math.PI;
      const strip = (
        rw0: number,
        rh0: number,
        z0_: number,
        rw1: number,
        rh1: number,
        z1_: number,
        lean: number,
        turn: number,
      ): void => {
        const corner = (a: number, rw: number, rh: number, z: number): number => {
          const [x, y] = arch(a, rw, rh);
          const [nx, ny] = normal(a, w, height);
          return this.vertex([x, y, z], [nx * lean, ny * lean, turn]);
        };
        const p = corner(a0, rw0, rh0, z0_);
        const q = corner(a1, rw0, rh0, z0_);
        const r = corner(a1, rw1, rh1, z1_);
        const s = corner(a0, rw1, rh1, z1_);
        this.triangle(p, s, r).triangle(p, r, q);
      };
      strip(w, height, z0 + b, w, height, z1 - b, 1, 0);
      strip(w, height, z1 - b, w - b, height - b, z1, 0.7, 0.7);
      strip(w - b, height - b, z1, inner.w, inner.h, z1, 0, 1);
      strip(inner.w, inner.h, z1, inner.w, inner.h, z0, -1, 0);
      strip(inner.w, inner.h, z0, w - b, height - b, z0, 0, -1);
      strip(w - b, height - b, z0, w, height, z0 + b, 0.7, -0.7);
    }
    return this;
  }

  /** A flat plate with a rounded outline and rounded holes, facing +z or -z. */
  plate(
    outline: readonly (readonly [number, number])[],
    z: number,
    facing: 1 | -1 = 1,
  ): this {
    const points = outline.map(([x, y]) => [x, y, z] as Point);
    return this.face(facing > 0 ? points : points.reverse());
  }

  /** A wall with openings. It has a front at `z`, a back `thickness` behind it, and lined holes. */
  wall(
    outline: readonly (readonly [number, number])[],
    holes: readonly (readonly (readonly [number, number])[])[],
    z: number,
    thickness: number,
  ): this {
    const contour = outline.map(([x, y]) => new Vector2(x, y));
    const cuts = holes.map((hole) => hole.map(([x, y]) => new Vector2(x, y)));
    const faces = ShapeUtils.triangulateShape(contour, cuts);
    const all = [...outline, ...holes.flat()];
    const front = all.map(([x, y]) => this.vertex([x, y, z], [0, 0, 1]));
    const back = all.map(([x, y]) => this.vertex([x, y, z - thickness], [0, 0, -1]));
    for (const [a, b, c] of faces as [number, number, number][]) {
      const [p, q, r] = [all[a]!, all[b]!, all[c]!];
      const turn = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      if (turn > 0) {
        this.triangle(front[a]!, front[b]!, front[c]!);
        this.triangle(back[a]!, back[c]!, back[b]!);
      } else {
        this.triangle(front[a]!, front[c]!, front[b]!);
        this.triangle(back[a]!, back[b]!, back[c]!);
      }
    }
    for (const hole of holes) this.lining(hole, z, thickness);
    return this;
  }

  /** The inside faces of an opening. */
  lining(hole: readonly (readonly [number, number])[], z: number, thickness: number): this {
    for (let i = 0; i < hole.length; i += 1) {
      const a = hole[i]!;
      const b = hole[(i + 1) % hole.length]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 1e-6) continue;
      const n: Point = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length, 0];
      const p = this.vertex([a[0], a[1], z], n);
      const q = this.vertex([b[0], b[1], z], n);
      const r = this.vertex([b[0], b[1], z - thickness], n);
      const s = this.vertex([a[0], a[1], z - thickness], n);
      this.triangle(p, r, q).triangle(p, s, r);
    }
    return this;
  }

  /** A raised frame around an opening. */
  frame(
    inner: readonly (readonly [number, number])[],
    outer: readonly (readonly [number, number])[],
    z: number,
    depth: number,
  ): this {
    const count = inner.length;
    for (let i = 0; i < count; i += 1) {
      const j = (i + 1) % count;
      const [a, b, c, d] = [inner[i]!, inner[j]!, outer[j]!, outer[i]!];
      if (Math.hypot(c[0] - d[0], c[1] - d[1]) < 1e-6) continue;
      this.face([
        [a[0], a[1], z + depth],
        [d[0], d[1], z + depth],
        [c[0], c[1], z + depth],
        [b[0], b[1], z + depth],
      ]);
      this.face([
        [d[0], d[1], z + depth],
        [d[0], d[1], z],
        [c[0], c[1], z],
        [c[0], c[1], z + depth],
      ]);
      this.face([
        [b[0], b[1], z + depth],
        [b[0], b[1], z],
        [a[0], a[1], z],
        [a[0], a[1], z + depth],
      ]);
    }
    return this;
  }

  build(): ObjectMesh {
    // Bars come last, because the picture draws them in their own way when they are thin.
    const solid: number[] = [];
    const thin: number[] = [];
    for (let i = 0; i < this.indices.length; i += 3) {
      const corners = this.indices.slice(i, i + 3);
      (corners.some((corner) => this.traits[corner * 4 + 3]! > 0) ? thin : solid).push(...corners);
    }
    const count = this.positions.length / 3;
    const normal = new Int8Array(count * 4);
    const paint = new Uint8Array(count * 4);
    const trait = new Uint8Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      const [x, y, z] = this.normals.slice(i * 3, i * 3 + 3) as [number, number, number];
      const [r, g, b, finish] = this.paints.slice(i * 4, i * 4 + 4) as [number, number, number, number];
      const [gloss, slot, soiled, bar] = this.traits.slice(i * 4, i * 4 + 4) as [number, number, number, number];
      const inside = finish === FINISH.room;
      // Close to the ground, half of the view is taken by the thing itself.
      const high = Math.min(1, Math.max(0, this.positions[i * 3 + 1]! / 1.6));
      const open = inside ? 0.12 : 0.62 + 0.38 * high * high * (3 - 2 * high);
      normal.set(normalBytes(x, y, z, open), i * 4);
      paint.set(paintBytes(r, g, b, finish), i * 4);
      trait.set(traitBytes(inside ? 0.8 : gloss, slot, soiled, bar), i * 4);
    }
    return meshOf({
      position: Float32Array.from(this.positions),
      normal,
      paint,
      trait,
      index: count > 65535 ? Uint32Array.from([...solid, ...thin]) : Uint16Array.from([...solid, ...thin]),
      parts: [solid.length, thin.length, 0],
    });
  }
}

/** Corners of a rounded rectangle in counterclockwise order. */
export function roundedRectangle(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  steps = 5,
): [number, number][] {
  const points: [number, number][] = [];
  const corners = [
    [x + width / 2 - radius, y + height / 2 - radius, 0],
    [x - width / 2 + radius, y + height / 2 - radius, 1],
    [x - width / 2 + radius, y - height / 2 + radius, 2],
    [x + width / 2 - radius, y - height / 2 + radius, 3],
  ] as const;
  for (const [cx, cy, quarter] of corners)
    for (let i = 0; i <= steps; i += 1) {
      const angle = (quarter + i / steps) * (Math.PI / 2);
      points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
    }
  return points;
}
