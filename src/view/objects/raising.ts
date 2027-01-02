/**
 * Lets the parts of a thing go up one after the other.
 *
 * Each part grows out of a plane that it touches: a pole out of the ground, a bar from one pole to
 * the next, cloth down from its upper edge. So on its way, no part is anywhere outside of the place
 * that it will take, and what is free of other things when all stands is so at any time before.
 * `goingUp` in `src/view/shaders/object.ts` does the same with each corner.
 */

import { BufferAttribute, Euler, Matrix4, Vector3 } from 'three';
import { clamp } from '../../core/math.ts';
import { meshOf, type ObjectMesh, type ObjectModel } from './model.ts';
import { Shape, type Point } from './shape.ts';

/** Not even a small part is there at once. It takes as long as one that has so far to go, in meters. */
const LEAST = 1.2;
/** Share of its time in which a part sets out, and in which it comes to rest. */
export const EASE = 0.15;
/** What is shorter than this is a knot and no bar, in meters. */
const SHORTEST_STICK = 0.3;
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

/**
 * What people put up in one go, from one place. Where a town builds itself while somebody watches,
 * nothing at a scaffold moves but the parts of one such act. See `src/view/works.ts`.
 */
export interface Act {
  /** Acts follow each other by this number. */
  order: number;
  /** The foot of the cloth beside which they stand, and the direction out of it. */
  at: Point;
  out: readonly [x: number, z: number];
}

/** A pole or a bar that somebody carries and puts in its place, with all that is tied to it. */
export interface Stick {
  /** Its two ends where it stands or lies in the end. */
  from: Point;
  to: Point;
  /** The wall at which they put it up, see `Act`. */
  act: Act;
}

/** An act with the seconds that it takes, and the bars that go up in it. */
export interface TimedAct extends Act {
  seconds: number;
  sticks: readonly Stick[];
}

/** A copy knows only so many steps between nothing and all, see `marks.ts`. */
const COPY_STEPS = 63;
/**
 * Most acts of one model. Each has a step of its own in which its parts are on their way, and at
 * both ends of that step, all of them are still. A model with more acts joins some, see `inFewActs`.
 */
export const MOST_ACTS = COPY_STEPS - 1;
/** How much of a model stands after some of its acts, so that no part of it is on its way. */
export const afterActs = (done: number, all: number): number =>
  done >= all ? 1 : done / COPY_STEPS;
/** The acts of one stage of the work have numbers with the same thousand. See `Acts`. */
export const ACTS_IN_STAGE = 1000;
/** Meters of work in a second, and the seconds that an act takes at least and at most. */
const PACE = 0.55;
const ACT_SECONDS = [6, 18] as const;

/** A model whose parts go up in their turn. */
export interface RaisedModel extends ObjectModel {
  /** The acts in which people put it up, in their order. Empty where all of it goes on at once. */
  acts: readonly TimedAct[];
  /** The farthest that any corner moves between two shares of the work, in meters. */
  stirs: (before: number, now: number) => number;
  /** Lets go of its meshes. They are made again for whoever asks. */
  forget: () => void;
}
/** One bar of such a model, or what goes up in one of its acts. */
export type PieceModel = ObjectModel & Pick<RaisedModel, 'forget'>;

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

/** How a thing that lies along x has to be turned to reach from one place to another. */
export function stickPose(from: Point, to: Point): { heading: number; roll: number } {
  const [x, y, z] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  return { heading: Math.atan2(-z, x), roll: Math.atan2(y, Math.hypot(x, z)) };
}

interface Part extends Turn {
  /** Its first corner, and the one after its last. */
  from: number;
  to: number;
  /** The place that each of its corners comes from. */
  origin: Origin;
  /** How far its farthest corner has to go, in meters. */
  long: number;
  act: Act | null;
  /** The ends of a bar. What follows it without any is tied to it. */
  ends: readonly [Point, Point] | null;
}

/** Collects the parts of a thing, and draws them so that each goes up in its turn. */
export class Raising {
  shape = new Shape();
  /** The mesh of all parts, once `build` has drawn it. */
  private drawn: ObjectMesh | null = null;
  /** Where the triangles of each part begin in the index of that mesh, for each of its groups. */
  private triangles: readonly (readonly number[][])[] | null = null;
  private readonly parts: Part[] = [];
  /** The act to which the next parts belong. */
  act: Act | null = null;

  /**
   * Adds what `make` draws as one part, and tells when it goes up. With the turn of another part, it
   * goes up as a piece of that one.
   */
  part(
    when: number | Turn,
    origin: Origin,
    make: (shape: Shape) => void,
    ends: Part['ends'] = null,
  ): Turn {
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
    const part = { from, to, origin, begins, takes, long, act: this.act, ends };
    this.parts.push(part);
    return part;
  }

  /** A round bar that grows from one end to the other. */
  bar(begins: number, from: Point, to: Point, radius: number, sides: number, end = radius): Turn {
    const way = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
    const ends = Math.hypot(...way) > SHORTEST_STICK ? ([from, to] as const) : null;
    return this.part(
      begins,
      outOfPlane(from, way),
      (shape) => shape.bar(from, to, radius, sides, end),
      ends,
    );
  }

  /** How long all of it takes, in meters. */
  private get whole(): number {
    return this.parts.reduce((most, { begins, takes }) => Math.max(most, begins + takes), LEAST);
  }

  /** The acts of all parts, by their order, with when each begins and ends in meters of work. */
  private spans(): Map<number, { act: Act; begins: number; ends: number }> {
    const spans = new Map<number, { act: Act; begins: number; ends: number }>();
    for (const { act, begins, takes } of this.parts) {
      if (!act) continue;
      const span = spans.get(act.order) ?? { act, begins: Infinity, ends: 0 };
      span.begins = Math.min(span.begins, begins);
      span.ends = Math.max(span.ends, begins + takes);
      spans.set(act.order, span);
    }
    return new Map([...spans].sort(([a], [b]) => a - b));
  }

  /**
   * Joins acts that follow each other in one stage until there are no more than `MOST_ACTS`. Nobody
   * can tell in advance how many acts a roof has. It goes by their numbers alone, because the fine
   * drawing and the plain one have to agree.
   */
  private inFewActs(): void {
    const stages = new Map<number, number[]>();
    for (const order of this.spans().keys()) {
      const stage = Math.floor(order / ACTS_IN_STAGE);
      stages.set(stage, [...(stages.get(stage) ?? []), order]);
    }
    if (stages.size > MOST_ACTS) throw new Error(`${stages.size} stages are too many.`);
    const kept = new Map([...stages].map(([stage, orders]) => [stage, orders.length]));
    const count = (): number => [...kept.values()].reduce((sum, one) => sum + one, 0);
    while (count() > MOST_ACTS) {
      const [stage, most] = [...kept].reduce((a, b) => (b[1] > a[1] ? b : a));
      kept.set(stage, most - 1);
    }
    const joined = new Map(
      [...stages].flatMap(([stage, orders]) =>
        orders.map((order, i) => {
          const into = Math.floor((i * kept.get(stage)!) / orders.length);
          return [order, orders[Math.ceil((into * orders.length) / kept.get(stage)!)]!] as const;
        }),
      ),
    );
    for (const part of this.parts)
      if (part.act) part.act = { ...part.act, order: joined.get(part.act.order)! };
  }

  get acts(): TimedAct[] {
    return [...this.spans().values()].map(({ act, begins, ends }) => ({
      ...act,
      seconds: clamp((ends - begins) / PACE, ...ACT_SECONDS),
      sticks: this.sticksOf(act.order).map(([{ ends, act: own }]) => ({
        ...{ from: ends![0], to: ends![1], act: own! },
      })),
    }));
  }

  /** The bars of an act, each with the parts that are tied to it. */
  private sticksOf(order: number): [Part, ...Part[]][] {
    const sticks: [Part, ...Part[]][] = [];
    for (const part of this.parts) {
      if (part.act?.order !== order) continue;
      if (part.ends) sticks.push([part]);
      else sticks.at(-1)?.push(part);
    }
    return sticks;
  }

  /**
   * One bar of an act alone, by the numbers of both. It begins at the origin and lies along x, so a
   * copy of it can be held in any direction, see `stickPose`.
   */
  cutStick(act: number, stick: number): ObjectMesh {
    const parts: Part[] = this.sticksOf([...this.spans().keys()][act] ?? NaN)[stick] ?? [];
    // Not every number of a version names a bar. Such a version still has a size.
    if (parts.length === 0) return this.build();
    const { mesh } = this.cut(parts);
    const ends = parts[0]?.ends;
    if (!ends) return mesh;
    const { heading, roll } = stickPose(ends[0], ends[1]);
    const back = new Matrix4()
      .makeRotationFromEuler(new Euler(0, heading, roll, 'YXZ'))
      .setPosition(...ends[0])
      .invert();
    const { position, normal } = mesh.geometry.attributes as Record<string, BufferAttribute>;
    position!.applyMatrix4(back);
    const turned = new Vector3();
    for (let i = 0; i < normal!.count; i += 1) {
      turned.fromBufferAttribute(normal!, i).transformDirection(back);
      normal!.setXYZ(i, turned.x, turned.y, turned.z);
    }
    return mesh;
  }

  /** Only what goes up in one act, which takes all of its time. */
  cutAct(act: number): ObjectMesh {
    const [order, span] = [...this.spans()][act] ?? [NaN, null];
    if (!span) return this.build();
    const parts = this.parts.filter((part) => part.act?.order === order);
    const { mesh, corners } = this.cut(parts);
    const long = span.ends - span.begins;
    const origins = new Float32Array(corners.length * 4);
    const { position } = this.drawn!.geometry.attributes as Record<string, BufferAttribute>;
    corners.forEach((corner, i) => {
      const { from, to, begins, takes, origin } = parts.find((part) => corner < part.to)!;
      if (corner < from || corner >= to) throw new Error('A corner belongs to no part.');
      const at: Point = [position!.getX(corner), position!.getY(corner), position!.getZ(corner)];
      const turn = turnOf({ begins: (begins - span.begins) / long, takes: takes / long });
      origins.set([...origin(at), turn], i * 4);
    });
    mesh.geometry.setAttribute('origin', new BufferAttribute(origins, 4));
    return mesh;
  }

  /**
   * A mesh of some parts alone, and which corners of the whole it has. To draw the whole once more for
   * each of them would stop the picture whenever somebody takes some bars from a wagon.
   */
  private cut(parts: readonly Part[]): { mesh: ObjectMesh; corners: readonly number[] } {
    const { geometry } = (this.drawn ??= this.build());
    const { index, attributes } = geometry;
    const triangles = (this.triangles ??= this.sorted(geometry));
    const corners: number[] = [];
    const rows = new Map<number, number>();
    const cut: number[] = [];
    const counts: [number, number, number] = [0, 0, 0];
    const numbers = parts.map((part) => this.parts.indexOf(part));
    triangles.forEach((group, i) => {
      for (const number of numbers)
        for (const start of group[number]!) {
          for (let k = start; k < start + 3; k += 1) {
            const corner = index!.getX(k);
            let row = rows.get(corner);
            if (row === undefined) {
              rows.set(corner, (row = corners.length));
              corners.push(corner);
            }
            cut.push(row);
          }
          counts[i as 0 | 1 | 2] += 3;
        }
    });
    const kept = <T extends Float32Array | Int8Array | Uint8Array>(name: string): T => {
      const { array, itemSize } = attributes[name]!;
      const next = new (array.constructor as new (length: number) => T)(corners.length * itemSize);
      corners.forEach((corner, row) => {
        for (let k = 0; k < itemSize; k += 1)
          next[row * itemSize + k] = array[corner * itemSize + k]!;
      });
      return next;
    };
    const mesh = meshOf({
      position: kept<Float32Array>('position'),
      normal: kept<Int8Array>('normal'),
      paint: kept<Uint8Array>('paint'),
      trait: kept<Uint8Array>('trait'),
      index: Uint32Array.from(cut),
      parts: counts,
    });
    return { mesh, corners };
  }

  /** Finds the triangles of every part, for each group of the mesh. */
  private sorted({ index, groups }: ObjectMesh['geometry']): number[][][] {
    const partOf = new Int32Array(this.parts.reduce((most, { to }) => Math.max(most, to), 0));
    this.parts.forEach(({ from, to }, number) => partOf.fill(number, from, to));
    const triangles = [0, 1, 2].map(() => this.parts.map((): number[] => []));
    for (const { start, count, materialIndex } of groups)
      for (let i = start; i < start + count; i += 3)
        triangles[materialIndex!]![partOf[index!.getX(i)]!]!.push(i);
    return triangles;
  }

  /** Gives every part its time in a model that goes up act by act. */
  private inActs(): readonly Part[] {
    const spans = this.spans();
    const orders = [...spans.keys()];
    return this.parts.map((part) => {
      const act = orders.indexOf(part.act!.order);
      // A corner knows its time in a thousandth, so its parts keep away from both ends.
      return { ...part, begins: (act + 0.25) / COPY_STEPS, takes: 0.5 / COPY_STEPS };
    });
  }

  /** The mesh, with the place that each corner comes from and when it sets out. */
  build(): ObjectMesh {
    if (this.drawn) return this.drawn;
    const mesh = this.shape.build();
    const origin = new Float32Array(this.shape.count * 4);
    const hasActs = this.parts.some(({ act }) => act !== null);
    if (hasActs) this.inFewActs();
    const parts = hasActs ? this.inActs() : this.parts;
    const whole = hasActs ? 1 : this.whole;
    for (const part of parts) {
      const turn = turnOf({ begins: part.begins / whole, takes: part.takes / whole });
      for (let i = part.from; i < part.to; i += 1)
        origin.set([...part.origin(this.shape.corner(i)), turn], i * 4);
    }
    mesh.geometry.setAttribute('origin', new BufferAttribute(origin, 4));
    // The mesh has its own copy of all corners, and from now on only the turns matter.
    this.shape = new Shape();
    return (this.drawn = mesh);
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

/** Both shares of a turn in one number below zero: the steps before it begins, and its time. */
const turnOf = ({ begins, takes }: Turn): number =>
  -(Math.floor(begins * STEPS) + Math.min(0.999, takes));
