import { type Matrix4, Vector3 } from 'three';
import { smoothstep } from '../../kit/shapes';
import { boneIndex, type BoneName, type Frames, type Side, SIDES, signOf, SIZE } from './rig';
import { blendMax, blendMin, type Crease, creases, curve, type Field, inFrame } from './sculpt';
import type { Weights } from './skin-bin';

/** Where straps pinch the cloth, as distance from the upper joint in meters. */
export const STRAPS = { fore: 0.105, thigh: 0.225, chest: 0.128 } as const;
/** Where a sewn seam divides the quilt. Seams pinch less than straps and carry a thin cord. */
export const SEAMS = { arm: 0.15 } as const;

/** The trousers end in the boots and the sleeves in the wrist rings, at these distances. */
export const CUFF = { wrist: 0.226, boot: 0.255 } as const;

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
  /** An arm or a leg alone. */
  limb: (side: Side, kind: 'arm' | 'leg') => Field;
  weightsAt: (point: Vector3) => Weights;
}

type Pinch = readonly [place: number, halfWidth: number];

/**
 * Cloth between two pinches swells; under a strap it is pressed flat over the width of the webbing,
 * so the webbing lies in a valley and the quilt stands up on both sides of it.
 */
function swell(at: number, pinches: readonly Pinch[], height: number): number {
  for (let i = 0; i + 1 < pinches.length; i += 1) {
    const low = pinches[i]![0] + pinches[i]![1];
    const high = pinches[i + 1]![0] - pinches[i + 1]![1];
    if (at <= low || at >= high) continue;
    const u = (2 * (at - low)) / (high - low) - 1;
    // Short quilts hold less filling than long ones.
    return height * Math.min(1, (high - low) / 0.1) * (1 - Math.abs(u) ** 2.8);
  }
  return 0;
}

interface LimbShape {
  bone: BoneName;
  length: number;
  /** Radius along the limb, from the upper to the lower joint. */
  radius: (at: number) => number;
  /** Depth of the cross-section compared with its width. */
  depth: number;
  /** How far the flesh lies behind the bone. */
  offset?: (at: number) => number;
  pinches: readonly Pinch[];
  height: number;
  /** The joint that bends: its place on this part, and which side lies inside the bend. */
  joint: { at: number; inner: 1 | -1; rolls: number; outside: number };
  /** The side that carries the corded seam, 1 for +x. */
  seam?: 1 | -1;
  /** Extra cloth, for example where it hangs over a boot. */
  extra?: (at: number) => number;
}

function limb(shape: LimbShape): Field {
  const { length, radius, depth, pinches, height, joint } = shape;
  const { offset = () => 0, extra = () => 0, seam } = shape;
  return (x, y, z) => {
    const at = -y;
    const inside = Math.min(length, Math.max(0, at));
    // Most questions come from far away, and there a plain tube is answer enough.
    const rough = Math.hypot(x, z, at - inside);
    if (rough > 0.24) return rough - 0.13;
    const zc = z - offset(inside);
    const across = Math.hypot(x, zc / depth);
    let r = radius(inside) + swell(inside, pinches, height) + extra(inside);
    // Loose cloth lies in rolls around a joint: high on the inside of the bend, and never level.
    const from = at - joint.at + 0.1 * x;
    if (Math.abs(from) < 0.12) {
      const inner = 0.5 + (0.5 * joint.inner * zc) / Math.max(0.02, across);
      r +=
        joint.rolls *
        (joint.outside + (1 - joint.outside) * inner) *
        Math.cos((from * Math.PI * 2) / 0.05) *
        Math.exp(-((from / 0.05) ** 2));
    }
    // Front and back of a trouser leg are two quilts that meet in the side seam.
    if (seam && x * seam > 0) r -= 0.0065 * Math.exp(-((zc / 0.013) ** 2));
    return (Math.hypot(across, at - inside) - r) * Math.min(1, depth);
  };
}

const mirrored = (list: readonly Crease[]): Crease[] =>
  list.flatMap((one) => [
    one,
    {
      ...one,
      from: [-one.from[0], one.from[1], one.from[2]],
      to: [-one.to[0], one.to[1], one.to[2]],
    } as const,
  ]);

/** Folds are drawn on front and back separately, in the space of one bone. */
function foldsIn(frame: Matrix4, list: readonly Crease[]): Field {
  return inFrame(frame, creases(list));
}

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
  const chestPinches: Pinch[] = [
    [0.004, 0.004],
    [STRAPS.chest, 0.012],
    [0.35, 0.004],
  ];
  const chestForm =
    (quilted: boolean): Field =>
    (x, y, z) => {
      const at = Math.min(0.4, Math.max(-0.02, y));
      const a = chestWidth(at);
      const b = chestDepth(at);
      const zc = z - 0.003;
      // Between a circle and a box: a rib cage is flatter in front than an ellipse.
      const k = Math.sqrt(
        Math.sqrt((x / a) ** 4 + (zc / b) ** 4 + 1.5 * ((x * zc) / (a * b)) ** 2),
      );
      const cloth = quilted ? swell(at, chestPinches, 0.0175) : 0.0155;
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

  const chest = inFrame(rest.chest, chestForm(true));
  const smoothChest = inFrame(rest.chest, chestForm(false));
  const pelvis = inFrame(rest.pelvis, pelvisForm);
  const limbField = (shape: LimbShape): Field => inFrame(rest[shape.bone], limb(shape));

  // A joint that is bent tight has its cloth pressed into one fold; an open one lies in rolls.
  const open = (upper: BoneName, lower: BoneName): number => {
    const axis = (bone: BoneName) => new Vector3().setFromMatrixColumn(rest[bone], 1);
    return smoothstep(0.35, 0.92, axis(upper).dot(axis(lower)));
  };
  const rollsAt = (side: Side, kind: 'arm' | 'leg'): number =>
    kind === 'arm'
      ? 0.0062 * open(`arm${side}`, `fore${side}`)
      : 0.0068 * open(`thigh${side}`, `shin${side}`);

  const limbsOf = (side: Side) => ({
    arm: limbField({
      bone: `arm${side}`,
      length: SIZE.upperArm,
      radius: wide([
        [0, 0.064],
        [0.1, 0.06],
        [0.2, 0.0575],
        [0.275, 0.057],
      ]),
      depth: 1.04,
      pinches: [
        [-0.03, 0],
        [SEAMS.arm, 0.002],
        [0.28, 0.004],
      ],
      height: 0.0125,
      joint: { at: SIZE.upperArm, inner: -1, rolls: rollsAt(side, 'arm'), outside: 0.12 },
    }),
    fore: limbField({
      bone: `fore${side}`,
      length: SIZE.foreArm,
      radius: wide([
        [0, 0.057],
        [0.09, 0.0525],
        [0.17, 0.047],
        [0.24, 0.041],
      ]),
      depth: 1.02,
      pinches: [
        [-0.01, 0.004],
        [STRAPS.fore, 0.011],
        [CUFF.wrist - 0.01, 0.003],
      ],
      height: 0.0145,
      joint: { at: 0, inner: -1, rolls: rollsAt(side, 'arm'), outside: 0.12 },
      extra: (at) => -0.01 * smoothstep(CUFF.wrist - 0.016, CUFF.wrist - 0.002, at),
    }),
    thigh: limbField({
      bone: `thigh${side}`,
      length: SIZE.thigh,
      radius: wide([
        [0, 0.097],
        [0.1, 0.0935],
        [0.25, 0.0805],
        [0.36, 0.0755],
        [0.415, 0.075],
      ]),
      depth: 1.06,
      pinches: [
        [-0.04, 0],
        [STRAPS.thigh, 0.0125],
        [0.42, 0.004],
      ],
      height: 0.0175,
      joint: { at: SIZE.thigh, inner: -1, rolls: rollsAt(side, 'leg'), outside: 0.4 },
      seam: signOf(side),
    }),
    shin: limbField({
      bone: `shin${side}`,
      length: SIZE.shin,
      radius: wide([
        [0, 0.075],
        [0.1, 0.071],
        [0.2, 0.0635],
        [0.3, 0.052],
        [0.4, 0.05],
      ]),
      depth: 1.05,
      offset: curve([
        [0, 0],
        [0.13, -0.01],
        [0.26, 0.001],
      ]),
      pinches: [
        [-0.01, 0.004],
        [CUFF.boot + 0.01, 0.002],
      ],
      height: 0.0155,
      joint: { at: 0, inner: -1, rolls: rollsAt(side, 'leg'), outside: 0.4 },
      seam: signOf(side),
      // The trouser leg is longer than the leg, so it lies in one fat fold on the boot.
      extra: (at) =>
        0.0105 * Math.exp(-(((at - CUFF.boot + 0.026) / 0.02) ** 2)) -
        0.005 * Math.exp(-(((at - CUFF.boot + 0.064) / 0.013) ** 2)) -
        0.018 * smoothstep(CUFF.boot - 0.012, CUFF.boot + 0.01, at),
    }),
  });
  const limbs = { L: limbsOf('L'), R: limbsOf('R') };

  const origin = (bone: BoneName): Vector3 => new Vector3().setFromMatrixPosition(rest[bone]);
  const shoulders = { L: origin('armL'), R: origin('armR') };
  const crotch = origin('pelvis').y - 0.075;
  const withArm = (trunk: number, arm: number, side: Side, x: number, y: number, z: number) => {
    const s = shoulders[side];
    // Sleeve and trunk are one cloth at the shoulder, and two below the armpit.
    const away = Math.hypot(x - s.x, y - s.y, z - s.z);
    return blendMin(trunk, arm, 0.07 - 0.061 * smoothstep(0.07, 0.17, away));
  };
  const whole = Object.fromEntries(
    SIDES.flatMap((side) => {
      const { arm, fore, thigh, shin } = limbs[side];
      return [
        [`arm${side}`, ((x, y, z) => blendMin(arm(x, y, z), fore(x, y, z), 0.03)) as Field],
        [`leg${side}`, ((x, y, z) => blendMin(thigh(x, y, z), shin(x, y, z), 0.03)) as Field],
      ];
    }),
  ) as Record<string, Field>;
  const armOf = { L: whole.armL!, R: whole.armR! };
  const legOf = { L: whole.legL!, R: whole.legR! };

  // Large folds where the cloth is caught: from the crotch along the groin, and from the armpit.
  const hipFolds = foldsIn(
    rest.pelvis,
    mirrored([
      { from: [0.018, -0.088, 0.13], to: [0.15, 0.012, 0.12], depth: 0.013, width: 0.019 },
      { from: [0.01, -0.09, -0.12], to: [0.15, -0.055, -0.13], depth: 0.013, width: 0.019 },
    ]),
  );
  const chestFolds = foldsIn(
    rest.chest,
    mirrored([{ from: [0.15, 0.2, 0.1], to: [0.07, 0.3, 0.13], depth: 0.0085, width: 0.019 }]),
  );

  const slim = 1 + (girth - 1) * 0.8;
  // Jacket and trousers are clamped in the waist ring, so neither may bulge over it, not even when
  // the person sits and the belly folds.
  const ringed = inFrame(rest.pelvis, (x, y, z) => {
    const { half, deep, power } = WAIST;
    const [a, b] = [half * slim - 0.004, deep * slim - 0.004];
    const k = (Math.abs(x / a) ** power + Math.abs(z / b) ** power) ** (1 / power);
    const out = (k - 1) * Math.min(a, b);
    return Math.max(-out, out - 0.06, Math.abs(y - SIZE.waistUp - 0.002) - 0.021);
  });

  const suit: Field = (x, y, z) => {
    const groove = -ringed(x, y, z);
    let jacket = blendMax(chest(x, y, z), groove, 0.016);
    for (const side of SIDES) jacket = withArm(jacket, armOf[side](x, y, z), side, x, y, z);
    // Wide enough that the gap between the thighs opens at once, or a web would hang in it.
    const k = 0.046 - 0.014 * smoothstep(crotch, crotch - 0.06, y);
    const seat = blendMin(pelvis(x, y, z), legOf.L(x, y, z), 0.045);
    const trousers = blendMax(blendMin(seat, legOf.R(x, y, z), k), groove, 0.016);
    const d = Math.min(jacket, trousers);
    // Folds matter near the skin only; elsewhere they would just cost time.
    return Math.abs(d) > 0.03 ? d : d + hipFolds(x, y, z) + chestFolds(x, y, z);
  };

  const carriers: [BoneName, Field, BoneName[]][] = [
    ['chest', chest, ['armL', 'armR']],
    ['pelvis', pelvis, ['thighL', 'thighR']],
    ...SIDES.flatMap((side): [BoneName, Field, BoneName[]][] => [
      [`arm${side}`, limbs[side].arm, ['chest', `fore${side}`]],
      [`fore${side}`, limbs[side].fore, [`arm${side}`]],
      [
        `thigh${side}`,
        limbs[side].thigh,
        ['pelvis', `shin${side}`, side === 'L' ? 'thighR' : 'thighL'],
      ],
      [`shin${side}`, limbs[side].shin, [`thigh${side}`]],
    ]),
  ];

  return {
    chest,
    suit,
    under: (x, y, z) => withArm(smoothChest(x, y, z), limbs.L.arm(x, y, z), 'L', x, y, z),
    limb: (side, kind) => whole[`${kind}${side}`]!,
    weightsAt: ({ x, y, z }) => {
      const distances = carriers.map(([bone, form, joins]) => ({
        bone,
        joins,
        d: form(x, y, z),
      }));
      const nearest = distances.reduce((a, b) => (b.d < a.d ? b : a));
      // A sleeve that brushes the hip must not drag it along, so only sewn parts share a point.
      return distances
        .filter(({ bone }) => bone === nearest.bone || nearest.joins.includes(bone))
        .map(
          ({ bone, d }) =>
            [boneIndex(bone), 1 / (1 + ((d - nearest.d) / 0.012) ** 2) ** 2] as const,
        );
    },
  };
}
