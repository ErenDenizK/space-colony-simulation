import { Color, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { ObjectDefinition } from '../../contract';
import { loadModel } from '../../kit/models';

/** Lamp positions match `MAIN_LAMP` and `SNUG_LAMP` in blender/house-d/build.py, where shade is baked. */
const MAIN_LAMP = new Vector3(-0.75, 2.42, 0.35);
const SNUG_LAMP = new Vector3(-4.35, 2.55, 0.25);
const LANTERN = new Vector3(3.62, 3.86, 0.62);
const LAMPLIGHT = new Color(1, 0.68, 0.39);

/** How each finish takes dust. Glossy paint sheds it, cloth keeps it. */
const WEATHERING: Record<string, { dust: number; dustBandMeters: number; variation: number }> = {
  paint: { dust: 0.38, dustBandMeters: 0.7, variation: 0.22 },
  metal: { dust: 0.3, dustBandMeters: 0.35, variation: 0.3 },
  cloth: { dust: 0.42, dustBandMeters: 0.5, variation: 0.2 },
  deck: { dust: 0.3, dustBandMeters: 0.3, variation: 0.25 },
};

/** A home made from the ship that brought its people: tank, parachute, fairing, and legs. */
export const definition: ObjectDefinition = {
  id: 'house-d',
  title: 'Made from the ship',
  radiusMeters: 6.6,
  heightMeters: 5.95,
  shots: {
    close: { position: [0.25, 2.2, 4.8], target: [-1.02, 1.96, 1.2], fovDegrees: 42 },
    door: { position: [5.0, 2.0, 5.6], target: [3.2, 1.9, 0.8], fovDegrees: 42 },
    ground: { position: [-2.9, 1.15, 5.6], target: [-4.55, 0.85, 1.6], fovDegrees: 42 },
    porthole: { position: [-3.3, 2.1, 4.1], target: [-3.8, 2.05, 0.6], fovDegrees: 34 },
    left: { position: [-9.6, 2.6, 2.6], target: [-5.6, 1.7, 0], fovDegrees: 50 },
    room: { position: [-1.5, 2.12, 2.75], target: [-0.95, 1.78, -0.6], fovDegrees: 56 },
  },
  build: async ({ surfaces }) => {
    const roomIntensity = 1.15;
    const root = await loadModel(`${import.meta.env.BASE_URL}models/house-d.glb`, surfaces, {
      room: { position: MAIN_LAMP, color: LAMPLIGHT, intensity: roomIntensity },
      weathering: (name) => WEATHERING[name] ?? {},
    });
    root.traverse((child) => {
      if (!(child instanceof Mesh) || !(child.material instanceof MeshStandardMaterial)) return;
      if (child.material.name.startsWith('glass') || child.material.transparent) {
        // The room is the reason to come closer, so its panes stay clearer than ordinary glass.
        child.material = surfaces.createGlass({ tint: 0xc9d6d2, opacity: 0.045, dust: 0.08 });
        return;
      }
      // The bedroom has its own lamp, so it cannot share the living room's material.
      if (child.material.name.startsWith('snug')) {
        surfaces.weather(child.material, {
          dust: 0,
          room: { position: SNUG_LAMP, color: LAMPLIGHT, intensity: roomIntensity * 0.7 },
        });
      }
    });
    return {
      root,
      lamps: [
        {
          // Behind the visible lamp, so that the plants stand in its beam and their shadows fall on
          // the yard, and so that the window's own frame does not outshine everything outside.
          position: new Vector3(-1.1, 2.88, -0.9),
          target: new Vector3(-1.0, 0.7, 4.5),
          halfAngle: 0.8,
          color: LAMPLIGHT,
          intensity: 10,
          sizeMeters: 0.07,
        },
        {
          position: new Vector3(2.72, 2.93, 1.83),
          target: new Vector3(2.9, 0, 2.6),
          halfAngle: 1.2,
          color: LAMPLIGHT,
          intensity: 0.7,
          sizeMeters: 0.1,
        },
        {
          position: LANTERN.clone(),
          target: new Vector3(3.45, 3.2, -1.3),
          halfAngle: 1.25,
          color: LAMPLIGHT,
          intensity: 1.7,
          sizeMeters: 0.1,
        },
        {
          position: SNUG_LAMP.clone(),
          target: new Vector3(-3.75, 1.4, 4),
          halfAngle: 0.7,
          color: LAMPLIGHT,
          intensity: 0.6,
          sizeMeters: 0.14,
        },
      ],
    };
  },
};
