import { Color, Group, Vector3 } from 'three';
import type { ObjectDefinition } from '../../objects/src/contract';
import { PartBin } from '../../objects/src/kit/shapes';
import { contactMesh } from '../../objects/src/kit/soft-parts';
import { finishes } from '../power-kit/materials';
import { addFence, addPost, addShield, addStays, addVessel } from './core';
import { addCollar, addRibs, addSheets } from './fan';
import { COLLAR, Fan } from './form';

const WARM = new Color(1, 0.7, 0.4);

/**
 * A reactor of about 40 kilowatts. The core sits in the ground behind a bank. Above it opens a
 * frill of folded radiators, and a line of stakes keeps people away from both.
 */
export const definition: ObjectDefinition = {
  id: 'reactor',
  title: 'Reactor',
  radiusMeters: 8,
  heightMeters: 9.8,
  parameters: {
    open: { label: 'Opening of the fan', min: 0.6, max: 1.15, step: 0.05, initial: 1 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.4 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  shots: {
    close: { position: [2.6, 2.6, 7.4], target: [0, 2.1, 0], fovDegrees: 46 },
    post: { position: [4.2, 1.7, 10.2], target: [0.9, 1.7, 3], fovDegrees: 44 },
    behind: { position: [-9, 2.4, -10], target: [0, 3.6, 0], fovDegrees: 46 },
    sixty: { position: [22, 1.7, 55], target: [0, 5, 0], fovDegrees: 24 },
  },
  build: ({ surfaces, nightness, footing }, values) => {
    const { open = 1, wear = 0.4, dust = 0.4, lit = 1 } = values;
    const fan = new Fan(open);
    const parts = new PartBin();
    addVessel(parts);
    addShield(parts, footing);
    addSheets(parts, fan);
    addRibs(parts, fan);
    addCollar(parts);
    addStays(parts, fan, footing);
    addFence(parts, footing);
    const post = addPost(parts, footing);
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
          // Below the frill: at night it stands there like a lit shell.
          position: new Vector3(0, COLLAR.height + 1.1, 0.35),
          target: new Vector3(-0.9, 7, -2),
          halfAngle: 1.19,
          color: WARM,
          intensity: 1.5 * lit * nightness,
          sizeMeters: 0.6,
        },
        {
          position: new Vector3(-0.5, COLLAR.height + 3, 0.2),
          target: new Vector3(-2, 7.5, -2.6),
          halfAngle: 1.19,
          color: WARM,
          intensity: 1.2 * lit * nightness,
          sizeMeters: 0.8,
        },
        {
          position: new Vector3(0.35, COLLAR.height - 0.35, 1.2),
          target: new Vector3(0.5, 0, 2.4),
          halfAngle: 1.15,
          color: WARM,
          intensity: 0.3 * lit * nightness,
          sizeMeters: 0.4,
        },
        {
          position: post.clone().add(new Vector3(0, 0.05, 0.1)),
          target: post.clone().add(new Vector3(0, -1.3, 0.7)),
          halfAngle: 1.15,
          color: WARM,
          intensity: 0.12 * lit * nightness,
          sizeMeters: 0.2,
        },
      ],
    };
  },
};
