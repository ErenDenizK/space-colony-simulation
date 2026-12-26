/**
 * Lets the parts of a thing go up one after the other.
 *
 * Each part grows out of a plane that it touches: a pole out of the ground, a bar from one pole to
 * the next, cloth down from its upper edge. So on its way, no part is anywhere outside of the place
 * that it will take, and what is free of other things when all stands is so at any time before.
 * `goingUp` in `src/view/shaders/object.ts` does the same with each corner.
 */

import { BufferAttribute } from 'three';
import { clamp, smoothstep } from '../../core/math.ts';
import type { ObjectMesh, ObjectModel } from './model.ts';
import { Shape, type Point } from './shape.ts';

/** Share of the whole work in which one part goes up. A later part than `LAST` would never stand. */
export const RAISING = 0.4;
export const LAST = 1 - RAISING;

/** How much of a part stands that begins at a share of the work. */
export const raisedAt = (begins: number, share: number): number =>
  smoothstep(begins, begins + RAISING, share);

/** How long after a part begins some share of it stands, as a share of the work. */
export const untilRaised = (share: number): number =>
  RAISING * (0.5 - Math.sin(Math.asin(1 - 2 * clamp(share, 0, 1)) / 3));

/** A model whose parts go up in their turn. */
export interface RaisedModel extends ObjectModel {
  /** The farthest that any corner moves between two shares of the work, in meters. */
  stirs: (before: number, now: number) => number;
  /** Lets go of its meshes. They are made again for whoever asks. */
  forget: () => void;
}

/** Tells for a corner which place it comes from. */
export type Origin = (corner: Point) => Point;

/** For what grows out of a plane in one direction, such as cloth down from its upper edge. */
export function outOfPlane(root: Point, way: Point): Origin {
  const long = Math.hypot(...way) ** 2;
  return (at) => {
    const gone = way.reduce((sum, w, k) => sum + (at[k]! - root[k]!) * w, 0) / long;
    return [at[0] - gone * way[0], at[1] - gone * way[1], at[2] - gone * way[2]];
  };
}

interface Part {
  /** Its first corner, and the one after its last. */
  from: number;
  to: number;
  /** The place that each of its corners comes from. */
  origin: Origin;
  begins: number;
  /** How far its farthest corner has to go, in meters. */
  long: number;
}

export class Raising {
  readonly shape = new Shape();
  private readonly parts: Part[] = [];

  /** Adds what `make` draws as one part. */
  part(begins: number, origin: Origin, make: (shape: Shape) => void): this {
    const from = this.shape.count;
    make(this.shape);
    const to = this.shape.count;
    this.parts.push({ from, to, origin, begins: clamp(begins, 0, LAST), long: 0 });
    return this;
  }

  /** A round bar that grows from one end to the other. */
  bar(begins: number, from: Point, to: Point, radius: number, sides: number, end = radius): this {
    const way = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
    return this.part(begins, outOfPlane(from, way), (shape) => shape.bar(from, to, radius, sides, end));
  }

  /** The mesh, with the place that each corner comes from and when it sets out. */
  build(): ObjectMesh {
    const mesh = this.shape.build();
    const { array } = mesh.geometry.getAttribute('position');
    const origin = new Float32Array((array.length / 3) * 4);
    for (const part of this.parts)
      for (let i = part.from; i < part.to; i += 1) {
        const at = [array[i * 3]!, array[i * 3 + 1]!, array[i * 3 + 2]!] as const;
        const from = part.origin(at);
        part.long = Math.max(part.long, Math.hypot(...at.map((v, k) => v - from[k]!)));
        origin.set([...from, part.begins], i * 4);
      }
    mesh.geometry.setAttribute('origin', new BufferAttribute(origin, 4));
    return mesh;
  }

  /** The farthest that any corner moves between two shares of the work, in meters. */
  stirs(before: number, now: number): number {
    return Math.max(
      0,
      ...this.parts.map(({ begins, long }) =>
        Math.abs(raisedAt(begins, now) - raisedAt(begins, before)) * long,
      ),
    );
  }
}
