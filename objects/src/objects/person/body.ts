import { Vector3 } from 'three';
import { smoothstep } from '../../kit/shapes';
import { boneIndex, type BoneName, type Frames, type Side, SIDES, signOf, SIZE } from './rig';
import { blendMax, blendMin, curve, type Field, inFrame } from './sculpt';
import type { Weights } from './skin-bin';
import { createTube, type Pinch, sewn, swell, type Tube } from './tube';

/** Where straps pinch the cloth, as distance from the upper joint in meters. */
export const STRAPS = { fore: 0.108, thigh: 0.225, chest: 0.128 } as const;
/** Seams of the quilt that carry a thin cord; the others are only sewn. */
export const SEAMS = { arm: 0.142, chest: 0.256 } as const;
/** Below this seam the trouser legs are tubes; above it, seat and thighs are one piece. */
export const LEG_SEAM = 0.112;

/** The trousers end in the boots and the sleeves in the wrist rings, at these distances. */
export const CUFF = { wrist: 0.226, boot: 0.255 } as const;

export const CHEST_PINCHES: readonly Pinch[] = [
  ...sewn(-0.01),
  [STRAPS.chest, 0.012],
  ...sewn(SEAMS.chest, 0.34),
];

/** The outline of the waist ring: a rounded box, half its width and depth in meters. */
export const WAIST = { half: 0.167, deep: 0.126, power: 2.3 } as const;

export interface Build {
  /** 1 is average; the skeleton stays the same, only the body around it changes. */
  girth: number;
  shoulders: number;
}

export interface Body {
  /** The whole suit as one form, from the neck ring to the boots. */
  suit: Field;
  /** Trunk and left shoulder without quilting: a taut sash bridges the seams. */
  under: Field;
  /** The rib cage alone, with its quilting. */
  chest: Field;
  /** Seat and thighs as one piece, down to a little below the seam of the legs. */
  hips: Field;
  /** A sleeve from inside the jacket to the wrist, or a trouser leg from the hip to the boot. */
  tube: (side: Side, kind: 'arm' | 'leg') => Tube;
  sleeveWeights: (side: Side, point: Vector3) => Weights;
  trouserWeights: (point: Vector3) => Weights;
}

/** Elbows and knees are padded with sand-colored cloth between two seams, as stations of a tube. */
export const PADS = {
  arm: [SIZE.upperArm - 0.062, SIZE.upperArm + 0.054],
  leg: [SIZE.thigh - 0.07, SIZE.thigh + 0.078],
} as const;

export function createBody(rest: Frames, build: Build): Body {
  const { girth } = build;
  const wide = (keys: readonly (readonly [number, number])[], factor = girth) =>
    curve(keys.map(([at, value]) => [at, value * factor] as const));

  // A jacket hangs from the shoulders like a box. The quilting shapes it, not the muscles below.
  const chestWidth = wide(
    [
      [-0.05, 0.156],
      [0.0, 0.158],
      [0.08, 0.158],
      [0.17, 0.156],
      [0.25, 0.158 * build.shoulders],
      [0.31, 0.16 * build.shoulders],
      [0.355, 0.134],
      [0.4, 0.108],
    ],
    1 + (girth - 1) * 0.8,
  );
  const chestDepth = wide([
    [-0.05, 0.115],
    [0.0, 0.117],
    [0.08, 0.121],
    [0.18, 0.123],
    [0.26, 0.12],
    [0.32, 0.112],
    [0.37, 0.1],
    [0.42, 0.098],
  ]);
  const chestForm =
    (quilted: boolean): Field =>
    (x, y, z) => {
      // It reaches below the waist, because the ring that clamps it stands askew to the chest.
      const at = Math.min(0.4, Math.max(-0.07, y));
      const a = chestWidth(at);
      const b = chestDepth(at);
      const zc = z - 0.003;
      // Between a circle and a box: a rib cage is flatter in front than an ellipse.
      const k = Math.sqrt(
        Math.sqrt((x / a) ** 4 + (zc / b) ** 4 + 1.5 * ((x * zc) / (a * b)) ** 2),
      );
      const cloth = quilted ? swell(at, CHEST_PINCHES, 0.019) : 0.016;
      const beyond = y - at;
      const side = (k - 1) * Math.min(a, b) * 1.08 - cloth;
      const trunk = beyond === 0 ? side : Math.hypot(Math.max(0, side), beyond) + Math.min(0, side);
      // The stand-up collar brings the cloth out to the neck ring that clamps it.
      const collar = Math.max(Math.hypot(x, z - 0.004) - 0.1185, 0.3 - y, y - 0.4);
      return blendMin(trunk, collar, 0.034);
    };

  const hipWidth = wide([
    [-0.1, 0.142],
    [-0.04, 0.172],
    [0.02, 0.174],
    [0.08, 0.166],
    [0.13, 0.156],
  ]);
  const hipDepth = wide([
    [-0.1, 0.108],
    [-0.03, 0.13],
    [0.03, 0.127],
    [0.13, 0.114],
  ]);
  const pelvisForm: Field = (x, y, z) => {
    const at = Math.min(0.13, Math.max(-0.045, y));
    const a = hipWidth(at);
    const b = hipDepth(at);
    const zc = z + 0.006;
    const k0 = Math.hypot(x / a, zc / b);
    const k1 = Math.hypot(x / (a * a), zc / (b * b));
    // The cloth stands up right below the ring that clamps it.
    const full = 0.0165 * (1 - Math.min(1, Math.max(0, (at + 0.045) / 0.147)) ** 7);
    const side = (k1 < 1e-6 ? -b : (k0 * (k0 - 1)) / k1) - full;
    const beyond = y - at;
    return beyond === 0 ? side : Math.hypot(Math.max(0, side + 0.05), beyond) - 0.05;
  };

  const smoothChest = inFrame(rest.chest, chestForm(false));
  const pelvis = inFrame(rest.pelvis, pelvisForm);

  const origin = (bone: BoneName): Vector3 => new Vector3().setFromMatrixPosition(rest[bone]);
  const sleeveRadius = wide([
    [-0.1, 0.05],
    [0, 0.0525],
    [0.1, 0.0505],
    [0.2, 0.0495],
    [SIZE.upperArm, 0.049],
    [SIZE.upperArm + 0.1, 0.0455],
    [SIZE.upperArm + CUFF.wrist, 0.0395],
  ]);
  const legRadius = wide([
    [0, 0.096],
    [LEG_SEAM, 0.0885],
    [0.25, 0.079],
    [SIZE.thigh, 0.0725],
    [SIZE.thigh + 0.12, 0.067],
    [SIZE.thigh + CUFF.boot - 0.03, 0.0595],
    [SIZE.thigh + CUFF.boot, 0.0565],
  ]);
  const tubesOf = (side: Side): Record<'arm' | 'leg', Tube> => ({
    // The sleeve is set in from inside the jacket, so its top is a shoulder line and not a ball.
    arm: createTube({
      joints: [
        new Vector3(signOf(side) * 0.085, 0.303, -0.006).applyMatrix4(rest.chest),
        origin(`arm${side}`),
        origin(`fore${side}`),
        origin(`hand${side}`),
      ],
      origin: 1,
      radius: sleeveRadius,
      pinches: [
        ...sewn(-0.1, SEAMS.arm, ...PADS.arm),
        [SIZE.upperArm + STRAPS.fore, 0.011],
        ...sewn(SIZE.upperArm + CUFF.wrist - 0.004),
      ],
      height: 0.0125,
      // The jacket covers the inside of the shoulder, so the line may turn there in a tight corner.
      tightness: [1, 0.6, 1.12, 1],
    }),
    leg: createTube({
      joints: [
        origin(`thigh${side}`),
        origin(`shin${side}`),
        new Vector3(0, -SIZE.shin, 0).applyMatrix4(rest[`shin${side}`]),
      ],
      origin: 0,
      radius: legRadius,
      pinches: [
        ...sewn(LEG_SEAM),
        [STRAPS.thigh, 0.0125],
        ...sewn(...PADS.leg, SIZE.thigh + 0.17, SIZE.thigh + CUFF.boot + 0.004),
      ],
      height: 0.0145,
    }),
  });
  const tubes = { L: tubesOf('L'), R: tubesOf('R') };
  const crotch = origin('pelvis').y - 0.075;

  const slim = 1 + (girth - 1) * 0.8;
  // Jacket and trousers are clamped in the waist ring, so neither may bulge over it, not even when
  // the person sits and the belly folds.
  const ringed = inFrame(rest.pelvis, (x, y, z) => {
    const { half, deep, power } = WAIST;
    const [a, b] = [half * slim - 0.004, deep * slim - 0.004];
    const k = (Math.abs(x / a) ** power + Math.abs(z / b) ** power) ** (1 / power);
    const out = (k - 1) * Math.min(a, b);
    return Math.max(-out, out - 0.06, Math.abs(y - SIZE.waistUp - 0.002) - 0.013);
  });

  const chestAlone = inFrame(rest.chest, chestForm(true));
  const chest: Field = (x, y, z) => blendMax(chestAlone(x, y, z), -ringed(x, y, z), 0.006);
  const probe = new Vector3();
  const seat = (left: number, right: number, x: number, y: number, z: number): number => {
    // Wide enough that the gap between the thighs opens at once, or a web would hang in it.
    const k = 0.046 - 0.014 * smoothstep(crotch, crotch - 0.06, y);
    const cloth = blendMin(blendMin(pelvis(x, y, z), left, 0.045), right, k);
    return blendMax(cloth, -ringed(x, y, z), 0.006);
  };
  const { L, R } = tubes;
  const suit: Field = (x, y, z) =>
    Math.min(
      chest(x, y, z),
      L.arm.field(x, y, z),
      R.arm.field(x, y, z),
      seat(L.leg.field(x, y, z), R.leg.field(x, y, z), x, y, z),
    );
  /** The seat slips under the trouser legs at their seam. */
  const tucked = (
    { leg }: Record<'arm' | 'leg', Tube>,
    x: number,
    y: number,
    z: number,
  ): number => {
    const d = leg.field(x, y, z);
    if (Math.abs(d) > 0.05) return d;
    const past = leg.stationOf(probe.set(x, y, z)) - LEG_SEAM;
    return past > 0 ? d + Math.min(0.012, past * 1.5) : d;
  };

  const share = (tube: Tube, joint: number, place: number, least: number, station: number) => {
    const half = Math.max(least, tube.bendAt(joint));
    return smoothstep(place - half, place + half, station);
  };
  const sleeveWeights = (side: Side, point: Vector3): Weights => {
    const { arm } = tubes[side];
    const station = arm.stationOf(point);
    const inArm = share(arm, 1, 0, 0.045, station);
    const inFore = share(arm, 2, SIZE.upperArm, 0.045, station);
    return [
      [boneIndex('chest'), 1 - inArm],
      [boneIndex(`arm${side}`), inArm - inFore],
      [boneIndex(`fore${side}`), inFore],
    ];
  };
  const trouserWeights = (point: Vector3): Weights => {
    const { x, y, z } = point;
    const legs = SIDES.map((side) => ({ side, d: tubes[side].leg.field(x, y, z) }));
    legs.sort((a, b) => a.d - b.d);
    const [near, far] = [legs[0]!, legs[1]!];
    const { leg } = tubes[near.side];
    const station = leg.stationOf(point);
    const inShin = share(leg, 1, SIZE.thigh, 0.055, station);
    // Seat and thighs share their cloth; a leg below its seam belongs to itself alone.
    const joined = 1 - smoothstep(0.03, LEG_SEAM, station);
    const body = pelvis(x, y, z);
    const best = Math.min(near.d, body);
    const weigh = (d: number): number => 1 / (1 + ((d - best) / 0.012) ** 2) ** 2;
    return [
      [boneIndex(`thigh${near.side}`), Math.max(0.001, weigh(near.d)) * (1 - inShin)],
      [boneIndex(`shin${near.side}`), Math.max(0.001, weigh(near.d)) * inShin],
      [boneIndex('pelvis'), weigh(body) * joined],
      [boneIndex(`thigh${far.side}`), weigh(far.d) * joined],
    ];
  };

  return {
    chest,
    suit,
    hips: (x, y, z) => seat(tucked(L, x, y, z), tucked(R, x, y, z), x, y, z),
    under: (x, y, z) => blendMin(smoothChest(x, y, z), L.arm.field(x, y, z), 0.03),
    tube: (side, kind) => tubes[side][kind],
    sleeveWeights,
    trouserWeights,
  };
}
