import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

/**
 * The skeleton is a flat list of rigid frames, solved from where the hands and feet should be. That
 * keeps feet planted while the body breathes and sways above them, in every pose.
 */
export const BONES = [
  'pelvis',
  'chest',
  'head',
  'skull',
  'armL',
  'foreL',
  'handL',
  'armR',
  'foreR',
  'handR',
  'thighL',
  'shinL',
  'footL',
  'thighR',
  'shinR',
  'footR',
  /** Does not move; whatever the person sits on hangs from it. */
  'seat',
] as const;
export type BoneName = (typeof BONES)[number];
export type Side = 'L' | 'R';
export const SIDES: readonly Side[] = ['L', 'R'];
/** The figure looks along +z, so its own left is +x. */
export const signOf = (side: Side): 1 | -1 => (side === 'L' ? 1 : -1);
export const boneIndex = (name: BoneName): number => BONES.indexOf(name);

export type Frames = Record<BoneName, Matrix4>;
export type Triple = readonly [number, number, number];

/** Bone lengths in meters. They add up to 1.75 m from sole to the top of the hood. */
export const SIZE = {
  hipHalf: 0.088,
  waistUp: 0.115,
  shoulderHalf: 0.194,
  shoulderUp: 0.304,
  neckUp: 0.405,
  /** The head nods around this point above the collar. */
  napeUp: 0.08,
  thigh: 0.415,
  shin: 0.4,
  ankle: 0.09,
  upperArm: 0.275,
  foreArm: 0.25,
} as const;

export interface ArmPose {
  /** Wrist in figure space. */
  wrist: Triple;
  /** Where the elbow points. */
  pole: Triple;
  /** Direction of the outstretched fingers, and of the back of the hand. */
  fingers: Triple;
  back: Triple;
}

export interface LegPose {
  ankle: Triple;
  /** Where the knee points. */
  pole: Triple;
  /** Turn of the foot around the vertical, and lift of the toe, in radians. */
  yaw: number;
  pitch: number;
}

export interface Pose {
  pelvis: Triple;
  /** Euler angles in the order pitch (x), turn (y), lean (z), all in figure space. */
  pelvisTurn: Triple;
  chestTurn: Triple;
  headTurn: Triple;
  /** Share by which the chest widens with a breath. */
  breath: number;
  arms: Record<Side, ArmPose>;
  legs: Record<Side, LegPose>;
}

const vector = (value: Triple): Vector3 => new Vector3(...value);
const turnOf = ([x, y, z]: Triple): Quaternion =>
  new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
const ONE = new Vector3(1, 1, 1);
const UP = new Vector3(0, 1, 0);

/** A frame at `origin` whose y axis is `up` and whose z axis leans toward `front`. */
export function frameFrom(origin: Vector3, up: Vector3, front: Vector3): Matrix4 {
  const y = up.clone().normalize();
  const z = front.clone().addScaledVector(y, -front.dot(y)).normalize();
  const x = y.clone().cross(z);
  return new Matrix4().makeBasis(x, y, z).setPosition(origin);
}

/** The middle joint of a two-part limb that has to reach `end`. */
function bend(start: Vector3, end: Vector3, upper: number, lower: number, pole: Vector3): Vector3 {
  const reach = end.clone().sub(start);
  const distance = Math.min(reach.length(), (upper + lower) * 0.9995);
  const along = reach.normalize();
  const share = (distance * distance + upper * upper - lower * lower) / (2 * distance);
  const out = pole.clone().addScaledVector(along, -pole.dot(along)).normalize();
  return start
    .clone()
    .addScaledVector(along, share)
    .addScaledVector(out, Math.sqrt(Math.max(0, upper * upper - share * share)));
}

/** The chest alone, for things that hang from it before the limbs are known. */
export function chestFrame(pose: Pick<Pose, 'pelvis' | 'pelvisTurn' | 'chestTurn'>): Matrix4 {
  const waist = new Vector3(0, SIZE.waistUp, 0)
    .applyQuaternion(turnOf(pose.pelvisTurn))
    .add(vector(pose.pelvis));
  return new Matrix4().compose(waist, turnOf(pose.chestTurn), ONE);
}

/** A thigh alone, for a hand that rests on it. */
export function thighFrame(
  pose: Pick<Pose, 'pelvis' | 'pelvisTurn' | 'legs'>,
  side: Side,
): Matrix4 {
  const leg = pose.legs[side];
  const hip = new Vector3(signOf(side) * SIZE.hipHalf, 0, 0)
    .applyQuaternion(turnOf(pose.pelvisTurn))
    .add(vector(pose.pelvis));
  const pole = vector(leg.pole);
  const knee = bend(hip, vector(leg.ankle), SIZE.thigh, SIZE.shin, pole);
  return frameFrom(hip, hip.clone().sub(knee), pole);
}

export function solvePose(pose: Pose): Frames {
  const pelvisTurn = turnOf(pose.pelvisTurn);
  const chestTurn = turnOf(pose.chestTurn);
  const pelvis = vector(pose.pelvis);
  const waist = pelvis.clone().add(new Vector3(0, SIZE.waistUp, 0).applyQuaternion(pelvisTurn));
  const inChest = (x: number, y: number, z: number): Vector3 =>
    new Vector3(x, y, z).applyQuaternion(chestTurn).add(waist);

  const frames = {
    pelvis: new Matrix4().compose(pelvis, pelvisTurn, ONE),
    chest: new Matrix4().compose(
      waist,
      chestTurn,
      new Vector3(1 + pose.breath * 0.5, 1 + pose.breath * 0.25, 1 + pose.breath),
    ),
    seat: new Matrix4(),
  } as Frames;
  // The helmet is locked to the collar and can only turn on it. The head nods inside.
  const toChest = chestTurn.clone().invert();
  const look = new Vector3(0, 0, 1).applyQuaternion(turnOf(pose.headTurn)).applyQuaternion(toChest);
  const onCollar = new Quaternion().setFromAxisAngle(UP, Math.atan2(look.x, look.z) * 0.9);
  const helmetTurn = chestTurn.clone().multiply(onCollar);
  const collar = inChest(0, SIZE.neckUp, 0.004);
  frames.head = new Matrix4().compose(collar, helmetTurn, ONE);
  frames.skull = new Matrix4().compose(
    new Vector3(0, SIZE.napeUp, 0).applyQuaternion(helmetTurn).add(collar),
    helmetTurn.clone().slerp(turnOf(pose.headTurn), 0.8),
    ONE,
  );

  for (const side of SIDES) {
    const sign = signOf(side);
    const arm = pose.arms[side];
    const shoulder = inChest(sign * SIZE.shoulderHalf, SIZE.shoulderUp, -0.008);
    const armPole = vector(arm.pole);
    const elbow = bend(shoulder, vector(arm.wrist), SIZE.upperArm, SIZE.foreArm, armPole);
    const wrist = elbow
      .clone()
      .add(vector(arm.wrist).sub(elbow).normalize().multiplyScalar(SIZE.foreArm));
    frames[`arm${side}`] = frameFrom(shoulder, shoulder.clone().sub(elbow), armPole);
    frames[`fore${side}`] = frameFrom(elbow, elbow.clone().sub(wrist), armPole);
    frames[`hand${side}`] = frameFrom(wrist, vector(arm.fingers).negate(), vector(arm.back));

    const leg = pose.legs[side];
    const legPole = vector(leg.pole);
    const ankle = vector(leg.ankle);
    const thigh = thighFrame(pose, side);
    const knee = new Vector3(0, -SIZE.thigh, 0).applyMatrix4(thigh);
    frames[`thigh${side}`] = thigh;
    frames[`shin${side}`] = frameFrom(knee, knee.clone().sub(ankle), legPole);
    frames[`foot${side}`] = new Matrix4().compose(
      ankle,
      new Quaternion().setFromEuler(new Euler(-leg.pitch, leg.yaw, 0, 'YXZ')),
      ONE,
    );
  }
  return frames;
}
