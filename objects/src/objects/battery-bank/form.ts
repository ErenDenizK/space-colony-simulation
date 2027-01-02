import { Vector3 } from 'three';
import { clamp01, lerp } from '../../kit/shapes';
import type { Footing } from '../../contract';
import type { Spot } from '../../kit/soft-parts';

export const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

export const CELL = { width: 1.96, height: 1.92, depth: 3, lift: 0.14, gap: 0.34 } as const;
export const ROOF = CELL.lift + CELL.height;
export const PITCH = CELL.width + CELL.gap;

/** The cooler on each crate, along z. Its fins stand out further than its core. */
export const COOLER = { width: 1.42, from: -1.3, to: 0.04 } as const;
/** The awning: over the ridge pole, and out over the way along the doors. */
const AWNING = { ridge: 0.4, front: 2.45, fall: 0.12 } as const;
/** The block of pressed soil below each crate. It stands out in front of the door, as a sill. */
export const PLINTH = { top: 0.24, front: 1.57, back: -1.5 } as const;
/** The screens behind keep the wind out: from a rail on the crates down to the ground. */
export const SCREEN = { top: 1.94, topZ: -1.56, footZ: -2.95 } as const;

/** Crates of cells side by side. The coolers on their roofs step up to the left. */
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

  /** Places across the awning, from its left edge (0) to its right (1), where a strap runs. */
  get straps(): number[] {
    return this.crates.slice(1).map((x) => this.u(x - PITCH / 2));
  }

  /** The crate that is open behind, because its cells are being looked after. */
  get open(): number {
    return this.count > 3 ? 2 : 0;
  }

  x(u: number): number {
    return lerp(this.left, this.right, u);
  }

  u(x: number): number {
    return (x - this.left) / (this.right - this.left);
  }

  ridge(u: number): number {
    return 2.32 + 0.42 * (1 - clamp01(u)) ** 1.5;
  }

  /** Height of the top of a cooler. */
  coolerTop(crate: number): number {
    return 2.76 + 0.3 * (1 - crate / (this.count - 1));
  }

  /** The awning without its swelling. `w` climbs from the front edge to the ridge and over it. */
  awning(u: number, w: number): Spot {
    const high = this.ridge(u);
    const front = v(0, high - AWNING.fall, AWNING.front + 0.24 * (1 - u));
    const top = v(0, high, AWNING.ridge);
    const share = clamp01(w) / 0.94;
    const point =
      share <= 1
        ? front.lerp(top, share).setY(lerp(high - AWNING.fall, high, share ** 0.8))
        : top.add(v(0, -0.1, -0.1).multiplyScalar((share - 1) / 0.064));
    const normal = v(0, 1, share <= 1 ? 0.12 : -0.8).normalize();
    return { point: point.setX(this.x(u)), normal };
  }

  /** A screen behind one crate: `u` runs over its width from -1 to 1, and `w` down to the ground. */
  screen(crate: number, u: number, w: number): Spot {
    const { top, topZ, footZ } = SCREEN;
    // It hangs a little between the rail and the bags that hold its foot.
    const sag = 0.1 * Math.sin(Math.PI * w);
    const wide = lerp(0.98, 1.02, w);
    const normal = v(0, footZ - topZ, -top)
      .normalize()
      .setY(0.55)
      .normalize();
    return {
      point: v(this.crates[crate]! + u * wide, lerp(top, 0.03, w), lerp(topZ, footZ, w)) //
        .addScaledVector(normal, -sag),
      normal,
    };
  }
}

/** No site is level, so whatever stands on soil goes down far below the height it was set at. */
export const depthOf = (footing: Footing): number => (footing === 'deck' ? 0 : 0.75);

export const frontOf = (x: number, y: number, out = 0): Vector3 => v(x, y, CELL.depth / 2 + out);
