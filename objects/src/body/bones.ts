/**
 * From a pose to bones. The skeleton is a flat list of rigid frames, solved from where the hands and
 * feet should be, which keeps feet planted while the body breathes and sways above them.
 *
 * A frame is twelve numbers, the three rows of a matrix: x axis, y axis, z axis, and place read down
 * the columns. That is what a shader wants for each bone, so a page can play living people without a
 * scene graph.
 */
import { RIBBON_AT, RIBBON_PIECE, RIBBON_PIECES } from './ribbon.ts';
import { GROWN, type Stature } from './stature.ts';
import {
  kneeOf,
  type Matrix,
  moved,
  type Pose,
  type Side,
  SIZE,
  type Triple,
  turnMatrix,
} from './skeleton.ts';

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
  /** The front of the boot, which stays on the ground while the heel rises. */
  'toeL',
  'toeR',
  /** The loose end of a strap on the pack, from the pack outward. */
  'ribbon1',
  'ribbon2',
  'ribbon3',
  'ribbon4',
  /** The crate on the back. It sinks in its straps after a landing. */
  'pack',
  /** The four fingers of each glove as one: from the knuckles, and from the joint after them. */
  'palmL',
  'fingersL',
  'palmR',
  'fingersR',
] as const;
export type BoneName = (typeof BONES)[number];
/** Numbers that all bones of one person take. */
export const BONE_NUMBERS = BONES.length * 12;

const PLACE = Object.fromEntries(BONES.map((name, i) => [name, i * 12])) as Record<
  BoneName,
  number
>;
const HANGING: Triple = [0, -1, 0];
/** The pack tips away from the back around its lower edge, in the space of the chest. */
const PACK_EDGE: Triple = [0, 0.02, -0.17];
/** Radians that it tips for each meter that it sinks. */
const PACK_TIPS = 2.6;
/** Joints of the fingers in the space of the hand, which hangs down along -y with the palm at -z. */
export const KNUCKLES: Triple = [0, -0.084, -0.002];
export const MIDDLE_JOINTS: Triple = [0, -0.041, -0.012];
/** Radians that both joints bend for a fist, and that they stretch for an open hand. */
const FIST = [1.05, 1.2] as const;
const OPEN = [0.22, 0.42] as const;

type Numbers = Float32Array | Float64Array;

/** Writes a turn, given by its rows, and a place. */
function put(out: Numbers, at: number, turn: Matrix, [x, y, z]: Triple): void {
  for (let row = 0; row < 3; row += 1)
    for (let i = 0; i < 3; i += 1) out[at + row * 4 + i] = turn[row * 3 + i]!;
  out[at + 3] = x;
  out[at + 7] = y;
  out[at + 11] = z;
}

const minus = (a: Triple, b: Triple): Triple => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** The turn whose y axis is `up` and whose z axis leans toward `front`. */
function facing(up: Triple, front: Triple): Matrix {
  const size = 1 / Math.hypot(up[0], up[1], up[2]);
  const [a, b, c] = [up[0] * size, up[1] * size, up[2] * size];
  const along = front[0] * a + front[1] * b + front[2] * c;
  let [x, y, z] = [front[0] - along * a, front[1] - along * b, front[2] - along * c];
  const wide = 1 / Math.hypot(x, y, z);
  [x, y, z] = [x * wide, y * wide, z * wide];
  return [b * z - c * y, a, x, c * x - a * z, b, y, a * y - b * x, c, z];
}

/** The elbow of an arm that reaches from a shoulder toward a wrist. */
function elbowOf(shoulder: Triple, wrist: Triple, pole: Triple): Triple {
  const { upperArm, foreArm } = SIZE;
  const [x, y, z] = minus(wrist, shoulder);
  const size = Math.hypot(x, y, z);
  const [a, b, c] = [x / size, y / size, z / size];
  const far = Math.min(size, (upperArm + foreArm) * 0.9995);
  const share = (far * far + upperArm * upperArm - foreArm * foreArm) / (2 * far);
  const along = pole[0] * a + pole[1] * b + pole[2] * c;
  const [px, py, pz] = [pole[0] - along * a, pole[1] - along * b, pole[2] - along * c];
  const out = Math.sqrt(Math.max(0, upperArm * upperArm - share * share)) / Math.hypot(px, py, pz);
  return [
    shoulder[0] + a * share + px * out,
    shoulder[1] + b * share + py * out,
    shoulder[2] + c * share + pz * out,
  ];
}

const times = (a: Matrix, b: Matrix): Matrix => {
  const cell = (row: number, column: number): number =>
    a[row * 3]! * b[column]! + a[row * 3 + 1]! * b[column + 3]! + a[row * 3 + 2]! * b[column + 6]!;
  return [
    cell(0, 0),
    cell(0, 1),
    cell(0, 2),
    cell(1, 0),
    cell(1, 1),
    cell(1, 2),
    cell(2, 0),
    cell(2, 1),
    cell(2, 2),
  ];
};

/** The turn around an axis whose length is the angle. */
function turnBy([x, y, z]: Triple): Matrix {
  const angle = Math.hypot(x, y, z);
  if (angle < 1e-9) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const [a, b, c] = [x / angle, y / angle, z / angle];
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const rest = 1 - cos;
  return [
    cos + a * a * rest,
    a * b * rest - c * sin,
    a * c * rest + b * sin,
    a * b * rest + c * sin,
    cos + b * b * rest,
    b * c * rest - a * sin,
    a * c * rest - b * sin,
    b * c * rest + a * sin,
    cos + c * c * rest,
  ];
}

/** A share of the way from one turn to another, the short way round. */
function turnBetween(from: Matrix, to: Matrix, share: number): Matrix {
  const back: Matrix = [
    from[0]!,
    from[3]!,
    from[6]!,
    from[1]!,
    from[4]!,
    from[7]!,
    from[2]!,
    from[5]!,
    from[8]!,
  ];
  const m = times(back, to);
  const axis: Triple = [m[7]! - m[5]!, m[2]! - m[6]!, m[3]! - m[1]!];
  const sin = Math.hypot(axis[0], axis[1], axis[2]) / 2;
  if (sin < 1e-9) return from;
  const angle = Math.atan2(sin, (m[0]! + m[4]! + m[8]! - 1) / 2);
  const scale = (share * angle) / (2 * sin);
  return times(from, turnBy([axis[0] * scale, axis[1] * scale, axis[2] * scale]));
}

/** The joint of an arm. Shoulders come up with a breath or in the cold, and sink when somebody tires. */
export const shoulderOf = (
  { shrug = 0 }: Pick<Pose, 'shrug'>,
  waist: Triple,
  chest: Matrix,
  sign: 1 | -1,
): Triple => moved(waist, chest, sign * SIZE.shoulderHalf, SIZE.shoulderUp + shrug, -0.008);

/** A place in a part that is larger or smaller than the bones around it, such as the glove of a child. */
const sized = ([x, y, z]: Triple, size: number): Triple => [x * size, y * size, z * size];

/**
 * Writes the frame of each bone in the space of a figure, in the order of `BONES`, twelve numbers
 * each. The same pose fits every figure of `STATURES`: bones keep their proportions, and helmet,
 * gloves, and pack turn around the joints that they have in that figure.
 */
export function solveBones<T extends Numbers>(
  pose: Pose,
  out: T,
  at = 0,
  stature: Stature = GROWN,
): T {
  const { joints } = stature;
  const [helmetSize, handSize] = [stature.helmet / joints, stature.hands / joints];
  const hips = turnMatrix(pose.pelvisTurn);
  const chest = turnMatrix(pose.chestTurn);
  const waist = moved(pose.pelvis, hips, 0, SIZE.waistUp - (pose.sag ?? 0), 0);
  put(out, at + PLACE.pelvis, hips, pose.pelvis);
  const { breath } = pose;
  const [wide, tall, deep] = [1 + breath * 0.5, 1 + breath * 0.25, 1 + breath];
  put(
    out,
    at + PLACE.chest,
    chest.map((value, i) => value * (i % 3 === 0 ? wide : i % 3 === 1 ? tall : deep)),
    waist,
  );
  const sunk = pose.packSag ?? 0;
  const pack = times(chest, turnMatrix([-PACK_TIPS * sunk, 0, 0]));
  const edge = moved(waist, chest, PACK_EDGE[0], PACK_EDGE[1] - sunk, PACK_EDGE[2]);
  const packAt = moved(edge, pack, -PACK_EDGE[0], -PACK_EDGE[1], -PACK_EDGE[2]);
  put(out, at + PLACE.pack, pack, packAt);
  put(out, at + PLACE.seat, [1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0]);

  // The helmet is locked to the collar and can only turn on it. The head nods inside.
  const look = turnMatrix(pose.headTurn);
  const ahead = chest[2]! * look[2]! + chest[5]! * look[5]! + chest[8]! * look[8]!;
  const aside = chest[0]! * look[2]! + chest[3]! * look[5]! + chest[6]! * look[8]!;
  const helmet = times(chest, turnMatrix([0, Math.atan2(aside, ahead) * 0.9, 0]));
  const collar = moved(waist, chest, 0, SIZE.neckUp, 0.004);
  put(out, at + PLACE.head, helmet, collar);
  put(
    out,
    at + PLACE.skull,
    turnBetween(helmet, look, 0.8),
    moved(collar, helmet, 0, SIZE.napeUp * helmetSize, 0),
  );

  for (const side of ['L', 'R'] as const satisfies readonly Side[]) {
    const sign = side === 'L' ? 1 : -1;
    const arm = pose.arms[side];
    const shoulder = shoulderOf(pose, waist, chest, sign);
    const elbow = elbowOf(shoulder, arm.wrist, arm.pole);
    const fore = facing(minus(elbow, arm.wrist), arm.pole);
    put(out, at + PLACE[`arm${side}`], facing(minus(shoulder, elbow), arm.pole), shoulder);
    put(out, at + PLACE[`fore${side}`], fore, elbow);
    const { fingers } = arm;
    const hand = facing([-fingers[0], -fingers[1], -fingers[2]], arm.back);
    const wrist = moved(elbow, fore, 0, -SIZE.foreArm, 0);
    put(out, at + PLACE[`hand${side}`], hand, wrist);
    const curl = pose.curl?.[side] ?? 0;
    const bends = curl > 0 ? FIST : OPEN;
    const palm = times(hand, turnMatrix([curl * bends[0], 0, 0]));
    const knuckles = moved(wrist, hand, ...sized(KNUCKLES, handSize));
    put(out, at + PLACE[`palm${side}`], palm, knuckles);
    put(
      out,
      at + PLACE[`fingers${side}`],
      times(palm, turnMatrix([curl * bends[1], 0, 0])),
      moved(knuckles, palm, ...sized(MIDDLE_JOINTS, handSize)),
    );

    const leg = pose.legs[side];
    const hip = moved(pose.pelvis, hips, sign * SIZE.hipHalf, 0, 0);
    const knee = kneeOf(hip, leg.ankle, leg.pole);
    put(out, at + PLACE[`thigh${side}`], facing(minus(hip, knee), leg.pole), hip);
    put(out, at + PLACE[`shin${side}`], facing(minus(knee, leg.ankle), leg.pole), knee);
    const foot = turnMatrix([-leg.pitch, leg.yaw, 0]);
    put(out, at + PLACE[`foot${side}`], foot, leg.ankle);
    put(
      out,
      at + PLACE[`toe${side}`],
      times(foot, turnMatrix([-(leg.toe ?? 0), 0, 0])),
      moved(leg.ankle, foot, 0, -SIZE.ankle, SIZE.ball),
    );
  }

  const level = turnMatrix([0, pose.chestTurn[1], 0]);
  const [packWide, packTall, packDeep] = stature.pack;
  let joint = moved(
    packAt,
    pack,
    (RIBBON_AT[0] * packWide) / joints,
    (RIBBON_AT[1] * packTall) / joints,
    (RIBBON_AT[2] * packDeep) / joints,
  );
  for (let i = 0; i < RIBBON_PIECES; i += 1) {
    const [x, y, z] = pose.ribbon?.[i] ?? HANGING;
    // The shortest turn from hanging straight down, so the band never spins around itself.
    const sin = Math.hypot(x, z);
    const angle = Math.atan2(sin, -y);
    const share = sin > 1e-9 ? angle / sin : 1;
    const turn = times(turnBy([-z * share, 0, x * share]), level);
    put(out, at + PLACE.ribbon1 + i * 12, turn, joint);
    joint = [joint[0] + x * RIBBON_PIECE, joint[1] + y * RIBBON_PIECE, joint[2] + z * RIBBON_PIECE];
  }
  if (joints !== 1)
    for (let bone = 0; bone < BONE_NUMBERS; bone += 12)
      for (let row = 3; row < 12; row += 4) out[at + bone + row]! *= joints;
  return out;
}

export type BoneWriter = (
  pose: Pose,
  out: Float32Array,
  at?: number,
  scale?: number,
  girth?: number,
) => void;

/** Bones around which somebody can be thin, by their places in `BONES`. A helmet, a glove, or a boot has one width for all. */
export const FLESH: ReadonlySet<number> = new Set(
  (
    [
      ...(['pelvis', 'chest', 'armL', 'foreL', 'armR', 'foreR'] as const),
      ...(['thighL', 'shinL', 'thighR', 'shinR'] as const),
    ] as const
  ).map((name) => BONES.indexOf(name)),
);

/**
 * Makes the function that a page calls for each living person and picture. It writes, for each bone
 * in the order of `BONES`, three rows of four numbers: the bone's frame times the inverse of its
 * frame in the pose that the figure was sculpted in, which is what skinning multiplies a corner by.
 * `scale` is the size of the copy and `girth` how stout it is, both as in `outlineOf`. For the grown
 * figure, `scale` is also `Journey.scale`.
 */
export function bonesFrom(sculptedIn: Pose, stature: Stature = GROWN): BoneWriter {
  const rest = new Float64Array(BONE_NUMBERS);
  // Each frame is rigid while the breath is 0, so its inverse is its transpose.
  solveBones({ ...sculptedIn, breath: 0 }, rest, 0, stature);
  const now = new Float64Array(BONE_NUMBERS);
  return (pose, out, at = 0, scale = 1, girth = 1) => {
    solveBones(pose, now, 0, stature);
    for (let bone = 0; bone < BONE_NUMBERS; bone += 12) {
      // Bones run along their own y.
      if (girth !== 1 && FLESH.has(bone / 12))
        for (let row = 0; row < 12; row += 4) {
          now[bone + row]! *= girth;
          now[bone + row + 2]! *= girth;
        }
      const [x, y, z] = [rest[bone + 3]!, rest[bone + 7]!, rest[bone + 11]!];
      for (let row = 0; row < 12; row += 4) {
        const from = bone + row;
        const [a, b, c] = [now[from]!, now[from + 1]!, now[from + 2]!];
        const p = a * rest[bone]! + b * rest[bone + 1]! + c * rest[bone + 2]!;
        const q = a * rest[bone + 4]! + b * rest[bone + 5]! + c * rest[bone + 6]!;
        const r = a * rest[bone + 8]! + b * rest[bone + 9]! + c * rest[bone + 10]!;
        out[at + from] = p * scale;
        out[at + from + 1] = q * scale;
        out[at + from + 2] = r * scale;
        out[at + from + 3] = (now[from + 3]! - p * x - q * y - r * z) * scale;
      }
    }
  };
}
