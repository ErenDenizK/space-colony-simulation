import { Color, DoubleSide, Group, Vector3 } from 'three';
import type { ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { addCrate, pilotLamp } from './crate';
import { RowForm } from './form';
import { addBrush, addCable, addFrames, addSpine, addStays } from './frame';
import { addBattens, addCloth, addFilm, addRoll, addStraps } from './sail';

const PILOT = new Color(1, 0.72, 0.42);

/**
 * One row of a field that feeds a settlement: a sail of film, drawn out of a crate along a spine
 * until its last frame pulled it tight. A field is a dozen of them.
 */
export const definition: ObjectDefinition = {
  id: 'solar-field',
  title: 'Solar sail',
  radiusMeters: 14.5,
  heightMeters: 4.9,
  parameters: {
    bays: { label: 'Bays', min: 16, max: 22, step: 1, initial: 21 },
    rolled: { label: 'Rolled up', min: 0, max: 0.7, step: 0.05, initial: 0 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.4 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  shots: {
    close: { position: [-1.5, 1.75, 5.6], target: [-3.6, 1.5, 0.6], fovDegrees: 44 },
    crate: { position: [14.6, 2.6, 6.4], target: [10.2, 1, 0.8], fovDegrees: 44 },
    rear: { position: [-9, 1.9, -9.5], target: [-4, 1.9, -0.5], fovDegrees: 46 },
    mast: { position: [-17.5, 2.2, 7.5], target: [-10.5, 2.1, 0], fovDegrees: 42 },
  },
  build: ({ surfaces, random, nightness, footing }, values) => {
    const { bays = 21, rolled = 0, wear = 0.4, dust = 0.4, lit = 1 } = values;
    const seed = random() * 10;
    const form = new RowForm({ bays, rolled });
    const parts = new PartBin();
    addFilm(parts, form, seed);
    addCloth(parts, form);
    addStraps(parts, form);
    addRoll(parts, form);
    addBattens(parts, form);
    addSpine(parts, form);
    addFrames(parts, form, footing, seed);
    addStays(parts, form, footing);
    addCable(parts, form);
    addBrush(parts, form);
    addCrate(parts, form, footing);

    const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
    const root = new Group();
    const cells = parts.mesh(
      'cells',
      surfaces.createSurface({ ...base, roughness: 0.24, dust: dust * 0.1, variation: 0.1 }),
    );
    // The film lies on its cloth. Its own shadow there would only be a flaw.
    cells.castShadow = false;
    root.add(
      cells,
      parts.mesh(
        'canvas',
        surfaces.createSurface({
          ...base,
          roughness: 0.86,
          dust: dust * 0.7,
          dustBandMeters: 0.5,
          variation: 0.18,
        }),
      ),
      parts.mesh(
        'hard',
        surfaces.createSurface({
          ...base,
          roughness: 0.62,
          metalness: 0.05,
          dust: dust * 0.8,
          dustBandMeters: 0.4,
          variation: 0.12 + wear * 0.35,
        }),
      ),
      parts.mesh(
        'fittings',
        surfaces.createSurface({ ...base, roughness: 0.38, metalness: 0.55, dust: dust * 0.5 }),
      ),
    );
    root.add(parts.mesh('glow', surfaces.createGlow(PILOT, (0.8 + nightness * 2.4) * lit), false));
    if (footing !== 'deck') root.add(parts.mesh('ground', surfaces.ground));
    const lamp = pilotLamp(form);
    return {
      root,
      lamps: [
        {
          position: lamp.clone().add(new Vector3(0, 0.02, 0.16)),
          target: new Vector3(lamp.x + 0.2, 0, lamp.z + 0.5),
          halfAngle: 1.15,
          color: PILOT,
          intensity: 0.16 * lit * nightness,
          sizeMeters: 0.1,
        },
      ],
    };
  },
};
