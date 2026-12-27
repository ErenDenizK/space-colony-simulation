import { Vector2, Vector3 } from 'three';
import { smoothstep } from '../../kit/shapes';
import type { Spot } from '../../kit/soft-parts';
import { type Sail, TUBE } from './form';

/** From the axis of the tube to the corner of the cloth. */
export const INSET = 0.083;
/** Width of the cream border around the cells, and the round corner of their field. */
export const MARGIN = 0.07;
export const FIELD_CORNER = 0.11;
/** A sail pulled by its corners hollows out between them, by this share of the edge. */
const HOLLOW = 0.009;
const HOLE_PITCH = 0.215;
const X = new Vector3(1, 0, 0);

/** The four edges, counterclockwise when the cells face the viewer. */
const EDGES = [
  (t: number) => new Vector2(t, -1),
  (t: number) => new Vector2(1, t),
  (t: number) => new Vector2(-t, 1),
  (t: number) => new Vector2(-1, -t),
] as const;

/** A place on the axis of the tube, with the directions away from the cloth and up. */
export interface TubeSpot {
  center: Vector3;
  out: Vector3;
  up: Vector3;
}

/** The skin of one sail. Its places run from -1 to 1, across as u and along as v. */
export class Cloth {
  readonly halfWidth: number;
  readonly halfLength: number;
  /** Places of the eyelets on each edge, from -1 to 1. */
  readonly holes: readonly number[][];

  constructor(readonly sail: Sail) {
    this.halfLength = sail.length / 2 - TUBE.radius - INSET;
    this.halfWidth = sail.half(sail.length / 2) - INSET;
    this.holes = EDGES.map((_, edge) => {
      const half = this.edgeHalf(edge);
      // Beyond that, the tube bends away and a cord would not lie on it.
      const reach = half - 0.182;
      const count = Math.max(2, Math.round((reach * 2) / HOLE_PITCH) + 1);
      return Array.from(
        { length: count },
        (_none, i) => ((i / (count - 1)) * 2 - 1) * (reach / half),
      );
    });
  }

  edgeHalf(edge: number): number {
    if (edge % 2 === 1) return this.halfLength;
    return this.sail.half(edge === 0 ? 0 : this.sail.length) - INSET;
  }

  private point(u: number, v: number): Vector3 {
    const { sail } = this;
    const along =
      sail.length / 2 + v * (this.halfLength - HOLLOW * 2 * this.halfWidth * (1 - u * u));
    const x = u * (sail.half(along) - INSET - HOLLOW * 2 * this.halfLength * (1 - v * v));
    // Bent battens push it out of the frame, so that it stands like a filled sail and sheds dust.
    const swell = Math.max(0, 1 - Math.abs(u) ** 2.5) * Math.max(0, 1 - Math.abs(v) ** 2.5);
    return sail.at(x, along, sail.belly * swell);
  }

  at(u: number, v: number, above = 0): Spot {
    const e = 0.004;
    const point = this.point(u, v);
    const normal = this.point(u + e, v)
      .sub(this.point(u - e, v))
      .cross(this.point(u, v + e).sub(this.point(u, v - e)))
      .normalize();
    return { point: point.addScaledVector(normal, above), normal };
  }

  /** `inward` meters from an edge, at the place t along it. */
  fromEdge(edge: number, t: number, inward: number, above = 0): Spot {
    const { x, y } = EDGES[edge]!(t);
    return this.at(x * (1 - inward / this.halfWidth), y * (1 - inward / this.halfLength), above);
  }

  /** `a` meters along one edge and `b` along the other from a corner. */
  fromCorner(side: number, end: number, a: number, b: number, above = 0): Spot {
    const width = this.sail.half(end < 0 ? 0 : this.sail.length) - INSET;
    return this.at(side * (1 - a / width), end * (1 - b / this.halfLength), above);
  }

  /** How far the field draws in from its side at t, where its corners bend. */
  private cornerCut(t: number): number {
    const rest = Math.min(FIELD_CORNER, (1 - Math.abs(t)) * (this.halfLength - MARGIN));
    return FIELD_CORNER - Math.sqrt(FIELD_CORNER ** 2 - (FIELD_CORNER - rest) ** 2);
  }

  /** The share of the full width of the field that is left at t. */
  fieldShare(t: number): number {
    return 1 - this.cornerCut(t) / (this.halfWidth - MARGIN);
  }

  /** The field of cells, from -1 to 1 both ways, with its round corners. */
  field(s: number, t: number, above = 0, further = 0): Spot {
    const border = MARGIN + further;
    return this.at(
      s * (1 - (border + this.cornerCut(t)) / this.halfWidth),
      t * (1 - border / this.halfLength),
      above,
    );
  }

  /** The same places as `fromEdge`, on the rim of the field. */
  fieldEdge(edge: number, t: number, above: number, further = 0): Spot {
    const { x, y } = EDGES[edge]!(t);
    return this.field(x, y, above, further);
  }

  /** The tube beside a place on an edge. */
  tubeBeside(edge: number, t: number): TubeSpot {
    const { sail } = this;
    const { x, y } = EDGES[edge]!(t);
    const isSide = edge % 2 === 1;
    const along = isSide
      ? sail.length / 2 + y * this.halfLength
      : edge === 0
        ? TUBE.radius
        : sail.length - TUBE.radius;
    const across = isSide ? x * sail.half(along) : x * this.edgeHalf(edge);
    const center = sail.at(across, along);
    const up = sail.normal(along);
    const run = isSide ? sail.at(x * sail.half(along + 0.01), along + 0.01).sub(center) : X.clone();
    const out = run.cross(up).normalize();
    if (out.dot(sail.at(0, sail.length / 2).sub(center)) > 0) out.negate();
    return { center, out, up };
  }

  /** Places along one edge for its outline, and how far the cloth draws back between two eyelets. */
  outline(edge: number, detail = 1): { t: number; slack: number }[] {
    const holes = this.holes[edge]!;
    const [first, last] = [holes[0]!, holes.at(-1)!];
    const steps = (holes.length + 1) * Math.round(3.4 * detail + 0.6);
    return Array.from({ length: steps }, (_, i) => {
      const t = (((i + 0.5) / steps) * 2 - 1) * 0.985;
      const phase = ((t - first) / (last - first)) * (holes.length - 1);
      const inside = smoothstep(first, first + 0.01, t) * smoothstep(-last, 0.01 - last, -t);
      return { t, slack: 0.012 * Math.sin(Math.PI * phase) ** 2 * inside };
    });
  }
}

/** The axis of the bent tube, closed. Points crowd in the bends. */
export function frameAxis(sail: Sail): Vector2[] {
  const low = TUBE.radius;
  const high = sail.length - TUBE.radius;
  const corners = [
    new Vector2(sail.half(high), high),
    new Vector2(-sail.half(high), high),
    new Vector2(-sail.half(low), low),
    new Vector2(sail.half(low), low),
  ];
  const points: Vector2[] = [];
  corners.forEach((corner, i) => {
    const toward = (to: Vector2): Vector2 => to.clone().sub(corner).normalize();
    const [before, after] = [toward(corners[(i + 3) % 4]!), toward(corners[(i + 1) % 4]!)];
    const half = Math.acos(before.dot(after)) / 2;
    const middle = corner
      .clone()
      .addScaledVector(before.clone().add(after).normalize(), TUBE.bend / Math.sin(half));
    const cut = TUBE.bend / Math.tan(half);
    const [enter, leave] = [before, after].map((way) =>
      corner.clone().addScaledVector(way, cut).sub(middle),
    ) as [Vector2, Vector2];
    const turn = enter.angleTo(leave);
    for (let step = 0; step <= 7; step += 1)
      points.push(
        enter
          .clone()
          .rotateAround(new Vector2(), (turn * step) / 7)
          .add(middle),
      );
    const start = points.at(-1)!.clone();
    const next = corners[(i + 1) % 4]!;
    const back = corner.clone().sub(next).normalize();
    const nextAfter = corners[(i + 2) % 4]!.clone().sub(next).normalize();
    const end = next
      .clone()
      .addScaledVector(back, TUBE.bend / Math.tan(Math.acos(back.dot(nextAfter)) / 2));
    for (let step = 1; step < 4; step += 1) points.push(start.clone().lerp(end, step / 4));
  });
  return points;
}
