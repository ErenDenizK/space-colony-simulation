/**
 * A bridge after a storm in which one joint tore. The rafts swung apart around the other joint, the
 * wheels ran off their plate, and the bridge fell until it lay on the edge of raft A. Rope has taken
 * over: the sling between the brackets, new ties over the gap, and lines that hold the bridge.
 */
import type { Vector3 } from 'three';
import { PALETTE, shade } from '../../kit/palette';
import { hanging, smooth, tube } from '../../kit/sea';
import { type PartBin, smoothstep, softBox } from '../../kit/shapes';
import { addBridge, addHinge, addStep, addTrack, BEAM, PIN } from './bridge';
import { v3, windings, wrap } from './forms';
import { addArm, addBracket, addSleeve, addSling, PIN_Z, SLEEVE } from './joint';
import { type Age, GAP, JOINT } from './layout';
import type { Rig } from './rig';
import { addDroppers, addKnot, addTie, atPost, HAND, handLine } from './ropes';

export type Pose = (turn: number) => void;

/** The side on which the joint tore. */
const TORN = 1;
/** Where the bridge rests: on the outer edge of raft A. How far it leans and turns, in radians. */
const REST = { y: GAP.beam - 0.004, z: -GAP.face + 0.004, lean: 0.48, turn: -0.075 };
/** Boards that went overboard. */
const LOST = [7, 10, 11];
const FRESH = PALETTE.rope;
const POST = { radius: 0.042, low: GAP.deck + 0.17 };

/** Turns around the foot of a post at a gate. */
function atFoot(parts: PartBin, side: number, end: number, y: number, color: Age['rope']): void {
  const post = (out: number): Vector3 => v3(side * GAP.post, y + out, end * GAP.rail);
  parts.add(
    'rope',
    windings({
      from: post(-0.05),
      to: post(0.05),
      half: [POST.radius, POST.radius],
      first: v3(1, 0, 0),
      turns: 3,
      thick: 0.03,
      sides: 9,
    }),
    color,
  );
}

/** The bridge hangs with its far end just above the water. */
function fallenBridge(rig: Rig, age: Age, random: () => number): Pose {
  const pivot = v3(0, BEAM.bottom, -GAP.face);
  const bridge = rig.part('bridge', pivot);
  const wheels = addBridge(rig, bridge.parts, age, LOST, random);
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

/** Both arms are out of the sleeve. One hangs into the water, and rope caught the other. */
function tornJoint(rig: Rig, age: Age): Pose {
  const x = TORN * JOINT.x;
  for (const end of [-1, 1]) addBracket(rig.fixed, TORN, end);
  const [held, hangs] = [-1, 1].map((end) => {
    const arm = rig.part('arm', v3(x, JOINT.y, end * PIN_Z));
    addArm(arm.parts, TORN, end);
    return arm;
  }) as [ReturnType<Rig['part']>, ReturnType<Rig['part']>];
  // The sleeve was pulled along until the turns of rope on the arm stopped it.
  const slid = -(1.08 - SLEEVE.half);
  addSleeve(held.parts, TORN, slid);
  const [lean, falls] = [0.2, -1.5];
  held.node.rotation.x = lean;
  hangs.node.rotation.x = falls;
  held.node.updateMatrixWorld(true);

  addSling(rig.fixed, TORN, { sag: 0.07, color: age.rope, held: false });
  addSling(rig.fixed, TORN, { sag: 0.025, color: FRESH, held: false, out: 0.045 });
  // Somebody caught the sleeve with a line from the sling.
  const at = (y: number, z: number): Vector3 =>
    held.node.localToWorld(v3(x, y, z).sub(v3(x, JOINT.y, -PIN_Z)));
  rig.fixed.add(
    'rope',
    windings({
      from: at(JOINT.y, 0.08),
      to: at(JOINT.y, 0.22),
      half: [0.25, 0.158],
      first: v3(1, 0, 0),
      turns: 4,
      thick: 0.033,
      sides: 16,
    }),
    FRESH,
  );
  for (const beside of [-1, 1]) {
    const foot = at(JOINT.y, 0.15).add(v3(beside * 0.262, 0, 0));
    const top = v3(x + beside * 0.25, 1.415, foot.z);
    for (const z of [-0.022, 0.022]) {
      const shift = v3(0, 0, z);
      rig.fixed.add(
        'rope',
        tube([foot.clone().add(shift), top.clone().add(shift)], 0.017, 6),
        FRESH,
      );
    }
  }
  return (turn) => {
    hangs.node.rotation.x = falls + 0.05 * Math.sin(turn + 0.8);
  };
}

/** A rope across a gate, with a rag, so that nobody walks out in the dark. */
function closeGate(rig: Rig, end: number): void {
  const y = GAP.deck + 0.86;
  const at = (side: number): Vector3 => v3(side * (GAP.post - POST.radius), y, end * GAP.rail);
  const line = hanging(at(-1), at(1), 0.07, 8);
  rig.fixed.add('rope', tube(line, 0.017, 6), FRESH);
  for (const side of [-1, 1]) atFoot(rig.fixed, side, end, y, FRESH);
  rig.fixed.add('cloth', wrap(line.slice(3, 6), 0.017), shade(PALETTE.wool, 0.85));
  for (const [out, turn] of [
    [-0.03, 0.12],
    [0.035, -0.18],
  ] as const) {
    const rag = softBox([0.075, 0.24, 0.007], [0, -0.12, 0], 0, [0.05, turn * 2, turn]);
    rig.fixed.add(
      'cloth',
      rag.translate(out, y - 0.075, end * GAP.rail),
      shade(PALETTE.wool, 0.75 + out),
    );
  }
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
  trail.parts.add('rope', tube(smooth(fallen, 4), HAND.upper.radius, 6), age.rope);
  const stump = [far, v3(x, 3.02, 2.06), v3(x + 0.02, 2.72, 2.03), v3(x - 0.02, 2.42, 2.07)];
  rig.fixed.add('rope', tube(smooth(stump, 4), HAND.upper.radius, 6), age.rope);
  return (turn) => {
    loose.bone.position.set(0.03 * Math.sin(turn + 0.6), 0.012 * Math.sin(turn), 0);
    trail.bone.position.set(0.05 * Math.sin(turn + 1), 0, 0.06 * Math.sin(turn));
  };
}

export function brokenLink(rig: Rig, age: Age, random: () => number): Pose[] {
  const poses = [fallenBridge(rig, age, random), tornJoint(rig, age), handRopes(rig, age)];
  for (const end of [-1, 1]) {
    addStep(rig.fixed, end, age, random);
    closeGate(rig, end);
  }
  for (const side of [-1, 1]) {
    const tie = rig.ropes(({ z }) => 1 - smoothstep(0.1, GAP.face, Math.abs(z)));
    addTie(tie.parts, rig.fixed, side, { ...age, rope: FRESH }, { sag: 0.12, twice: true });
    poses.push((turn) => tie.bone.position.setY(0.02 * Math.sin(turn + side)));
  }
  return poses;
}
