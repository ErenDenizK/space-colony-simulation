import { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, smoothstep } from '../../kit/shapes';
import { CUFF } from './body';
import { KNUCKLES, MIDDLE_JOINTS } from '../../body/bones.ts';
import { cast } from './mesher';
import type { Grip } from './poses';
import { boneIndex, type Frames, type Side, SIDES } from './rig';
import { blendMax, blendMin, capsule, closeness, type Field, inFrame } from './sculpt';
import type { SkinBin, WeightsAt } from './skin-bin';

type Point = readonly [number, number, number];
type Bend = readonly [number, number, number];

/**
 * A glove in its own space: the wrist is the origin, fingers point down, the back of the hand faces
 * +z, and the thumb lies on -x of a left hand and +x of a right one.
 */
interface GripShape {
  /** Bend of the three joints of the index and of the little finger, in radians. */
  index: Bend;
  little: Bend;
  spread: number;
  /** Root, both joints, and tip of the thumb. */
  thumb: readonly [Point, Point, Point, Point];
}

const ROOT = [-0.014, -0.022, -0.007] as const;

const GRIPS: Record<Grip, GripShape> = {
  rest: {
    index: [0.16, 0.36, 0.24],
    little: [0.46, 0.66, 0.42],
    spread: 0.12,
    thumb: [ROOT, [-0.038, -0.052, -0.024], [-0.041, -0.08, -0.036], [-0.033, -0.101, -0.045]],
  },
  /**
   * Four fingers cross the sash and close behind it; the thumb comes around the near edge. The sash
   * lies between y = -0.052 and -0.104, against the palm.
   */
  strap: {
    index: [0.42, 1.15, 1.05],
    little: [0.55, 1.15, 1.0],
    spread: 0.03,
    thumb: [ROOT, [-0.045, -0.035, -0.021], [-0.053, -0.055, -0.046], [-0.045, -0.079, -0.053]],
  },
  tool: {
    index: [1.0, 1.15, 0.95],
    little: [1.05, 1.2, 0.95],
    spread: 0,
    thumb: [ROOT, [-0.036, -0.044, -0.034], [-0.047, -0.066, -0.064], [-0.044, -0.09, -0.073]],
  },
  /** Around a barrel 26 mm in radius whose middle is at y = -0.078, z = -0.0475. */
  steady: {
    index: [0.95, 0.9, 0.6],
    little: [0.5, 0.9, 0.6],
    spread: 0,
    thumb: [ROOT, [-0.044, -0.04, -0.029], [-0.049, -0.039, -0.058], [-0.042, -0.054, -0.081]],
  },
  edge: {
    index: [0.75, 0.85, 0.35],
    little: [0.85, 0.9, 0.4],
    spread: 0.08,
    thumb: [ROOT, [-0.046, -0.046, -0.016], [-0.06, -0.072, -0.03], [-0.058, -0.092, -0.046]],
  },
  /** Flat on the thigh: the fingers follow its curve. */
  thigh: {
    index: [0.2, 0.3, 0.2],
    little: [0.36, 0.4, 0.25],
    spread: 0.15,
    thumb: [ROOT, [-0.046, -0.046, -0.02], [-0.064, -0.068, -0.03], [-0.069, -0.09, -0.037]],
  },
};

/** The barrel of the driver, as the steadying hand sees it. */
const BARREL: Field = (_x, y, z) => Math.hypot(y + 0.078, z + 0.0475) - 0.028;

/** Knuckle position, bone lengths, and thickness, from the index to the little finger. */
const FINGERS = [
  { x: -0.0335, y: -0.086, bones: [0.041, 0.029, 0.021], radius: 0.0119 },
  { x: -0.0112, y: -0.091, bones: [0.045, 0.032, 0.022], radius: 0.0121 },
  { x: 0.0113, y: -0.088, bones: [0.042, 0.03, 0.021], radius: 0.0118 },
  { x: 0.0325, y: -0.079, bones: [0.034, 0.024, 0.019], radius: 0.0108 },
] as const;

const triple = (p: Vector3): Point => [p.x, p.y, p.z];

/** A finger as one tapered tube through its joints. */
function digit(joints: readonly Vector3[], radius: number): Field {
  const last = joints.length - 1;
  // Thick padding hides the joints, so a bent finger is one round curve.
  const at = (k: number): number => radius * lerp(1.02, 0.8, k / last);
  const pieces = joints
    .slice(1)
    .map((to, k) => capsule(triple(joints[k]!), triple(to), at(k), at(k + 1)));
  return (x, y, z) => pieces.reduce((d, piece) => blendMin(d, piece(x, y, z), 0.006), 1);
}

function fingerJoints(grip: GripShape, i: number): Vector3[] {
  const finger = FINGERS[i]!;
  const share = i / 3;
  const side = (share - 0.4) * grip.spread * 2;
  let angle = 0;
  const joints = [
    new Vector3(finger.x * 0.85, finger.y + 0.026, 0),
    new Vector3(finger.x, finger.y, 0),
  ];
  finger.bones.forEach((length, k) => {
    angle += lerp(grip.index[k]!, grip.little[k]!, share);
    // The tip of the glove is round, so the last bone ends before it.
    const span = k === 2 ? length - 0.004 : length;
    const flat = Math.cos(angle) * span;
    joints.push(
      joints[joints.length - 1]!.clone().add(
        new Vector3(Math.sin(side) * flat, -flat, -Math.sin(angle) * span),
      ),
    );
  });
  return joints;
}

/** The palm is broad at the knuckles and narrow at the wrist. */
const palm: Field = (x, y, z) => {
  const t = smoothstep(0, -0.07, y);
  const half = 0.0285 + 0.0155 * t;
  const thick = 0.0215 - 0.0035 * t;
  // The knuckles stand in an arc, so the palm is shorter toward the little finger.
  const cy = Math.max(-0.07 + 7 * (x + 0.008) ** 2, Math.min(0.02, y));
  const cup = z + 0.003 - 5 * x * x;
  const k0 = Math.hypot(x / half, cup / thick);
  const k1 = Math.hypot(x / half ** 2, cup / thick ** 2);
  const side = k1 < 1e-6 ? -thick : (k0 * (k0 - 1)) / k1;
  return Math.hypot(Math.max(0, side + 0.013), y - cy) - 0.013 + Math.min(0, side + 0.013);
};

/**
 * Palm, fingers, and thumb as one skin. Near the knuckles the fingers grow out of the palm with a
 * web between them; farther out a shallow valley parts them, as in a thick mitten.
 */
function gloveForm(
  grip: GripShape,
  held?: Field,
): { form: Field; joints: Vector3[]; onThumb: (x: number, y: number, z: number) => boolean } {
  const fingers = FINGERS.map((finger, i) => {
    const joints = fingerJoints(grip, i);
    return { joints, form: digit(joints, finger.radius), knuckle: joints[1]! };
  });
  const joints = grip.thumb.map((p) => new Vector3(...p));
  const thumb = digit(joints, 0.0136);
  // The ball of the thumb belongs to the palm, so the thumb grows out of it.
  const ball = capsule(ROOT, triple(joints[0]!.clone().lerp(joints[1]!, 0.75)), 0.016, 0.0135);
  return {
    onThumb: (x, y, z) => {
      const near = Math.min(thumb(x, y, z), ball(x, y, z));
      return fingers.every(({ form }) => form(x, y, z) > near);
    },
    joints: [...fingers.flatMap((finger) => finger.joints), ...joints],
    form: (x, y, z) => {
      let d = blendMin(palm(x, y, z), ball(x, y, z), 0.02);
      for (const { form, knuckle } of fingers) {
        const away = Math.hypot(x - knuckle.x, y - knuckle.y, z - knuckle.z);
        d = blendMin(d, form(x, y, z), 0.0085 + 0.004 * smoothstep(0.04, 0.012, away));
      }
      const away = Math.hypot(x - joints[1]!.x, y - joints[1]!.y, z - joints[1]!.z);
      d = blendMin(d, thumb(x, y, z), 0.0025 + 0.0155 * smoothstep(0.042, 0.02, away));
      // Leather gives way to what it holds, so the two never pass through each other.
      return held ? blendMax(d, -held(x, y, z), 0.003) : d;
    },
  };
}

export function addHands(bin: SkinBin, grips: Record<Side, Grip>, rest: Frames): void {
  for (const side of SIDES) {
    const mirror = side === 'L' ? 1 : -1;
    const hand = rest[`hand${side}`];
    const fore = rest[`fore${side}`];
    const { form, joints, onThumb } = gloveForm(
      GRIPS[grips[side]],
      grips[side] === 'steady' ? BARREL : undefined,
    );
    // Everything is shaped as a left hand and mirrored on the way to the figure.
    const glove = inFrame(hand, (x, y, z) => form(x * mirror, y, z));
    const wrist = new Vector3().setFromMatrixPosition(hand);
    const inRing = new Vector3(0, -CUFF.wrist + 0.012, 0).applyMatrix4(fore);
    // The cuff is narrower than the ring that clamps it, however the hand is turned in it.
    const cuff = capsule(triple(inRing), triple(wrist), 0.0375, 0.0305);
    const skin: Field = (x, y, z) => blendMin(glove(x, y, z), cuff(x, y, z), 0.018);
    const toHand = hand.clone().invert();
    const q = new Vector3();
    const [knuckles, middles] = [KNUCKLES[1], KNUCKLES[1] + MIDDLE_JOINTS[1]];
    const weights: WeightsAt = (point) => {
      const share = smoothstep(0.034, 0.008, point.distanceTo(inRing));
      if (share > 0)
        return [
          [boneIndex(`hand${side}`), 1 - share],
          [boneIndex(`fore${side}`), share],
        ];
      q.copy(point).applyMatrix4(toHand);
      if (onThumb(q.x * mirror, q.y, q.z)) return [[boneIndex(`hand${side}`), 1]];
      const inPalm = smoothstep(knuckles + 0.012, knuckles - 0.012, q.y);
      const inFingers = smoothstep(middles + 0.01, middles - 0.01, q.y);
      return [
        [boneIndex(`hand${side}`), 1 - inPalm],
        [boneIndex(`palm${side}`), inPalm - inFingers],
        [boneIndex(`fingers${side}`), inFingers],
      ];
    };
    const toFore = fore.clone().invert();
    const p = new Vector3();
    const back = shade(PALETTE.ballast, 0.98);
    const palmColor = blend(PALETTE.webbing, new Color(0x4a4436), 0.5);
    const outward = new Vector3().setFromMatrixColumn(hand, 2);
    const corners = joints.map((q) => new Vector3(q.x * mirror, q.y, q.z).applyMatrix4(hand));
    const low = inRing.clone();
    const high = inRing.clone();
    for (const q of [...corners, wrist]) {
      low.min(q);
      high.max(q);
    }
    const geometry = cast(skin, low.addScalar(-0.045), high.addScalar(0.045), {
      cell: 0.005,
      triangles: 1400,
      // What is inside the ring is never seen.
      keep: (q) => p.copy(q).applyMatrix4(toFore).y < -CUFF.wrist + 0.001,
    });
    const paint = (position: Vector3, normal: Vector3): Color => {
      p.copy(position).applyMatrix4(toHand);
      // The palm is leather. Its edge runs along the side of the hand and fades at the cuff.
      const inner = smoothstep(-0.12, -0.42, normal.dot(outward));
      return shade(
        blend(back, palmColor, inner * smoothstep(-0.004, -0.02, p.y)),
        1 - 0.42 * closeness(skin, position, normal),
      );
    };
    bin.add('cloth', geometry, paint, weights);
  }
}
