import type { Vector3 } from 'three';
import { type Body, SIDES, signOf } from '../../../../buildings/resident/body';
import { type Section, stack } from '../../../../buildings/resident/cloth';
import {
  ballOf,
  boneIndex,
  type Sizes,
  type Skeleton,
  SPINE_SHARE,
} from '../../body/life/figure.ts';
import { type Frame, into, type V3 } from '../../body/life/math.ts';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';

/** Shares of bones at one corner. They need not add up to 1; the bin takes care of that. */
export type Shares = [bone: number, share: number][];
export type SharesAt = (p: Vector3) => Shares;

const ID = {
  pelvis: boneIndex('pelvis'),
  chest: boneIndex('chest'),
  upper: boneIndex('upper'),
  L: {
    arm: boneIndex('armL'),
    elbow: boneIndex('elbowL'),
    fore: boneIndex('foreL'),
    hand: boneIndex('handL'),
    fingers: boneIndex('fingersL'),
    thigh: boneIndex('thighL'),
    shin: boneIndex('shinL'),
    foot: boneIndex('footL'),
    toes: boneIndex('toesL'),
  },
  R: {
    arm: boneIndex('armR'),
    elbow: boneIndex('elbowR'),
    fore: boneIndex('foreR'),
    hand: boneIndex('handR'),
    fingers: boneIndex('fingersR'),
    thigh: boneIndex('thighR'),
    shin: boneIndex('shinR'),
    foot: boneIndex('footR'),
    toes: boneIndex('toesR'),
  },
} as const;

const scaled = (shares: Shares, by: number): Shares => shares.map(([bone, w]) => [bone, w * by]);

/** Way along a line and distance from it. */
function beside(p: V3, a: V3, b: V3): { along: number; away: number; length: number } {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const length = Math.hypot(...d);
  const v = [p[0] - a[0], p[1] - a[1], p[2] - a[2]] as const;
  const along = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / length;
  const t = Math.min(length, Math.max(0, along)) / length;
  return {
    along,
    length,
    away: Math.hypot(v[0] - d[0] * t, v[1] - d[1] * t, v[2] - d[2] * t),
  };
}

/** How cloth and skin follow the bones, as functions of a place on the sculpted figure. */
export function weightsFor(body: Body, rest: Skeleton, seated: boolean) {
  const { limb: k, waistUp, shoulderUp: s, shoulderHalf: h, waist, chest, hips } = body;
  const v3 = (p: Vector3): V3 => [p.x, p.y, p.z];

  const upper: Section[] = [
    [-0.05, waist[0], waist[1]],
    [0.36 * s, lerp(waist[0], chest[0], 0.6), lerp(waist[1], chest[1], 0.7)],
    [0.7 * s, chest[0], chest[1]],
    [0.88 * s, lerp(chest[0], h, 0.65), chest[1] * 0.93],
    [s, h * 0.86, chest[1] * 0.78],
    [lerp(s, body.neckUp, 0.42), h * 0.62, chest[1] * 0.62],
    [body.neckUp, 0.055, 0.05],
  ];
  const lower: Section[] = [
    [-0.4, hips[0] + 0.03, hips[1] + 0.02],
    [0, hips[0], hips[1]],
    [waistUp, waist[0], waist[1]],
  ];
  const [above, below] = [stack(upper), stack(lower)];
  /** Way out of the trunk, without clothes. */
  const outOfTrunk = (p: V3): number => {
    const c = into(rest.chest, p);
    const q = into(rest.pelvis, p);
    return Math.min(c[1] > -0.05 ? above(...c) : 1, q[1] < waistUp + 0.04 ? below(...q) : 1);
  };

  /** An arm from the shoulder on, bending softly at the elbow. */
  const armAt = (p: V3, side: 'L' | 'R'): { shares: Shares; away: number; along: number } => {
    const [shoulder, elbow, wrist] = [
      rest[`arm${side}`].p,
      rest[`fore${side}`].p,
      rest[`hand${side}`].p,
    ];
    const up = beside(p, shoulder, elbow);
    const down = beside(p, elbow, wrist);
    // Measured along both bones, so that the inner side of a bent elbow is shared as well.
    const soft = 0.075 * k;
    const past = smoothstep(-soft, soft, (up.along - up.length + down.along) * 0.5);
    return {
      shares: [
        [ID[side].arm, Math.max(0, 1 - 2 * past)],
        [ID[side].elbow, 1 - Math.abs(2 * past - 1)],
        [ID[side].fore, Math.max(0, 2 * past - 1)],
      ],
      away: Math.min(up.away, down.away),
      along: up.along,
    };
  };

  /** The back bends in two places, far enough from each other that no corner feels both. */
  const spine = s * SPINE_SHARE;
  const trunkOnly: SharesAt = (point) => {
    const p = v3(point);
    const [, y] = into(rest.pelvis, p);
    const up = smoothstep(waistUp - 0.1, waistUp + 0.04 * (s / 0.333), y);
    if (up < 1)
      return [
        [ID.pelvis, 1 - up],
        [ID.chest, up],
      ];
    const high = smoothstep(
      spine - 0.085 * (s / 0.333),
      spine + 0.1 * (s / 0.333),
      into(rest.chest, p)[1],
    );
    return [
      [ID.chest, 1 - high],
      [ID.upper, high],
    ];
  };

  /** Hips, thighs, and shins. `hem` is cloth that hangs over them and follows only in part. */
  const legsAt = (p: V3, share: number): Shares => {
    const list: Shares = [];
    const legs = SIDES.map((side) => {
      const [hip, knee, ankle] = [
        rest[`thigh${side}`].p,
        rest[`shin${side}`].p,
        rest[`foot${side}`].p,
      ];
      const [thigh, shin] = [beside(p, hip, knee), beside(p, knee, ankle)];
      return { side, thigh, shin, away: Math.min(thigh.away, shin.away) };
    });
    let held = 0;
    legs.forEach(({ side, thigh, shin, away }, i) => {
      // Cloth between the legs belongs to the hips, and farther down each leg has its own.
      const apart = lerp(0.055, 0.004, clamp01((thigh.along / k - 0.04) / 0.12)) * k;
      const own = smoothstep(0, apart, (legs[1 - i]!.away - away) / 2);
      const reached = smoothstep(-0.01, 0.15 * k, thigh.along) * own * share;
      const soft = 0.07 * k;
      const past = smoothstep(-soft, soft, (thigh.along - thigh.length + shin.along) * 0.5);
      list.push([ID[side].thigh, reached * (1 - past)], [ID[side].shin, reached * past]);
      held += reached;
    });
    list.push([ID.pelvis, Math.max(0, 1 - held)]);
    return list;
  };

  const trousers: SharesAt = (point) => {
    const p = v3(point);
    const [, y] = into(rest.pelvis, p);
    // The bib of a pair of dungarees goes with the chest.
    const up = smoothstep(waistUp - 0.1, waistUp + 0.04, y);
    if (up >= 1) return trunkOnly(point);
    return [[ID.chest, up], ...scaled(legsAt(p, 1), 1 - up)];
  };

  const shirtTrunk: SharesAt = (point) => {
    const p = v3(point);
    const [, y] = into(rest.pelvis, p);
    const hem = smoothstep(0, -0.12, y);
    return hem > 0 ? legsAt(p, hem * (seated ? 0.4 : 0.6)) : trunkOnly(point);
  };
  /** The mesh is made with its arms free, so that a sleeve and the ribs meet only at the shoulder. */
  const shirt: SharesAt = (point) => {
    const p = v3(point);
    const out = outOfTrunk(p) - 0.012;
    const list: Shares = [];
    let arms = 0;
    for (const side of SIDES) {
      const { shares, away, along } = armAt(p, side);
      const off = away - lerp(0.052, 0.042, clamp01(along / body.upperArm)) * k;
      const soft = 0.034 * k;
      const share =
        Math.max(
          smoothstep(-soft, soft, out - off) * smoothstep(-0.055 * k, 0.08 * k, along),
          smoothstep(0.1 * k, 0.16 * k, along) * smoothstep(0, 0.02, out),
        ) * smoothstep(0.12, 0.06, off);
      list.push(...scaled(shares, share));
      arms += share;
    }
    return [...list, ...scaled(shirtTrunk(point), Math.max(0, 1 - arms))];
  };

  /** An apron: cloth that hangs from the chest and never goes along with an arm. */
  const apron: SharesAt = (point) => {
    const p = v3(point);
    const [, y] = into(rest.pelvis, p);
    const hem = smoothstep(0, -0.2, y);
    return hem > 0 ? legsAt(p, hem * 0.55) : trunkOnly(point);
  };

  const cuff =
    (side: 'L' | 'R'): SharesAt =>
    (point) =>
      armAt(v3(point), side).shares;

  /** Forearm, palm, and fingers. The thumb stays with the palm. */
  const hand =
    (side: 'L' | 'R'): SharesAt =>
    (point) => {
      const p = v3(point);
      const [elbow, wrist] = [rest[`fore${side}`].p, rest[`hand${side}`].p];
      const { along, length } = beside(p, elbow, wrist);
      const own = into(rest[`hand${side}`], p).map((value) => value / body.hand) as unknown as V3;
      const past = Math.max(
        smoothstep(-0.03, 0.022, along - length),
        smoothstep(-0.004, -0.03, own[1]),
      );
      const inward = -own[0] * signOf(side);
      const thumb = smoothstep(0.034, 0.044, inward + Math.max(0, -own[2] - 0.05) * 0.3);
      const bent =
        smoothstep(-0.07, -0.1, own[1] - Math.max(0, -own[2] - 0.02) * 0.8) * (1 - thumb);
      return [
        ...scaled(armAt(p, side).shares, 1 - past),
        [ID[side].hand, past * (1 - bent)],
        [ID[side].fingers, past * bent],
      ];
    };

  const slipper =
    (side: 'L' | 'R'): SharesAt =>
    (point) => {
      const own: Frame = rest[`foot${side}`];
      const [, y, z] = into(own, v3(point));
      const up = smoothstep(-0.005, 0.06, y);
      const [, , ball] = ballOf({ ankle: body.ankle, hand: body.hand } as Sizes);
      const front = smoothstep(ball - 0.018, ball + 0.02, z) * (1 - up);
      return [
        [ID[side].foot, 1 - up - front],
        [ID[side].shin, up],
        [ID[side].toes, front],
      ];
    };

  return { shirt, shirtTrunk, trousers, apron, trunkOnly, cuff, hand, slipper };
}
