import { Vector3 } from 'three';
import type { Footing } from '../../contract';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';

/** +1 is the front, -1 the back. */
export type Side = 1 | -1;

export const BODY_START_METERS = 3.2;
export const HALF_WIDTH_METERS = 2;
export const FLOOR_METERS = 0.36;
/** The eave, as a share of the way up a flank. */
export const EAVE = 0.58;
/** One horizontal line for the head of the window frame and of the door frame. */
export const HEAD_LINE_METERS = 2.5;
/** The fold between wall and roof is level, and meets the crate where its corner starts to turn. */
export const EAVE_METERS = 2.76;

export interface Opening {
  /** Middle of the opening, in the plane of the clamp ring. */
  center: Vector3;
  width: number;
  height: number;
  radius: number;
  side: Side;
}

/**
 * Bays from the crate to the end frame, in meters. The two over the bed are the narrow ones, because
 * they carry the filled cover. `window` is the strap whose wall part gives way to the window.
 */
const LAYOUTS: Record<number, { bays: readonly number[]; window: number; small: number }> = {
  4: { bays: [1.42, 1.46, 1.46, 1.06], window: 2, small: 3 },
  5: { bays: [1.42, 1.46, 1.46, 1.03, 1.03], window: 2, small: 3 },
  6: { bays: [1.42, 1.5, 1.46, 1.46, 1.03, 1.03], window: 3, small: 1 },
  7: { bays: [1.38, 1.32, 1.34, 1.44, 1.44, 1.0, 1.0], window: 4, small: 2 },
};
/** A platform is round and small, so there the longest house is drawn out less far. */
const LONGEST_ON_DECK_METERS = 7.9;

/** Signed distance in meters from the clear edge of an opening; negative inside it. */
export function distanceTo(opening: Opening, x: number, y: number): number {
  const { center, width, height, radius } = opening;
  const qx = Math.abs(x - center.x) - width / 2 + radius;
  const qy = Math.abs(y - center.y) - height / 2 + radius;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

/**
 * Moves a grid point that lies near the edge of a hole exactly onto that edge, so that a hole cut
 * from whole squares gets a clean outline.
 */
export function snapToEdge(
  opening: Opening,
  point: Vector3,
  edgeMeters: number,
  reachMeters: number,
): Vector3 {
  const distance = distanceTo(opening, point.x, point.y) - edgeMeters;
  if (Math.abs(distance) > reachMeters) return point;
  const e = 0.002;
  const dx = distanceTo(opening, point.x + e, point.y) - distanceTo(opening, point.x - e, point.y);
  const dy = distanceTo(opening, point.x, point.y + e) - distanceTo(opening, point.x, point.y - e);
  const length = Math.hypot(dx, dy) || 1;
  point.x -= (dx / length) * distance;
  point.y -= (dy / length) * distance;
  return point;
}

const STRAP_HALF_METERS = 0.045;

/** Cloth under pressure turns away from a strap within this distance. */
const PINCH_REACH_METERS = 0.15;

/** 0 at a restraint and 1 a hand's width beside it: the tight, round turn of loaded cloth. */
const pinch = (distanceMeters: number, reachMeters = PINCH_REACH_METERS): number =>
  (1 - (1 - clamp01((distanceMeters - STRAP_HALF_METERS) / reachMeters)) ** 2.4) ** 0.6;

/** Loaded cloth between two restraints: a tight turn at each, and one arc with its top midway. */
function pillow(distanceMeters: number, halfWidthMeters: number): number {
  const d = clamp01((distanceMeters - STRAP_HALF_METERS) / (halfWidthMeters - STRAP_HALF_METERS));
  return 0.58 * pinch(distanceMeters) + 0.42 * (1 - (1 - d) ** 2);
}

/** Repeatable small number for a cushion, in [-1, 1]. */
const character = (seed: number): number => {
  const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return (value - Math.floor(value)) * 2 - 1;
};

/** Slow bending of a phase, so that folds are not evenly spaced. */
const wander = (value: number, seed: number): number =>
  Math.sin(value * 1.7 + seed) * 0.9 + Math.sin(value * 4.3 + seed * 2.1) * 0.5;

/** Distance from a point to a segment, all in meters on the unrolled skin. */
function toSegment(p: readonly number[], a: readonly number[], b: readonly number[]): number {
  const [dx, dy] = [b[0]! - a[0]!, b[1]! - a[1]!];
  const share = clamp01(((p[0]! - a[0]!) * dx + (p[1]! - a[1]!) * dy) / (dx * dx + dy * dy));
  return Math.hypot(p[0]! - a[0]! - dx * share, p[1]! - a[1]! - dy * share);
}

/** One share of the way up a flank is about this long on the cloth. */
const FLANK_METERS = 5;

/** Ribs fan open from the crate, like the folds of a bellows. */
export const leanOf = (t: number): number => 0.2 * Math.max(0, t) ** 1.6;
/** The ridge dips like a slack line and climbs to the end frame, which is what pulls it tight. */
export const ridgeHeight = (t: number): number => 3 - 0.06 * t + 2.12 * t * t;

/** Where the roof strap over the window parts in two, as a share of the way up the flank. */
export const FORK = 0.62;
/** The legs of the fork meet the window this far from its middle: at the third bolt on each side. */
export const FORK_HALF_METERS = 0.549;
/** The row of bolts in the upper flange of the window. */
export const FORK_FOOT_METERS = 2.4525;

/** The filled cover over the bed. */
export const COVER = {
  /** Lower and upper edge, as shares of the way up the flank. */
  from: 0.565,
  to: 0.885,
  /** Thickness on the crown of a cell, in the seam between two cells, and under a strap. */
  crownMeters: 0.165,
  seamMeters: 0.05,
  pressedMeters: 0.08,
  /** How far its rounded end reaches past its first strap, and how far it clears the end frame. */
  beyondMeters: 0.19,
  clearMeters: 0.035,
} as const;

const KNOTS = [0, 0.12, 0.3, 0.46, EAVE, 0.72, 0.87, 1] as const;

/**
 * The master shape. `t` runs along the house from the crate (0) to the tall end frame (1), and `s`
 * runs up one flank from the ground (0) over the eave to the ridge (1). `side` is +1 at the front.
 * Straps lie at constant `t`, seams at constant `s`, so every part can ask the skin where it is.
 */
export class HouseForm {
  readonly lengthMeters: number;
  /** Places of the straps, with the crate and the end frame. */
  readonly straps: readonly number[];
  /** The strap that carries the window, if there is one. */
  readonly windowStrap: number | null;
  /** Middle of the living end, where the window is or would be. */
  readonly livingX: number;
  readonly window: Opening | null;
  /** Where the two legs of the fork meet the frame of the window, as places [t, s] on the skin. */
  readonly forkFeet: readonly (readonly [t: number, s: number])[];
  readonly smallWindow: Opening | null;
  /**
   * Looks out of the kitchen, so that the back of the house has a face too. Its middle lies as
   * high as the light in the door: at the eyes of somebody who stands.
   */
  readonly porthole: Opening;
  readonly openings: readonly Opening[];
  /** First strap under the filled cover. */
  readonly coverStrap: number;
  /** Seam at the top of the ballast row. Without ballast the skin swells down to its foot. */
  readonly lowSeam: number;

  constructor(options: { bays: number; windows: number; footing: Footing }) {
    const layout = LAYOUTS[Math.round(options.bays)] ?? LAYOUTS[6]!;
    const { footing, windows } = options;
    const drawn = layout.bays.reduce((sum, bay) => sum + bay, 0);
    this.lengthMeters = footing === 'deck' ? Math.min(drawn, LONGEST_ON_DECK_METERS) : drawn;
    this.lowSeam = footing === 'deck' ? 0.012 : 0.12;
    let along = 0;
    this.straps = [0, ...layout.bays.map((bay) => (along += bay) / drawn)].map((t, i) =>
      i === layout.bays.length ? 1 : t,
    );
    const windowAt = this.straps[layout.window]!;
    // The window hangs from the ring of the fork, so its middle lies plumb below that ring.
    this.livingX = this.shiftAlong(windowAt, this.sectionAt(windowAt, FORK)[1]);
    this.windowStrap = windows >= 1 ? windowAt : null;
    this.coverStrap = this.straps[Math.max(layout.bays.length - 2, layout.window + 1)]!;
    this.window =
      windows >= 1
        ? {
            center: new Vector3(this.livingX, 1.71, HALF_WIDTH_METERS + 0.17),
            width: 2.1,
            height: 1.25,
            radius: 0.24,
            side: 1,
          }
        : null;
    this.forkFeet = [-1, 1].map((hand) => {
      const t = this.tAt(this.livingX + hand * FORK_HALF_METERS, FORK_FOOT_METERS);
      return [t, this.shareAt(t, FORK_FOOT_METERS)] as const;
    });
    const bayMiddle = (bay: number, y: number): number =>
      (this.shiftAlong(this.straps[bay]!, y) + this.shiftAlong(this.straps[bay + 1]!, y)) / 2;
    const smallBay =
      (this.straps[layout.small + 1]! - this.straps[layout.small]!) * this.lengthMeters;
    // The same head and foot line, and the same corners, but only one bay wide.
    this.smallWindow =
      windows >= 2
        ? {
            center: new Vector3(bayMiddle(layout.small, 1.71), 1.71, HALF_WIDTH_METERS + 0.17),
            width: Math.min(0.74, smallBay - 0.52),
            height: 1.25,
            radius: 0.24,
            side: 1,
          }
        : null;
    this.porthole = {
      center: new Vector3(
        bayMiddle(layout.window - 1, 1.86) + 0.14,
        FLOOR_METERS + 1.5,
        -HALF_WIDTH_METERS - 0.17,
      ),
      width: 0.62,
      height: 0.62,
      radius: 0.31,
      side: -1,
    };
    this.openings = [this.window, this.smallWindow, this.porthole].filter((o) => o !== null);
  }

  /** `t` for a place this far inside the end frame, in meters. Negative values lie beyond it. */
  fromEnd(meters: number): number {
    return 1 - meters / this.lengthMeters;
  }

  /** `t` for a place this far from the crate, in meters. */
  fromCrate(meters: number): number {
    return meters / this.lengthMeters;
  }

  shiftAlong(t: number, y: number): number {
    return BODY_START_METERS - this.lengthMeters * t - leanOf(t) * y;
  }

  /** Finds `t` for a place on the wall. Lean is small, so a few steps settle it. */
  tAt(x: number, y: number): number {
    let t = this.fromCrate(BODY_START_METERS - x);
    for (let step = 0; step < 5; step += 1)
      t = this.fromCrate(BODY_START_METERS - x - leanOf(t) * y);
    return t;
  }

  /** The canvas leaves the crate through a neck and swells to its full width within one bay. */
  private halfWidth(t: number): number {
    return HALF_WIDTH_METERS - 0.3 * (1 - smoothstep(-0.16, 2.05, t * this.lengthMeters));
  }

  private controlPoints(t: number): [number, number][] {
    const w = this.halfWidth(t);
    const eave = EAVE_METERS;
    const ridge = ridgeHeight(t);
    return [
      [w + 0.1, 0],
      [w + 0.04, 0.55],
      [w + 0.07, 1.3],
      [w + 0.01, eave - 0.42],
      [w - 0.2, eave],
      // The flank of the roof is a little convex: pressure pushes it out, and nothing pulls it in.
      [w * 0.62, lerp(eave, ridge, 0.36)],
      [w * 0.3, lerp(eave, ridge, 0.725)],
      [0.1, ridge],
    ];
  }

  /** Section curve: a cubic through the control points with chord-aware slopes. Returns [z, y]. */
  sectionAt(t: number, s: number): [number, number] {
    const points = this.controlPoints(t);
    const clamped = clamp01(s);
    let index = 0;
    while (index < KNOTS.length - 2 && clamped > KNOTS[index + 1]!) index += 1;
    const slope = (at: number, axis: 0 | 1): number => {
      const from = Math.max(0, at - 1);
      const to = Math.min(points.length - 1, at + 1);
      return (points[to]![axis] - points[from]![axis]) / (KNOTS[to]! - KNOTS[from]!);
    };
    const span = KNOTS[index + 1]! - KNOTS[index]!;
    const u = (clamped - KNOTS[index]!) / span;
    const mix = (axis: 0 | 1): number => {
      const p0 = points[index]![axis];
      const p1 = points[index + 1]![axis];
      const m0 = slope(index, axis) * span;
      const m1 = slope(index + 1, axis) * span;
      const u2 = u * u;
      const u3 = u2 * u;
      return (
        (2 * u3 - 3 * u2 + 1) * p0 +
        (u3 - 2 * u2 + u) * m0 +
        (3 * u2 - 2 * u3) * p1 +
        (u3 - u2) * m1
      );
    };
    return [mix(0), mix(1)];
  }

  /** The smooth shape under the quilting. */
  basePoint(t: number, s: number, side: Side): Vector3 {
    const [z, y] = this.sectionAt(t, s);
    return new Vector3(this.shiftAlong(t, y), y, z * side);
  }

  baseNormal(t: number, s: number, side: Side): Vector3 {
    const e = 0.004;
    const alongT = this.basePoint(t + e, s, side).sub(this.basePoint(t - e, s, side));
    const s0 = Math.max(0, s - e);
    const s1 = Math.min(1, s + e);
    const alongS = this.basePoint(t, s1, side).sub(this.basePoint(t, s0, side));
    return alongT.cross(alongS).normalize().multiplyScalar(-side);
  }

  /** Finds `s` for a height on the wall. */
  shareAt(t: number, y: number): number {
    let low = 0;
    let high: number = EAVE;
    for (let step = 0; step < 24; step += 1) {
      const middle = (low + high) / 2;
      if (this.sectionAt(t, middle)[1] < y) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  }

  /** The strap before a place, the strap after it, and the number of the bay between them. */
  strapsAround(t: number, withWindowStrap = true): [number, number, number] {
    const list = withWindowStrap
      ? this.straps
      : this.straps.filter((strap) => strap !== this.windowStrap);
    let bay = 0;
    while (bay < list.length - 2 && t >= list[bay + 1]!) bay += 1;
    return [list[bay]!, list[bay + 1]!, bay];
  }

  /** 1 where the filled cover lies on the canvas, and above it up to the ridge; 0 elsewhere. */
  private underCover(t: number, s: number): number {
    const along = (t - this.coverStrap) * this.lengthMeters + COVER.beyondMeters;
    return smoothstep(-0.1, 0.02, along) * smoothstep(COVER.from - 0.03, COVER.from + 0.008, s);
  }

  /** Distance from the legs of the fork over the window, in meters on the cloth. */
  private fromLegs(t: number, s: number): number {
    const at = [(t - this.windowStrap!) * this.lengthMeters, s * FLANK_METERS];
    return Math.min(
      ...this.forkFeet.map(([footT, footS]) =>
        toSegment(
          at,
          [0, FORK * FLANK_METERS],
          [(footT - this.windowStrap!) * this.lengthMeters, footS * FLANK_METERS],
        ),
      ),
    );
  }

  /** Swelling between straps, from 0 to 1, and the distance to the nearest strap in meters. */
  private betweenStraps(t: number, s: number, side: Side): { pressed: number; across: number } {
    const length = this.lengthMeters;
    // The rounded end of the cover holds the roof panel beside it, instead of the strap below it.
    const cover = COVER.beyondMeters * smoothstep(COVER.from - 0.02, COVER.from + 0.02, s);
    const measure = (withWindowStrap: boolean): { pressed: number; across: number } => {
      const [from, last] = this.strapsAround(t, withWindowStrap);
      const to = last === this.coverStrap ? last - cover / length : last;
      const across = Math.max(0, Math.min(t - from, to - t) * length);
      return { across, pressed: pillow(across, ((to - from) * length) / 2) };
    };
    const narrow = measure(true);
    if (side === -1 || this.windowStrap === null) return narrow;
    const wide = measure(false);
    // Below the ring the panel is one wide bay, into which the two legs press. Above it, two.
    const dent = 1 - 0.34 * Math.exp(-((this.fromLegs(t, s) / 0.1) ** 2));
    const above = smoothstep(EAVE - 0.04, 0.93, s);
    return {
      pressed: lerp(wide.pressed * dent, narrow.pressed, above),
      across: lerp(wide.across, narrow.across, above),
    };
  }

  /** How far the quilt stands out from the smooth shape, in meters. */
  private quilting(t: number, s: number, side: Side, withFolds: boolean): number {
    const isRoof = s > EAVE;
    const bay = this.strapsAround(t)[2];
    const seed = bay * 3.1 + (isRoof ? 17 : 0) + (side === 1 ? 0 : 41);
    const { pressed, across } = this.betweenStraps(t, s, side);
    // The seam at the eave holds the cloth only a little: pressure runs on under it. One bay keeps
    // one fullness from the ground to the ridge, so that the light rolls over the seam.
    const fromEave = Math.abs(s - EAVE) * FLANK_METERS;
    const eave = lerp(0.62, 1, pinch(fromEave + STRAP_HALF_METERS, 0.2));
    const up = (s - EAVE) / (1 - EAVE);
    const fromFoot = Math.max(0, s - this.lowSeam) * FLANK_METERS;
    const along = isRoof
      ? lerp(1, 0.55, smoothstep(0.5, 1, up))
      : 0.55 * pinch(fromFoot + STRAP_HALF_METERS, 0.3) + 0.45 * smoothstep(0, 1.1, fromFoot);
    let height = 0.2 * pressed * eave * along * (1 + 0.1 * character(bay * 3.1 + side));
    if (withFolds) {
      // Puckers: short folds that stand square to each restraint and die out within a hand's width.
      const arc = s * FLANK_METERS;
      const beside = smoothstep(0.02, 0.1, across);
      height +=
        0.009 *
        Math.exp(-Math.max(0, across - STRAP_HALF_METERS) / 0.11) *
        beside *
        Math.sin(arc * 27 + wander(arc, seed) * 2.2);
      const seam = isRoof ? fromEave : Math.min(fromEave, fromFoot);
      const meters = t * this.lengthMeters;
      height +=
        0.008 *
        Math.exp(-seam / 0.1) *
        smoothstep(0.015, 0.1, seam) *
        beside *
        Math.sin(meters * 34 + wander(meters, seed) * 2.4);
    }
    // The weight of the cover presses it flat. Above the cover it rises a little toward its edge.
    const flat = 0.02 + 0.05 * pressed * smoothstep(COVER.to, 1, s);
    return lerp(height, flat, this.underCover(t, s));
  }

  /** The outer canvas, with every bulge, crease, and pucker. */
  skinPoint(t: number, s: number, side: Side, withFolds = true): Vector3 {
    const point = this.basePoint(t, s, side);
    const height = this.quilting(t, s, side, withFolds);
    point.addScaledVector(this.baseNormal(t, s, side), height);
    for (const opening of this.openings) {
      if (opening.side !== side || s > EAVE) continue;
      const distance = distanceTo(opening, point.x, point.y);
      if (distance > 0.5) continue;
      // The clamp ring holds the canvas in one plane. It gathers there in short folds.
      const hold = 1 - smoothstep(0.08, 0.42, distance);
      point.z = lerp(point.z, opening.center.z - 0.05 * side, hold);
      const dx = Math.abs(point.x - opening.center.x) - opening.width / 2;
      const dy = Math.abs(point.y - opening.center.y) - opening.height / 2;
      const along = dx > dy ? point.y : point.x;
      const fold = Math.exp(-Math.max(0, distance - 0.08) / 0.13);
      point.z += 0.013 * side * fold * Math.sin(along * 33 + wander(along * 1.5, 2) * 2);
    }
    return point;
  }

  /** How far the canvas stands out at a place, for parts that lie on it or press from below. */
  heightOf(t: number, s: number, side: Side): number {
    return this.skinPoint(t, s, side).distanceTo(this.basePoint(t, s, side));
  }

  /** Place on the skin that one sees at `x` and `y` when looking straight at a flank. */
  skinAt(x: number, y: number, side: Side): Vector3 {
    let [low, high] = [0, 0.97];
    for (let step = 0; step < 22; step += 1) {
      const middle = (low + high) / 2;
      if (this.skinPoint(this.tAt(x, y), middle, side, false).y < y) low = middle;
      else high = middle;
    }
    return this.skinPoint(this.tAt(x, y), (low + high) / 2, side, false);
  }

  /** Where a strap comes down to the ground. The one below the window hangs plumb under the ring. */
  strapFootX(t: number, side: Side, y = 0): number {
    return side === 1 && t === this.windowStrap ? this.livingX : this.shiftAlong(t, y);
  }

  /** Depth of the free upper edge between two hangers, as a share of `s`. */
  ridgeScallop(t: number): number {
    const [from, to] = this.strapsAround(t);
    const b = clamp01((t - from) / (to - from));
    return 0.074 * (4 * b * (1 - b)) ** 0.8;
  }

  /** The spine follows the ridge above the canvas, so that the canvas can hang from it. */
  spinePoint(t: number): Vector3 {
    const base = Math.max(t, 0);
    // It starts a little higher, on the roof of the crate.
    const rise = 0.14 * (1 - smoothstep(0, 2.37, base * this.lengthMeters));
    const y = ridgeHeight(base) + 0.27 + rise;
    return new Vector3(this.shiftAlong(t, y), y, 0);
  }

  /** The spine begins above the far end of the crate, so that one line runs over the whole house. */
  get spineStart(): number {
    return this.fromCrate(-2.417);
  }
}
