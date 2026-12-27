import { Vector3 } from 'three';
import { clamp01, lerp, smoothstep } from '../../objects/src/kit/shapes';
import type { Spot } from '../../objects/src/kit/soft-strap';

const RADIAN = Math.PI / 180;

/** Distance between two straps, in meters. Every fourth strap lies on a frame that stands. */
export const BAY_METERS = 1.12;
export const BAYS_PER_FRAME = 4;
/** Width of the roll, and so of the sail, in meters. */
export const SAIL_METERS = 5;
/** The crate is as long as the roll that it brought. */
export const CRATE = { width: 1.34, height: 1.02, depth: 5.5, lift: 0.1, radius: 0.2 } as const;
/** Where the front edge runs, from the middle of the row. */
const FRONT_Z = 2.12;
/** The front edge stays this high, so that dust can drift through below it. */
const LOW_METERS = 0.5;
/** Swelling between two straps. */
const SWELL_METERS = 0.07;

/** 0 at a strap, then swelling steeply and flattening: how pressed cloth leaves it. */
const leave = (share: number): number => Math.sqrt(1 - (1 - clamp01(share)) ** 2);

/**
 * One long sail. It leaves the crate lying almost flat, as it came off the roll, and turns upright
 * on its way to the last frame. `rib` counts the straps from the crate, and `v` climbs from the
 * front edge (0) to the edge that is laced to the spine (1).
 */
export class RowForm {
  readonly bays: number;
  /** The last strap that the sail still covers. What lies beyond is rolled up. */
  readonly drawn: number;
  /** Inner side of the crate, where the sail begins. */
  readonly start: number;

  constructor(options: { bays: number; rolled: number }) {
    this.bays = Math.round(options.bays);
    this.drawn = Math.round(this.bays * (1 - options.rolled));
    this.start = (this.bays * BAY_METERS - CRATE.width) / 2;
  }

  get crateX(): number {
    return this.start + CRATE.width / 2 + 0.05;
  }

  x(rib: number): number {
    return this.start - rib * BAY_METERS;
  }

  /** Half flat at the crate and steep at the far end, where it stands into the wind. */
  tilt(rib: number): number {
    const share = rib / this.bays;
    return (lerp(6, 23, smoothstep(0, 0.19, share)) + 33 * share ** 1.45) * RADIAN;
  }

  /** The two edges, without what sags between the straps. */
  edges(rib: number): { low: Vector3; high: Vector3 } {
    const tilt = this.tilt(rib);
    const y = lerp(CRATE.lift + CRATE.height - 0.04, LOW_METERS, smoothstep(0, 3, rib));
    const low = new Vector3(this.x(rib), y, FRONT_Z);
    const high = low
      .clone()
      .add(new Vector3(0, Math.sin(tilt) * SAIL_METERS, -Math.cos(tilt) * SAIL_METERS));
    return { low, high };
  }

  /** The dark line that carries the upper edge. */
  spine(rib: number): Vector3 {
    const { low, high } = this.edges(rib);
    const up = high.clone().sub(low).normalize();
    return high.addScaledVector(up, 0.16);
  }

  /** Out of the cells, toward the light. */
  normal(rib: number): Vector3 {
    const tilt = this.tilt(rib);
    return new Vector3(0, Math.cos(tilt), Math.sin(tilt));
  }

  private point(rib: number, v: number): Vector3 {
    const { low, high } = this.edges(rib);
    const f = rib - Math.floor(rib);
    const bow = 4 * f * (1 - f);
    // Pulled only at the straps, both edges hollow out between them.
    const bottom = 0.022 * bow;
    const top = 1 - 0.05 * bow;
    const along = lerp(bottom, top, v);
    // Between two frames, the whole sail hangs a little.
    const g = ((this.bays - rib) / BAYS_PER_FRAME) % 1;
    const hang = -0.1 * 4 * g * (1 - g) * Math.sin(Math.PI * clamp01(along));
    const puff = leave(Math.min(f, 1 - f) / 0.42) * leave(Math.min(v, 1 - v) / 0.08);
    return low.lerp(high, along).addScaledVector(this.normal(rib), hang + SWELL_METERS * puff);
  }

  at(rib: number, v: number, above = 0): Spot {
    const e = 0.01;
    const inside = Math.min(this.bays - e, Math.max(e, rib));
    const u = Math.min(1 - e, Math.max(e, v));
    const normal = this.point(inside, u + e)
      .sub(this.point(inside, u - e))
      .cross(this.point(inside + e, u).sub(this.point(inside - e, u)))
      .normalize();
    if (normal.y < 0) normal.negate();
    return { point: this.point(rib, v).addScaledVector(normal, above), normal };
  }

  /** Straps that lie on a frame, from the first one behind the crate to the mast. */
  get frames(): number[] {
    const count = Math.floor(this.bays / BAYS_PER_FRAME);
    return Array.from({ length: count }, (_, i) => this.bays - (count - 1 - i) * BAYS_PER_FRAME);
  }
}
