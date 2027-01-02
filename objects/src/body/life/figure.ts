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
  unit,
  unitTurn,
  type V3,
  within,
} from './math.ts';

export type Side = 'L' | 'R';
export const SIDES: readonly Side[] = ['L', 'R'];
/** The own left is +x, because figures look along +z. */
export const signOf = (side: Side): 1 | -1 => (side === 'L' ? 1 : -1);

export type Doing = 'watering' | 'working' | 'cup' | 'book' | 'talking' | 'cold';

/** Lengths in meters, as in `src/objects/resident/body.ts`. */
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
  'upper',
  'head',
  'jaw',
  'eyeL',
  'eyeR',
  'lidL',
  'lidR',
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
  'toesL',
  'thighR',
  'shinR',
  'footR',
  'toesR',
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
  /** Bend of the upper back beyond the sculpted one, in radians. Forward is above 0. */
  spine: number;
  headTurn: V3;
  shrug: number;
  /** How far the shoulders come forward, in meters. */
  round: number;
  /** Share by which the chest deepens with a breath. */
  breath: number;
  /** Place and turn of each wrist, and where the elbow points. */
  hands: Record<Side, Frame>;
  poles: Record<Side, V3>;
  /** Bend of the fingers beyond the sculpted grip, in radians. */
  fingers: Record<Side, number>;
  ankles: Record<Side, V3>;
  /** Turn of each foot, lift of its toes, and bend of the toes against the foot. */
  feet: Record<Side, readonly [yaw: number, pitch: number, bend: number]>;
  /** Turn of each eye in the head, sideways and up, in radians. */
  eyes: Record<Side, readonly [number, number]>;
  /** 0 as sculpted, 1 closed; below 0 wider open. */
  lids: number;
  jaw: number;
  brows: number;
  /** How the thing has moved, or null while it stays in the hand that it lies in. */
  thing: Frame | null;
  thingSize: number;
  /** Hand that carries the thing. */
  carrier: Side | null;
  /** Hand that carries a second thing. */
  partCarrier: Side | null;
  /** Turn and size of a loose part of the thing: a page, leaves, the ears of a rabbit. */
  partTurn: Turn;
  partSize: number;
  /** Set for whoever neither stands nor sits on a seat. */
  free?: FreePose;
}

/** What a pose needs besides once no floor and no seat holds the body the usual way up. */
export interface FreePose {
  /** Where the space of the pose lies in the space of the figure. */
  root: Frame;
  /** Which way each knee points, and the turn of each foot, in the space of the pose. */
  knees: Record<Side, V3>;
  soles: Record<Side, Turn>;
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
    spine: 0,
    headTurn: figure.headTurn,
    shrug: figure.shrug,
    round: 0,
    breath: 0,
    hands: { L: hand('L'), R: hand('R') },
    poles: { L: arms.L.pole, R: arms.R.pole },
    fingers: { L: 0, R: 0 },
    ankles: { L: legs.L.ankle, R: legs.R.ankle },
    feet: { L: [legs.L.yaw, legs.L.pitch, 0], R: [legs.R.yaw, legs.R.pitch, 0] },
    eyes: { L: [0, 0], R: [0, 0] },
    lids: 0,
    jaw: 0,
    brows: 0,
    thing: null,
    thingSize: 1,
    carrier: null,
    partCarrier: null,
    partTurn: STILL,
    partSize: 1,
  };
}

/** Turn that opens the fingers of a sculpted grip, so that a hand lies flat. */
export const openHand = ({ doing }: LifeFigure): number =>
  doing === 'cup' ? -0.55 : doing === 'book' ? -0.45 : 0;

export type Skeleton = Record<BoneName, Frame>;

/** The middle joint of a limb of two parts that has to reach `end`. */
function bend(start: V3, end: V3, upper: number, lower: number, pole: V3, limit = 0.9995): V3 {
  const reach = sub(end, start);
  const size = length(reach) || 1e-6;
  // Close to its end a limb gives way softly, for a joint that is flung straight would snap.
  const [near, last] = [(upper + lower) * limit, (upper + lower) * (0.9995 - limit)];
  const away = size > near ? near + last * Math.tanh((size - near) / (last || 1)) : size;
  const along = scale(reach, 1 / size);
  const share = (away * away + upper * upper - lower * lower) / (2 * away);
  const out = sub(pole, scale(along, dot(pole, along)));
  const high = Math.sqrt(Math.max(0, upper * upper - share * share)) / (length(out) || 1);
  return add(start, add(scale(along, share), scale(out, high)));
}

/** Where a hand is most at ease: ahead and low. The elbow is then below it, and a little behind. */
const EASY: V3 = unit([0.1, -0.5, 0.86]);
const EASY_ELBOW: V3 = unit([0.3, -0.85, -0.53]);
/** Angle between where an elbow goes by itself and where it is asked to go, up to which it obeys. */
const WILLING = 1.7;

/**
 * Which way an elbow goes. By itself it is carried along on the shortest way from the hand at ease, so
 * the only place where it would have to flip over lies behind the shoulder and above it, where no hand
 * gets. A wish turns it away from there, and says less the closer it is to the line of the arm.
 */
function elbowWay(chest: Turn, way: V3, wish: V3, side: Side): V3 {
  const s = signOf(side);
  const along = unit(way);
  const own = rotate(back(chest), along);
  const [from, elbow]: [V3, V3] = [
    [EASY[0] * s, EASY[1], EASY[2]],
    [EASY_ELBOW[0] * s, EASY_ELBOW[1], EASY_ELBOW[2]],
  ];
  const axis = cross(from, own);
  const arc = unitTurn([axis[0], axis[1], axis[2], 1.0001 + dot(from, own)]);
  const loose = rotate(chest, rotate(arc, elbow));
  const free = unit(sub(loose, scale(along, dot(loose, along))));
  const across = cross(along, free);
  const strength = 1 / Math.max(0.8, length(wish));
  const [x, y] = [dot(wish, free) * strength, dot(wish, across) * strength];
  const sure = Math.min(1, Math.hypot(x, y) / 0.5);
  const angle = Math.atan2(y, x);
  // A wish longer than 2 insists: a table top leaves no other way.
  const willing = WILLING + Math.min(1, Math.max(0, length(wish) - 2));
  const over = Math.min(1, Math.max(0, (Math.abs(angle) - willing) / (Math.PI - willing)));
  const obeys = sure * sure * (3 - 2 * sure) * (1 - over * over * (3 - 2 * over));
  const turned = angle * obeys;
  return add(scale(free, Math.cos(turned)), scale(across, Math.sin(turned)));
}

/** A wrist gives this far, in radians, and a softer way up to the end. The forearm does the rest. */
const WRIST_GIVES = 1.1;
const WRIST_ENDS = 1.38;

/** Angle between two bones that both point down along their own y. */
const angleOf = (a: Turn, b: Turn): number =>
  Math.acos(Math.min(1, Math.max(-1, dot(rotate(a, [0, -1, 0]), rotate(b, [0, -1, 0])))));

/** Turns a hand back toward its forearm as far as no wrist could bend. */
function wristOf(fore: Turn, hand: Turn, sculpted: number): Turn {
  const angle = angleOf(fore, hand);
  const free = Math.max(WRIST_GIVES, sculpted);
  if (angle <= free) return hand;
  const rest = Math.max(0.12, WRIST_ENDS - free);
  const bent = free + rest * Math.tanh((angle - free) / rest);
  const axis = unit(cross(rotate(hand, [0, -1, 0]), rotate(fore, [0, -1, 0])));
  const half = (angle - bent) / 2;
  const [x, y, z] = scale(axis, Math.sin(half));
  return after([x, y, z, Math.cos(half)], hand);
}

/** Height of the joint in the back, as a share of the way from the waist to the shoulders. */
export const SPINE_SHARE = 0.4;

export function trunkOf(
  { sizes }: LifeFigure,
  pose: Pick<LifePose, 'pelvis' | 'pelvisTurn' | 'chestTurn'> & { spine?: number },
): { pelvis: Frame; chest: Frame; upper: Frame } {
  const pelvis = { p: pose.pelvis, q: turnOf(...pose.pelvisTurn) };
  const chest = { p: outOf(pelvis, [0, sizes.waistUp, 0]), q: turnOf(...pose.chestTurn) };
  // The upper chest keeps the space of the chest, turned around a joint between the shoulder blades
  // and the waist, so that shoulders and neck are found in the same place in both.
  const joint: V3 = [0, sizes.shoulderUp * SPINE_SHARE, -0.02];
  const q = after(chest.q, turnOf(pose.spine ?? 0, 0, 0));
  return { pelvis, chest, upper: { p: sub(outOf(chest, joint), rotate(q, joint)), q } };
}

/** Where the skull sits on the neck. */
export const napeOf = ({ sizes }: LifeFigure, chest: Frame): V3 =>
  outOf(chest, [0, sizes.neckUp + 0.052 * sizes.head, 0.012]);

export const shoulderOf = (
  { sizes }: LifeFigure,
  chest: Frame,
  side: Side,
  { shrug, round }: Pick<LifePose, 'shrug' | 'round'>,
): V3 =>
  outOf(chest, [
    signOf(side) * (sizes.shoulderHalf - 0.35 * round),
    sizes.shoulderUp + shrug,
    -0.006 + round,
  ]);

const kneeWay = ({ legs }: LifeFigure, { free }: LifePose, side: Side): V3 =>
  free?.knees[side] ?? legs[side].pole;

/** Hip and knee of a leg whose foot is where the pose says. */
export function legOf(figure: LifeFigure, pose: LifePose, side: Side): { hip: V3; knee: V3 } {
  const { sizes } = figure;
  const pelvis = { p: pose.pelvis, q: turnOf(...pose.pelvisTurn) };
  const hip = outOf(pelvis, [signOf(side) * sizes.hipHalf, 0, 0]);
  const pole = kneeWay(figure, pose, side);
  return { hip, knee: bend(hip, pose.ankles[side], sizes.thigh, sizes.shin, pole) };
}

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

/** The ball of the foot, over which it rolls, and the back of the heel, from the ankle. */
export const ballOf = ({ ankle, hand }: Sizes): V3 => [0, 0.012 - ankle, 0.085 * hand];
export const heelOf = ({ ankle, hand }: Sizes): V3 => [0, -ankle, -0.07 * hand];

/** Turn around the ball of the foot that raises the ankle by some height, in radians. */
export function heelTurn(sizes: Sizes, meters: number): number {
  const [, y, z] = ballOf(sizes);
  const radius = Math.hypot(y, z);
  return Math.asin(Math.min(0.99, (meters - y) / radius)) - Math.asin(-y / radius);
}

export interface Rig {
  figure: LifeFigure;
  /** Where every bone is in the sculpted pose. */
  rest: Skeleton;
  /** Where every bone is in the pose that the mesh is made in: see `bindPose`. */
  bind: Skeleton;
}

/**
 * A shoulder goes a little way along with a hand that reaches far. It is measured from the sculpted
 * pose, where the shoulders are in their place. Below 0 they settle back; a limit at 0 would be felt
 * as a jolt.
 */
export function pulledShoulder(
  figure: LifeFigure,
  rest: Skeleton,
  upper: Frame,
  side: Side,
  pose: LifePose,
): V3 {
  const { sizes, arms } = figure;
  const socket = shoulderOf(figure, upper, side, pose);
  const way = sub(pose.hands[side].p, socket);
  const usual = slipOf(sizes, length(sub(arms[side].wrist, rest[`arm${side}`].p)));
  const slip = Math.min(slipOf(sizes, length(way)) - usual, 0.05);
  return add(socket, scale(way, slip / (length(way) || 1)));
}

function solveLife(figure: LifeFigure, pose: LifePose, rest?: Skeleton): Skeleton {
  const { sizes } = figure;
  const { pelvis, chest, upper } = trunkOf(figure, pose);
  const head: Frame = { p: napeOf(figure, upper), q: turnOf(...pose.headTurn) };
  const inHead = (at: V3, turn: Turn): Frame => ({
    p: outOf(head, scale(at, sizes.head)),
    q: after(head.q, turn),
  });
  const { eye } = figure;
  const eyeOf = (side: Side): Frame => {
    const [yaw, pitch] = pose.eyes[side];
    return inHead([signOf(side) * eye[0], eye[1], eye[2]], turnOf(-pitch, yaw, 0));
  };
  const lidOf = (side: Side): Frame =>
    inHead([signOf(side) * eye[0], eye[1], eye[2]], turnOf(pose.lids * figure.lid, 0, 0));
  const skeleton = {
    floor: { p: ORIGIN, q: STILL },
    pelvis,
    chest,
    upper,
    head,
    // An open mouth also draws the jaw back a little.
    jaw: inHead(
      [JAW_HINGE[0], JAW_HINGE[1], JAW_HINGE[2] - 0.02 * pose.jaw],
      turnOf(pose.jaw, 0, 0),
    ),
    eyeL: eyeOf('L'),
    eyeR: eyeOf('R'),
    lidL: lidOf('L'),
    lidR: lidOf('R'),
    brows: inHead([0, eye[1] + pose.brows, eye[2]], STILL),
  } as Skeleton;

  for (const side of SIDES) {
    const { p: wanted, q } = pose.hands[side];
    const shoulder = rest
      ? pulledShoulder(figure, rest, upper, side, pose)
      : shoulderOf(figure, upper, side, pose);
    const way = sub(wanted, shoulder);
    const pole = rest ? elbowWay(upper.q, way, pose.poles[side], side) : pose.poles[side];
    const elbow = bend(shoulder, wanted, sizes.upperArm, sizes.foreArm, pole, rest && 0.985);
    const fore = sub(wanted, elbow);
    const wrist = add(elbow, scale(fore, sizes.foreArm / (length(fore) || 1)));
    const hinge = hingeOf(shoulder, wanted, pole);
    const higher = along(shoulder, elbow, hinge);
    const lower = along(elbow, wrist, hinge);
    skeleton[`arm${side}`] = { p: shoulder, q: higher };
    // Turns half as far as the forearm, or a sleeve that is folded together would collapse.
    skeleton[`elbow${side}`] = { p: elbow, q: mixTurn(higher, lower, 0.5) };
    skeleton[`fore${side}`] = { p: elbow, q: lower };
    const hand = {
      p: wrist,
      q: rest ? wristOf(lower, q, 0.05 + angleOf(rest[`fore${side}`].q, rest[`hand${side}`].q)) : q,
    };
    skeleton[`hand${side}`] = hand;
    skeleton[`fingers${side}`] = within(hand, {
      p: scale(KNUCKLES, sizes.hand),
      q: turnOf(pose.fingers[side], 0, 0),
    });

    const ankle = pose.ankles[side];
    const { hip, knee } = legOf(figure, pose, side);
    const axis = hingeOf(hip, ankle, kneeWay(figure, pose, side));
    skeleton[`thigh${side}`] = { p: hip, q: along(hip, knee, axis) };
    skeleton[`shin${side}`] = { p: knee, q: along(knee, ankle, axis) };
    const [yaw, pitch, bent] = pose.feet[side];
    // The foot ends the leg, also when the leg is too short for its place.
    const calf = sub(ankle, knee);
    const foot = add(knee, scale(calf, sizes.shin / (length(calf) || 1)));
    const frame = { p: foot, q: pose.free?.soles[side] ?? turnOf(-pitch, yaw, 0) };
    skeleton[`foot${side}`] = frame;
    skeleton[`toes${side}`] = within(frame, { p: ballOf(sizes), q: turnOf(-bent, 0, 0) });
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
  if (pose.free)
    for (const name of BONES)
      if (name !== 'floor') skeleton[name] = within(pose.free.root, skeleton[name]);
  return skeleton;
}

/** How far the two sides of an open book rise, in radians. */
export const PAGE_LEAN = 0.3;
/** Joints of the loose parts, in the space of their thing. */
const PARTS: Partial<Record<string, { at: V3; turn: Turn }>> = {
  /** The water, which leaves the rose. */
  can: { at: [0, -0.045, 0.27], turn: STILL },
  seedling: { at: [0, 0.035, 0], turn: STILL },
  rabbit: { at: [0, 0.088, 0], turn: STILL },
  /** The tea. */
  mug: { at: [0, 0.031, 0], turn: STILL },
  // The page on the right of the reader, which turns around the spine.
  book: { at: ORIGIN, turn: turnOf(0, 0, -PAGE_LEAN) },
};

/** Fall of a thigh that is halfway between sitting and standing, as a share of its length. */
const HALF_UP = 0.57;
/** Upper arm of a mesh: away from the ribs, and a little ahead. */
const FREE_ARM: V3 = [0.84, -0.56, 0.3];
/** Least and greatest cosine between upper arm and forearm, from a folded elbow to an open one. */
const [FOLDED, OPEN] = [-0.1, 0.8];

/**
 * The sculpted pose, but with the arms held away from the body. In many figures a sleeve lies
 * against the ribs, and cloth that is made in that pose grows together there: it would be drawn out
 * like a curtain as soon as the arm is lifted. Legs that sit are made halfway to standing, for the
 * same trousers have to do for both. Everything else stays as it was sculpted.
 */
export function bindPose(figure: LifeFigure, rest: Skeleton): LifePose {
  const pose = restPose(figure);
  const { upperArm, foreArm, thigh, shin } = figure.sizes;
  if (figure.seated && figure.doing !== 'cold')
    for (const side of SIDES) {
      const hip = rest[`thigh${side}`].p;
      const [x, , z] = sub(rest[`shin${side}`].p, hip);
      const [ahead, wide] = [Math.hypot(x, z) || 1, 0.05 * signOf(side)];
      const [down, back] = [HALF_UP * thigh, Math.sqrt(1 - HALF_UP ** 2)];
      const knee = add(hip, [(x / ahead) * back * thigh, -down, (z / ahead) * back * thigh]);
      pose.ankles[side] = add(knee, scale(unit([wide, -0.96, -0.28]), shin));
    }
  for (const side of SIDES) {
    const [shoulder, elbow, wrist] = [
      rest[`arm${side}`].p,
      rest[`fore${side}`].p,
      rest[`hand${side}`].p,
    ];
    const chest = rest.chest.q;
    const was = unit(sub(elbow, shoulder));
    const goal = unit(rotate(chest, [FREE_ARM[0] * signOf(side), FREE_ARM[1], FREE_ARM[2]]));
    // The shortest way there, so that no sleeve is wound around the arm.
    const axis = cross(was, goal);
    const turn = unitTurn([axis[0], axis[1], axis[2], 1 + dot(was, goal)]);
    let fore = rotate(turn, unit(sub(wrist, elbow)));
    // Forearms that cross the chest are opened to the front.
    const inward = -dot(fore, rotate(chest, [signOf(side), 0, 0]));
    fore = unit(
      add(
        fore,
        rotate(chest, [
          signOf(side) * 0.9 * Math.max(0, inward),
          0,
          0.3 + 0.6 * Math.max(0, inward),
        ]),
      ),
    );
    const straight = dot(fore, goal);
    const bent = Math.min(OPEN, Math.max(FOLDED, straight));
    const off = unit(sub(fore, scale(goal, straight)));
    fore = add(scale(goal, bent), scale(off, Math.sqrt(1 - bent * bent)));
    const middle = add(shoulder, scale(goal, upperArm));
    const end = add(middle, scale(fore, foreArm));
    const moved = after(
      along(middle, end, hingeOf(shoulder, end, goal)),
      back(rest[`fore${side}`].q),
    );
    pose.hands[side] = { p: end, q: after(moved, rest[`hand${side}`].q) };
    pose.poles[side] = goal;
  }
  return pose;
}

export function rigOf(figure: LifeFigure): Rig {
  const rest = solveLife(figure, restPose(figure));
  return { figure, rest, bind: solveLife(figure, bindPose(figure, rest)) };
}

/** Where the bones are in a pose, without the numbers for a mesh. */
export const skeletonOf = ({ figure, rest }: Rig, pose: LifePose): Skeleton =>
  solveLife(figure, pose, rest);

/** Numbers of one bone: three rows of four, as a matrix without its last row. */
export const BONE_NUMBERS = 12;

/** Writes how far a bone has moved from where the mesh was made. With `size`, it grows evenly around its joint. */
function write(out: Float32Array, at: number, bind: Frame, now: Frame, size: number): void {
  const [x, y, z, w] = after(now.q, back(bind.q));
  const [px, py, pz] = bind.p;
  const row = (i: number, a: number, b: number, c: number, place: number): void => {
    out[at + i] = a * size;
    out[at + i + 1] = b * size;
    out[at + i + 2] = c * size;
    out[at + i + 3] = place - (a * px + b * py + c * pz) * size;
  };
  row(0, 1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), now.p[0]);
  row(4, 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), now.p[1]);
  row(8, 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), now.p[2]);
}

/** Size of the bones that breathe, blink, or are pressed. All others stay as they are. */
function sizeOf(name: BoneName, { breath, lids, thingSize, partSize }: LifePose): number {
  switch (name) {
    case 'chest':
    case 'upper':
      return 1 + 0.6 * breath;
    case 'lidL':
    case 'lidR':
      // A closed lid is stretched over the ball of the eye.
      return 1 + 0.07 * Math.max(0, lids);
    case 'thing':
      return thingSize;
    case 'part':
      return partSize;
    default:
      return 1;
  }
}

/**
 * Writes the motion of all bones since the bind pose: `BONE_COUNT` times three rows of four numbers. A
 * corner of the mesh lands at the sum of its two bones, each times its share.
 */
export function writeBones(rig: Rig, pose: LifePose, out: Float32Array, offset = 0): Skeleton {
  const now = skeletonOf(rig, pose);
  for (let i = 0; i < BONE_COUNT; i += 1) {
    const name = BONES[i]!;
    write(out, offset + i * BONE_NUMBERS, rig.bind[name], now[name], sizeOf(name, pose));
  }
  return now;
}

/** Whether the feet of somebody who sits are far above the floor. */
export const dangles = ({ seated, legs, sizes }: LifeFigure): boolean =>
  seated && legs.L.ankle[1] > sizes.ankle + 0.06;
