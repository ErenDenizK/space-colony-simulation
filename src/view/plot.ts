/**
 * The ground that a thing takes up, and how people get off it: straight out of the door until they
 * have passed the walls, and from there along its edge. Its size comes from the manifest, so the ways
 * of a town do not depend on which meshes have arrived.
 */

import { clamp } from '../core/math.ts';
import { objectModel } from './objects/catalog.ts';
import type { Placement } from './settlement.ts';

type Spot = readonly [x: number, z: number];

/** Room that people leave beside what they walk around, in meters. */
const BESIDE = 0.6;
/** Distance of the corners of a way that leads around a plot, in meters. */
const FINE = 0.5;
/** People cut a corner by this much at most, in meters. */
const CUT = 0.3;
/** Distance of the corners of a street that goes along an edge, in meters. */
const PIECE = 3;

export class Plot {
  private readonly x: number;
  private readonly z: number;
  private readonly heading: number;
  private readonly sin: number;
  private readonly cos: number;
  /** Half its size to the right and ahead, with the room beside it, in meters. */
  private readonly half: readonly [number, number];
  /** Nothing farther away than this from its middle is near it, in meters. */
  private readonly reach: number;

  constructor({ kind, variant, scale, x, z, heading }: Placement) {
    const { width, depth } = objectModel(kind, variant);
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.sin = Math.sin(heading);
    this.cos = Math.cos(heading);
    this.half = [(width / 2) * scale + BESIDE, (depth / 2) * scale + BESIDE];
    this.reach = Math.hypot(...this.half) + 3;
  }

  /** Whether a place is on it, at least so many meters from its edge. */
  holds([x, z]: Spot, inside = 0): boolean {
    const [right, ahead] = this.within(x, z);
    return Math.abs(right) < this.half[0] - inside && Math.abs(ahead) < this.half[1] - inside;
  }

  /** Where somebody comes off it who walks from a place in a direction. */
  leftFrom([x, z]: Spot, heading: number): [number, number] {
    if (!this.holds([x, z])) return [x, z];
    const at = this.within(x, z);
    const turn = heading - this.heading;
    const meters = Math.min(
      ...[Math.sin(turn), Math.cos(turn)].map((step, i) =>
        Math.abs(step) < 1e-6 ? Infinity : (this.half[i]! * Math.sign(step) - at[i]!) / step,
      ),
    );
    return [x + meters * Math.sin(heading), z + meters * Math.cos(heading)];
  }

  /** The nearest place on its edge, and whether that is at its front or back. */
  private edge([x, z]: Spot): { at: [number, number]; isAhead: boolean; corner: [number, number] } {
    const at = this.within(x, z);
    const corner = this.half.map((size, i) => (at[i]! < 0 ? -size : size)) as [number, number];
    const isAhead = this.half[1] - Math.abs(at[1]) <= this.half[0] - Math.abs(at[0]);
    at[isAhead ? 1 : 0] = corner[isAhead ? 1 : 0];
    return { at: this.outside(at), isAhead, corner: this.outside(corner) };
  }

  /** The nearest place beside it. */
  beside(place: Spot): [number, number] {
    return this.holds(place) ? this.edge(place).at : [...place];
  }

  /** The corner that somebody has to go around on the straight way between two places beside it. */
  cornerBetween([x, z]: Spot, [toX, toZ]: Spot): [number, number] | null {
    if (
      Math.min(Math.hypot(x - this.x, z - this.z), Math.hypot(toX - this.x, toZ - this.z)) >
      this.reach
    )
      return null;
    const middle = [(x + toX) / 2, (z + toZ) / 2] as const;
    for (const share of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      const place = [x + share * (toX - x), z + share * (toZ - z)] as const;
      if (this.holds(place, CUT)) return this.edge(middle).corner;
    }
    return null;
  }

  /** The same way, but along the edge wherever it would cross the plot. */
  around(way: readonly Spot[]): [number, number][] {
    const out: [number, number][] = [];
    let was: boolean | null = null;
    way.forEach(([x, z], i) => {
      const [toX, toZ] = way[i + 1] ?? [x, z];
      const steps = Math.max(1, Math.ceil(Math.hypot(toX - x, toZ - z) / FINE));
      for (let step = 0; step < steps; step += 1) {
        const share = step / steps;
        const place = [x + share * (toX - x), z + share * (toZ - z)] as const;
        if (!this.holds(place)) {
          if (step === 0) out.push([...place]);
          was = null;
          continue;
        }
        const { at, isAhead, corner } = this.edge(place);
        if (was !== null && was !== isAhead) out.push(corner);
        was = isAhead;
        out.push(at);
      }
    });
    return out;
  }

  /**
   * The same way, but around the plot by the shorter side where it goes through. It keeps all of its
   * other corners, and ways that go by the same side share those along the edge. A way that begins
   * or ends on the plot stays as it is there.
   */
  passedBy(way: readonly Spot[]): readonly Spot[] {
    const out: Spot[] = [];
    /** Where it has gone in, along the edge, and how many corners it had by then. */
    let entered: { at: number; corners: number } | null = null;
    way.forEach((place, i) => {
      const before = way[i - 1];
      const crossed = before && this.crossed(before, place);
      if (crossed?.enters !== undefined) entered = { at: crossed.enters, corners: out.length };
      if (crossed?.leaves !== undefined && entered) {
        out.length = entered.corners;
        out.push(...this.along(entered.at, crossed.leaves));
        entered = null;
      }
      out.push(place);
    });
    return out;
  }

  /** Where a straight way goes in and out, in meters along the edge. */
  private crossed([x, z]: Spot, [toX, toZ]: Spot): { enters?: number; leaves?: number } | null {
    const [from, to] = [this.within(x, z), this.within(toX, toZ)];
    let [first, last] = [-Infinity, Infinity];
    for (const i of [0, 1] as const) {
      const [half, step] = [this.half[i] - CUT, to[i] - from[i]];
      if (step === 0 && Math.abs(from[i]) >= half) return null;
      if (step === 0) continue;
      const [a, b] = [(-half - from[i]) / step, (half - from[i]) / step];
      first = Math.max(first, Math.min(a, b));
      last = Math.min(last, Math.max(a, b));
    }
    if (first >= last || last <= 0 || first >= 1) return null;
    const at = (share: number): number =>
      this.alongOf([from[0] + share * (to[0] - from[0]), from[1] + share * (to[1] - from[1])]);
    return { ...(first >= 0 && { enters: at(first) }), ...(last <= 1 && { leaves: at(last) }) };
  }

  /** How far around the edge the nearest place of it is, in meters, from the corner at the back left. */
  private alongOf([right, ahead]: Spot): number {
    const [w, d] = this.half;
    const [x, z] = [clamp(right, -w, w), clamp(ahead, -d, d)];
    const [toSide, toEnd] = [w - Math.abs(x), d - Math.abs(z)];
    if (toSide < toEnd) return x > 0 ? 2 * w + (z + d) : 4 * w + 2 * d + (d - z);
    return z < 0 ? x + w : 2 * w + 2 * d + (w - x);
  }

  /** The way along the edge from one place on it to another, by the shorter side. */
  private along(from: number, to: number): Spot[] {
    const [width, depth] = [2 * this.half[0], 2 * this.half[1]];
    const around = 2 * (width + depth);
    const onward = (to - from + around) % around;
    const isBack = onward > around / 2;
    const corners: number[] = [];
    for (const [start, side] of [
      [0, width],
      [width, depth],
      [width + depth, width],
      [2 * width + depth, depth],
    ] as const) {
      const pieces = Math.max(1, Math.round(side / PIECE));
      for (let i = 0; i < pieces; i += 1) corners.push(start + (side * i) / pieces);
    }
    const goes = isBack ? around - onward : onward;
    const awayFrom = (at: number): number => ((isBack ? from - at : at - from) + around) % around;
    const passed = corners
      .filter((at) => awayFrom(at) > 0.5 && awayFrom(at) < goes - 0.5)
      .sort((a, b) => awayFrom(a) - awayFrom(b));
    return [from, ...passed, to].map((at) => this.edgeAt(at));
  }

  private edgeAt(along: number): [number, number] {
    const [w, d] = this.half;
    if (along < 2 * w) return this.outside([along - w, -d]);
    if (along < 2 * w + 2 * d) return this.outside([w, along - 2 * w - d]);
    if (along < 4 * w + 2 * d) return this.outside([w - (along - 2 * w - 2 * d), d]);
    return this.outside([-w, d - (along - 4 * w - 2 * d)]);
  }

  private within(x: number, z: number): [right: number, ahead: number] {
    const [dx, dz] = [x - this.x, z - this.z];
    return [this.cos * dx - this.sin * dz, this.sin * dx + this.cos * dz];
  }

  private outside([right, ahead]: Spot): [number, number] {
    return [
      this.x + this.cos * right + this.sin * ahead,
      this.z - this.sin * right + this.cos * ahead,
    ];
  }
}
