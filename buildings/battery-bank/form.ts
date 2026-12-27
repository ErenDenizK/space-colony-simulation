import { CatmullRomCurve3, Vector3 } from 'three';
import { clamp01, lerp } from '../../objects/src/kit/shapes';
import type { Spot } from '../../objects/src/kit/soft-parts';
import { v } from '../power-kit/plain';

export const CELL = { width: 1.96, height: 1.92, depth: 3, lift: 0.14, gap: 0.34 } as const;
const PITCH = CELL.width + CELL.gap;
/** The back hem of the tarp lies here, and its front edge ends as a roof over the doors. */
const BACK_Z = -3.05;
const FRONT_Z = 2.45;

/** Crates of cells side by side below one tarp, which rises to the left. */
export class BankForm {
  readonly crates: number[];
  readonly left: number;
  readonly right: number;

  constructor(readonly count: number) {
    const width = count * PITCH;
    // The box with the switch stands at the left, so the crates move over a little.
    this.crates = Array.from({ length: count }, (_, i) => 0.62 + (i + 0.5) * PITCH - width / 2);
    this.left = this.crates[0]! - PITCH / 2 - 0.42;
    this.right = this.crates.at(-1)! + PITCH / 2 + 0.16;
  }

  /** Places across the tarp, from its left edge (0) to its right (1), where a strap runs. */
  get straps(): number[] {
    return this.crates.slice(1).map((x) => (x - PITCH / 2 - this.left) / (this.right - this.left));
  }

  x(u: number): number {
    return lerp(this.left, this.right, u);
  }

  ridge(u: number): number {
    return 2.36 + 0.66 * (1 - clamp01(u)) ** 1.6;
  }

  /** The cloth without its swelling. `w` climbs from the front edge over the roof to the back hem. */
  tarp(u: number, w: number): Spot {
    const high = this.ridge(u);
    const x = this.x(u);
    const curve = new CatmullRomCurve3(
      [
        v(0, high - 0.3 + 0.1 * (1 - u), FRONT_Z + 0.28 * (1 - u)),
        v(0, high - 0.09, 1.35),
        v(0, high, 0.1),
        v(0, high - 0.1, -1.25),
        v(0, high * 0.72, -1.98),
        v(0, high * 0.3, -2.62),
        v(0, 0.1, BACK_Z),
      ],
      false,
      'centripetal',
    );
    const point = curve.getPointAt(clamp01(w));
    const along = curve.getTangentAt(clamp01(w));
    return { point: point.setX(x), normal: v(0, -along.z, along.y).normalize() };
  }

  get tarpLength(): number {
    let sum = 0;
    let last = this.tarp(0.3, 0).point;
    for (let i = 1; i <= 24; i += 1) {
      const next = this.tarp(0.3, i / 24).point;
      sum += next.distanceTo(last);
      last = next;
    }
    return sum;
  }
}

export const frontOf = (x: number, y: number, out = 0): Vector3 => v(x, y, CELL.depth / 2 + out);
