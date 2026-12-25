/**
 * The skeleton of somebody at home. The pose that a figure is sculpted in is its rest: bones say how
 * far everything has moved from there, so that at rest the figure is exactly what was sculpted.
 */

import {
  add,
  after,
  back,
  cross,
  dot,
  type Frame,
  length,
  mixTurn,
  motion,
  ORIGIN,
  outOf,
  rotate,
  scale,
  STILL,
  sub,
  type Turn,
  turnFrom,
  turnOf,
  type V3,
  within,
} from './math.ts';

export type Side = 'L' | 'R';
export const SIDES: readonly Side[] = ['L', 'R'];
/** The own left is +x, because figures look along +z. */
export const signOf = (side: Side): 1 | -1 => (side === 'L' ? 1 : -1);

export type Doing = 'watering' | 'working' | 'cup' | 'book' | 'talking' | 'cold';

/** Lengths in meters, as in `buildings/resident/body.ts`. */
export interface Sizes {
  hipHalf: number;
  waistUp: number;
  shoulderUp: number;
  neckUp: number;
  shoulderHalf: number;
  thigh: number;
  shin: number;
  ankle: number;
  upperArm: number;
  foreArm: number;
  head: number;
  hand: number;
  limb: number;
  chestDeep: number;
}

export interface ArmShape {
  wrist: V3;
  pole: V3;
  fingers: V3;
  back: V3;
}
export interface LegShape {
  ankle: V3;
  pole: V3;
  yaw: number;
  pitch: number;
}

/** All that motion has to know about a sculpted figure. Plain data, so it can be stored as JSON. */
export interface LifeFigure {
  /** Place in the list of residents. */
  version: number;
  build: string;
  doing: Doing;
  seated: boolean;
  sizes: Sizes;
  pelvis: V3;
  pelvisTurn: V3;
  chestTurn: V3;
  headTurn: V3;
  shrug: number;
  arms: Readonly<Record<Side, ArmShape>>;
  legs: Readonly<Record<Side, LegShape>>;
  /** Where the eyes look at rest: sideways and up, as a share of the way ahead. */
  gaze: readonly [number, number];
  /** Middle of the left eye and of the mouth, from the place where the skull sits on the neck. */
  eye: V3;
  mouth: V3;
  /** Way of the upper lid from its sculpted place to the lower one, in radians. */
  lid: number;
  things: readonly { name: string; at: V3; turn: Turn; size: number }[];
}

/** Bones in the order of their numbers in `skinIndex`. */
export const BONES = [
  'floor',
  'pelvis',
  'chest',
  'head',
  'jaw',
  'eyeL',
  'eyeR',
  'lids',
  'brows',
  'armL',
  'elbowL',
  'foreL',
  'handL',
  'fingersL',
  'armR',
  'elbowR',
  'foreR',
  'handR',
  'fingersR',
  'thighL',
  'shinL',
  'footL',
  'thighR',
  'shinR',
  'footR',
  'thing',
  'part',
] as const;
export type BoneName = (typeof BONES)[number];
export const BONE_COUNT = BONES.length;
export const boneIndex = (name: BoneName): number => BONES.indexOf(name);

/** Height of the line across the knuckles, in the space of a hand. */
const KNUCKLES: V3 = [0, -0.083, 0];
/** Where the jaw hangs, from the place where the skull sits on the neck. */
const JAW_HINGE: V3 = [0, 0.03, 0.02];

/** What moves a figure. Everything is in its own space: meters, y up, front along +z. */
export interface LifePose {
  pelvis: V3;
  pelvisTurn: V3;
  chestTurn: V3;
  headTurn: V3;
  shrug: number;
  /** Share by which the chest deepens with a breath. */
  breath: number;
  /** Place and turn of each wrist, and where the elbow points. */
  hands: Record<Side, Frame>;
  poles: Record<Side, V3>;
  /** Bend of the fingers beyond the sculpted grip, in radians. */
  fingers: Record<Side, number>;
  ankles: Record<Side, V3>;
  /** Turn and lift of the toes of each foot. */
  feet: Record<Side, readonly [number, number]>;
  /** Turn of each eye in the head, sideways and up, in radians. */
  eyes: Record<Side, readonly [number, number]>;
  /** 0 as sculpted, 1 closed; below 0 wider open. */
  lids: number;
  jaw: number;
  brows: number;
  /** How the thing has moved, or null while it stays in the hand that it lies in. */
  thing: Frame | null;
  /** Size of the thing along its axes, for dough. */
  thingSize: V3;
  /** Hand that carries the thing. */
  carrier: Side | null;
  /** Hand that carries a second thing. */
  partCarrier: Side | null;
  /** Turn and size of a loose part of the thing: a page, leaves, the ears of a rabbit. */
  partTurn: Turn;
  partSize: V3;
}

/** The sculpted pose. */
export function restPose(figure: LifeFigure): LifePose {
  const hand = (side: Side): Frame => {
    const { wrist, fingers, back: behind } = figure.arms[side];
    return { p: wrist, q: turnFrom(scale(fingers, -1), behind) };
  };
  const { arms, legs } = figure;
  return {
    pelvis: figure.pelvis,
    pelvisTurn: figure.pelvisTurn,
    chestTurn: figure.chestTurn,
    headTurn: figure.headTurn,
    shrug: figure.shrug,
    breath: 0,
    hands: { L: hand('L'), R: hand('R') },
    poles: { L: arms.L.pole, R: arms.R.pole },
    fingers: { L: 0, R: 0 },
    ankles: { L: legs.L.ankle, R: legs.R.ankle },
    feet: { L: [legs.L.yaw, legs.L.pitch], R: [legs.R.yaw, legs.R.pitch] },
    eyes: { L: [0, 0], R: [0, 0] },
    lids: 0,
    jaw: 0,
    brows: 0,
    thing: null,
    thingSize: [1, 1, 1],
    carrier: null,
    partCarrier: null,
    partTurn: STILL,
    partSize: [1, 1, 1],
  };
}

export type Skeleton = Record<BoneName, Frame>;

/** The middle joint of a limb of two parts that has to reach `end`. */
function bend(start: V3, end: V3, upper: number, lower: number, pole: V3): V3 {
  const reach = sub(end, start);
  const size = length(reach) || 1e-6;
  const away = Math.min(size, (upper + lower) * 0.9995);
  const along = scale(reach, 1 / size);
  const share = (away * away + upper * upper - lower * lower) / (2 * away);
  const out = sub(pole, scale(along, dot(pole, along)));
  const high = Math.sqrt(Math.max(0, upper * upper - share * share)) / (length(out) || 1);
  return add(start, add(scale(along, share), scale(out, high)));
}

export function trunkOf(
  { sizes }: LifeFigure,
  pose: Pick<LifePose, 'pelvis' | 'pelvisTurn' | 'chestTurn'>,
): { pelvis: Frame; chest: Frame } {
  const pelvis = { p: pose.pelvis, q: turnOf(...pose.pelvisTurn) };
  return {
    pelvis,
    chest: { p: outOf(pelvis, [0, sizes.waistUp, 0]), q: turnOf(...pose.chestTurn) },
  };
}

/** Where the skull sits on the neck. */
export const napeOf = ({ sizes }: LifeFigure, chest: Frame): V3 =>
  outOf(chest, [0, sizes.neckUp + 0.052 * sizes.head, 0.012]);

const shoulderOf = ({ sizes }: LifeFigure, chest: Frame, side: Side, shrug: number): V3 =>
  outOf(chest, [signOf(side) * sizes.shoulderHalf, sizes.shoulderUp + shrug, -0.006]);

/** The axis of the hinge in the middle of a limb. Both of its bones share it, so none can twist. */
const hingeOf = (start: V3, end: V3, pole: V3): V3 => cross(sub(end, start), pole);
/** Which way a bone points: y goes back along it, and x is the axis of the hinge. */
const along = (from: V3, to: V3, hinge: V3): Turn =>
  turnFrom(sub(from, to), cross(hinge, sub(from, to)));

/**
 * A shoulder comes along before an arm is quite straight. An arm that is stretched to its end would
 * also snap, because the elbow then moves far for the smallest way of the hand.
 */
function slipOf({ upperArm, foreArm }: Sizes, reach: number): number {
  const over = reach / (upperArm + foreArm) - 0.93;
  return over <= 0 ? 0 : ((upperArm + foreArm) * over * over) / (over + 0.03);
}

export interface Rig {
  figure: LifeFigure;
  /** Where every bone is in the sculpted pose. */
  rest: Skeleton;
}

function solveLife(figure: LifeFigure, pose: LifePose, rest?: Skeleton): Skeleton {
  const { sizes } = figure;
  const { pelvis, chest } = trunkOf(figure, pose);
  const head: Frame = { p: napeOf(figure, chest), q: turnOf(...pose.headTurn) };
  const inHead = (at: V3, turn: Turn): Frame => ({
    p: outOf(head, scale(at, sizes.head)),
    q: after(head.q, turn),
  });
  const { eye } = figure;
  const eyeOf = (side: Side): Frame => {
    const [yaw, pitch] = pose.eyes[side];
    return inHead([signOf(side) * eye[0], eye[1], eye[2]], turnOf(-pitch, yaw, 0));
  };
  const skeleton = {
    floor: { p: ORIGIN, q: STILL },
    pelvis,
    chest,
    head,
    // An open mouth also draws the jaw back a little.
    jaw: inHead(
      [JAW_HINGE[0], JAW_HINGE[1], JAW_HINGE[2] - 0.02 * pose.jaw],
      turnOf(pose.jaw, 0, 0),
    ),
    eyeL: eyeOf('L'),
    eyeR: eyeOf('R'),
    lids: inHead([0, eye[1], eye[2]], turnOf(pose.lids * figure.lid, 0, 0)),
    brows: inHead([0, eye[1] + pose.brows, eye[2]], STILL),
  } as Skeleton;

  for (const side of SIDES) {
    const { p: wanted, q } = pose.hands[side];
    const socket = shoulderOf(figure, chest, side, pose.shrug);
    const way = sub(wanted, socket);
    // Measured from the sculpted pose, where the shoulders are in their place. Below 0 they settle
    // back; a limit at 0 would be felt as a jolt.
    const slip = rest
      ? Math.min(
          slipOf(sizes, length(way)) -
            slipOf(sizes, length(sub(figure.arms[side].wrist, rest[`arm${side}`].p))),
          0.05,
        )
      : 0;
    const shoulder = add(socket, scale(way, slip / (length(way) || 1)));
    const pole = pose.poles[side];
    const elbow = bend(shoulder, wanted, sizes.upperArm, sizes.foreArm, pole);
    const fore = sub(wanted, elbow);
    const wrist = add(elbow, scale(fore, sizes.foreArm / (length(fore) || 1)));
    const hinge = hingeOf(shoulder, wanted, pole);
    const upper = along(shoulder, elbow, hinge);
    const lower = along(elbow, wrist, hinge);
    skeleton[`arm${side}`] = { p: shoulder, q: upper };
    // Turns half as far as the forearm, or a sleeve that is folded together would collapse.
    skeleton[`elbow${side}`] = { p: elbow, q: mixTurn(upper, lower, 0.5) };
    skeleton[`fore${side}`] = { p: elbow, q: lower };
    const hand = { p: wrist, q };
    skeleton[`hand${side}`] = hand;
    skeleton[`fingers${side}`] = within(hand, {
      p: scale(KNUCKLES, sizes.hand),
      q: turnOf(pose.fingers[side], 0, 0),
    });

    const leg = figure.legs[side];
    const hip = outOf(pelvis, [signOf(side) * sizes.hipHalf, 0, 0]);
    const ankle = pose.ankles[side];
    const knee = bend(hip, ankle, sizes.thigh, sizes.shin, leg.pole);
    const axis = hingeOf(hip, ankle, leg.pole);
    skeleton[`thigh${side}`] = { p: hip, q: along(hip, knee, axis) };
    skeleton[`shin${side}`] = { p: knee, q: along(knee, ankle, axis) };
    const [yaw, pitch] = pose.feet[side];
    // The foot ends the leg, also when the leg is too short for its place.
    const calf = sub(ankle, knee);
    const foot = add(knee, scale(calf, sizes.shin / (length(calf) || 1)));
    skeleton[`foot${side}`] = { p: foot, q: turnOf(-pitch, yaw, 0) };
  }

  const [first, second] = figure.things;
  const home = first ? { p: first.at, q: first.turn } : skeleton.floor;
  // Whatever is in a hand goes where the hand really is, not where it was meant to be.
  const carried = (carrier: Side | null, thing: Frame): Frame =>
    carrier && rest
      ? within(motion(rest[`hand${carrier}`], skeleton[`hand${carrier}`]), thing)
      : thing;
  skeleton.thing = pose.thing ? within(pose.thing, home) : carried(pose.carrier, home);
  if (second) skeleton.part = carried(pose.partCarrier, { p: second.at, q: second.turn });
  else {
    const { at, turn } = PARTS[first?.name ?? ''] ?? { at: ORIGIN, turn: STILL };
    const joint = within(skeleton.thing, { p: scale(at, first?.size ?? 1), q: turn });
    skeleton.part = { p: joint.p, q: after(joint.q, pose.partTurn) };
  }
  return skeleton;
}

/** How far the two sides of an open book rise, in radians. */
export const PAGE_LEAN = 0.3;
/** Joints of the loose parts, in the space of their thing. */
const PARTS: Partial<Record<string, { at: V3; turn: Turn }>> = {
  seedling: { at: [0, 0.035, 0], turn: STILL },
  rabbit: { at: [0, 0.088, 0], turn: STILL },
  // The page on the right of the reader, which turns around the spine.
  book: { at: ORIGIN, turn: turnOf(0, 0, -PAGE_LEAN) },
};

export function rigOf(figure: LifeFigure): Rig {
  return { figure, rest: solveLife(figure, restPose(figure)) };
}

/** Numbers of one bone: three rows of four, as a matrix without its last row. */
export const BONE_NUMBERS = 12;

/** Writes how far a bone has moved from its rest. With `size`, it stretches along its own axes. */
function write(out: Float32Array, at: number, rest: Frame, now: Frame, size?: V3): void {
  if (!size) {
    const [x, y, z, w] = after(now.q, back(rest.q));
    const m00 = 1 - 2 * (y * y + z * z);
    const m01 = 2 * (x * y - z * w);
    const m02 = 2 * (x * z + y * w);
    const m10 = 2 * (x * y + z * w);
    const m11 = 1 - 2 * (x * x + z * z);
    const m12 = 2 * (y * z - x * w);
    const m20 = 2 * (x * z - y * w);
    const m21 = 2 * (y * z + x * w);
    const m22 = 1 - 2 * (x * x + y * y);
    const [px, py, pz] = rest.p;
    out[at] = m00;
    out[at + 1] = m01;
    out[at + 2] = m02;
    out[at + 3] = now.p[0] - (m00 * px + m01 * py + m02 * pz);
    out[at + 4] = m10;
    out[at + 5] = m11;
    out[at + 6] = m12;
    out[at + 7] = now.p[1] - (m10 * px + m11 * py + m12 * pz);
    out[at + 8] = m20;
    out[at + 9] = m21;
    out[at + 10] = m22;
    out[at + 11] = now.p[2] - (m20 * px + m21 * py + m22 * pz);
    return;
  }
  const undo = back(rest.q);
  const columns = (
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ] as const
  ).map((axis) => {
    const [x, y, z] = rotate(undo, axis);
    return rotate(now.q, [x * size[0], y * size[1], z * size[2]]);
  });
  for (let row = 0; row < 3; row += 1) {
    let shift = now.p[row]!;
    for (let column = 0; column < 3; column += 1) {
      const value = columns[column]![row]!;
      out[at + row * 4 + column] = value;
      shift -= value * rest.p[column]!;
    }
    out[at + row * 4 + 3] = shift;
  }
}

/**
 * Writes the motion of all bones since the rest: `BONE_COUNT` times three rows of four numbers. A
 * corner of the mesh lands at the sum of its four bones, each times its share.
 */
export function writeBones(rig: Rig, pose: LifePose, out: Float32Array, offset = 0): Skeleton {
  const now = solveLife(rig.figure, pose, rig.rest);
  const { breath, lids } = pose;
  const sizes: Partial<Record<BoneName, V3>> = {
    chest: [1 + breath * 0.4, 1 + breath * 0.12, 1 + breath],
    // A closed lid is stretched over the ball of the eye.
    lids: [1, 1 + 0.07 * Math.max(0, lids), 1 + 0.07 * Math.max(0, lids)],
    thing: pose.thingSize,
    part: pose.partSize,
  };
  BONES.forEach((name, i) =>
    write(out, offset + i * BONE_NUMBERS, rig.rest[name], now[name], sizes[name]),
  );
  return now;
}

/** Where a place of the sculpted figure is now, if one bone carries it. */
export const follow = (rest: Frame, now: Frame, at: V3): V3 =>
  add(rotate(after(now.q, back(rest.q)), sub(at, rest.p)), now.p);
