/**
 * Lets the parts of a thing go up one after the other.
 *
 * Each part grows out of a plane that it touches: a pole out of the ground, a bar from one pole to
 * the next, cloth down from its upper edge. So on its way, no part is anywhere outside of the place
 * that it will take, and what is free of other things when all stands is so at any time before.
 * `goingUp` in `src/view/shaders/object.ts` does the same with each corner.
 */

import { BufferAttribute } from 'three';
import { clamp } from '../../core/math.ts';
import type { ObjectMesh, ObjectModel } from './model.ts';
import { Shape, type Point } from './shape.ts';

/** Not even a small part is there at once. It takes as long as one that has so far to go, in meters. */
const LEAST = 1.2;
/** Share of its time in which a part sets out, and in which it comes to rest. */
export const EASE = 0.15;
/** The steps in which a corner keeps the time at which its part begins. */
export const STEPS = 1000;

/** How far a part has come after a share of its time. In between, it moves evenly. */
export function eased(share: number): number {
  const t = clamp(share, 0, 1);
  const [early, late] = [Math.min(t, EASE), Math.max(t - 1 + EASE, 0)];
  const even = clamp(t - EASE, 0, 1 - 2 * EASE);
  return ((early * early - late * late) / (2 * EASE) + even + late) / (1 - EASE);
}

/** After which share of its time a part has come so far. */
export function easedBack(way: number): number {
  const far = clamp(way, 0, 1);
  const edge = EASE / 2 / (1 - EASE);
  if (far < edge) return Math.sqrt(2 * EASE * (1 - EASE) * far);
  if (far > 1 - edge) return 1 - Math.sqrt(2 * EASE * (1 - EASE) * (1 - far));
  return far * (1 - EASE) + EASE / 2;
}

/**
 * When a part goes up. Both are in meters, the way of a hand that is always busy: what is longer
 * takes longer. `Raising` fits all of it into the time that there is for the whole.
 */
export interface Turn {
  begins: number;
  takes: number;
}

/** When so much of a part stands. */
export const reached = ({ begins, takes }: Turn, share: number): number =>
  begins + takes * easedBack(share);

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

interface Part extends Turn {
  /** Its first corner, and the one after its last. */
  from: number;
  to: number;
  /** The place that each of its corners comes from. */
  origin: Origin;
  /** How far its farthest corner has to go, in meters. */
  long: number;
}

export class Raising {
  shape = new Shape();
  private readonly parts: Part[] = [];

  /**
   * Adds what `make` draws as one part, and tells when it goes up. With the turn of another part, it
   * goes up as a piece of that one.
   */
  part(when: number | Turn, origin: Origin, make: (shape: Shape) => void): Turn {
    const from = this.shape.count;
    make(this.shape);
    const to = this.shape.count;
    let long = 0;
    for (let i = from; i < to; i += 1) {
      const at = this.shape.corner(i);
      const root = origin(at);
      long = Math.max(long, Math.hypot(at[0] - root[0], at[1] - root[1], at[2] - root[2]));
    }
    const { begins, takes } =
      typeof when === 'number' ? { begins: Math.max(0, when), takes: Math.max(LEAST, long) } : when;
    const part = { from, to, origin, begins, takes, long };
    this.parts.push(part);
    return part;
  }

  /** A round bar that grows from one end to the other. */
  bar(begins: number, from: Point, to: Point, radius: number, sides: number, end = radius): Turn {
    const way = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
    return this.part(begins, outOfPlane(from, way), (shape) => shape.bar(from, to, radius, sides, end));
  }

  /** How long all of it takes, in meters. */
  private get whole(): number {
    return this.parts.reduce((most, { begins, takes }) => Math.max(most, begins + takes), LEAST);
  }

  /** The mesh, with the place that each corner comes from and when it sets out. */
  build(): ObjectMesh {
    const mesh = this.shape.build();
    const origin = new Float32Array(this.shape.count * 4);
    const { whole } = this;
    for (const part of this.parts) {
      // Both shares in one number below zero: the steps before it begins, and the time that it takes.
      const takes = Math.min(0.999, part.takes / whole);
      const turn = -(Math.floor((part.begins / whole) * STEPS) + takes);
      for (let i = part.from; i < part.to; i += 1)
        origin.set([...part.origin(this.shape.corner(i)), turn], i * 4);
    }
    mesh.geometry.setAttribute('origin', new BufferAttribute(origin, 4));
    // The mesh has its own copy of all corners, and from now on only the turns matter.
    this.shape = new Shape();
    return mesh;
  }

  /** The farthest that any corner moves between two shares of the work, in meters. */
  stirs(before: number, now: number): number {
    const { whole } = this;
    const stands = ({ begins, takes }: Turn, share: number): number =>
      eased((share * whole - begins) / takes);
    return this.parts.reduce(
      (most, part) =>
        Math.max(most, Math.abs(stands(part, now) - stands(part, before)) * part.long),
      0,
    );
  }
}
