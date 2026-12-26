import { type Color, Vector3 } from 'three';
import { PALETTE, shade } from '../palette';
import { clamp01, gridSurface, lerp, type PartBin, rope, smoothstep, webbing } from '../shapes';
import { type Spot, stitches } from '../soft-parts';
import type { Solid } from './trim';

/** The taut surface below the cushions: `t` runs from strap to strap, and `s` along a strap. */
export type Taut = (t: number, s: number) => Spot;

export interface SkinOptions {
  taut: Taut;
  /** Places of the straps, with both ends. */
  straps: readonly number[];
  /** Places of the seams across them, with both ends. */
  seams: readonly number[];
  /** How far a cushion stands out where its straps are far apart. */
  swellMeters?: number;
  /** How far a seam draws the cushion in, as a share of its swelling. */
  seamDepth?: number;
  /** Share of the usual triangles. */
  detail?: number;
  color?: Color;
  group?: string;
  /** Changes the paint of a place, for patches and stains. */
  tone?: (point: Vector3) => number;
  /** Cloth of a place, where a bay was renewed or dust has settled. Goes before `color`. */
  dyed?: (t: number, s: number, point: Vector3) => Color;
  /** Crates that stand in the skin. A bar presses the cushions down around them. */
  against?: readonly Solid[];
}

const STRAP_HALF_METERS = 0.04;
/** Height at which the bar around a crate holds the skin. */
export const HELD_METERS = 0.075;

/** Loaded cloth between two restraints: a tight turn at each, and one arc with its top midway. */
function pillow(distance: number, half: number): number {
  const near = clamp01((distance - STRAP_HALF_METERS) / 0.19);
  const far = clamp01((distance - STRAP_HALF_METERS) / Math.max(0.02, half - STRAP_HALF_METERS));
  return 0.55 * (1 - (1 - near) ** 2.4) ** 0.6 + 0.45 * (1 - (1 - far) ** 2);
}

/** Cushions of skin between straps, held by seams across them. */
export class Skin {
  readonly options: Required<Omit<SkinOptions, 'tone' | 'dyed'>> &
    Pick<SkinOptions, 'tone' | 'dyed'>;

  constructor(options: SkinOptions) {
    this.options = {
      swellMeters: 0.15,
      seamDepth: 0.62,
      detail: 1,
      color: PALETTE.canvas,
      group: 'canvas',
      against: [],
      ...options,
    };
  }

  /** Swelling at a place, and how close to a crease it lies. */
  private measure(t: number, s: number): { height: number; crease: number } {
    const { taut, straps, seams, swellMeters, seamDepth, against } = this.options;
    const within = (value: number, lines: readonly number[]): [number, number] => {
      let i = 0;
      while (i < lines.length - 2 && value >= lines[i + 1]!) i += 1;
      return [lines[i]!, lines[i + 1]!];
    };
    const [t0, t1] = within(t, straps);
    const [s0, s1] = within(s, seams);
    const width = taut(t0, s).point.distanceTo(taut(t1, s).point);
    const length = taut(t, s0).point.distanceTo(taut(t, s1).point);
    const share = (t - t0) / (t1 - t0);
    const rise = (s - s0) / (s1 - s0);
    const besideStrap = Math.min(share, 1 - share) * width;
    const besideSeam = Math.min(rise, 1 - rise) * length;
    const swell = swellMeters * smoothstep(0, 1.5, width) ** 0.8;
    // Short pleats run out of each strap, where the cloth is gathered.
    const pleats =
      0.011 *
      Math.exp(-besideStrap / 0.16) *
      smoothstep(STRAP_HALF_METERS, 0.11, besideStrap) *
      Math.sin(rise * length * 15 + t0 * 57 + 1.5 * Math.sin(rise * length * 3.7));
    const free =
      swell *
        pillow(besideStrap, width / 2) *
        lerp(1 - seamDepth, 1, pillow(besideSeam, length / 2)) +
      pleats;
    const { point } = taut(t, s);
    const away = Math.min(9, ...against.map((solid) => solid(point)));
    const held = 1 - smoothstep(0.03, 0.42, away);
    return {
      height: lerp(free, HELD_METERS, held),
      crease: Math.max(
        Math.exp(-besideStrap / 0.055),
        0.7 * Math.exp(-besideSeam / 0.05),
        0.7 * (1 - smoothstep(0.05, 0.2, away)),
      ),
    };
  }

  /** A place on the swollen skin. */
  at(t: number, s: number, lift = 0): Spot {
    const { point, normal } = this.options.taut(t, s);
    return {
      point: point.clone().addScaledVector(normal, this.measure(t, s).height + lift),
      normal,
    };
  }

  /** Grid lines between two restraints, close together beside each. */
  private lines(stops: readonly number[], per: (i: number) => number): number[] {
    const lines = [stops[0]!];
    for (let i = 0; i + 1 < stops.length; i += 1) {
      const steps = per(i);
      for (let step = 1; step <= steps; step += 1) {
        const u = step / steps;
        lines.push(
          lerp(stops[i]!, stops[i + 1]!, u - (Math.sin(u * Math.PI * 2) * 0.82) / (Math.PI * 2)),
        );
      }
    }
    return lines;
  }

  addTo(parts: PartBin): void {
    const { taut, straps, seams, detail, color, group, tone, dyed } = this.options;
    const middle = straps[Math.floor(straps.length / 2)]!;
    const ts = this.lines(straps, () => Math.max(5, Math.round(8 * detail)));
    const ss = this.lines(seams, (i) => {
      const length = taut(middle, seams[i]!).point.distanceTo(taut(middle, seams[i + 1]!).point);
      return Math.max(4, Math.round((3 + length * 3.4) * detail));
    });
    const rows = ss.map((s) => ts.map((t) => this.at(t, s).point));
    const { point, normal } = taut(middle, (seams[0]! + seams[1]!) / 2);
    const along = taut(middle + 0.002, (seams[0]! + seams[1]!) / 2).point.sub(point);
    const up = taut(middle, (seams[0]! + seams[1]!) / 2 + 0.002).point.sub(point);
    parts.add(
      group,
      gridSurface(rows, { flip: along.cross(up).dot(normal) < 0 }),
      (position, _normal, index) => {
        const [t, s] = [ts[index % ts.length]!, ss[Math.floor(index / ts.length)]!];
        const { crease } = this.measure(t, s);
        return shade(
          dyed?.(t, s, position) ?? color,
          (1 - 0.24 * crease) * (tone?.(position) ?? 1),
        );
      },
    );
  }

  /** A path along a strap, on the skin that it presses down. */
  strapPath(t: number, from: number, to: number, steps: number, lift = 0.006): Spot[] {
    return Array.from({ length: steps + 1 }, (_, i) => {
      const { point, normal } = this.options.taut(t, lerp(from, to, i / steps));
      return { point: point.clone().addScaledVector(normal, lift), normal };
    });
  }
}

/** A flat strap along a path. `thread` sews it along both edges, for straps near the eye. */
export function tape(
  parts: PartBin,
  path: readonly Spot[],
  options: { width?: number; color?: Color; group?: string; thread?: boolean } = {},
): void {
  const { width = 0.075, color = PALETTE.webbing, group = 'canvas', thread = false } = options;
  parts.add(
    group,
    webbing(
      path.map(({ point }) => point),
      path.map(({ normal }) => normal),
      width,
      0.012,
    ),
    color,
  );
  if (!thread) return;
  for (const side of [-1, 1])
    stitches(parts, path, {
      sideways: side * (width / 2 - 0.012),
      above: 0.0125,
      lengthMeters: 0.03,
      spacingMeters: 0.055,
      group,
    });
}

/** A cord laced in a zigzag between two rows of places. */
export function zigzag(
  parts: PartBin,
  from: readonly Vector3[],
  to: readonly Vector3[],
  options: { radius?: number; color?: Color; group?: string } = {},
): void {
  const { radius = 0.014, color = PALETTE.rope, group = 'canvas' } = options;
  const path: Vector3[] = [];
  for (let i = 0; i < Math.max(from.length, to.length); i += 1) {
    if (from[i]) path.push(from[i]!);
    if (to[i]) path.push(to[i]!);
  }
  parts.add(group, rope(path, radius, 5), color);
}
