import { type BufferGeometry, CatmullRomCurve3, Vector3 } from 'three';
import { clamp01, gridSurface, lerp, rope } from '../../kit/shapes';
import { v3 } from './furnish';

/** A hole in the skin, seen from outside. Ribs part around it like grain around a knot. */
export interface Opening {
  /** Heading of its middle in radians: 0 looks along +z, a quarter turn along +x. */
  turn: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
  /** 2 is an ellipse; higher values come closer to a rectangle. */
  power: number;
}

export interface HuskForm {
  center: { x: number; z: number };
  /** Radius and height from the lowest point to the tip. */
  profile: readonly (readonly [number, number])[];
  /** Share of the radius along x and z. */
  stretch: readonly [number, number];
  ribs: number;
  openings: readonly Opening[];
  /** How far the skin swells between two ribs, in meters. */
  puff: number;
}

export interface SkinPatch {
  geometry: BufferGeometry;
  /** Share across the gore, and height in meters, of every corner. */
  places: [number, number][];
}

/** Meters outward from the husk: one value, or one for each place. */
type Out = number | ((turn: number, y: number) => number);
const outAt = (out: Out, turn: number, y: number): number =>
  typeof out === 'number' ? out : out(turn, y);

const TURN = Math.PI * 2;
const SAMPLES = 240;
/** Skin between the edge of an opening and the ribs beside it. */
const RIB_GAP = 0.13;
/** Height of the band above and below an opening in which its skin is cut to fit. */
const BAND = 0.1;

export const wrapAngle = (angle: number): number =>
  angle - TURN * Math.floor((angle + Math.PI) / TURN);

/**
 * A pressed-out skin in a cage of bent ribs, like a paper lantern or the husk around a seed. The
 * rooms hold more air than there is outside, so the skin swells outward and the ribs hold it.
 */
export class Husk {
  readonly openings: readonly Opening[];
  private readonly radii: number[] = [];
  private readonly heights: number[] = [];

  constructor(readonly form: HuskForm) {
    const curve = new CatmullRomCurve3(
      form.profile.map(([r, y]) => v3(r, y, 0)),
      false,
      'centripetal',
    );
    curve.arcLengthDivisions = 400;
    for (const { x, y } of curve.getSpacedPoints(SAMPLES)) {
      this.radii.push(Math.max(0.01, x));
      this.heights.push(y);
    }
    // An opening lies in the middle between two ribs.
    this.openings = form.openings.map((opening) => ({
      ...opening,
      turn: Math.round(opening.turn / this.pitch) * this.pitch,
    }));
  }

  /** The highest point, over the middle. */
  get tip(): Vector3 {
    const { x, z } = this.form.center;
    return v3(x, this.heightAt(1), z);
  }

  get pitch(): number {
    return TURN / this.form.ribs;
  }

  /** Share of the way from the lowest point to the tip at a height. */
  shareAt(y: number): number {
    let [low, high] = [0, SAMPLES];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (this.heights[middle]! < y) low = middle;
      else high = middle;
    }
    const span = this.heights[high]! - this.heights[low]!;
    return (low + clamp01((y - this.heights[low]!) / Math.max(span, 1e-6))) / SAMPLES;
  }

  heightAt(share: number): number {
    return this.read(this.heights, share);
  }

  radiusAt(share: number): number {
    return this.read(this.radii, share);
  }

  private read(table: number[], share: number): number {
    const at = clamp01(share) * SAMPLES;
    const low = Math.min(SAMPLES - 1, Math.floor(at));
    return lerp(table[low]!, table[low + 1]!, at - low);
  }

  normal(turn: number, share: number): Vector3 {
    const step = 0.006;
    const [a, b] = [Math.max(0, share - step), Math.min(1, share + step)];
    const dr = this.radiusAt(b) - this.radiusAt(a);
    const dy = this.heightAt(b) - this.heightAt(a);
    const [sx, sz] = this.form.stretch;
    const flat = v3(Math.sin(turn) / sx, 0, Math.cos(turn) / sz).normalize();
    return v3(flat.x * dy, -dr, flat.z * dy).normalize();
  }

  /** A point of the surface, moved outward by `out`. */
  at(turn: number, share: number, out = 0): Vector3 {
    const r = this.radiusAt(share);
    const { center, stretch } = this.form;
    const point = v3(
      center.x + Math.sin(turn) * r * stretch[0],
      this.heightAt(share),
      center.z + Math.cos(turn) * r * stretch[1],
    );
    return out === 0 ? point : point.addScaledVector(this.normal(turn, share), out);
  }

  /** Meters along the surface for one radian at the middle of an opening. */
  private metersPerTurn({ turn, y }: Opening): number {
    const [sx, sz] = this.form.stretch;
    return this.radiusAt(this.shareAt(y)) * Math.hypot(Math.cos(turn) * sx, Math.sin(turn) * sz);
  }

  /** A point beside the middle of an opening, in meters along the surface and up. */
  beside(opening: Opening, across: number, up: number, out = 0): Vector3 {
    return this.at(
      opening.turn + across / this.metersPerTurn(opening),
      this.shareAt(opening.y + up),
      out,
    );
  }

  /** Heading of a rib or of any other line that wants to run up the husk, at a height. */
  bend(turn: number, y: number): number {
    let shifted = turn;
    for (const opening of this.openings) {
      const scale = this.metersPerTurn(opening);
      const across = wrapAngle(turn - opening.turn) * scale;
      const reach = opening.halfHeight * 1.55 + 0.12;
      const t = Math.abs(y - opening.y) / reach;
      if (t >= 1 || across === 0) continue;
      const wide = (opening.halfWidth + RIB_GAP) * (1 - t * t) ** 1.25;
      const far = Math.abs(across);
      const calm = 1 - clamp01((far - opening.halfWidth * 0.7) / (opening.halfWidth * 2.4 + 0.3));
      const push = (Math.hypot(far, wide) - far) * calm * calm * (3 - 2 * calm);
      shifted += (Math.sign(across) * push) / scale;
    }
    return shifted;
  }

  ribTurn(index: number, y: number): number {
    return this.bend((index + 0.5) * this.pitch, y);
  }

  /** Points along a rib. */
  rib(index: number, from: number, to: number, steps: number, out: Out): Vector3[] {
    return Array.from({ length: steps + 1 }, (_, i) => {
      const share = lerp(from, to, i / steps);
      const y = this.heightAt(share);
      const turn = this.ribTurn(index, y);
      return this.at(turn, share, outAt(out, turn, y));
    });
  }

  /** About how many meters a place lies outside the edge of an opening. */
  distanceTo(opening: Opening, turn: number, y: number): number {
    const across = wrapAngle(turn - opening.turn) * this.metersPerTurn(opening);
    const { halfWidth, halfHeight, power } = opening;
    const share =
      (Math.abs(across / halfWidth) ** power + Math.abs((y - opening.y) / halfHeight) ** power) **
      (1 / power);
    return Math.max(0, share - 1) * Math.min(halfWidth, halfHeight);
  }

  /** Points on the edge of an opening. `grow` widens it on all sides. */
  edge(opening: Opening, steps: number, out: number, grow = 0): Vector3[] {
    return Array.from({ length: steps }, (_, i) => {
      const [x, y] = this.edgePoint(opening, (i / steps) * TURN, grow);
      return this.beside(opening, x, y, out);
    });
  }

  edgePoint({ halfWidth, halfHeight, power }: Opening, angle: number, grow = 0): [number, number] {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const reach =
      (Math.abs(c / (halfWidth + grow)) ** power + Math.abs(s / (halfHeight + grow)) ** power) **
      (-1 / power);
    return [c * reach, s * reach];
  }

  /** Whether a point beside an opening lies in it or closer than `margin`. */
  isOpen(turn: number, y: number, margin = 0): boolean {
    return this.openings.some((opening) => {
      const across = wrapAngle(turn - opening.turn) * this.metersPerTurn(opening);
      const { halfWidth, halfHeight, power } = opening;
      return (
        Math.abs(across / (halfWidth + margin)) ** power +
          Math.abs((y - opening.y) / (halfHeight + margin)) ** power <
        1
      );
    });
  }

  /** The skin between two shares of the height, gore by gore, with its openings cut out. */
  skin(
    from: number,
    to: number,
    options: { out?: Out; puff?: number; columns?: number; rowMeters?: number } = {},
  ): SkinPatch[] {
    const { out = 0, puff = this.form.puff, columns = 6, rowMeters = 0.19 } = options;
    const patches: SkinPatch[] = [];
    const length = this.lengthMeters();
    for (let gore = 0; gore < this.form.ribs; gore += 1) {
      const swell = (across: number, y: number, share: number): number => {
        const wide =
          Math.abs(this.ribTurn(gore + 1, y) - this.ribTurn(gore, y)) * this.radiusAt(share);
        return puff * Math.min(1, wide / 0.5) * (4 * across * (1 - across)) ** 0.62;
      };
      const add = (start: number, end: number): void => {
        const steps = Math.max(1, Math.round(((end - start) * length) / rowMeters));
        const places: [number, number][] = [];
        const rows = Array.from({ length: steps + 1 }, (_, r) => {
          const share = lerp(start, end, r / steps);
          const y = this.heightAt(share);
          const [a, b] = [this.ribTurn(gore, y), this.ribTurn(gore + 1, y)];
          return Array.from({ length: columns + 1 }, (_, c) => {
            const across = c / columns;
            places.push([across, y]);
            const turn = lerp(a, b, across);
            return this.at(turn, share, outAt(out, turn, y) + swell(across, y, share));
          });
        });
        patches.push({ geometry: gridSurface(rows, { flip: false }), places });
      };
      const middle = (gore + 1) * this.pitch;
      const opening = this.openings.find(
        ({ turn }) => Math.abs(wrapAngle(turn - middle)) < this.pitch / 2,
      );
      const low = opening && this.shareAt(opening.y - opening.halfHeight - BAND);
      const high = opening && this.shareAt(opening.y + opening.halfHeight + BAND);
      if (!opening || high! <= from || low! >= to) {
        add(from, to);
        continue;
      }
      if (low! > from) add(from, low!);
      if (high! < to) add(high!, to);
      patches.push(this.collar(opening, gore, swell, out));
    }
    return patches;
  }

  /** The skin between an opening and the two ribs beside it. */
  private collar(
    opening: Opening,
    gore: number,
    swell: (across: number, y: number, share: number) => number,
    out: Out,
  ): SkinPatch {
    const scale = this.metersPerTurn(opening);
    const half = opening.halfHeight + BAND;
    const sides = (up: number): [number, number] => {
      const y = opening.y + up;
      return [
        (this.ribTurn(gore, y) - (gore + 1) * this.pitch) * scale,
        (this.ribTurn(gore + 1, y) - (gore + 1) * this.pitch) * scale,
      ];
    };
    const corners = [half, -half].flatMap((up) => sides(up).map((x) => Math.atan2(up, x)));
    const angles = [...Array.from({ length: 72 }, (_, i) => (i / 72) * TURN - Math.PI), ...corners]
      .sort((a, b) => a - b)
      .filter((angle, i, all) => i === 0 || angle - all[i - 1]! > 1e-4);
    const rings = 4;
    const places: [number, number][] = [];
    const columns = angles.map((angle) => {
      const [x, y] = this.edgePoint(opening, angle);
      const isInside = (t: number): boolean => {
        const [left, right] = sides(y * t);
        return Math.abs(y * t) <= half && x * t >= left && x * t <= right;
      };
      let [low, high] = [1, 1.02];
      while (isInside(high) && high < 40) high += 0.05;
      low = Math.max(1, high - 0.05);
      for (let i = 0; i < 12; i += 1) {
        const middle = (low + high) / 2;
        if (isInside(middle)) low = middle;
        else high = middle;
      }
      return { x, y, far: low };
    });
    const rows = Array.from({ length: rings + 1 }, (_, ring) =>
      columns.map(({ x, y, far }) => {
        const t = lerp(1, far, ring / rings);
        const [left, right] = sides(y * t);
        const across = clamp01((x * t - left) / (right - left));
        const height = opening.y + y * t;
        places.push([across, height]);
        const full = swell(across, height, this.shareAt(height));
        const own = outAt(out, opening.turn + (x * t) / scale, height);
        return this.beside(opening, x * t, y * t, own + full * Math.min(1, (ring / rings) * 1.3));
      }),
    );
    return { geometry: gridSurface(rows, { closed: true, flip: true }), places };
  }

  /** What closes an opening: a pane or a leaf that follows the husk. */
  pane(opening: Opening, out: number, grow = 0): SkinPatch {
    const places: [number, number][] = [];
    const rings = [1, 0.75, 0.5, 0.25, 0.004];
    const rows = rings.map((share) =>
      Array.from({ length: 64 }, (_, i) => {
        const [x, y] = this.edgePoint(opening, (i / 64) * TURN, grow);
        places.push([0.5 + (x * share) / (2 * opening.halfWidth), opening.y + y * share]);
        return this.beside(opening, x * share, y * share, out);
      }),
    );
    return { geometry: gridSurface(rows, { closed: true, flip: false }), places };
  }

  /** The way through the wall: loops around an opening from outside to inside. */
  reveal(
    opening: Opening,
    steps: readonly (readonly [out: number, grow: number])[],
  ): BufferGeometry {
    return gridSurface(
      steps.map(([out, grow]) => this.edge(opening, 72, out, grow)),
      { closed: true, flip: false },
    );
  }

  /**
   * A thread that runs around the husk, over one rib and under the next. It ends at the frames of
   * openings.
   */
  hoop(
    y: number,
    radius: number,
    out: Out,
    weave: number,
    options: { phase?: number; sides?: number; perGore?: number; swell?: number } = {},
  ): BufferGeometry[] {
    const { phase = 0, sides = 5, perGore = 3, swell = 0 } = options;
    const share = this.shareAt(y);
    const runs: Vector3[][] = [];
    let run: Vector3[] = [];
    const count = this.form.ribs * perGore;
    for (let i = 0; i <= count; i += 1) {
      const gore = Math.floor(i / perGore);
      const within = (i % perGore) / perGore;
      const turn = lerp(this.ribTurn(gore, y), this.ribTurn(gore + 1, y), within);
      if (this.isOpen(turn, y, 0.06)) {
        if (run.length > 1) runs.push(run);
        run = [];
        continue;
      }
      const wave = Math.cos(((i / perGore + phase) % 2) * Math.PI) * weave;
      const between = 4 * within * (1 - within);
      run.push(this.at(turn, share, outAt(out, turn, y) + wave + between * swell));
    }
    if (run.length > 1) runs.push(run);
    return runs.map((path) => rope(path, radius, sides));
  }

  lengthMeters(): number {
    let length = 0;
    for (let i = 1; i <= SAMPLES; i += 1)
      length += Math.hypot(
        this.radii[i]! - this.radii[i - 1]!,
        this.heights[i]! - this.heights[i - 1]!,
      );
    return length;
  }
}
