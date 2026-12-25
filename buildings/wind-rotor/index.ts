import { Group } from 'three';
import type { ObjectDefinition } from '../../objects/src/contract';
import { buildRotor } from './rotor';

/** The rotor of the wind turbine alone, so that a scene can turn it around its z axis. */
export const definition: ObjectDefinition = {
  id: 'wind-rotor',
  title: 'Rotor of the wind turbine',
  radiusMeters: 14,
  heightMeters: 14,
  parameters: {
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  shots: { close: { position: [3.5, 4, 8], target: [0.4, 2, 0], fovDegrees: 44 } },
  build: ({ surfaces, nightness }, { wear = 0.4, lit = 1 }) => {
    const { meshes, lamps } = buildRotor(surfaces, { wear, lit, nightness });
    const root = new Group();
    root.add(...meshes);
    return { root, lamps };
  },
};
