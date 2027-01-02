/** Recipes for the looks of people outside that wait beside the one of today. See `figures.ts`. */

import { SkinnedMesh } from 'three';
import type { Motion } from '../../../buildings/motion';
import { FIVE, GROWN, type Stature, TEN } from '../../../objects/src/body/stature.ts';
import { type Tread, treadOf } from '../../../objects/src/body/walk.ts';
import type { ColonyObject, ObjectDefinition } from '../../../objects/src/contract';
import { createStance, sunk, WALK_METERS_PER_SECOND } from '../../../objects/src/objects/person/poses';
import { BONES, solvePose, type ArmPose, type Pose } from '../../../objects/src/objects/person/rig';
import { FINISH, type Finish } from '../../../src/view/objects/model.ts';
import { pointOf, type Description, type Recipe } from './recipe.ts';

/** How long a step of both legs takes in the design. */
const STEP_SECONDS = 1.18;
/** How deep the design lets the soles stand in soil. */
const SINK = 0.014;

/** Groups whose color comes with each copy. `top` is the cloth of the household. */
const DYED: Readonly<Record<string, Finish>> = {
  skin: FINISH.skin,
  hair: FINISH.hair,
  cloth: FINISH.top,
  own: FINISH.trousers,
};

function describe({ root, lamps }: ColonyObject): Description {
  const has = (name: string): boolean => root.children.some((child) => child.name === name);
  const own = (names: readonly string[]): string[] => names.filter(has);
  return {
    lamps: lamps!.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    rooms: Object.fromEntries(own([...Object.keys(DYED), 'inside', 'glass']).map((name) => [name, 0])),
    dyed: Object.fromEntries(own(Object.keys(DYED)).map((name) => [name, DYED[name]!])),
    shining: has('glow') ? { glow: 0 } : {},
    outside: { room: 0, lamps: [0] },
  };
}

const mirrored = ({ wrist, pole, fingers, back }: ArmPose): ArmPose => {
  const flip = ([x, y, z]: ArmPose['pole']): ArmPose['pole'] => [-x, y, z];
  return { wrist: flip(wrist), pole: flip(pole), fingers: flip(fingers), back: flip(back) };
};

/** The walk and the stand that whoever is far away plays, as `recipes/person.ts` has them. */
function motions({ root }: ColonyObject, stature: Stature, tread?: Tread): Record<string, Motion> {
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
    walk: {
      seconds: tread?.seconds ?? STEP_SECONDS,
      loops: true,
      meters: tread
        ? (tread.meters / tread.scale) * stature.joints
        : STEP_SECONDS * WALK_METERS_PER_SECOND,
      pose: (seconds) => take(tread ? sunk(tread.at(seconds), SINK) : walk!.at(seconds)),
    },
    stand: {
      seconds: 1,
      loops: true,
      pose: () => take({ ...rest, arms: { R: arms.R, L: mirrored(arms.R) } }),
    },
  };
}

/** A walk for the page that does not know the world yet: under the weight of Mars, in still air. */
const treadAt = (ageYears: number): Tread =>
  treadOf(
    {
      ...{ key: 3, female: false, ageYears, bornHere: true, yearsHere: ageYears },
      ...{ health: 1, morale: 0.8, tired: 0.1, suitKilograms: ageYears < 14 ? 10 : 40 },
    },
    { gravity: 3.7, airDensity: 0, windSpeed: 0, windHeading: 0, storm: 0, footing: 'soil' },
  );

/** The four figures of a look, in the order of `figureIds` in `src/view/figures.ts`. */
export function walkersOf(look: string, definition: ObjectDefinition): Recipe[] {
  const figure = (id: string, age: number, stature: Stature, ageYears?: number): Recipe => ({
    id: `walker-${look}${id}`,
    definition,
    seed: 3 + age,
    values: { age },
    footing: 'soil',
    // Lips, lids, and thin cloth are lost in meshes that are off by more than two millimeters.
    fine: true,
    motions: (object) =>
      motions(object, stature, ageYears === undefined ? undefined : treadAt(ageYears)),
    describe,
  });
  return [
    figure('', 0, GROWN),
    figure('-five', 1, FIVE, 5),
    figure('-ten', 2, TEN, 10),
    figure('-old', 3, GROWN, 74),
  ];
}
