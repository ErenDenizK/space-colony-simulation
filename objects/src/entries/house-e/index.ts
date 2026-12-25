import { Color, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { loadModel } from '../../kit/models';

/** The pendant lamp over the table. `blender/house-e/build.py` bakes its shadows from this point. */
const PENDANT = new Vector3(0.35, 2.5, 0.05);
const LAMP_WHITE = new Color(1, 0.66, 0.36);

const LAMPS: Lamp[] = [
  // The room: its light leaves through the window and draws the plant and the frame on the ground.
  {
    // A little behind the pendant, so that the reveal does not outshine the ground.
    position: new Vector3(0, 2.47, -0.35),
    target: new Vector3(0, 1.15, 5),
    halfAngle: 0.6,
    color: LAMP_WHITE,
    intensity: 6,
    sizeMeters: 0.14,
  },
  // The hooded lamp over the door grazes the door, the steps, and the first stones.
  {
    position: new Vector3(-3.2, 3.16, 2.84),
    target: new Vector3(-3.1, 0, 3.9),
    halfAngle: 1.05,
    color: LAMP_WHITE,
    intensity: 1.3,
    sizeMeters: 0.1,
  },
  // The gap between body and roof: a lamp on top of the body turns the roof into a lampshade.
  {
    position: new Vector3(1.2, 3.72, -0.25),
    target: new Vector3(4.6, 4.3, 0.3),
    halfAngle: 1.22,
    color: LAMP_WHITE,
    intensity: 2.6,
    sizeMeters: 0.2,
  },
  // The lantern over the bench, where people take off their boots.
  {
    position: new Vector3(3.42, 2.83, 3.05),
    target: new Vector3(3.5, 1, 2.35),
    halfAngle: 1.22,
    color: LAMP_WHITE,
    intensity: 0.75,
    sizeMeters: 0.12,
  },
];

/** Dust lies on the roof and the ground works, and hardly reaches what the roof shelters. */
const DUST: Record<string, { dust: number; dustBandMeters?: number; variation?: number }> = {
  tile: { dust: 0.1, dustBandMeters: 0.4, variation: 0.3 },
  coat: { dust: 0.1, dustBandMeters: 0.9, variation: 0.2 },
  shell: { dust: 0.06, dustBandMeters: 0.3, variation: 0.15 },
  steel: { dust: 0.4, dustBandMeters: 0.25, variation: 0.2 },
};

/** A quilted body on short legs under a separate roof made of the ground it stands on. */
export const definition: ObjectDefinition = {
  id: 'house-e',
  title: 'House under a second roof',
  radiusMeters: 6.4,
  heightMeters: 5.5,
  shots: {
    close: { position: [1.35, 2.5, 4.35], target: [0, 2.2, 1.2], fovDegrees: 46 },
    door: { position: [-1.2, 2.3, 6.4], target: [-3.1, 1.9, 2.6], fovDegrees: 40 },
    ground: { position: [6.9, 1.2, 5.2], target: [4.2, 0.55, 1.6], fovDegrees: 40 },
    room: { position: [0.72, 2.52, 2.5], target: [-0.17, 2.03, -0.7], fovDegrees: 60 },
  },
  build: async ({ surfaces }) => {
    const root = await loadModel(`${import.meta.env.BASE_URL}models/house-e.glb`, surfaces, {
      room: { position: PENDANT, color: LAMP_WHITE, intensity: 1.35 },
      weathering: (name) => DUST[name] ?? { dust: 0.2 },
    });
    return { root, lamps: LAMPS };
  },
};
