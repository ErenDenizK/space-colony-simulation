import { Color, Group, Vector3 } from 'three';
import type { ObjectDefinition } from '../../objects/src/contract';
import { PartBin } from '../../objects/src/kit/shapes';
import { contactMesh } from '../../objects/src/kit/soft-parts';
import { finishes } from '../power-kit/materials';
import { BankForm } from './form';
import { addBox, addCables, addCrates, addTarp, addWorkLight } from './parts';

const WARM = new Color(1, 0.74, 0.46);

/** Power through the night: crates of cells below one tarp, and a box where their cables meet. */
export const definition: ObjectDefinition = {
  id: 'battery-bank',
  title: 'Battery bank',
  radiusMeters: 6.4,
  heightMeters: 3.1,
  parameters: {
    crates: { label: 'Crates', min: 3, max: 4, step: 1, initial: 4 },
    full: { label: 'Charge', min: 0, max: 1, step: 0.2, initial: 0.8 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.4 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  shots: {
    close: { position: [-5.2, 1.7, 5.6], target: [-3.1, 1, 1.2], fovDegrees: 46 },
    behind: { position: [6.5, 2.2, -7.5], target: [0, 1.2, 0], fovDegrees: 46 },
    sixty: { position: [18, 1.7, 57], target: [0, 1.6, 0], fovDegrees: 20 },
  },
  build: ({ surfaces, nightness, footing }, values) => {
    const { crates = 4, full = 0.8, wear = 0.4, dust = 0.4, lit = 1 } = values;
    const form = new BankForm(Math.round(crates));
    const parts = new PartBin();
    addCrates(parts, form, footing);
    addTarp(parts, form, footing);
    addCables(parts, form, footing);
    const box = addBox(parts, form, footing, Math.max(0.2, full));
    const work = addWorkLight(parts, form);
    const { canvas, hard, fittings } = finishes(surfaces, { wear, dust });
    const root = new Group();
    root.add(
      parts.mesh('canvas', canvas),
      parts.mesh('hard', hard),
      parts.mesh('fittings', fittings),
      parts.mesh('glow', surfaces.createGlow(WARM, (1 + nightness * 2.6) * lit), false),
      contactMesh(parts),
    );
    if (footing !== 'deck') root.add(parts.mesh('ground', surfaces.ground));
    return {
      root,
      lamps: [
        {
          position: work,
          target: work.clone().add(new Vector3(0.1, -1.5, -0.65)),
          halfAngle: 1.19,
          color: WARM,
          intensity: 1.1 * lit * nightness,
          sizeMeters: 0.5,
        },
        {
          position: box.clone().add(new Vector3(0.1, 0, 0.25)),
          target: box.clone().add(new Vector3(0.1, -1, 0.7)),
          halfAngle: 1.15,
          color: WARM,
          intensity: 0.06 * lit * nightness,
          sizeMeters: 0.3,
        },
      ],
    };
  },
};
