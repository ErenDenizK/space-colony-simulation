import { CatmullRomCurve3, Vector3 } from 'three';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';
import type { Spot } from '../../kit/soft-parts';

/**
 * The master shape. `a` runs in meters from the inner face of the crate to the far hoop, and `s`
 * climbs one flank from the ground (0) to the ridge (1) by length of arc. `side` is +1 at the front.
 * The ridge stands behind the middle: a long flank leans to the sun, a short one stands to the wind.
 */
export type Side = 1 | -1;

export const BAY_METERS = 1.05;
export const NECK_METERS = 0.75;
/** The sleeve starts beside the crate, so that the clamp that holds it stays in sight. */
export const CLAMP_METERS = 0.055;
/** Under the hem of the clamp the skin lies flat, and swells only beyond its edge. */
export const HEM_END_METERS = CLAMP_METERS + 0.105;
export const CRATE_DEPTH_METERS = 1.9;

export const RIDGE_Z = -0.5;
export const RIDGE_METERS = 3.02;
export const SPINE_METERS = 3.24;
/** Behind, the wind bank covers the ground, so the film ends in a rail that stands above it. */
export const SILL_METERS = 0.36;

/** The film hangs free from here up; only the inner layer runs on to the ridge. */
export const HEM = 0.945;
/** On the side of the wind a quilt covers the film between these shares of its arc. */
export const SHOULDER = { low: 0.725, high: 0.972 } as const;
/** A weld that divides each cushion into an upper and a lower one. */
export const WELD = { front: 0.44, back: 0.52 } as const;

type Profile = readonly (readonly [z: number, y: number])[];

const FULL: Record<'front' | 'back', Profile> = {
  front: [
    [2.02, 0],
    [2.09, 0.62],
    [1.98, 1.28],
    [1.62, 1.92],
    [1.02, 2.46],
    [0.28, 2.86],
    [RIDGE_Z, RIDGE_METERS],
  ],
  back: [
    [-1.82, 0],
    [-1.92, 0.62],
    [-1.89, 1.28],
    [-1.68, 1.92],
    [-1.36, 2.46],
    [-0.96, 2.84],
    [RIDGE_Z, RIDGE_METERS],
  ],
};

/** The mouth of the crate, where the skin starts: upright walls and a round shoulder. */
const MOUTH: Record<'front' | 'back', Profile> = {
  front: [
    [1.5, 0],
    [1.52, 0.62],
    [1.52, 1.28],
    [1.49, 1.92],
    [1.31, 2.5],
    [0.72, 2.76],
    [RIDGE_Z, 2.82],
  ],
  back: [
    [-1.0, 0],
    [-1.02, 0.6],
    [-1.02, 1.25],
    [-1.02, 1.88],
    [-0.98, 2.42],
    [-0.82, 2.7],
    [RIDGE_Z, 2.82],
  ],
};

/** 0 at a restraint, then swelling steeply and flattening: how a cushion leaves a strap. */
const leave = (meters: number, reach: number): number =>
  Math.sqrt(1 - (1 - clamp01((meters - 0.038) / Math.max(0.01, reach - 0.038))) ** 2);

/** Repeatable small number for one cushion, in [-1, 1]. */
const character = (seed: number): number => {
  const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return (value - Math.floor(value)) * 2 - 1;
};

export class Hull {
  /** Outer face of the crate, its inner face, the first strap, and the far hoop. */
  readonly crateFront: number;
  readonly crateBack: number;
  readonly start: number;
  readonly end: number;
  readonly length: number;
  private readonly curves = new Map<string, CatmullRomCurve3>();
  private readonly welds = new Map<string, number>();

  constructor(
    readonly bays: number,
    private readonly seed: number,
  ) {
    this.length = NECK_METERS + bays * BAY_METERS;
    this.crateFront = (this.length + CRATE_DEPTH_METERS) / 2;
    this.crateBack = this.crateFront - CRATE_DEPTH_METERS;
    this.start = this.crateBack - NECK_METERS;
    this.end = this.crateBack - this.length;
  }

  /** Middle of a bay, counted from the crate, as an x coordinate. */
  bayMiddle(bay: number): number {
    return this.start - (bay + 0.5) * BAY_METERS;
  }

  /** Distances of the straps from the crate. The last one is the far hoop. */
  get straps(): number[] {
    return Array.from({ length: this.bays + 1 }, (_, i) => NECK_METERS + i * BAY_METERS);
  }

  private curve(a: number, side: Side): CatmullRomCurve3 {
    const open = smoothstep(HEM_END_METERS - 0.02, NECK_METERS, a);
    const key = `${side} ${open.toFixed(3)}`;
    let curve = this.curves.get(key);
    if (!curve) {
      const name = side === 1 ? 'front' : 'back';
      const points = FULL[name].map(([z, y], i) => {
        const [mouthZ, mouthY] = MOUTH[name][i]!;
        return new Vector3(0, lerp(mouthY, y, open), lerp(mouthZ, z, open));
      });
      curve = new CatmullRomCurve3(points, false, 'centripetal');
      curve.arcLengthDivisions = 160;
      this.curves.set(key, curve);
    }
    return curve;
  }

  arcMeters(side: Side): number {
    return this.curve(NECK_METERS + 1, side).getLength();
  }

  /** The smooth shape under the cushions. */
  base(a: number, s: number, side: Side): Spot {
    const curve = this.curve(a, side);
    const at = clamp01(s);
    const point = curve.getPointAt(at);
    const slope = curve.getTangentAt(at);
    point.x = this.crateBack - a;
    return { point, normal: new Vector3(0, -slope.z * side, slope.y * side) };
  }

  /**
   * How far the outer cushion stands out from the smooth shape, in meters. The short folds beside
   * the straps are drawn by the film itself, because as shape they would cost more than all else.
   */
  swell(a: number, s: number, side: Side): number {
    const bay = Math.min(this.bays - 1, Math.max(0, Math.floor((a - NECK_METERS) / BAY_METERS)));
    const along = a - NECK_METERS - bay * BAY_METERS;
    const across = Math.min(along, BAY_METERS - along);
    const arc = this.arcMeters(side);
    const seed = bay * 3.1 + (side === 1 ? 0 : 41) + this.seed;
    const weld = Math.abs(s - WELD[side === 1 ? 'front' : 'back']) * arc;
    const foot = side === 1 ? 0.04 + s * arc : s * arc - SILL_METERS;
    const ends = leave(foot, 0.5) * lerp(1, 0.25, smoothstep(0.72, HEM, s));
    // One cushion is tight and the next one soft, and a soft one sags toward its foot.
    const own = character(seed);
    const sag = 1 + 0.35 * own * (0.5 - s) * 2;
    let height = 0.085 * leave(across, BAY_METERS / 2) * ends * (1 + 0.3 * own) * sag;
    height *= lerp(0.72, 1, smoothstep(0, 0.3, weld));
    return height;
  }

  /** Where the seam of the sleeve runs, so that it stays level with the weld of the film. */
  sleeveWeld(a: number, side: Side): number {
    const key = `${side} ${a.toFixed(4)}`;
    const known = this.welds.get(key);
    if (known !== undefined) return known;
    const heightMeters = this.base(NECK_METERS, WELD[side === 1 ? 'front' : 'back'], side).point.y;
    let [low, high] = [0.2, 0.8];
    for (let step = 0; step < 12; step += 1) {
      const middle = (low + high) / 2;
      if (this.base(a, middle, side).point.y < heightMeters) low = middle;
      else high = middle;
    }
    this.welds.set(key, low);
    return low;
  }

  /**
   * The quilted sleeve between crate and film. It is pinched at both ends and at the weld, which
   * runs on from the film, so that hard, cream, and clear share one horizontal line.
   */
  sleeve(a: number, s: number, side: Side, lift = 0): Spot {
    const { point, normal } = this.base(a, s, side);
    const arc = this.arcMeters(side);
    const across = Math.min(a - HEM_END_METERS + 0.012, NECK_METERS - a);
    const weld = Math.abs(s - this.sleeveWeld(a, side)) * arc;
    let height =
      0.095 * leave(across, (NECK_METERS - HEM_END_METERS) / 2) * leave(0.05 + s * arc, 0.4);
    height *= lerp(0.18, 1, leave(weld, 0.34));
    const along = s * arc;
    const beside = smoothstep(0.03, 0.09, across);
    height +=
      0.008 * Math.exp(-across / 0.14) * beside * Math.sin(along * 23 + 1.7 * Math.sin(along * 3));
    height +=
      0.007 *
      Math.exp(-weld / 0.11) *
      smoothstep(0.02, 0.07, weld) *
      beside *
      Math.sin(a * 29 + 1.4 * Math.sin(a * 6 + this.seed));
    return { point: point.addScaledVector(normal, height + lift), normal };
  }

  /** A place on the outer film. */
  skin(a: number, s: number, side: Side, lift = 0): Spot {
    const { point, normal } = this.base(a, s, side);
    return { point: point.addScaledVector(normal, this.swell(a, s, side) + lift), normal };
  }

  /**
   * What a strap lies on behind: the film, and above it the quilt, where there is one. It climbs
   * onto the hem of the quilt over a hand's breadth.
   */
  behind(a: number, s: number, lift: number, hasQuilt: boolean): Spot {
    const { point, normal } = this.base(a, s, -1);
    const quilt = hasQuilt ? 0.05 * smoothstep(SHOULDER.low - 0.07, SHOULDER.low + 0.01, s) : 0;
    return { point: point.addScaledVector(normal, this.swell(a, s, -1) + quilt + lift), normal };
  }

  /** Height of the smooth shape over a line along the room. */
  roofAt(z: number): number {
    const side = z > RIDGE_Z ? 1 : -1;
    let [low, high] = [0.5, 1];
    for (let step = 0; step < 10; step += 1) {
      const middle = (low + high) / 2;
      if ((this.base(NECK_METERS, middle, side).point.z - z) * side > 0) low = middle;
      else high = middle;
    }
    return this.base(NECK_METERS, low, side).point.y;
  }

  /** Depth of the free upper edge between two hangers, as a share of `s`. */
  scallop(a: number): number {
    const share = ((((a - NECK_METERS) / BAY_METERS) % 1) + 1) % 1;
    return HEM - 0.036 * 4 * share * (1 - share);
  }
}
