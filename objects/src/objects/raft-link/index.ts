import type { Vector3 } from 'three';
import type { ColonyObject, Motion, ObjectDefinition } from '../../contract';
import { smoothstep } from '../../kit/shapes';
import { addBridge, addHinge, addStep, addTrack, WHEEL } from './bridge';
import { brokenLink, type Pose } from './broken';
import { v3 } from './forms';
import {
  addArm,
  addBracket,
  addFullWinding,
  addPot,
  addSleeve,
  addSling,
  addWinding,
  PIN_Z,
  withSleeve,
} from './joint';
import { type Age, AGES, GAP, JOINT } from './layout';
import { Rig } from './rig';
import { addHandRopes, addTie } from './ropes';

/** Length of one swell, in seconds. */
export const RIDE_SECONDS = 6;
/** How far the bridge rolls and a sleeve slides, in meters, and how far the arms turn, in radians. */
const SLIDES = { bridge: 0.026, sleeve: 0.036, arm: 0.009 };

/** A share that is 0 at both rafts and 1 in the middle of the gap. */
const overGap = ({ z }: Vector3): number => 1 - smoothstep(0.1, GAP.face, Math.abs(z));

/** The steel of one joint. When the rafts lean toward each other, its middle rises. */
function wholeJoint(rig: Rig, side: number, age: Age, phase: number): Pose {
  for (const end of [-1, 1]) addBracket(rig.fixed, side, end);
  const arms = [-1, 1].map((end) => {
    const arm = rig.part('arm', v3(side * JOINT.x, JOINT.y, end * PIN_Z));
    addArm(arm.parts, side, end);
    return { end, node: arm.node };
  });
  const sleeve = rig.part('sleeve');
  addSleeve(sleeve.parts, side);
  if (age.wound === side) addFullWinding(sleeve.parts, side, age.rope);
  else
    for (const middle of [-0.235, 0.235]) {
      const from = middle - age.turns * 0.0165;
      addWinding(sleeve.parts, side, { from, turns: age.turns, radius: 0.017 }, age.rope);
    }
  const sling = rig.ropes(withSleeve);
  addSling(sling.parts, side, { sag: 0.1, color: age.rope });
  return (turn) => {
    const lean = SLIDES.arm * Math.sin(turn + phase);
    const slide = SLIDES.sleeve * Math.sin(turn + phase + 1.1);
    for (const { end, node } of arms) node.rotation.x = end * lean;
    sleeve.node.position.set(0, PIN_Z * lean, slide);
    sling.bone.position.copy(sleeve.node.position);
  };
}

function wholeBridge(rig: Rig, age: Age, random: () => number): Pose {
  const bridge = rig.part('bridge');
  const wheels = addBridge(rig, bridge.parts, age, [], random);
  for (const side of [-1, 1]) {
    addHinge(rig.fixed, side);
    addTrack(rig.fixed, side);
  }
  const rest = wheels[0]!.node.position.z;
  return (turn) => {
    const rolls = SLIDES.bridge * Math.sin(turn);
    bridge.node.position.z = rolls;
    for (const { node } of wheels) {
      node.position.z = rest + rolls;
      node.rotation.x = rolls / WHEEL.radius;
    }
  };
}

/** Ropes hang between things that move, so they swing a little later. */
function looseRopes(rig: Rig, side: number, age: Age): Pose {
  const hand = rig.ropes(overGap);
  addHandRopes(hand.parts, rig.fixed, side, age);
  const tie = rig.ropes(overGap);
  addTie(tie.parts, rig.fixed, side, age, { sag: 0.34, twice: age.wound === side });
  return (turn) => {
    hand.bone.position.set(
      0.02 * Math.sin(turn + 0.6),
      0.014 * Math.sin(turn - 0.5 * side),
      0.006 * Math.sin(turn),
    );
    tie.bone.position.set(0, 0.055 * Math.sin(turn + 2.2 + side * 0.5), 0);
  };
}

function build(rig: Rig, age: Age, random: () => number): Pose[] {
  const poses = [wholeBridge(rig, age, random)];
  for (const end of [-1, 1]) addStep(rig.fixed, end, age, random);
  for (const side of [-1, 1])
    poses.push(wholeJoint(rig, side, age, side * 0.7), looseRopes(rig, side, age));
  if (age.pot) addPot(rig.fixed, 1);
  return poses;
}

/** One joint has torn. The other one still holds, and now it holds everything. */
const broken = (rig: Rig, age: Age, random: () => number): Pose[] => [
  ...brokenLink(rig, age, random),
  wholeJoint(rig, -1, age, 0),
];

const ride = (poses: readonly Pose[]): Motion => ({
  seconds: RIDE_SECONDS,
  loops: true,
  pose: (seconds) => {
    for (const pose of poses) pose((seconds / RIDE_SECONDS) * Math.PI * 2);
  },
});

/**
 * What holds two rafts together: a bridge, a steel joint on each side of it, and ropes. The origin is
 * the still water in the middle of the gap, and the way over it leads along z. Both rafts stand still
 * in this space. The page bends the whole thing as they ride, and `ride` adds what gives way.
 */
export const definition: ObjectDefinition = {
  id: 'raft-link',
  title: 'Bridge between two rafts',
  radiusMeters: 9.2,
  heightMeters: 3.4,
  atSea: { origin: 'gap' },
  shots: {
    close: { position: [3.4, 4.3, 5.2], target: [0, 2.4, 0], fovDegrees: 42 },
    side: { position: [5.4, 1.2, 0.8], target: [0, 2.3, 0], fovDegrees: 52 },
    walk: { position: [0.3, 3.85, -5], target: [0, 2.2, 0.4], fovDegrees: 52 },
    wheel: { position: [1.9, 3.1, 1.2], target: [0.74, 2.36, 2.15], fovDegrees: 30 },
    hinge: { position: [2, 3, -0.9], target: [0.74, 2.36, -2.15], fovDegrees: 32 },
    joint: { position: [6.2, 2.9, 1.7], target: [8.6, 1.2, 0], fovDegrees: 44 },
    level: { position: [5.4, 1.25, 0.3], target: [8.6, 1.25, 0], fovDegrees: 56 },
    forty: { position: [14, 8.6, 37], target: [0, 1.6, 0], fovDegrees: 22 },
  },
  parameters: { variant: { label: 'What', min: 0, max: 3, step: 1, initial: 0 } },
  build: (context, { variant = 0 }): ColonyObject => {
    const age = AGES[Math.max(0, Math.min(3, Math.round(variant)))]!;
    const rig = new Rig();
    const parts =
      age === AGES[3] ? broken(rig, age, context.random) : build(rig, age, context.random);
    const motion = ride(parts);
    return {
      root: rig.build(context),
      motions: { ride: motion },
      update: (seconds) => motion.pose(seconds % RIDE_SECONDS),
    };
  },
};
