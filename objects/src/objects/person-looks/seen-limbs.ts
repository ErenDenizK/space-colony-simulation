/** Gloves and ankle boots of the look `seen`. */

import { Color, Vector3 } from 'three';
import { KNUCKLES, MIDDLE_JOINTS } from '../../body/bones.ts';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, smoothstep } from '../../kit/shapes';
import { cast } from '../person/mesher';
import { boneIndex, signOf, SIDES, SIZE } from '../person/rig';
import { blendMax, blendMin, capsule, ellipsoid, type Field, inFrame } from '../person/sculpt';
import type { WeightsAt } from '../person/skin-bin';
import type { Sculpt } from './figure';
import { worn } from './seen-body';

const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const GLOVE = new Color(0xe6d6ba);
const LEATHER = new Color(0x33291f);

/**
 * From the index to the little finger: place of the knuckle, lengths, thickness, and how far it
 * leans aside. A little larger than life, and with air between the fingers, so that an open hand
 * is one from afar.
 */
const FINGERS = [
  { x: -0.0345, y: -0.083, bones: [0.043, 0.032, 0.022], radius: 0.0108, lean: -0.15 },
  { x: -0.0118, y: -0.088, bones: [0.047, 0.035, 0.023], radius: 0.0111, lean: -0.03 },
  { x: 0.0115, y: -0.086, bones: [0.045, 0.033, 0.022], radius: 0.0108, lean: 0.09 },
  { x: 0.0335, y: -0.077, bones: [0.037, 0.026, 0.02], radius: 0.0098, lean: 0.24 },
] as const;
const THUMB = [
  [-0.016, -0.02, -0.008],
  [-0.044, -0.05, -0.02],
  [-0.06, -0.08, -0.03],
  [-0.064, -0.106, -0.036],
] as const;

/** A tapered tube through some joints. */
function digit(joints: readonly (readonly [number, number, number])[], radius: number): Field {
  const last = joints.length - 1;
  const thick = (k: number): number => radius * lerp(1.06, 0.82, k / last);
  const pieces = joints.slice(1).map((to, k) => capsule(joints[k]!, to, thick(k), thick(k + 1)));
  return (x, y, z) => pieces.reduce((d, piece) => blendMin(d, piece(x, y, z), 0.005), 1);
}

/** A loose hand that hangs from the wrist along -y, palm at -z and thumb at -x. */
function handForm(): { form: Field; thumb: Field } {
  const fingers = FINGERS.map(({ x, y, bones, radius, lean }, i) => {
    let angle = 0;
    let [px, py, pz] = [x, y, 0];
    const joints: [number, number, number][] = [
      [x * 0.8, y + 0.03, 0],
      [x, y, 0],
    ];
    bones.forEach((length, k) => {
      angle += lerp([0.14, 0.26, 0.2][k]!, [0.3, 0.42, 0.3][k]!, i / 3);
      const flat = Math.cos(angle) * length;
      px += Math.sin(lean) * flat;
      py -= flat;
      pz -= Math.sin(angle) * length;
      joints.push([px, py, pz]);
    });
    return digit(joints, radius);
  });
  const palm = ellipsoid([0, -0.052, -0.002], [0.045, 0.056, 0.0185]);
  const wrist = capsule([0, 0.02, 0], [0, -0.03, -0.001], 0.0285, 0.027);
  const thumb = digit(THUMB, 0.0128);
  const ball = capsule([-0.016, -0.022, -0.008], [-0.036, -0.046, -0.017], 0.0165, 0.014);
  return {
    thumb,
    form: (x, y, z) => {
      let d = blendMin(blendMin(palm(x, y, z), wrist(x, y, z), 0.03), ball(x, y, z), 0.016);
      if (d > 0.14) return d;
      for (const finger of fingers) d = blendMin(d, finger(x, y, z), 0.0065);
      return blendMin(d, thumb(x, y, z), 0.008);
    },
  };
}

/** Pale gloves, so that a hand is a light mark before the dark of sleeve and ground. */
export function addGloves({ bin, rest, age }: Sculpt): void {
  const child = age === 'five' || age === 'ten';
  const { form, thumb } = handForm();
  const size = child ? 1.1 : 1.06;
  for (const side of SIDES) {
    const s = signOf(side);
    const drawn: Field = (x, y, z) => form((x * s) / size, y / size, z / size) * size;
    const geometry = cast(drawn, at(-0.1, -0.24, -0.1), at(0.1, 0.035, 0.05), {
      ...{ cell: 0.0052, triangles: child ? 900 : 1200 },
      keep: ({ y }) => y < 0.026,
    });
    const hand = rest[`hand${side}`];
    const into = hand.clone().invert();
    const q = new Vector3();
    const [knuckles, middles] = [KNUCKLES[1], KNUCKLES[1] + MIDDLE_JOINTS[1]];
    const weights: WeightsAt = (point) => {
      q.copy(point).applyMatrix4(into);
      if (q.y > -0.02) {
        const share = smoothstep(-0.01, 0.022, q.y);
        return [
          [boneIndex(`hand${side}`), 1 - share],
          [boneIndex(`fore${side}`), share],
        ];
      }
      if (thumb((q.x * s) / size, q.y / size, q.z / size) < 0.004 && q.x * s < -0.03)
        return [[boneIndex(`hand${side}`), 1]];
      const inPalm = smoothstep(knuckles + 0.012, knuckles - 0.012, q.y);
      const inFingers = smoothstep(middles + 0.01, middles - 0.01, q.y);
      return [
        [boneIndex(`hand${side}`), 1 - inPalm],
        [boneIndex(`palm${side}`), inPalm - inFingers],
        [boneIndex(`fingers${side}`), inFingers],
      ];
    };
    const inHand = inFrame(hand, drawn);
    bin.add(
      'canvas',
      geometry.applyMatrix4(hand),
      worn(inHand, () => GLOVE),
      weights,
    );
  }
}

/** Boots that end above the ankle, with a dark sole that stands flat on the ground. */
export function addBoots({ bin, rest, age }: Sculpt): void {
  const child = age === 'five' || age === 'ten';
  for (const side of SIDES) {
    const s = signOf(side);
    const foot = rest[`foot${side}`];
    const upper = [
      ellipsoid([0, -0.044, -0.034], [0.037, 0.05, 0.046]),
      capsule([0, -0.02, 0.01], [-s * 0.004, -0.05, 0.1], 0.0405, 0.0325),
      ellipsoid([-s * 0.006, -0.058, 0.128], [0.044, 0.031, 0.052]),
      ellipsoid([-s * 0.003, -0.075, 0.05], [0.04, 0.03, 0.12]),
    ];
    const shaft = inFrame(
      rest[`shin${side}`],
      capsule([0, -0.27, -0.002], [0, -SIZE.shin, 0], 0.054, 0.046),
    );
    const shoe = inFrame(foot, (x, y, z) => {
      const d = upper.reduce((near, one) => blendMin(near, one(x, y, z), 0.03), 1);
      // The sole stands out a little all around, and is cut flat.
      const welt = y < -0.072 ? 0.0035 : 0;
      return blendMax(d - welt, -SIZE.ankle - y, 0.004);
    });
    const boot: Field = (x, y, z) => blendMin(shoe(x, y, z), shaft(x, y, z), 0.03);
    const toShin = rest[`shin${side}`].clone().invert();
    const toFoot = foot.clone().invert();
    const q = new Vector3();
    const ankle = new Vector3().setFromMatrixPosition(foot);
    const geometry = cast(
      boot,
      ankle.clone().add(at(-0.16, -0.16, -0.19)),
      ankle.clone().add(at(0.16, 0.16, 0.24)),
      {
        ...{ cell: 0.0085, triangles: child ? 600 : 800 },
        keep: (point) => q.copy(point).applyMatrix4(toShin).y < -0.283,
      },
    );
    bin.add(
      'canvas',
      geometry,
      worn(boot, (point) => {
        const { y } = q.copy(point).applyMatrix4(toFoot);
        return y < -0.07 ? shade(PALETTE.rubber, 1) : blend(LEATHER, PALETTE.rubber, 0.15);
      }),
      (point) => {
        q.copy(point).applyMatrix4(toFoot);
        const up = smoothstep(-0.03, 0.045, q.y);
        if (up > 0)
          return [
            [boneIndex(`foot${side}`), 1 - up],
            [boneIndex(`shin${side}`), up],
          ];
        const bent = smoothstep(SIZE.ball - 0.03, SIZE.ball + 0.018, q.z);
        return [
          [boneIndex(`foot${side}`), 1 - bent],
          [boneIndex(`toe${side}`), bent],
        ];
      },
    );
  }
}
