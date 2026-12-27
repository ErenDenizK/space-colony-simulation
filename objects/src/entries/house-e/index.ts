import { Color, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { loadModel } from '../../kit/models';

/** The pendant lamp over the table. `blender/house-e/build.py` bakes its shadows from this point. */
const PENDANT = new Vector3(0.35, 2.5, 0.05);
/** Small chambers with a lamp of their own; everything else shares the pendant. */
const CHAMBER_LAMPS: Record<string, Vector3> = {
  'room-lock': new Vector3(-3.7, 2.6, 1.55),
  'room-nook': new Vector3(3.55, 2.66, -0.78),
};
const LAMP_WHITE = new Color(1, 0.66, 0.36);

/** Rim of the two hooded lamps. It is the line on which the door and the window frame end, too. */
const HOOD_HEIGHT = 3.15;

const LAMPS: Lamp[] = [
  // The room: its light leaves through the window and draws the frame and the plant on the ground.
  // It hangs higher than the pendant, so that the patch begins at the deck and is seen whole.
  {
    position: new Vector3(0, 2.7, 0.1),
    target: new Vector3(0, 0, 5.4),
    halfAngle: 0.85,
    color: LAMP_WHITE,
    intensity: 3.6,
    sizeMeters: 0.14,
  },
  // The hooded lamp over the door grazes the door, the steps, and the first stones.
  {
    position: new Vector3(-3.2, HOOD_HEIGHT, 2.9),
    target: new Vector3(-3.1, 0, 3.7),
    halfAngle: 1.2,
    color: LAMP_WHITE,
    intensity: 1.05,
    sizeMeters: 0.1,
  },
  // The same lamp over the valves of the bottles.
  {
    position: new Vector3(3.475, HOOD_HEIGHT, 2.32),
    target: new Vector3(3.475, 1, 2.2),
    halfAngle: 1.2,
    color: LAMP_WHITE,
    intensity: 0.7,
    sizeMeters: 0.1,
  },
  // What the lit sand throws back up. It draws the front edge of the roof on a night without stars.
  {
    position: new Vector3(0.4, 0.3, 6.4),
    target: new Vector3(0.4, 3.6, 4.1),
    halfAngle: 1.2,
    color: LAMP_WHITE,
    intensity: 0.8,
    sizeMeters: 1,
  },
  // The skylight: a shaft of light in the haze behind the ridge, which gives the roof its outline.
  {
    position: new Vector3(0.275, 4.21, -2.88),
    target: new Vector3(0.275, 6.2, -5.1),
    halfAngle: 0.7,
    color: LAMP_WHITE,
    intensity: 1,
    sizeMeters: 0.3,
  },
];

/** Dust lies on the roof and the ground works, and hardly reaches what the roof shelters. */
const DUST: Record<string, { dust: number; dustBandMeters?: number; variation?: number }> = {
  tile: { dust: 0.3, dustBandMeters: 0.5, variation: 0.35 },
  coat: { dust: 0.1, dustBandMeters: 0.9, variation: 0.2 },
  earth: { dust: 0.18, dustBandMeters: 0.35, variation: 0.3 },
  shell: { dust: 0.06, dustBandMeters: 0.3, variation: 0.15 },
  steel: { dust: 0.22, dustBandMeters: 0.25, variation: 0.2 },
};

/** The terrain's own material, darkened by the contact shadows baked into the sand of the model. */
function createShadedGround(ground: MeshStandardMaterial): MeshStandardMaterial {
  const material = ground.clone();
  material.vertexColors = true;
  material.onBeforeCompile = (shader, renderer) => {
    ground.onBeforeCompile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      'diffuseColor.rgb *= vColor.rgb;\n#include <roughnessmap_fragment>',
    );
  };
  material.customProgramCacheKey = () => `${ground.customProgramCacheKey()}-shaded`;
  return material;
}

/** A quilted body under a thick shell of the ground it stands on, which rises out of the dune. */
export const definition: ObjectDefinition = {
  id: 'house-e',
  title: 'House under a shell',
  radiusMeters: 6.4,
  heightMeters: 5.5,
  shots: {
    close: { position: [1.35, 2.5, 4.35], target: [0, 2.2, 1.2], fovDegrees: 46 },
    door: { position: [-1.2, 2.3, 6.4], target: [-3.1, 1.9, 2.6], fovDegrees: 40 },
    ground: { position: [6.9, 1.2, 5.2], target: [4.2, 0.55, 1.6], fovDegrees: 40 },
    end: { position: [-8.6, 2.6, -1.6], target: [-4.4, 1.9, 0.6], fovDegrees: 46 },
    room: { position: [0.72, 2.52, 2.5], target: [-0.17, 2.03, -0.7], fovDegrees: 60 },
  },
  build: async ({ surfaces }) => {
    const root = await loadModel(`${import.meta.env.BASE_URL}models/house-e.glb`, surfaces, {
      room: { position: PENDANT, color: LAMP_WHITE, intensity: 1.35 },
      weathering: (name) => DUST[name] ?? { dust: 0.2 },
    });
    const shadedGround = createShadedGround(surfaces.ground);
    root.traverse((child) => {
      if (!(child instanceof Mesh) || !(child.material instanceof MeshStandardMaterial)) return;
      if (child.material === surfaces.ground) {
        child.material = shadedGround;
        return;
      }
      const lamp = CHAMBER_LAMPS[child.material.name];
      const surface = child.material.userData.surface as { roomLamp: { value: Vector3 } };
      if (lamp) surface.roomLamp.value = lamp;
    });
    return { root, lamps: LAMPS };
  },
};
