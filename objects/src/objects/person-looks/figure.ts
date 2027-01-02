/**
 * What the three other looks of people outside have in common: bones, motions, materials, and lamp.
 *
 * A look only says which cloth, rings, and face are on the bones. So each of them walks, waits, and
 * works as the figure in `../person/` does, and whoever draws people can swap one for another.
 */
import { Color, DoubleSide, Group, type MeshStandardMaterial, Vector3 } from 'three';
import type { ColonyObject, Lamp, Motion, ObjectDefinition, ParameterValues } from '../../contract';
import { FIVE, GROWN, type Stature, TEN } from '../../body/stature.ts';
import { lerp } from '../../kit/shapes';
import { fitTo } from '../person/fit';
import { createStance, ROUND_SECONDS } from '../person/poses';
import { type Frames, type Pose, solvePose } from '../person/rig';
import { SkinBin } from '../person/skin-bin';

/** Who is drawn. Children have bones of their own, and the old have those of the grown. */
export type Age = 'grown' | 'five' | 'ten' | 'old';
/** In the order of the versions in `src/view/figures.ts`. */
export const AGES: readonly Age[] = ['grown', 'five', 'ten', 'old'];
const STATURE: Record<Age, Stature> = { grown: GROWN, five: FIVE, ten: TEN, old: GROWN };

/** What a look gets to put its parts on. */
export interface Sculpt {
  /**
   * Parts go into these groups, and the page draws each in its own way:
   * - `canvas`, `hard`, `fittings`: matt, half matt, and a little metallic, in the colors of the paint.
   * - `cloth`, `own`, `skin`, `hair`: paint is a share of a color that comes with each copy, and
   *   white is all of it. `cloth` takes the dye of the household, and `own` the color of the clothes
   *   that this person wears at home. Skin and hair are lit like a room, by day and by the lamp.
   * - `inside`: what only the lamp of the helmet lights. `glow`: that lamp. `glass`: clear panes.
   */
  bin: SkinBin;
  /** The bones of a grown person in the pose in which everything is sculpted, for all ages. */
  rest: Frames;
  age: Age;
  stature: Stature;
  random: () => number;
}

/** In the space of the head: where the lamp of the helmet shines from. */
const HEAD_LAMP = new Vector3(0.015, 0.105, 0.235);
const LAMP_LIGHT = new Color(1, 0.86, 0.7);

/** A figure that can be put into any pose. */
export interface PosedObject extends ColonyObject {
  show: (pose: Pose) => void;
  stature: Stature;
}

const GROUPS = ['canvas', 'cloth', 'hard', 'fittings', 'skin', 'hair', 'own', 'inside'] as const;

export const figureOf = (
  id: string,
  title: string,
  sculpt: (on: Sculpt) => void,
): ObjectDefinition => ({
  id,
  title,
  radiusMeters: 0.75,
  heightMeters: 1.75,
  parameters: {
    age: { label: 'Grown, five, ten, old', min: 0, max: 3, step: 1, initial: 0 },
  },
  shots: {
    close: { position: [1.35, 1.35, 2.75], target: [0.02, 0.87, 0], fovDegrees: 40 },
    whole: { position: [1.35, 1.35, 2.75], target: [0.02, 0.87, 0], fovDegrees: 40 },
    face: { position: [0.24, 1.58, 0.82], target: [-0.01, 1.565, 0.03], fovDegrees: 28 },
    back: { position: [-1.2, 1.45, -2.4], target: [0, 0.9, 0], fovDegrees: 40 },
  },
  build: ({ surfaces, random, nightness }, values: ParameterValues): PosedObject => {
    const age = AGES[Math.round(values.age ?? 0)] ?? 'grown';
    const stature = STATURE[age];
    const stance = createStance('walk', 0.014, random);
    const rest = solvePose(stance.sculptAt);
    const bones = solvePose(stance.sculptAt, stature);
    const bin = new SkinBin(
      rest,
      0.5,
      stature === GROWN ? undefined : fitTo(stature, rest, bones),
    );
    sculpt({ bin, rest, age, stature, random });

    const open = { vertexColors: true, side: DoubleSide } as const;
    const room = {
      position: HEAD_LAMP.clone().multiplyScalar(stature.helmet).applyMatrix4(bones.head),
      color: LAMP_LIGHT,
      intensity: lerp(0.22, 1, nightness) * 0.62,
    };
    const materials: Record<(typeof GROUPS)[number], MeshStandardMaterial> = {
      canvas: surfaces.createSurface({ ...open, roughness: 0.88, dust: 0.2 }),
      cloth: surfaces.createSurface({ ...open, roughness: 0.88, dust: 0 }),
      hard: surfaces.createSurface({ ...open, roughness: 0.55, metalness: 0.05, dust: 0.15 }),
      fittings: surfaces.createSurface({ ...open, roughness: 0.36, metalness: 0.5, dust: 0.1 }),
      skin: surfaces.createSurface({ ...open, roughness: 0.6, dust: 0 }),
      hair: surfaces.createSurface({ ...open, roughness: 0.7, dust: 0 }),
      own: surfaces.createSurface({ ...open, roughness: 0.9, dust: 0 }),
      inside: surfaces.createSurface({ ...open, roughness: 0.7, dust: 0, room }),
    };
    const root = new Group();
    root.add(...bin.skeleton.bones);
    for (const group of GROUPS)
      if (bin.has(group)) root.add(bin.mesh(group, materials[group]));
    if (bin.has('glow')) root.add(bin.mesh('glow', surfaces.createGlow(LAMP_LIGHT, 1.6), false));
    if (bin.has('glass'))
      root.add(bin.mesh('glass', surfaces.createGlass({ opacity: 0.06, dust: 0.05 }), false));

    const lamp: Lamp = {
      position: new Vector3(0, 0.2, 0.13).multiplyScalar(stature.helmet).applyMatrix4(bones.head),
      target: new Vector3(0, -1.1, 0.95).applyMatrix4(bones.head),
      halfAngle: 1.15,
      color: LAMP_LIGHT,
      intensity: 0.12,
      sizeMeters: 0.3,
    };
    const put = (pose: Pose): void => {
      bin.pose(solvePose(pose, stature));
    };
    put(stance.at(0));
    const walk: Motion = {
      seconds: ROUND_SECONDS,
      loops: true,
      pose: (seconds) => put(stance.at(seconds)),
    };
    const update = (seconds: number): void => put(stance.at(seconds));
    return { root, lamps: [lamp], update, motions: { walk }, show: put, stature };
  },
});
