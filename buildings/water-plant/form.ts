import { CatmullRomCurve3, Vector3 } from 'three';
import type { Spot } from '../../objects/src/kit/soft-parts';
import type { Taut } from '../hall-parts/skin';
import { v } from '../power-kit/plain';

export interface TankSize {
  x: number;
  z: number;
  radius: number;
  /** Height of the shoulder. The cloth is gathered above it. */
  height: number;
  straps: number;
}

/** Clean water for weeks. */
export const CLEAN: TankSize = { x: 3.2, z: -1.55, radius: 3.25, height: 5.0, straps: 15 };
/** Where sand and salt settle first. */
export const DIRTY: TankSize = { x: -3.1, z: -2.75, radius: 2.0, height: 3.3, straps: 10 };

/** The cloth around a tank, from the ground to the throat where it is tied. */
export class Wrap {
  private readonly line: CatmullRomCurve3;
  readonly throat: number;

  constructor(readonly size: TankSize) {
    const { radius: r, height: h } = size;
    this.throat = h + r * 0.36;
    this.line = new CatmullRomCurve3(
      [
        v(r * 0.985, 0, 0),
        v(r * 1.005, h * 0.3, 0),
        v(r * 1.0, h * 0.62, 0),
        v(r * 0.965, h * 0.86, 0),
        v(r * 0.8, h + r * 0.09, 0),
        v(r * 0.46, h + r * 0.225, 0),
        v(r * 0.11 + 0.14, this.throat, 0),
      ],
      false,
      'centripetal',
    );
    this.line.arcLengthDivisions = 300;
  }

  get wayMeters(): number {
    return this.line.getLength();
  }

  /** `t` runs around the tank from behind, and `s` up to the throat. */
  readonly taut: Taut = (t, s) => {
    const share = Math.min(1, Math.max(0, s));
    const { x: r, y } = this.line.getPointAt(share);
    const { x: dr, y: dy } = this.line.getTangentAt(share);
    const angle = t * Math.PI * 2;
    const out = v(-Math.sin(angle), 0, -Math.cos(angle));
    return {
      point: v(this.size.x, y, this.size.z).addScaledVector(out, r),
      normal: out
        .clone()
        .multiplyScalar(dy)
        .add(v(0, -dr, 0))
        .normalize(),
    };
  };

  /** Share of the way up at which the cloth reaches a height. */
  shareAt(y: number): number {
    let [low, high] = [0, 1];
    for (let i = 0; i < 24; i += 1) {
      const middle = (low + high) / 2;
      if (this.line.getPointAt(middle).y < y) low = middle;
      else high = middle;
    }
    return low;
  }

  /** The place on the front of the wrap behind a point of the elevation. */
  frontAt(x: number, y: number): Spot {
    const s = this.shareAt(y);
    const r = this.line.getPointAt(s).x;
    const angle = Math.PI + Math.asin(Math.min(0.99, Math.max(-0.99, (x - this.size.x) / r)));
    return this.taut(angle / (Math.PI * 2), s);
  }
}

/** The one long window. It tells everybody how much water there is. */
export const SIGHT = {
  x: 3.75,
  y: 2.42,
  width: 0.92,
  height: 3.7,
  front: 2.0,
  back: 1.1,
  radius: 0.36,
} as const;

/** The crate in which the pumps are, and where one goes in. */
export const DOOR = {
  x: -0.95,
  front: 4.35,
  depth: 4.3,
  width: 2.6,
  bottom: 0.18,
  top: 2.95,
} as const;

/** Ice goes in here. The mouth looks to the front and to the left. */
export const MELTER = {
  x: -6.35,
  z: 0.55,
  heading: -0.8,
  width: 2.9,
  height: 2.5,
  depth: 3.0,
  lift: 0.2,
} as const;
export const TAP = { x: 7.95, z: 1.5 } as const;
export const melterPlace = (x: number, y: number, z: number): Vector3 =>
  v(x, y + MELTER.lift + MELTER.height / 2, z)
    .applyAxisAngle(v(0, 1, 0), MELTER.heading)
    .add(v(MELTER.x, 0, MELTER.z));
