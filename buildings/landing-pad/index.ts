import { Color } from 'three';
import type { Lamp, ObjectDefinition } from '../../objects/src/contract';
import { PartBin } from '../../objects/src/kit/shapes';
import { dress } from '../hall-parts/dress';
import { addMats, polar } from './mats';
import { addLamps, addTrack, addWall, LAMP_ANGLES, lampAt } from './rim';

const WARM = new Color(1, 0.74, 0.44);

/**
 * Where ships come down. The middle is baked tiles, around them lie quilted mats that are tied to
 * each other, and a broken ring of bags holds back the grit.
 */
export const definition: ObjectDefinition = {
  id: 'landing-pad',
  title: 'Landing pad',
  radiusMeters: 16,
  heightMeters: 0.4,
  shots: {
    sixty: { position: [-18, 5, 57], target: [0, 0, 0], fovDegrees: 34 },
    hill: { position: [-22, 21, 80], target: [0, 0, 0], fovDegrees: 24 },
    above: { position: [0.1, 60, 6], target: [0, 0, 0], fovDegrees: 34 },
    close: { position: [-5.5, 1.75, 18.5], target: [0.5, 0, 10], fovDegrees: 50 },
    mats: { position: [6.4, 1.6, 13], target: [2, 0, 7], fovDegrees: 50 },
  },
  parameters: {
    scorch: { label: 'Landings', min: 0, max: 1, step: 0.05, initial: 0.7 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.6 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  build: (context, values) => {
    const { footing, nightness, random } = context;
    const { scorch = 0.7, wear = 0.6, dust = 0, lit = 1 } = values;
    const parts = new PartBin();
    addMats(parts, scorch, random);
    addWall(parts, footing, random);
    addLamps(parts);
    addTrack(parts);
    // Blasts blow it clean, and it has to stand out from the plain, so no dust lies here.
    const root = dress(parts, context, {
      dust,
      wear,
      rooms: {},
      glows: { glow: [new Color(1, 0.8, 0.54), lit * (1 + 2 * nightness)] },
    });
    const lamps: Lamp[] = LAMP_ANGLES.map((angle) => ({
      position: lampAt(angle),
      target: polar(8, angle, 0),
      halfAngle: 1.45,
      color: WARM,
      intensity: 1.4 * lit,
      sizeMeters: 0.3,
    }));
    return { root, lamps };
  },
};
