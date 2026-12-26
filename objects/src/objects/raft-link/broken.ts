/**
 * A bridge after a storm in which one joint tore. The rafts swung apart around the other joint, the
 * wheels ran off their plate, and the bridge fell until it lay on the edge of raft A. Rope has taken
 * over: the sling between the brackets, new ties over the gap, and lines that hold the bridge.
 */
import type { Color, Vector3 } from 'three';
import { PALETTE, shade } from '../../kit/palette';
import { hanging, smooth, tube } from '../../kit/sea';
import { type PartBin, smoothstep } from '../../kit/shapes';
import { addBridge, addHinge, addStep, addTrack, BEAM, PIN } from './bridge';
import { addWindings, limpTail, v3, wrap } from './forms';
import { addArm, addBracket, addSleeve, ARM, aroundStub, PIN_Z, SLING, STUB } from './joint';
import { type Age, GAP, JOINT, LANE } from './layout';
import type { Rig } from './rig';
import { addDroppers, addKnot, addTie, atPost, HAND, handLine } from './ropes';

export type Pose = (turn: number) => void;

/** The side on which the joint tore. */
const TORN = 1;
/** The side of that joint that one sees from the bridge. */
const NEAR = -1;
const LEE = LANE.windward.clone().negate();
/** Where the bridge rests: on the outer edge of raft A. How far it leans and turns, in radians. */
const REST = { y: GAP.beam - 0.004, z: -GAP.face + 0.004, lean: 0.48, turn: -0.075 };
/** Boards that went overboard. */
const LOST = [7, 10, 11];
const FRESH = PALETTE.rope;
const POST = { radius: 0.042, low: GAP.deck + 0.17 };

/** Turns around the foot of a post at a gate. */
function atFoot(
  parts: PartBin,
  side: number,
  end: number,
  y: number,
  color: Color,
  turns = 3,
): void {
  const post = (out: number): Vector3 => v3(side * GAP.post, y + out, end * GAP.rail);
  addWindings(parts, {
    from: post(-turns * 0.0165),
    to: post(turns * 0.0165),
    half: [POST.radius, POST.radius],
    first: v3(1, 0, 0),
    turns,
    thick: 0.03,
    sides: 8,
    color,
  });
}

/** The bridge hangs with its far end just above the water. */
function fallenBridge(rig: Rig, age: Age, random: () => number): Pose {
  const pivot = v3(0, BEAM.bottom, -GAP.face);
  const bridge = rig.part('bridge', pivot);
  const wheels = addBridge(rig, bridge, age, LOST, random);
  for (const { node } of wheels) bridge.node.attach(node);
  bridge.node.position.set(0, REST.y, REST.z);
  bridge.node.rotation.set(REST.lean, REST.turn, 0, 'YXZ');
  bridge.node.updateMatrixWorld(true);
  const now = (x: number, y: number, z: number): Vector3 =>
    bridge.node.localToWorld(v3(x, y, z).sub(pivot));

  for (const side of [-1, 1]) {
    addHinge(rig.fixed, side, true);
    addTrack(rig.fixed, side);
    // Its upper end wants to rise. A few turns of rope keep it down.
    const eye = now(side * BEAM.x, PIN.y, -PIN.z - 0.02);
    const foot = v3(side * (GAP.post - 0.03), POST.low, -GAP.rail);
    for (const beside of [-0.024, 0.024]) {
      const shift = v3(0, beside, beside);
      const line = [eye.clone().add(shift), foot.clone().add(shift)];
      rig.fixed.add('rope', tube(line, 0.019, 6), FRESH);
    }
    atFoot(rig.fixed, side, -1, POST.low, FRESH);
  }
  const lines = rig.ropes(({ y }) => smoothstep(GAP.beam, 0.45, y));
  for (const side of [-1, 1]) {
    const end = now(side * BEAM.x, PIN.y, PIN.z - 0.02);
    const edge = v3(side * (GAP.post - 0.02), GAP.beam + 0.022, GAP.face + 0.04);
    const over = v3(edge.x, GAP.beam - 0.05, GAP.face - 0.03);
    const from = v3(side * (GAP.post - 0.02), POST.low - 0.02, GAP.rail - POST.radius);
    const bend = smooth([from, edge, over], 4);
    lines.parts.add('rope', tube([...bend, end.clone().lerp(over, 0.5), end], 0.022, 7), FRESH);
    lines.parts.add('cloth', wrap(bend.slice(2, 8), 0.022), PALETTE.ink);
    atFoot(rig.fixed, side, 1, POST.low - 0.01, FRESH);
  }
  return (turn) => {
    const rocks = 0.011 * Math.sin(turn);
    bridge.node.rotation.x = REST.lean + rocks;
    lines.bone.position.y = -4.2 * Math.cos(REST.lean) * rocks;
  };
}

/** The end of a rope that parted: its strands have sprung open and hang down. */
function addFrayed(parts: PartBin, end: Vector3, way: Vector3, radius: number, color: Color): void {
  const ahead = way.clone().normalize();
  const aside = ahead
    .clone()
    .cross(v3(0, 1, 0))
    .normalize();
  for (const [k, length] of [0.21, 0.15, 0.25].entries()) {
    const spread = (k - 1) * 0.055;
    const at = (share: number): Vector3 =>
      end
        .clone()
        .addScaledVector(ahead, length * share * 0.7 - 0.012)
        .addScaledVector(aside, spread * share)
        .add(v3(0, (0.02 * k - 0.6 * length * share) * share, 0));
    const strand = [at(0), at(0.35), at(0.7), at(1)];
    parts.add(
      'rope',
      tube(strand, (t) => radius * (0.6 - 0.35 * t), 4),
      shade(color, 1.12 - 0.12 * k),
    );
  }
}

/** How far the steel hangs down from raft A, in radians. */
const HANGS = 0.2;

/**
 * At raft B, one cheek of the bracket lost its nose, the pin bent, and the eye of the arm slid off it.
 * The metal of the sea gave way, and the iron is saved: all of it hangs from the pin at raft A, and a
 * line that somebody threw around it.
 */
function tornJoint(rig: Rig, age: Age): Pose {
  const x = TORN * JOINT.x;
  addBracket(rig.fixed, TORN, -1, age);
  addBracket(rig.fixed, TORN, 1, { eaten: age.eaten, torn: NEAR });
  const pivot = v3(x, JOINT.y, -PIN_Z);
  const steel = rig.part('arm', pivot);
  for (const end of [-1, 1]) addArm(steel.parts, TORN, end);
  addSleeve(steel.parts, TORN);
  const around = 1.4;
  addWindings(steel.parts, {
    from: v3(x, JOINT.y, around - 0.06),
    to: v3(x, JOINT.y, around + 0.06),
    half: [ARM, ARM],
    first: v3(1, 0, 0),
    turns: 4,
    thick: 0.029,
    sides: 9,
    color: FRESH,
  });
  steel.node.rotation.x = HANGS;
  steel.node.updateMatrixWorld(true);
  const caught = steel.node.localToWorld(v3(x + NEAR * (ARM + 0.012), JOINT.y, around).sub(pivot));
  const holds = v3(x + NEAR * STUB.out, STUB.y, STUB.z);
  const lines = rig.ropes(({ y }) => 1 - smoothstep(caught.y, holds.y - 0.1, y));
  for (const beside of [-1, 1]) {
    const from = caught.clone().add(v3(0, 0, beside * 0.03));
    const to = holds.clone().add(v3(0, beside * 0.055, -beside * 0.03));
    lines.parts.add('rope', tube([from, to], 0.0145, 6), FRESH);
  }
  addStubTurns(rig.fixed, 0.03, FRESH);
  tornSling(rig, age);
  return (turn) => {
    const sways = 0.008 * Math.sin(turn + 0.8);
    steel.node.rotation.x = HANGS + sways;
    lines.bone.position.y = -(around + PIN_Z) * Math.cos(HANGS) * sways;
  };
}

/** Turns around the stub from which the steel hangs. */
function addStubTurns(parts: PartBin, thick: number, color: Color): void {
  const at = (out: number): Vector3 => v3(TORN * JOINT.x + NEAR * (STUB.out + out), STUB.y, STUB.z);
  addWindings(parts, {
    from: at(-0.045),
    to: at(0.03),
    half: [STUB.radius, STUB.radius],
    first: v3(0, 1, 0),
    turns: 3,
    thick,
    sides: 8,
    color,
  });
}

/**
 * What is left of the sling. The loop behind took the pull of the rafts and is as tight as a bar. The
 * one in front parted, and a new one hangs in its place until somebody hauls it in.
 */
function tornSling(rig: Rig, age: Age): void {
  const { fixed } = rig;
  const x = TORN * JOINT.x;
  // Stretched, it is thinner.
  const thin = SLING * 0.72;
  const tight = [1, -1].flatMap((up) => aroundStub(TORN, -NEAR, up, thin));
  fixed.add('rope', tube([...tight, tight[0]!.clone()], thin, 6), age.rope);

  // Its two ends hang from the stubs.
  for (const end of [-1, 1]) {
    const loop = aroundStub(TORN, NEAR, end, SLING, end > 0 ? 0.05 : 0);
    if (end < 0) loop.reverse();
    const [short, low] = end < 0 ? [0.5, 0.62] : [0.2, 0.7];
    const from = loop.at(-1)!;
    const line = smooth(
      [
        ...loop,
        from.clone().add(v3(NEAR * 0.02, -0.12 - 0.1 * short, -end * short * 0.45)),
        from.clone().add(v3(NEAR * 0.05, -low * 0.62, -end * short * 0.8)),
        from.clone().add(v3(NEAR * 0.05, -low, -end * short * 0.86)),
      ],
      2,
    );
    fixed.add('rope', tube(line, SLING, 6), age.rope);
    const last = line.at(-1)!;
    addFrayed(
      fixed,
      last,
      last
        .clone()
        .sub(line.at(-2)!)
        .add(v3(0, 0, -end * 0.02)),
      SLING,
      age.rope,
    );
  }

  // The new one lies over both stubs with all of its length in one deep belly.
  const slack = rig.ropes(({ z }) => 1 - smoothstep(0.2, 1.9, Math.abs(z)));
  const over = (end: number): Vector3 =>
    v3(x + NEAR * (STUB.out + 0.062), STUB.y + STUB.radius + SLING, end * (STUB.z - 0.02));
  const belly = hanging(over(-1), over(1), 0.86, 14);
  for (const point of belly) point.x += NEAR * 0.09 * (1 - (point.z / STUB.z) ** 2);
  slack.parts.add('rope', tube(belly, SLING, 7), FRESH);
  for (const end of [-1, 1]) {
    const tail = [0, -0.07, -0.16, -0.3].map((down, i) =>
      over(end).add(v3(NEAR * 0.004 * i, down, end * [0, 0.062, 0.07, 0.05][i]!)),
    );
    fixed.add('rope', tube(smooth(tail, 3), SLING, 6), FRESH);
  }
}

/** A rope across a gate, with a rag, so that nobody walks out in the dark. */
function closeGate(rig: Rig, end: number): void {
  const y = GAP.deck + 0.86;
  const at = (side: number): Vector3 => v3(side * (GAP.post - POST.radius), y, end * GAP.rail);
  const line = hanging(at(-1), at(1), 0.07, 8);
  rig.fixed.add('rope', tube(line, 0.017, 6), FRESH);
  for (const side of [-1, 1]) atFoot(rig.fixed, side, end, y, FRESH, 2);
  // A strip of red cloth, tied around the middle. Its ends hang limp in the lee.
  const red = shade(PALETTE.wool, 0.92);
  const middle = line[4]!;
  const knotted = [-0.032, 0, 0.032].map((out) => middle.clone().add(v3(out, 0, 0)));
  rig.fixed.add(
    'cloth',
    tube(knotted, (t) => (t > 0.1 && t < 0.9 ? 0.036 : 0.024), 7),
    red,
  );
  for (const [out, length, twist] of [
    [-0.016, 0.42, 0.25],
    [0.016, 0.3, -0.35],
  ] as const)
    rig.fixed.add(
      'cloth',
      limpTail(middle.clone().add(v3(out, -0.012, 0)), length, LEE, twist, out * 5),
      shade(red, 1 - 4 * Math.abs(out)),
    );
}

/** On one side both hand ropes still hang from post to post. On the other, the upper one parted. */
function handRopes(rig: Rig, age: Age): Pose {
  const loose = rig.ropes(({ z }) => 1 - smoothstep(0.1, GAP.face, Math.abs(z)));
  const slack = { upper: { ...HAND.upper, sag: 0.34 }, lower: { ...HAND.lower, sag: 0.3 } };
  const whole = [slack.upper, slack.lower].map((hand) => handLine(-TORN, hand));
  addDroppers(loose.parts, whole as [Vector3[], Vector3[]], age);
  loose.parts.add('rope', tube(whole[0]!, HAND.upper.radius, 6), age.rope);
  loose.parts.add('rope', tube(whole[1]!, HAND.lower.radius, 6), age.rope);
  for (const end of [-1, 1])
    for (const [side, hand] of [
      [-TORN, HAND.upper],
      [-TORN, HAND.lower],
      [TORN, HAND.upper],
    ] as const)
      addKnot(rig.fixed, side, end, hand, age);
  const trail = rig.ropes(({ y }) => smoothstep(2.2, 0.2, y));
  const [near, far] = [atPost(TORN, -1, HAND.upper), atPost(TORN, 1, HAND.upper)];
  const x = near.x + 0.05;
  const fallen = [
    near,
    v3(x, 3.05, -2.02),
    v3(x, 2.5, -1.95),
    v3(x + 0.02, 1.4, -1.93),
    v3(x + 0.06, 0.5, -1.86),
    v3(x + 0.05, -0.4, -1.6),
  ];
  trail.parts.add('rope', tube(smooth(fallen, 3), HAND.upper.radius, 5), age.rope);
  const stump = [far, v3(x, 3.02, 2.06), v3(x + 0.02, 2.72, 2.03), v3(x - 0.02, 2.42, 2.07)];
  rig.fixed.add('rope', tube(smooth(stump, 3), HAND.upper.radius, 5), age.rope);
  return (turn) => {
    loose.bone.position.set(0.03 * Math.sin(turn + 0.6), 0.012 * Math.sin(turn), 0);
    trail.bone.position.set(0.05 * Math.sin(turn + 1), 0, 0.06 * Math.sin(turn));
  };
}

export function brokenLink(rig: Rig, age: Age, random: () => number): Pose[] {
  const poses = [fallenBridge(rig, age, random), tornJoint(rig, age), handRopes(rig, age)];
  for (const end of [-1, 1]) {
    addStep(rig, end, age, random);
    closeGate(rig, end);
  }
  for (const side of [-1, 1]) {
    const tie = rig.ropes(({ z }) => 1 - smoothstep(0.1, GAP.face, Math.abs(z)));
    addTie(
      tie.parts,
      rig.fixed,
      side,
      { ...age, rope: FRESH },
      { sag: 0.12, twice: side === TORN },
    );
    poses.push((turn) => tie.bone.position.setY(0.02 * Math.sin(turn + side)));
  }
  return poses;
}
