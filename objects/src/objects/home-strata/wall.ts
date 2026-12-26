import { BufferAttribute, BufferGeometry, type Color, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';
import { type Hole, spanAt } from './openings';

/** Where the face of a wall stands: `right` runs along its foot, `out` looks away from it. */
export interface Station {
  at: Vector3;
  right: Vector3;
  out: Vector3;
}

export interface WallShape {
  from: number;
  to: number;
  /** Direction of the wall in radians at a distance along its foot; 0 looks along +z. */
  heading: (s: number) => number;
  /** Where distance 0 is. */
  start: Vector3;
  crest: (s: number) => number;
  /** Radius with which the face rolls over into the roof. */
  shoulder: (s: number) => number;
  /** How far the face leans back per meter of height. */
  batter: number;
  /** How far the top reaches out over the court, and where the reach begins, as a share. */
  brim?: (s: number) => number;
  brimFrom?: number;
  /** Swellings such as buttresses, in meters outward. */
  bulge?: (s: number, y: number) => number;
  /** How far the flat top runs back behind the shoulder. */
  top?: (s: number) => number;
  /** Places along the wall that need a line of corners, such as the edges of a pier. */
  uprights?: readonly number[];
}

const STEP = 0.02;
/**
 * How far below the plain every wall, step, and bank reaches. The ground of a real place is never
 * level, and what ends at its surface floats on a slope.
 */
export const DEPTH = -0.95;

/** Slow, smooth unevenness between -1 and 1 that is the same in every browser and every run. */
export const wobble = (x: number, y = 0): number =>
  (Math.sin(x * 1.7 + y * 2.3 + 0.4) +
    Math.sin(x * 0.83 - y * 1.31 + 2.1) +
    Math.sin(x * 2.9 + y * 0.7 + 4.2) * 0.5) /
  2.5;

/** A wall that follows a line on the ground. A point on it is `s` along its foot and `q` up its face. */
export class Wall {
  private readonly line: Vector2[] = [];
  private readonly sections = new Map<number, Vector2[]>();
  private readonly lengths = new Map<number, number[]>();

  constructor(readonly shape: WallShape) {
    const { from, to, heading, start } = shape;
    const steps = Math.ceil((to - from) / STEP) + 2;
    const zero = Math.round(-from / STEP);
    this.line = Array.from({ length: steps }, () => new Vector2(start.x, start.z));
    for (let i = zero + 1; i < steps; i += 1) {
      const turn = heading((i - 0.5 - zero) * STEP);
      this.line[i]!.copy(this.line[i - 1]!).add(
        new Vector2(Math.cos(turn), Math.sin(turn)).multiplyScalar(STEP),
      );
    }
    for (let i = zero - 1; i >= 0; i -= 1) {
      const turn = heading((i + 0.5 - zero) * STEP);
      this.line[i]!.copy(this.line[i + 1]!).sub(
        new Vector2(Math.cos(turn), Math.sin(turn)).multiplyScalar(STEP),
      );
    }
  }

  station(s: number): Station {
    const zero = Math.round(-this.shape.from / STEP);
    const place = Math.min(this.line.length - 1.001, Math.max(0, s / STEP + zero));
    const i = Math.floor(place);
    const p = this.line[i]!.clone().lerp(this.line[i + 1]!, place - i);
    const turn = this.shape.heading(s);
    return {
      at: new Vector3(p.x, 0, p.y),
      right: new Vector3(Math.cos(turn), 0, Math.sin(turn)),
      out: new Vector3(-Math.sin(turn), 0, Math.cos(turn)),
    };
  }

  /** The section of the wall as [outward, up], from the foot over the shoulder. */
  private section(s: number): { points: Vector2[]; lengths: number[] } {
    const key = Math.round(s * 5000);
    const known = this.sections.get(key);
    if (known) return { points: known, lengths: this.lengths.get(key)! };
    const { crest, shoulder, batter, brim, brimFrom = 0.6 } = this.shape;
    const top = this.shape.top?.(s) ?? 0;
    const high = crest(s);
    const round = Math.min(shoulder(s), high * 0.7);
    const reach = brim?.(s) ?? 0;
    const lean = (y: number): number => {
      const t = clamp01((y / high - brimFrom) / (1 - brimFrom));
      return -batter * y + reach * t * t * (1.6 - 0.6 * t);
    };
    const points: Vector2[] = [];
    const straight = 40;
    for (let i = 0; i <= straight; i += 1) {
      const y = lerp(DEPTH, high - round, i / straight);
      points.push(new Vector2(lean(y), y));
    }
    const edge = lean(high - round);
    for (let i = 1; i <= 14; i += 1) {
      const turn = (i / 14) * (Math.PI / 2);
      points.push(
        new Vector2(edge - round * (1 - Math.cos(turn)), high - round + round * Math.sin(turn)),
      );
    }
    if (reach > 0 || top > 0)
      for (let i = 1; i <= 6; i += 1)
        points.push(new Vector2(edge - round - ((reach + top) * i) / 6, high + 0.0002 * i));
    const lengths = [0];
    points.forEach((p, i) => {
      if (i > 0) lengths.push(lengths[i - 1]! + p.distanceTo(points[i - 1]!));
    });
    this.sections.set(key, points);
    this.lengths.set(key, lengths);
    return { points, lengths };
  }

  /** Length of the section, so the greatest `q`. */
  topOf(s: number): number {
    return this.section(s).lengths.at(-1)!;
  }

  /** Where the shoulder begins and ends on the way up. */
  shoulderOf(s: number): [number, number] {
    const { lengths } = this.section(s);
    return [lengths[40]!, lengths[54]!];
  }

  /** The way up the face to a height. */
  qOf(s: number, y: number): number {
    const { points, lengths } = this.section(s);
    if (y <= DEPTH) return 0;
    for (let i = 1; i < points.length; i += 1) {
      const [low, high] = [points[i - 1]!.y, points[i]!.y];
      if (high >= y)
        return lerp(lengths[i - 1]!, lengths[i]!, (y - low) / Math.max(1e-6, high - low));
    }
    return lengths.at(-1)!;
  }

  point(s: number, q: number, lift = 0): Vector3 {
    const { points, lengths } = this.section(s);
    let i = 1;
    while (i < points.length - 1 && lengths[i]! < q) i += 1;
    const share = clamp01((q - lengths[i - 1]!) / Math.max(1e-6, lengths[i]! - lengths[i - 1]!));
    const p = points[i - 1]!.clone().lerp(points[i]!, share);
    const { at, out } = this.station(s);
    const bulge = this.shape.bulge?.(s, p.y) ?? 0;
    const place = at.addScaledVector(out, p.x + bulge).setY(p.y);
    return lift === 0 ? place : place.addScaledVector(this.normal(s, q), lift);
  }

  normal(s: number, q: number): Vector3 {
    const e = 0.03;
    const top = this.topOf(s);
    const [low, high] = [Math.max(0, q - e), Math.min(top, q + e)];
    const up = this.point(s, high).sub(this.point(s, low));
    const y = this.point(s, q).y;
    const beside = (t: number): Vector3 =>
      this.point(t, this.qOf(t, Math.min(y, this.shape.crest(t) - 1e-4)));
    const isTop = q > this.shoulderOf(s)[1] - 0.02;
    const along = isTop ? this.station(s).right : beside(s + e).sub(beside(s - e));
    return along.cross(up).normalize();
  }

  /** A point of the face by its height instead of the way up. */
  atHeight(s: number, y: number, lift = 0): Vector3 {
    return this.point(s, this.qOf(s, y), lift);
  }
}

/** One lift of soil or one course of blocks. */
export interface Course {
  /** Lower and upper edge at a place along the wall. */
  low: (s: number) => number;
  high: (s: number) => number;
  /** Upright joints. Without any, the course is one piece from end to end. */
  joints?: readonly number[];
  color: (s: number, y: number, piece: number) => Color;
  /** How much light comes through the piece, for ice. */
  glow?: (s: number, y: number, piece: number) => number;
  /** How far this course stands out. */
  proud?: number;
  /** Depth of the joints below and above it, as a share of the usual one. */
  seam?: readonly [low: number, high: number];
  /** From 0 to 1, how far warmth has closed the joints and rounded them away. */
  melt?: (s: number, y: number) => number;
}

export interface Bond {
  /** Depth and half width of the joints. */
  joint: number;
  bevel: number;
  /** Distance between corners along the wall. */
  pitch: number;
  /** Brightness of the joints beside the faces: below 1 in soil, above 1 where snow fills them. */
  tone: number;
}

/**
 * Lays courses on a wall and leaves its holes open. Every cell between two upright lines is cut by
 * the holes exactly, so that edges stay crisp and colors never run into each other.
 */
export function layCourses(
  wall: Wall,
  courses: readonly Course[],
  holes: readonly Hole[],
  bond: Bond,
): BufferGeometry {
  const { from, to } = wall.shape;
  const { joint, bevel, pitch, tone } = bond;
  const lines: number[] = [...(wall.shape.uprights ?? [])];
  const count = Math.ceil((to - from) / pitch);
  for (let i = 0; i <= count; i += 1) lines.push(from + ((to - from) * i) / count);
  for (const { s, a, power } of holes) {
    const steps = Math.max(10, Math.round(a * 26));
    for (let i = 0; i <= steps; i += 1) {
      const t = Math.cos((i / steps) * Math.PI);
      lines.push(s - a * (power > 4 ? Math.sign(t) * Math.abs(t) ** 0.4 : t));
    }
  }
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const glows: number[] = [];
  const indices: number[] = [];
  courses.forEach((course) => {
    const { joints = [], proud = 0, seam = [1, 1], melt } = course;
    const ends = [from, ...joints.filter((s) => s > from + 0.1 && s < to - 0.1), to];
    ends.slice(0, -1).forEach((start, piece) => {
      const end = ends[piece + 1]!;
      const isFirst = piece === 0;
      const isLast = piece === ends.length - 2;
      const inner = lines.filter((s) => s > start + bevel * 1.4 && s < end - bevel * 1.4);
      const columns = [
        start,
        ...(isFirst ? [] : [start + bevel]),
        ...inner,
        ...(isLast ? [] : [end - bevel]),
        end,
      ]
        .sort((a, b) => a - b)
        .filter((s, i, all) => i === 0 || s - all[i - 1]! > 1e-4);
      const rowsAt = (s: number): { q: number; edge: number; up: number }[] => {
        const top = wall.topOf(s);
        const low = Math.min(top, wall.qOf(s, course.low(s)));
        const high = course.high(s) >= wall.shape.crest(s) ? top : wall.qOf(s, course.high(s));
        const [rollFrom, rollTo] = wall.shoulderOf(s);
        const knots = [0.25, 0.5, 0.75, 1].map((t) => lerp(rollFrom, rollTo, t));
        const isCrest = high >= top - 1e-6;
        const size = Math.max(0, high - low);
        const e = Math.min(bevel, size * 0.3);
        const rows = [
          low,
          low + e,
          low + size * 0.35,
          low + size * 0.68,
          high - e,
          high,
          ...knots,
          rollFrom,
        ]
          .map((q) => Math.min(high, Math.max(low, q)))
          .sort((a, b) => a - b);
        return rows.map((q) => {
          const under = q - low < e * 0.5 ? -1 : 0;
          const over = !isCrest && high - q < e * 0.5 ? 1 : 0;
          return { q, edge: under || over ? 1 : 0, up: under + over };
        });
      };
      for (let c = 0; c + 1 < columns.length; c += 1) {
        const pair = [columns[c]!, columns[c + 1]!] as const;
        const middle = (pair[0] + pair[1]) / 2;
        const cuts = holes.filter((hole) => Math.abs(middle - hole.s) < hole.a);
        const rows = pair.map((s) => rowsAt(s));
        const spans = pair.map((s) =>
          cuts
            .map((hole) => {
              const near = Math.min(hole.a, Math.max(-hole.a, s - hole.s));
              const [low, high] = spanAt(hole, near)!;
              return [wall.qOf(s, low), wall.qOf(s, high)] as const;
            })
            .sort((a, b) => a[0] - b[0]),
        );
        for (let gap = 0; gap <= cuts.length; gap += 1) {
          const limits = pair.map((_, i) => [
            gap === 0 ? -1 : spans[i]![gap - 1]![1],
            gap === cuts.length ? Infinity : spans[i]![gap]![0],
          ]);
          const first = positions.length / 3;
          const total = rows[0]!.length;
          const placed = pair.map((_, i) =>
            rows[i]!.map(({ q }) => {
              const open = Math.min(limits[i]![1]!, Math.max(limits[i]![0]!, q));
              return Math.min(rows[i]!.at(-1)!.q, Math.max(rows[i]![0]!.q, open));
            }),
          );
          if (placed.every((qs) => qs.at(-1)! - qs[0]! < 1e-5)) continue;
          pair.forEach((s, i) => {
            const isEnd = (!isFirst && s === start) || (!isLast && s === end);
            rows[i]!.forEach((row, r) => {
              const q = placed[i]![r]!;
              const isCut = Math.abs(q - row.q) > 1e-6;
              const isLow = isEnd || (row.edge === 1 && !isCut);
              const normal = wall.normal(s, q);
              const flat = wall.point(s, q);
              const open = 1 - (melt?.(s, flat.y) ?? 0);
              const depth = joint * open * (isEnd ? 1 : row.up < 0 ? seam[0] : seam[1]);
              const place = flat.addScaledVector(normal, isLow ? -depth : proud * open);
              if (isEnd)
                normal.addScaledVector(wall.station(s).right, (s === start ? -0.6 : 0.6) * open);
              if (row.edge && !isCut)
                normal.addScaledVector(
                  new Vector3(0, 1, 0),
                  row.up * 0.6 * open * Math.min(1, depth / joint),
                );
              normal.normalize();
              positions.push(...place.toArray());
              normals.push(...normal.toArray());
              const paint = course.color(s, place.y, piece);
              const dim = isLow ? lerp(1, tone, Math.min(1.3, depth / joint)) : 1;
              colors.push(paint.r * dim, paint.g * dim, paint.b * dim);
              glows.push(course.glow?.(s, place.y, piece) ?? 0, 0.5);
              if (i === 1 || r + 1 === total) return;
              const [p, n] = [first + r, first + total + r];
              indices.push(p, n, p + 1, n, n + 1, p + 1);
            });
          });
        }
      }
    });
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(glows), 2));
  geometry.setIndex(withoutSlivers(positions, indices));
  return geometry;
}

/** Drops triangles without area, which a cut leaves where a row ends. */
function withoutSlivers(positions: readonly number[], indices: readonly number[]): number[] {
  const at = (i: number): Vector3 => new Vector3().fromArray(positions, i * 3);
  const kept: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
    const area = at(b)
      .sub(at(a))
      .cross(at(c).sub(at(a)))
      .length();
    if (area > 2e-6) kept.push(a, b, c);
  }
  return kept;
}

/** Joins parts that carry their glow in `uv`. Parts without one do not glow. */
export function joinGlowing(parts: BufferGeometry[]): BufferGeometry {
  for (const part of parts)
    if (!part.getAttribute('uv'))
      part.setAttribute(
        'uv',
        new BufferAttribute(new Float32Array(part.getAttribute('position').count * 2), 2),
      );
  return mergeGeometries(parts);
}

/** The line of a wall with blunt ends, for `WallShape`. */
export interface BluntLine {
  from: number;
  to: number;
  heading: (s: number) => number;
  uprights: number[];
  /** The place on the front that a place at an end or on the far side lies behind. */
  fold: (s: number) => number;
  /** 1 at the ends, and 0 where the wall runs on as usual. */
  nearness: (s: number) => number;
}

/** Turns a wall around its ends, so that it has a thickness there, and leads it back behind itself. */
export function bluntEnds(line: {
  left: number;
  right: number;
  heading: (s: number) => number;
  /** Half the thickness of the wall at its ends. */
  radius: number;
  /** How far it runs back, until the land covers it. */
  back: number;
}): BluntLine {
  const { left, right, heading, radius, back } = line;
  const turn = Math.PI * radius;
  const fold = (s: number): number => {
    if (s > right) return right - Math.max(0, s - right - turn);
    if (s < left) return left + Math.max(0, left - turn - s);
    return s;
  };
  return {
    from: left - turn - back,
    to: right + turn + back,
    fold,
    heading: (s) => {
      if (s > right) return heading(fold(s)) - Math.PI * clamp01((s - right) / turn);
      if (s < left) return heading(fold(s)) + Math.PI * clamp01((left - s) / turn);
      return heading(s);
    },
    nearness: (s) => {
      const place = fold(s);
      return 1 - smoothstep(0.5, 2, Math.min(place - left, right - place));
    },
    uprights: Array.from({ length: 13 }, (_, i) => (turn * i) / 12).flatMap((d) => [
      left - d,
      right + d,
    ]),
  };
}
