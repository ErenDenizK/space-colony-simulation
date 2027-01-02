import { Color, DoubleSide, Group, Vector3 } from 'three';
import type { ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import { finishes } from '../../../../buildings/power-kit/materials';
import { addCrate, addVent, addWorkLamp, BAY_LAMP } from './crate';
import { CROWN, FEET, SHIFT_Z, WELL } from './form';
import { addMast, addRods } from './mast';
import { addPipes, addWellHead } from './pipes';
import { addRear } from './rear';

const WARM = new Color(1, 0.7, 0.4);

/**
 * Power from the hot rock below. The mast that drilled the well stayed as its roof. A pipe in a
 * quilted coat leads the heat to a turbine in a crate, and a second one leads the water back.
 */
export const definition: ObjectDefinition = {
  id: 'heat-well',
  title: 'Heat well',
  radiusMeters: 8.5,
  heightMeters: 14,
  parameters: {
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.4 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  shots: {
    close: { position: [-1.6, 1.8, 7.2], target: [-3, 1.7, 0.8], fovDegrees: 46 },
    crate: { position: [5.4, 1.75, 6.6], target: [3.4, 1.6, 0.8], fovDegrees: 46 },
    behind: { position: [6.5, 2.4, -10], target: [0, 2.6, 0], fovDegrees: 48 },
    cuttings: { position: [-8.2, 2.3, -7.4], target: [-4.4, 0.9, -1], fovDegrees: 50 },
    sixty: { position: [16, 1.7, 57], target: [0, 6, 0], fovDegrees: 26 },
  },
  build: ({ surfaces, nightness, footing }, values) => {
    const { wear = 0.4, dust = 0.4, lit = 1 } = values;
    const parts = new PartBin();
    addMast(parts, footing);
    addRods(parts, footing);
    addWellHead(parts, footing);
    addPipes(parts, footing);
    addCrate(parts, footing);
    addVent(parts);
    addRear(parts, footing);
    const work = addWorkLamp(parts, FEET[1].clone().lerp(CROWN, 0.335), WELL);
    const { canvas, hard, fittings } = finishes(surfaces, { wear, dust });
    const line = new Group();
    line.position.z = SHIFT_Z;
    const shift = new Vector3(0, 0, SHIFT_Z);
    // Nothing settles in the niche, and its own lamp lights it.
    const bay = surfaces.createSurface({
      vertexColors: true,
      color: 0xffffff,
      side: DoubleSide,
      roughness: 0.6,
      room: { position: BAY_LAMP, color: WARM, intensity: (0.2 + 0.8 * nightness) * lit },
    });
    line.add(
      parts.mesh('canvas', canvas),
      parts.mesh('screen', canvas),
      parts.mesh('hard', hard),
      parts.mesh('fittings', fittings),
      parts.mesh('bay', bay),
      parts.mesh('glow', surfaces.createGlow(WARM, (1 + nightness * 2.6) * lit), false),
      contactMesh(parts),
    );
    if (footing !== 'deck') line.add(parts.mesh('ground', surfaces.ground));
    const root = new Group();
    root.add(line);
    return {
      root,
      lamps: [
        {
          position: work.clone().add(shift),
          target: WELL.clone()
            .add(new Vector3(0, 0.6, 0))
            .add(shift),
          halfAngle: 1.1,
          color: WARM,
          intensity: 0.8 * lit * nightness,
          sizeMeters: 0.4,
        },
        {
          position: BAY_LAMP.clone().add(shift),
          target: BAY_LAMP.clone()
            .add(new Vector3(-0.2, -0.75, 0.75))
            .add(shift),
          halfAngle: 1.19,
          color: WARM,
          intensity: 0.5 * lit * nightness,
          sizeMeters: 0.4,
        },
      ],
    };
  },
};
