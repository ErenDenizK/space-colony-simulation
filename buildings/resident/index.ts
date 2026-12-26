import { Color, DoubleSide, Group, Matrix4, Vector3 } from 'three';
import type { ObjectDefinition } from '../../objects/src/contract';
import { PartBin } from '../../objects/src/kit/shapes';
import { RESIDENTS } from '../../src/view/objects/people.ts';
import { BODIES, fullOf, solve } from './body';
import { dress, type Put } from './clothes';
import { addHand } from './hands';
import { addHead, PIVOT } from './head';
import { sceneOf } from './poses';
import { addThing } from './things';

/** Groups that have no color of their own. The picture gives them the colors of a person. */
export const DYED = ['skin', 'hair', 'top', 'trousers'] as const;

/** Colors for the stage, where nobody in particular lives. */
const SAMPLE: Record<(typeof DYED)[number], number> = {
  skin: 0xb98362,
  hair: 0x35241b,
  top: 0x9c6b3a,
  trousers: 0x46535a,
};

/**
 * People at home, in soft clothes. They are sculpted like the crew in their suits, and dressed like
 * the house: quilts, knitted bands, and ochre only where a hand goes.
 */
export const definition: ObjectDefinition = {
  id: 'resident',
  title: 'Resident',
  radiusMeters: 0.7,
  heightMeters: 1.75,
  parameters: {
    version: { label: 'Figure', min: 0, max: RESIDENTS.length - 1, step: 1, initial: 0 },
    lit: { label: 'Light', min: 0, max: 1, step: 0.1, initial: 1 },
  },
  shots: {
    close: { position: [0.55, 1.5, 1.6], target: [0, 1.3, 0.05], fovDegrees: 34 },
  },
  build: ({ surfaces }, { version = 0 }) => {
    const { build } = RESIDENTS[Math.round(version)]!;
    const body = BODIES[build];
    const scene = sceneOf(Math.round(version), body);
    const frames = solve(body, { ...scene.trunk, arms: scene.arms, legs: scene.legs });
    const parts = new PartBin();
    const groups = new Set<string>();
    const put: Put = (group, geometry, paint) => {
      groups.add(group);
      parts.add(group, geometry, paint);
    };

    const { covered } = dress(put, body, frames, scene.outfit);
    const toDrawing = frames.head
      .clone()
      .multiply(new Matrix4().makeTranslation(-PIVOT.x, -PIVOT.y, -PIVOT.z))
      .invert();
    const throat = new Vector3(0, body.neckUp - 0.02, 0)
      .applyMatrix4(frames.chest)
      .applyMatrix4(toDrawing);
    addHead(put, body, scene.look, frames.head, throat, covered);
    for (const side of ['L', 'R'] as const)
      addHand(
        put,
        side,
        scene.grips[side],
        frames.hand[side],
        frames.arm[side],
        body.hand,
        Math.max(0.12, (scene.outfit.bare ?? 0) + 0.08),
        covered,
        fullOf(body),
      );
    for (const { thing, frame } of scene.things) addThing(put, thing, frame);

    const root = new Group();
    for (const group of groups) {
      const dye = SAMPLE[group as keyof typeof SAMPLE] as number | undefined;
      root.add(
        parts.mesh(
          group,
          surfaces.createSurface({
            vertexColors: true,
            side: DoubleSide,
            roughness: group === 'skin' ? 0.62 : 0.9,
            ...(dye !== undefined && { color: new Color(dye) }),
          }),
        ),
      );
    }
    return { root };
  },
};
