import { Color, Group } from 'three';
import type { ObjectDefinition } from '../../objects/src/contract';
import { PartBin } from '../../objects/src/kit/shapes';
import { contactMesh } from '../../objects/src/kit/soft-parts';
import { v } from '../power-kit/plain';
import { PLACES } from './form';
import { addGround } from './ground';
import { addLantern } from './lantern';
import { nearFinishes } from './materials';
import { addPad } from './pad';
import { addMend, addSpar } from './spar';

const WARM = new Color(1, 0.66, 0.36);

/** A seat with a view of the town, made of what was left over. */
export const definition: ObjectDefinition = {
  id: 'lookout-bench',
  title: 'Bench at the lookout',
  radiusMeters: 1.5,
  heightMeters: 0.5,
  parameters: {
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.5 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.4 },
    lit: { label: 'Lantern', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  shots: {
    close: { position: [-1.5, 0.95, -1.7], target: [-0.35, 0.3, 0], fovDegrees: 42 },
    mend: { position: [1.5, 1.0, -1.6], target: [0.6, 0.3, 0], fovDegrees: 38 },
    behind: { position: [0.5, 1.7, -4.5], target: [0, 0.75, 0], fovDegrees: 40 },
    ahead: { position: [-1.6, 1.3, 3.2], target: [0, 0.3, 0], fovDegrees: 40 },
  },
  build: ({ surfaces, nightness, footing, random }, values) => {
    const { wear = 0.5, dust = 0.4, lit = 1 } = values;
    const parts = new PartBin();
    addSpar(parts);
    addMend(parts);
    addPad(parts, dust);
    const flame = addLantern(parts);
    addGround(parts, footing, PLACES, flame.x, random);
    const { canvas, hard, fittings } = nearFinishes(surfaces, { wear, dust });
    const root = new Group();
    root.add(
      parts.mesh('canvas', canvas),
      parts.mesh('hard', hard),
      parts.mesh('fittings', fittings),
      parts.mesh('glow', surfaces.createGlow(WARM, (0.8 + nightness * 1.8) * lit), false),
      contactMesh(parts),
    );
    if (footing !== 'deck') root.add(parts.mesh('ground', surfaces.ground));
    return {
      root,
      lamps: [
        {
          position: flame,
          target: v(flame.x, 0, 0),
          // The hood ends the light well before the trodden ground ends.
          halfAngle: 0.99,
          color: WARM,
          intensity: 0.07 * lit * nightness,
          sizeMeters: 0.12,
        },
      ],
    };
  },
};
