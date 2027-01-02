/** Long dark legs, small boots, and gloves of the look `drawn`. */

import { Color, type Vector3 } from 'three';
import { smoothstep } from '../../kit/shapes';
import { boneIndex, SIDES, SIZE } from '../person/rig';
import {
  blendMax,
  blendMin,
  capsule,
  curve,
  ellipsoid,
  type Field,
  inFrame,
} from '../person/sculpt';
import type { Sculpt } from './figure';
import { addForm, carriedBy, spanOf } from './forms';
import {
  at,
  between,
  INK,
  LEATHER,
  LEGGING,
  pieces,
  sheetOf,
  through,
  tubeAlong,
} from './drawn-sheet';

/** Half a leg in meters by its place from the hip to the ankle: a thin knee and one curve of a calf. */
const LEG = curve([
  [0, 0.064],
  [0.25, 0.06],
  [0.5, 0.046],
  [0.66, 0.05],
  [1, 0.034],
]);

/** Dark leggings. */
export function addLegs({ bin, rest, age }: Sculpt): void {
  const stout = age === 'five' ? 1.25 : age === 'ten' ? 1.1 : 1;
  for (const side of SIDES) {
    const [hip, knee] = spanOf(rest, `thigh${side}`);
    const [, ankle] = spanOf(rest, `shin${side}`);
    const line = through([
      hip.clone().lerp(knee, 0.1),
      hip
        .clone()
        .lerp(knee, 0.55)
        .add(at(0, 0, 0.008)),
      knee.clone().add(at(0, 0, 0.004)),
      knee
        .clone()
        .lerp(ankle, 0.4)
        .add(at(0, 0, -0.014)),
      ankle,
    ]);
    const leg = tubeAlong(line, (t) => [LEG(t) * stout, LEG(t) * 1.08 * stout], at(1, 0, 0));
    // Dyed cloth takes no dust, and pale legs would look bare under the dark coat.
    const paint = (p: Vector3): Color =>
      between(new Color(0.07, 0.065, 0.07), new Color(0.15, 0.13, 0.13), smoothstep(0.2, 0.6, p.y));
    bin.add(
      'cloth',
      sheetOf(leg, pieces(age, 12), pieces(age, 12)),
      paint,
      carriedBy(rest, [`thigh${side}`, `shin${side}`], 0.07),
    );
  }
}

/** Small boots of one piece, with a dark sole. */
export function addBoots({ bin, rest, age }: Sculpt): void {
  const ground = -SIZE.ankle;
  const shaft = age === 'five' ? 0.1 : age === 'ten' ? 0.12 : 0.145;
  const wide = age === 'five' ? 1.25 : 1;
  const shape =
    (lean: number): Field =>
    (x, y, z) => {
      const top = shaft + 0.05;
      const leg = capsule([0, -0.02, -0.012], [lean * top, top, -0.012], 0.04 * wide, 0.049 * wide);
      const heel = ellipsoid([0, -0.06, -0.03], [0.038 * wide, 0.05, 0.052]);
      const toes = ellipsoid([0, -0.07, 0.075], [0.044 * wide, 0.046, 0.1]);
      const all = blendMin(blendMin(leg(x, y, z), heel(x, y, z), 0.03), toes(x, y, z), 0.07);
      return blendMax(blendMax(all, ground - y, 0.012), y - shaft, 0.008);
    };
  for (const side of SIDES) {
    const frame = rest[`foot${side}`];
    const back = frame.clone().invert();
    const middle = at(0, 0, 0).applyMatrix4(frame);
    const q = at(0, 0, 0);
    // The shaft leans with the leg.
    const knee = spanOf(rest, `shin${side}`)[0].applyMatrix4(back);
    addForm(
      bin,
      'canvas',
      inFrame(frame, shape(knee.x / knee.y)),
      [middle.clone().add(at(-0.13, -0.11, -0.13)), middle.clone().add(at(0.13, 0.19, 0.21))],
      {
        ...{ cell: 0.011, triangles: pieces(age, 340) },
        paint: (p) => {
          const { y } = q.copy(p).applyMatrix4(back);
          if (y < ground + 0.017) return INK;
          return between(LEATHER, LEATHER.clone().multiplyScalar(1.9), (y + 0.06) / 0.2);
        },
        carried: (p) => {
          const { y, z } = q.copy(p).applyMatrix4(back);
          const up = smoothstep(-0.02, 0.06, y);
          const toe = smoothstep(SIZE.ball - 0.03, SIZE.ball + 0.03, z) * (1 - up);
          return [
            [boneIndex(`foot${side}`), 1 - up - toe + 1e-4],
            toe > up ? [boneIndex(`toe${side}`), toe] : [boneIndex(`shin${side}`), up],
          ];
        },
      },
    );
  }
}

/** Slender gloves, and mittens for the smallest. */
export function addHands({ bin, rest, age }: Sculpt): void {
  const isMitten = age === 'five';
  for (const side of SIDES) {
    const sign = side === 'L' ? 1 : -1;
    const frame = rest[`hand${side}`];
    const back = frame.clone().invert();
    const parts: Field[] = isMitten
      ? [
          ellipsoid([0, -0.06, -0.002], [0.047, 0.07, 0.034]),
          ellipsoid([0.002 * sign, -0.105, -0.008], [0.045, 0.055, 0.032]),
        ]
      : [
          ellipsoid([0, -0.048, 0], [0.036, 0.058, 0.02]),
          capsule([-0.018 * sign, -0.08, -0.003], [-0.02 * sign, -0.158, -0.014], 0.013, 0.01),
          capsule([0.002 * sign, -0.085, -0.002], [0.001 * sign, -0.168, -0.014], 0.0135, 0.01),
          capsule([0.02 * sign, -0.08, -0.004], [0.021 * sign, -0.148, -0.018], 0.0125, 0.0095),
        ];
    const thumb = isMitten
      ? capsule([-0.03 * sign, -0.035, -0.005], [-0.06 * sign, -0.085, -0.016], 0.02, 0.018)
      : capsule([-0.018 * sign, -0.028, -0.006], [-0.049 * sign, -0.088, -0.02], 0.014, 0.0105);
    const wrist = capsule([0, 0.03, 0], [0, -0.03, 0], 0.026);
    const local: Field = (x, y, z) =>
      blendMin(
        blendMin(
          parts.reduce((near, part) => blendMin(near, part(x, y, z), 0.01), 1),
          wrist(x, y, z),
          0.03,
        ),
        thumb(x, y, z),
        0.014,
      );
    const middle = at(0, -0.07, 0).applyMatrix4(frame);
    const q = at(0, 0, 0);
    addForm(
      bin,
      'canvas',
      inFrame(frame, local),
      [middle.clone().addScalar(-0.15), middle.clone().addScalar(0.15)],
      {
        ...{ cell: 0.0075, triangles: isMitten ? 260 : pieces(age, 400) },
        paint: (p) =>
          between(
            LEGGING.clone().multiplyScalar(1.7),
            LEGGING,
            -q.copy(p).applyMatrix4(back).y / 0.17,
          ),
        carried: (p) => {
          const { x, y } = q.copy(p).applyMatrix4(back);
          const isThumb = -x * sign > 0.03 && y > -0.1;
          if (isThumb) return [[boneIndex(`hand${side}`), 1]];
          const knuckle = smoothstep(-0.07, -0.098, y);
          const joint = smoothstep(-0.112, -0.138, y);
          return joint > 0
            ? [
                [boneIndex(`palm${side}`), 1 - joint + 1e-4],
                [boneIndex(`fingers${side}`), joint],
              ]
            : [
                [boneIndex(`hand${side}`), 1 - knuckle + 1e-4],
                [boneIndex(`palm${side}`), knuckle],
              ];
        },
      },
    );
  }
}
