/** Boots and gauntlets: the heavy ends of arms and legs. */

import { Vector3 } from 'three';
import { loftLoops, smoothstep } from '../../kit/shapes';
import { soleOutline } from '../person/boots';
import { boneIndex, SIDES, signOf, SIZE } from '../person/rig';
import {
  blendMax,
  blendMin,
  capsule,
  curve,
  ellipsoid,
  type Field,
  inFrame,
} from '../person/sculpt';
import type { WeightsAt } from '../person/skin-bin';
import { addCloth, around, at, type Cut, type Put, sleeve, TONE } from './weight-cloth';

const GROUND = -SIZE.ankle;
const SOLE = 0.05;
/** Boots are this much larger than the feet in them. */
const LARGE = 1.2;

const boot = (sign: number): Field => {
  const g = LARGE;
  const heel = ellipsoid([0, -0.025, -0.045], [0.062 * g, 0.075 * g, 0.066 * g]);
  const ankle = capsule([0, 0.05, -0.012], [0, -0.01, 0.01], 0.068 * g, 0.062 * g);
  const instep = capsule([0, -0.01, 0.03], [-sign * 0.003, -0.03, 0.1], 0.058 * g, 0.048 * g);
  const toe = ellipsoid([-sign * 0.006, -0.026, 0.13], [0.064 * g, 0.05 * g, 0.07 * g]);
  return (x, y, z) => {
    let d = blendMin(heel(x, y, z), ankle(x, y, z), 0.03);
    d = blendMin(d, instep(x, y, z), 0.025);
    d = blendMin(d, toe(x, y, z), 0.018);
    return blendMax(d, GROUND + SOLE - 0.006 - y, 0.006);
  };
};

export function addBoots(put: Put, { child }: Cut): void {
  const { bin, rest } = put;
  for (const side of SIDES) {
    const sign = signOf(side);
    const frame = rest[`foot${side}`];
    const toFoot = frame.clone().invert();
    const q = new Vector3();
    const bend: WeightsAt = (p) => {
      const share = smoothstep(
        SIZE.ball - 0.03,
        SIZE.ball + 0.02,
        q.copy(p).applyMatrix4(toFoot).z,
      );
      return [
        [boneIndex(`foot${side}`), 1 - share],
        [boneIndex(`toe${side}`), share],
      ];
    };
    const form = boot(sign);
    addCloth(
      put,
      child ? 'own' : 'hard',
      inFrame(frame, form),
      around(
        [at(0, 0, -0.06), at(0, 0, 0.15)].map((p) => p.applyMatrix4(frame)),
        0.115,
      ),
      {
        ...{ cell: 0.0115, triangles: child ? 250 : 340 },
        color: child ? TONE.canvas : TONE.leather,
        ...{ deep: 0.5, pale: 0.6, size: 0.02 },
        keep: (p) => q.copy(p).applyMatrix4(toFoot).y < 0.045,
      },
      bend,
    );
    const loop = (grow: number, y: number): Vector3[] =>
      soleOutline(sign, grow, 16).map((p) => p.setY(y));
    bin.add(
      'hard',
      loftLoops(
        [
          loop(0.01, GROUND),
          loop(0.024, GROUND + 0.01),
          loop(0.026, GROUND + SOLE - 0.006),
          loop(0.01, GROUND + SOLE),
        ],
        { capStart: true, capEnd: true },
      ).applyMatrix4(frame),
      (p, n) =>
        (child ? TONE.leather : TONE.rubber)
          .clone()
          .lerp(TONE.dust, 0.3 + 0.3 * Math.abs(n.y) * (p.y > 0 ? 1 : 0)),
      bend,
    );
  }
}

/** Two and two fingers in one, and a thumb: as fine as such a glove gets. */
const glove = (sign: number): Field => {
  const palm = ellipsoid([0, -0.05, 0], [0.053, 0.062, 0.036]);
  const thumb = [
    capsule([-0.03, -0.03, -0.008], [-0.052, -0.068, -0.024], 0.021, 0.019),
    capsule([-0.052, -0.068, -0.024], [-0.05, -0.1, -0.04], 0.019, 0.016),
  ];
  const fingers = [-0.033, -0.011, 0.012, 0.033].map((x, i) => {
    const long = i === 3 ? 0.85 : 1;
    const knuckle = [x, -0.082, -0.002] as const;
    const middle = [x * 1.05, -0.082 - 0.043 * long, -0.016] as const;
    const tip = [x * 1.02, -0.082 - 0.072 * long, -0.045] as const;
    const [a, b] = [capsule(knuckle, middle, 0.0175, 0.0165), capsule(middle, tip, 0.0165, 0.0145)];
    return (px: number, y: number, z: number) => Math.min(a(px, y, z), b(px, y, z));
  });
  return (mx, y, z) => {
    const x = mx * sign;
    const grip = fingers.reduce((d, finger) => blendMin(d, finger(x, y, z), 0.006), 1);
    const away = thumb.reduce((d, piece) => blendMin(d, piece(x, y, z), 0.008), 1);
    return blendMin(blendMin(palm(x, y, z), grip, 0.014), away, 0.01);
  };
};

export function addGauntlets(put: Put, { child, slack }: Cut): void {
  const { rest } = put;
  for (const side of SIDES) {
    const sign = signOf(side);
    const [fore, hand] = [rest[`fore${side}`], rest[`hand${side}`]];
    const [toFore, toHand] = [fore.clone().invert(), hand.clone().invert()];
    const size = child ? 0.9 : 1;
    const inner = inFrame(hand, glove(sign));
    const neck = capsule([0, -0.19, 0], [0, -SIZE.foreArm, 0], 0.05 * size, 0.042 * size);
    const wrist = inFrame(fore, neck);
    const mitt: Field = (x, y, z) => blendMin(inner(x, y, z), wrist(x, y, z), 0.02);
    const place = new Vector3().setFromMatrixPosition(hand);
    const q = new Vector3();
    addCloth(
      put,
      'canvas',
      mitt,
      around([place, at(0, -0.15, -0.03).applyMatrix4(hand)], 0.075),
      {
        ...{ cell: 0.0085, triangles: child ? 300 : 370, color: TONE.leather },
        ...{ deep: 0.5, pale: 0.5, size: 0.012 },
        keep: (p) => q.copy(p).applyMatrix4(toFore).y < -0.205,
      },
      (p) => {
        const along = q.copy(p).applyMatrix4(toHand).y;
        const isThumb = q.x * sign < -0.04;
        const up = smoothstep(-0.02, 0.025, along);
        if (up > 0)
          return [
            [boneIndex(`hand${side}`), 1 - up],
            [boneIndex(`fore${side}`), up],
          ];
        if (isThumb) return [[boneIndex(`hand${side}`), 1]];
        const palm = smoothstep(-0.07, -0.095, along);
        const tips = smoothstep(-0.113, -0.135, along);
        return [
          [boneIndex(`hand${side}`), 1 - palm],
          [boneIndex(`palm${side}`), palm - tips],
          [boneIndex(`fingers${side}`), tips],
        ];
      },
    );
    // The cuff stands open toward the elbow, over the sleeve.
    const cuff = sleeve(
      fore,
      [0.1, 0.25],
      curve([
        [0.125, 0.078 * size],
        [0.145, 0.077 * size],
        [0.2, 0.06 * size],
        [0.235, 0.053 * size],
      ]),
      [{ at: 0.19, height: 0.008 * slack, tilt: 0.015, toward: sign > 0 ? 0.6 : 2.5, wide: 0.014 }],
    );
    const cut: Field = inFrame(fore, (_x, y) => Math.max(y + 0.125, -0.238 - y));
    addCloth(
      put,
      'canvas',
      (x, y, z) => blendMax(cuff(x, y, z), cut(x, y, z), 0.012),
      around(
        [at(0, -0.13, 0), at(0, -0.24, 0)].map((p) => p.applyMatrix4(fore)),
        0.09,
      ),
      {
        ...{ cell: 0.0115, triangles: child ? 150 : 210, color: TONE.canvas },
        ...{ deep: 0.5, pale: 0.25, size: 0.02 },
      },
      `fore${side}`,
    );
  }
}
