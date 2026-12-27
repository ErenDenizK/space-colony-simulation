import { type BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import {
  gridSurface,
  orientOutward,
  type Paint,
  type PartBin,
  rod,
  rope,
  softBox,
  turned,
} from '../../objects/src/kit/shapes';

export type Triple = readonly [number, number, number];
export const vector = ([x, y, z]: Triple): Vector3 => new Vector3(x, y, z);

/** A corner of a room or a yard with its own origin. Things are placed in it in meters. */
export class Nook {
  private readonly matrix: Matrix4;

  constructor(
    readonly parts: PartBin,
    readonly group: string,
    at: Triple = [0, 0, 0],
    /** An angle around y, or angles around all three axes. */
    turn: number | Triple = 0,
    outer?: Matrix4,
  ) {
    const angles: Triple = typeof turn === 'number' ? [0, turn, 0] : turn;
    this.matrix = new Matrix4().compose(
      vector(at),
      new Quaternion().setFromEuler(new Euler(...angles)),
      new Vector3(1, 1, 1),
    );
    if (outer) this.matrix.premultiply(outer);
  }

  nook(at: Triple, turn: number | Triple = 0, group = this.group): Nook {
    return new Nook(this.parts, group, at, turn, this.matrix);
  }

  /** A place of the nook in the space of the object. */
  place(at: Triple): Vector3 {
    return vector(at).applyMatrix4(this.matrix);
  }

  add(geometry: BufferGeometry, paint: Paint): this {
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    this.parts.add(this.group, geometry.applyMatrix4(this.matrix), paint);
    return this;
  }

  /** A box. Below 9 mm its edges stay sharp, which costs a tenth. */
  box(
    size: Triple,
    center: Triple,
    paint: Paint,
    radius = 0.006,
    rotation: Triple = [0, 0, 0],
  ): this {
    return this.add(softBox([...size], [...center], radius, [...rotation]), paint);
  }

  bar(from: Triple, to: Triple, radius: number, paint: Paint, sides = 7): this {
    return this.add(rod(vector(from), vector(to), radius, sides), paint);
  }

  cord(points: readonly Triple[], radius: number, paint: Paint, sides = 5, closed = false): this {
    return this.add(rope(points.map(vector), radius, sides, closed), paint);
  }

  lathe(
    outline: readonly (readonly [radius: number, height: number])[],
    center: Triple,
    paint: Paint,
    sides = 14,
  ): this {
    return this.add(turned(outline, [...center], sides), paint);
  }

  /** A ball, for heads, planets, and lamps. */
  ball(center: Triple, radius: number, paint: Paint, sides = 14, squash = 1): this {
    const rings = Math.max(5, Math.round(sides * 0.55));
    const outline = Array.from({ length: rings + 1 }, (_, i): [number, number] => {
      const tilt = -Math.PI / 2 + (i / rings) * Math.PI;
      return [Math.max(0.0008, Math.cos(tilt) * radius), Math.sin(tilt) * radius * squash];
    });
    return this.add(roundTurned(outline, center, sides), paint);
  }
}

/** Turned around the vertical axis and smooth across its rings, for balls and domes. */
export function roundTurned(
  outline: readonly (readonly [radius: number, height: number])[],
  center: Triple,
  sides: number,
): BufferGeometry {
  return orientOutward(
    gridSurface(
      outline.map(([radius, height]) =>
        Array.from({ length: sides }, (_, i) => {
          const angle = (i / sides) * Math.PI * 2;
          return new Vector3(
            center[0] + Math.cos(angle) * radius,
            center[1] + height,
            center[2] + Math.sin(angle) * radius,
          );
        }),
      ),
      { closed: true },
    ),
  );
}
