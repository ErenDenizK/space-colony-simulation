import { type BufferGeometry, Color, Matrix4, Vector3 } from 'three';
import { clamp01, lerp, smoothstep } from '../../objects/src/kit/shapes';
import { cast } from '../../objects/src/objects/person/mesher';
import { blendMin, capsule, type Field, inFrame } from '../../objects/src/objects/person/sculpt';
import { frameFrom } from '../../objects/src/objects/person/rig';
import { type ArmPose, type Side, type Triple, vector } from './body';
import { depthOf } from './cloth';

/**
 * Bare hands, built like the gloves of the suit. In a hand's own space the wrist is the origin, the
 * fingers point down, the back faces +z, and the thumb lies on -x of a left hand.
 */
export type Grip = 'rest' | 'cup' | 'bar' | 'flat' | 'book' | 'pinch' | 'open' | 'fold';

type Point = readonly [number, number, number];
interface GripShape {
  /** Bend of the three joints of the index and of the little finger, in radians. */
  index: Point;
  little: Point;
  spread: number;
  /** Root, both joints, and tip of the thumb. */
  thumb: readonly [Point, Point, Point, Point];
}

const ROOT: Point = [-0.014, -0.022, -0.006];
const GRIPS: Record<Grip, GripShape> = {
  rest: {
    index: [0.2, 0.36, 0.24],
    little: [0.44, 0.58, 0.36],
    spread: 0.1,
    thumb: [ROOT, [-0.036, -0.05, -0.022], [-0.039, -0.077, -0.033], [-0.032, -0.097, -0.042]],
  },
  /** Around a mug of 8 cm whose middle lies at y = -0.075, z = -0.05. */
  cup: {
    index: [0.34, 0.62, 0.5],
    little: [0.42, 0.7, 0.5],
    spread: 0.05,
    thumb: [ROOT, [-0.04, -0.046, -0.02], [-0.047, -0.07, -0.024], [-0.047, -0.093, -0.034]],
  },
  bar: {
    index: [1.05, 1.25, 0.9],
    little: [1.1, 1.3, 0.9],
    spread: 0,
    thumb: [ROOT, [-0.034, -0.044, -0.03], [-0.038, -0.07, -0.05], [-0.026, -0.092, -0.058]],
  },
  flat: {
    index: [0.12, 0.2, 0.12],
    little: [0.16, 0.24, 0.16],
    spread: 0.2,
    thumb: [ROOT, [-0.042, -0.046, -0.014], [-0.056, -0.07, -0.018], [-0.06, -0.093, -0.022]],
  },
  /** Fingers under the cover, and the thumb on the page. */
  book: {
    index: [0.5, 0.42, 0.25],
    little: [0.6, 0.5, 0.3],
    spread: 0.06,
    thumb: [ROOT, [-0.036, -0.044, -0.026], [-0.034, -0.068, -0.044], [-0.022, -0.09, -0.052]],
  },
  pinch: {
    index: [0.75, 0.75, 0.35],
    little: [0.5, 0.6, 0.4],
    spread: 0.12,
    thumb: [ROOT, [-0.036, -0.048, -0.03], [-0.036, -0.075, -0.05], [-0.029, -0.096, -0.066]],
  },
  open: {
    index: [0.06, 0.18, 0.14],
    little: [0.34, 0.4, 0.26],
    spread: 0.2,
    thumb: [ROOT, [-0.043, -0.042, -0.014], [-0.06, -0.062, -0.018], [-0.071, -0.082, -0.022]],
  },
  /** Closed around the arm on the other side. */
  fold: {
    index: [0.4, 0.55, 0.4],
    little: [0.45, 0.6, 0.45],
    spread: 0.04,
    thumb: [ROOT, [-0.034, -0.05, -0.018], [-0.036, -0.077, -0.024], [-0.031, -0.099, -0.032]],
  },
};

/** Place of the knuckle, lengths of the bones, and thickness, from the index to the little finger. */
const FINGERS = [
  { x: -0.0305, y: -0.083, bones: [0.041, 0.028, 0.02], radius: 0.0092 },
  { x: -0.0104, y: -0.088, bones: [0.045, 0.031, 0.021], radius: 0.0095 },
  { x: 0.0102, y: -0.085, bones: [0.042, 0.029, 0.02], radius: 0.0092 },
  { x: 0.0292, y: -0.076, bones: [0.033, 0.023, 0.018], radius: 0.0083 },
] as const;

const triple = (p: Vector3): Point => [p.x, p.y, p.z];

function digit(joints: readonly Vector3[], radius: number): Field {
  const last = joints.length - 1;
  const at = (k: number): number => radius * lerp(1.04, 0.86, k / last);
  const pieces = joints
    .slice(1)
    .map((to, k) => capsule(triple(joints[k]!), triple(to), at(k), at(k + 1)));
  return (x, y, z) => pieces.reduce((d, piece) => blendMin(d, piece(x, y, z), 0.005), 1);
}

function fingerJoints(grip: GripShape, i: number, short: number): Vector3[] {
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
    const flat = Math.cos(angle) * length * short;
    joints.push(
      joints[joints.length - 1]!.clone().add(
        new Vector3(Math.sin(side) * flat, -flat, -Math.sin(angle) * length * short),
      ),
    );
  });
  return joints;
}

const palm: Field = (x, y, z) => {
  const t = smoothstep(0, -0.07, y);
  const half = 0.0255 + 0.0145 * t;
  const thick = 0.0175 - 0.0025 * t;
  const cy = Math.max(-0.068 + 7 * (x + 0.008) ** 2, Math.min(0.02, y));
  const cup = z + 0.003 - 5 * x * x;
  const k0 = Math.hypot(x / half, cup / thick);
  const k1 = Math.hypot(x / half ** 2, cup / thick ** 2);
  const side = k1 < 1e-6 ? -thick : (k0 * (k0 - 1)) / k1;
  return Math.hypot(Math.max(0, side + 0.012), y - cy) - 0.012 + Math.min(0, side + 0.012);
};

/** `full` is 1 for the short, soft fingers of a small child. */
function handForm(grip: GripShape, full: number): Field {
  const fingers = FINGERS.map((finger, i) => {
    const joints = fingerJoints(grip, i, 1 - 0.1 * full);
    return { form: digit(joints, finger.radius * (1 + 0.16 * full)), knuckle: joints[1]! };
  });
  const joints = grip.thumb.map((p) => new Vector3(...p));
  const thumb = digit(joints, 0.0108 * (1 + 0.12 * full));
  const ball = capsule(ROOT, triple(joints[0]!.clone().lerp(joints[1]!, 0.75)), 0.0135, 0.0112);
  return (x, y, z) => {
    let d = blendMin(palm(x, y, z), ball(x, y, z), 0.018);
    for (const { form, knuckle } of fingers) {
      const away = Math.hypot(x - knuckle.x, y - knuckle.y, z - knuckle.z);
      d = blendMin(d, form(x, y, z), 0.005 + 0.004 * smoothstep(0.035, 0.012, away));
    }
    const away = Math.hypot(x - joints[1]!.x, y - joints[1]!.y, z - joints[1]!.z);
    return blendMin(d, thumb(x, y, z), 0.0025 + 0.0125 * smoothstep(0.042, 0.02, away));
  };
}

type Put = (
  group: string,
  geometry: BufferGeometry,
  paint: (position: Vector3, normal: Vector3) => Color,
) => void;

/** A hand and as much of the forearm as the sleeve leaves bare. */
export function addHand(
  put: Put,
  side: Side,
  grip: Grip,
  frame: Matrix4,
  [, elbow, wrist]: readonly [Vector3, Vector3, Vector3],
  size: number,
  bare: number,
  covered: Field,
  full = 0,
): void {
  const mirror = side === 'L' ? 1 : -1;
  const form = handForm(GRIPS[grip], full);
  const hand = inFrame(frame, (x, y, z) => form(x * mirror, y, z) * size);
  const start = wrist.clone().lerp(elbow, bare);
  const arm = capsule(
    triple(start),
    triple(wrist),
    lerp(0.027, 0.043, clamp01(bare * 1.2)) * size,
    0.0255 * size,
  );
  const skin: Field = (x, y, z) => blendMin(hand(x, y, z), arm(x, y, z), 0.016 * size);
  const middle = new Vector3(0, -0.08, -0.02).applyMatrix4(frame);
  const reach = 0.125 * size;
  const low = middle.clone().subScalar(reach).min(start.clone().subScalar(0.055));
  const high = middle.clone().addScalar(reach).max(start.clone().addScalar(0.055));
  const back = frame.clone().invert();
  const p = new Vector3();
  const geometry = cast(skin, low, high, {
    cell: 0.0048 * lerp(1, size, 0.6),
    triangles: 620 + 260 * clamp01(bare * 1.5),
    keep: ({ x, y, z }) => covered(x, y, z) > -0.004,
  });
  put('skin', geometry, (q, normal) => {
    p.copy(q).applyMatrix4(back);
    const dark = 1 - 0.5 * depthOf(skin, q, normal, 0.007 * size);
    // Knuckles and finger tips are a little redder than the rest.
    const warm = 0.35 * smoothstep(-0.07, -0.1, p.y);
    return new Color(dark, dark * (1 - 0.13 * warm * 2), dark * (1 - 0.15 * warm * 2));
  });
}

/** An arm whose hand brings a point of its own space onto a target. */
export function holding(
  side: Side,
  target: Vector3,
  point: Triple,
  size: number,
  pose: Omit<ArmPose, 'wrist'>,
): ArmPose {
  const turn = frameFrom(new Vector3(), vector(pose.fingers).negate(), vector(pose.back));
  const own = new Vector3(point[0] * (side === 'L' ? 1 : -1), point[1], point[2]);
  const wrist = target.clone().sub(own.multiplyScalar(size).applyMatrix4(turn));
  return { ...pose, wrist: triple(wrist) };
}
