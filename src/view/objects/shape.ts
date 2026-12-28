/** A small set of solids for what is made on the page itself. Edges are beveled, because bare edges look like paper. */

import { Matrix4, Vector3 } from 'three';
import type { Rgb } from '../look.ts';
import { normalBytes, paintBytes, spillByte, traitBytes } from './corners.ts';
import { FINISH, meshOf, type Finish, type ObjectMesh } from './model.ts';

export type Point = readonly [number, number, number];

/**
 * The hull and the deck of a raft. What the sea does to them is in `src/view/shaders/deck.ts`.
 *
 * It is not one of `FINISH`, because designs cannot use it, and a change there makes the tools bake
 * all objects anew.
 */
export const DECK_FINISH = 12;

export interface Paint {
  color: Rgb;
  finish?: Finish | typeof DECK_FINISH;
  /** 0 is chalk, 1 is polished. */
  gloss?: number;
  /** Window slot that lights this surface, for rooms, lamps, and membranes. */
  slot?: number;
  /** Height up to which soil clings to the surface, in meters. */
  soiled?: number;
}

/** Closer than this, a lamp gets no brighter, because it has a size. As in `tools/objects`. */
const LAMP_METERS = 0.35;

export class Shape {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly paints: number[] = [];
  private readonly traits: number[] = [];
  private readonly indices: number[] = [];
  private paint: Paint = { color: [0.5, 0.5, 0.5] };
  private matrix = new Matrix4();
  private lamp: { at: Vector3; strength: number } | null = null;

  /** How many corners it has so far. */
  get count(): number {
    return this.positions.length / 3;
  }

  /** Where one of its corners is. */
  corner(i: number): Point {
    return [this.positions[i * 3]!, this.positions[i * 3 + 1]!, this.positions[i * 3 + 2]!];
  }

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

  /**
   * Lets a lamp of this strength shine on every solid surface that follows. Nothing throws a shadow
   * in its light. The model has to name the room of the lamp as `outside`.
   */
  litBy(at: Point, strength: number): this {
    this.lamp = { at: new Vector3(...at), strength };
    return this;
  }

  /** What the lamp throws on a place, packed as `corners.ts` wants it. */
  private spillAt(position: Vector3, normal: Vector3): number {
    if (!this.lamp) return 0;
    const way = this.lamp.at.clone().sub(position);
    const facing = Math.max(0, way.clone().normalize().dot(normal));
    return spillByte((this.lamp.strength * facing) / (way.lengthSq() + LAMP_METERS ** 2));
  }

  vertex(p: Point, n: Point): number {
    const position = new Vector3(...p).applyMatrix4(this.matrix);
    const normal = new Vector3(...n).transformDirection(this.matrix);
    this.positions.push(position.x, position.y, position.z);
    this.normals.push(normal.x, normal.y, normal.z);
    const { color, finish = FINISH.solid, gloss = 0.15, slot = 0, soiled = 0 } = this.paint;
    this.paints.push(color[0], color[1], color[2], finish);
    const lit = finish === FINISH.solid ? this.spillAt(position, normal) : 0;
    this.traits.push(gloss, slot || lit, soiled, 0);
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

  /** A rope or a bent pipe through these points. Its ends stay open, so they belong inside of something. */
  cord(points: readonly Point[], radius: number, sides = 5): this {
    const places = points.map((p) => new Vector3(...p));
    const rings = places.map((place, i) => {
      const axis = (places[i + 1] ?? place).clone().sub(places[i - 1] ?? place).normalize();
      const side = new Vector3(0, 1, 0);
      if (Math.abs(axis.y) > 0.9) side.set(1, 0, 0);
      side.cross(axis).normalize();
      const other = new Vector3().crossVectors(axis, side);
      return Array.from({ length: sides + 1 }, (_, j) => {
        const angle = (j / sides) * Math.PI * 2;
        const n = side
          .clone()
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(other, Math.sin(angle));
        const id = this.vertex(place.clone().addScaledVector(n, radius).toArray(), n.toArray());
        if (radius < 0.2) this.traits[id * 4 + 3] = radius;
        return id;
      });
    });
    for (let i = 0; i < rings.length - 1; i += 1)
      for (let j = 0; j < sides; j += 1) {
        const [a, b] = [rings[i]![j]!, rings[i]![j + 1]!];
        const [c, d] = [rings[i + 1]![j]!, rings[i + 1]![j + 1]!];
        this.triangle(a, b, d).triangle(a, d, c);
      }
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

  build(): ObjectMesh {
    // Bars come last, because the picture draws them in their own way when they are thin.
    const solid: number[] = [];
    const thin: number[] = [];
    const { positions, normals, paints, traits, indices } = this;
    // A scaffold has thousands of corners and is built while people look, so nothing is copied here.
    const isBar = (at: number): boolean => traits[indices[at]! * 4 + 3]! > 0;
    for (let i = 0; i < indices.length; i += 3)
      (isBar(i) || isBar(i + 1) || isBar(i + 2) ? thin : solid).push(
        indices[i]!,
        indices[i + 1]!,
        indices[i + 2]!,
      );
    const count = positions.length / 3;
    const normal = new Int8Array(count * 4);
    const paint = new Uint8Array(count * 4);
    const trait = new Uint8Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      const [at, own] = [i * 3, i * 4];
      const finish = paints[own + 3]!;
      const inside = finish === FINISH.room;
      // Close to the ground, half of the view is taken by the thing itself.
      const high = Math.min(1, Math.max(0, positions[at + 1]! / 1.6));
      const open = inside ? 0.12 : 0.62 + 0.38 * high * high * (3 - 2 * high);
      normal.set(normalBytes(normals[at]!, normals[at + 1]!, normals[at + 2]!, open), own);
      paint.set(paintBytes(paints[own]!, paints[own + 1]!, paints[own + 2]!, finish), own);
      trait.set(
        traitBytes(inside ? 0.8 : traits[own]!, traits[own + 1]!, traits[own + 2]!, traits[own + 3]!),
        own,
      );
    }
    const index = count > 65535 ? new Uint32Array(indices.length) : new Uint16Array(indices.length);
    index.set(solid);
    index.set(thin, solid.length);
    return meshOf({
      position: new Float32Array(positions),
      normal,
      paint,
      trait,
      index,
      parts: [solid.length, thin.length, 0],
    });
  }
}
