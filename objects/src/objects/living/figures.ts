import type { Matrix4 } from 'three';
import { Quaternion, Vector3 } from 'three';
import {
  BODIES,
  type Body,
  type Side,
  solve,
  type Triple,
} from '../../../../buildings/resident/body';
import { PIVOT } from '../../../../buildings/resident/head';
import { type Scene, sceneOf } from '../../../../buildings/resident/poses';
import { RESIDENTS } from '../../../../src/view/objects/people.ts';
import type { LifeFigure, Sizes } from '../../body/life/figure.ts';
import { lerp } from '../../kit/shapes';

/** Everything that a figure is sculpted from. */
export interface Sitter {
  body: Body;
  scene: Scene;
  life: LifeFigure;
}

const sizesOf = (body: Body): Sizes => ({
  hipHalf: body.hipHalf,
  waistUp: body.waistUp,
  shoulderUp: body.shoulderUp,
  neckUp: body.neckUp,
  shoulderHalf: body.shoulderHalf,
  thigh: body.thigh,
  shin: body.shin,
  ankle: body.ankle,
  upperArm: body.upperArm,
  foreArm: body.foreArm,
  head: body.head,
  hand: body.hand,
  limb: body.limb,
  chestDeep: body.chest[1],
});

/** Eyes and mouth as `head.ts` places them, seen from where the skull sits on the neck. */
export function faceOf({ young, jaw }: Body): { eye: Triple; mouth: Triple; radius: number } {
  return {
    eye: [
      lerp(0.0322, 0.0345, young),
      lerp(0.1565, 0.1435, young) - PIVOT.y,
      lerp(0.0655, 0.0652, young) - PIVOT.z,
    ],
    mouth: [0, lerp(0.0995, 0.1015, young) - 0.002 * jaw - PIVOT.y, 0.0885 - PIVOT.z],
    radius: lerp(0.0162, 0.0194, young),
  };
}

function placeOf(frame: Matrix4): {
  at: Triple;
  turn: [number, number, number, number];
  size: number;
} {
  const [at, turn, size] = [new Vector3(), new Quaternion(), new Vector3()];
  frame.decompose(at, turn, size);
  return { at: at.toArray(), turn: turn.toArray(), size: size.x };
}

const cache = new Map<number, Sitter>();

/** One of the sculpted figures, with all that motion has to know about it. */
export function sitterOf(version: number): Sitter {
  const known = cache.get(version);
  if (known) return known;
  const resident = RESIDENTS[version];
  if (!resident) throw new Error(`There is no figure ${version}`);
  const body = BODIES[resident.build];
  const scene = sceneOf(version, body);
  const { trunk, arms, legs, look } = scene;
  const { eye, mouth } = faceOf(body);
  const both = <T>(make: (side: Side) => T): Record<Side, T> => ({ L: make('L'), R: make('R') });
  const sculpted = solve(body, { ...trunk, arms, legs });
  // Some arms were told to reach farther than they are long. What counts is where the hand is.
  const wristOf = (side: Side): Triple => sculpted.arm[side][2]!.toArray();
  const life: LifeFigure = {
    version,
    build: resident.build,
    doing: resident.pose,
    seated: resident.seated,
    sizes: sizesOf(body),
    pelvis: trunk.pelvis,
    pelvisTurn: trunk.pelvisTurn,
    chestTurn: trunk.chestTurn,
    headTurn: trunk.headTurn,
    shrug: trunk.shrug ?? 0,
    arms: both((side) => ({ ...arms[side], wrist: wristOf(side) })),
    legs: both((side) => legs[side]),
    gaze: look.gaze,
    eye,
    mouth,
    lid: 0.62 + 0.26 * (look.open ?? 0.55) + 0.7 * look.gaze[1],
    things: scene.things.map(({ thing, frame }) => ({ name: thing, ...placeOf(frame) })),
  };
  const sitter = { body, scene, life };
  cache.set(version, sitter);
  return sitter;
}

export const FIGURE_COUNT = RESIDENTS.length;
