/** People outside, in their suits. They walk, and they stand still. */

import { SkinnedMesh } from 'three';
import type { Motion } from '../../../../buildings/motion';
import { GROWN, type Stature, STATURES } from '../../../../objects/src/body/stature.ts';
import { type Tread, treadOf } from '../../../../objects/src/body/walk.ts';
import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../objects/src/objects/person/index';
import {
  createStance,
  sunk,
  WALK_METERS_PER_SECOND,
} from '../../../../objects/src/objects/person/poses';
import { BONES, solvePose, type ArmPose, type Pose } from '../../../../objects/src/objects/person/rig';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

/** How long a step of both legs takes in the design. */
const STEP_SECONDS = 1.18;
/** How deep the design lets the soles stand in soil. */
const SINK = 0.014;

function describe({ lamps }: ColonyObject): Description {
  return {
    lamps: lamps!.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    rooms: { face: 0 },
    shining: { glow: 0 },
    skip: ['gleam'],
    outside: { room: 0, lamps: [0] },
  };
}

const mirrored = ({ wrist, pole, fingers, back }: ArmPose): ArmPose => {
  const flip = ([x, y, z]: ArmPose['pole']): ArmPose['pole'] => [-x, y, z];
  return { wrist: flip(wrist), pole: flip(pole), fingers: flip(fingers), back: flip(back) };
};

/**
 * The poses of the design, without its breath. That runs at a pace of its own, so no step of it
 * would end where it began. How somebody stands comes from the other poses, with both hands free.
 */
function motions(
  { root }: ColonyObject,
  stature: Stature = GROWN,
  tread?: Tread,
): Record<string, Motion> {
  const { bones } = (root.children.find((child) => child instanceof SkinnedMesh) as SkinnedMesh)
    .skeleton;
  const take = (pose: Pose): void => {
    const frames = solvePose({ ...pose, breath: 0 }, stature);
    BONES.forEach((name, i) => {
      bones[i]!.matrix.copy(frames[name]);
      bones[i]!.matrixWorldNeedsUpdate = true;
    });
  };
  const [walk, stand] = (['walk', 'stand'] as const).map((name) =>
    createStance(name, SINK, () => 0.5),
  );
  const { arms, ...rest } = stand!.at(0);
  return {
    walk: tread
      ? {
          seconds: tread.seconds,
          loops: true,
          meters: (tread.meters / tread.scale) * stature.joints,
          pose: (seconds) => take(sunk(tread.at(seconds), SINK)),
        }
      : {
          seconds: STEP_SECONDS,
          loops: true,
          meters: STEP_SECONDS * WALK_METERS_PER_SECOND,
          pose: (seconds) => take(walk!.at(seconds)),
        },
    stand: {
      seconds: 1,
      loops: true,
      pose: () => take({ ...rest, arms: { R: arms.R, L: mirrored(arms.R) } }),
    },
  };
}

/** A walk of a child for the page that does not know the world yet: born on Mars, in still air. */
const childTread = (ageYears: number): Tread =>
  treadOf(
    {
      ...{ key: 3, female: false, ageYears, bornHere: true, yearsHere: ageYears },
      ...{ health: 1, morale: 0.8, tired: 0.1, suitKilograms: 10 },
    },
    { gravity: 3.7, airDensity: 0, windSpeed: 0, windHeading: 0, storm: 0, footing: 'soil' },
  );

/** The figures of children, by their places in `STATURES`. */
const child = (id: string, build: number, ageYears: number, seed: number): Recipe => ({
  id,
  definition,
  seed,
  values: { pose: 1, accent: 0, wear: 0.5, dust: 0.5, seat: 0, lit: 1, build },
  footing: 'soil',
  motions: (object) => motions(object, STATURES[build], childTread(ageYears)),
  describe,
});

export const recipes: Recipe[] = [
  {
    id: 'walker',
    definition,
    seed: 3,
    values: { pose: 1, accent: 0, wear: 0.5, dust: 0.5, seat: 0, lit: 1 },
    footing: 'soil',
    motions: (object) => motions(object),
    describe,
  },
  child('walker-five', 1, 5, 6),
  child('walker-ten', 2, 10, 2),
];
