import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { BONE_NUMBERS, type BoneName, BONES, solveBones } from '../../body/bones.ts';
import { type Pose, type Side, SIZE, type Triple } from '../../body/skeleton.ts';
import { GROWN, type Stature } from '../../body/stature.ts';

export { type BoneName, BONES, SIZE };
export type { ArmPose, LegPose, Pose, Side, Triple } from '../../body/skeleton.ts';

export const SIDES: readonly Side[] = ['L', 'R'];
/** The figure looks along +z, so its own left is +x. */
export const signOf = (side: Side): 1 | -1 => (side === 'L' ? 1 : -1);
export const boneIndex = (name: BoneName): number => BONES.indexOf(name);

export type Frames = Record<BoneName, Matrix4>;

const vector = (value: Triple): Vector3 => new Vector3(...value);
const turnOf = ([x, y, z]: Triple): Quaternion =>
  new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
const ONE = new Vector3(1, 1, 1);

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

/** The same frames as `solveBones` writes, as matrices with names. */
export function solvePose(pose: Pose, stature: Stature = GROWN): Frames {
  const numbers = solveBones(pose, new Float64Array(BONE_NUMBERS), 0, stature);
  return Object.fromEntries(
    BONES.map((name, bone) => {
      const matrix = new Matrix4();
      for (let row = 0; row < 3; row += 1)
        for (let column = 0; column < 4; column += 1)
          matrix.elements[column * 4 + row] = numbers[bone * 12 + row * 4 + column]!;
      return [name, matrix];
    }),
  ) as Frames;
}
