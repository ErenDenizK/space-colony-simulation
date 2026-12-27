import { type Group, type Material, Mesh, MeshStandardMaterial } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { SurfaceKit, SurfaceOptions } from './surfaces';

type Weathering = Parameters<SurfaceKit['weather']>[1];

/**
 * Loads a glTF file made by a script in `blender/` and gives its materials the colony's behavior.
 * The start of a Blender material's name decides what it becomes:
 *
 * - `ground`: the terrain's own material
 * - `glass`: clear glass with the material's color
 * - `glow`: left as it is, so set emission in Blender
 * - `room`: lit by the room lamp in `options.room`
 * - anything else: a surface with dust and variation
 */
export async function loadModel(
  url: string,
  surfaces: SurfaceKit,
  options: {
    room?: SurfaceOptions['room'];
    weathering?: (materialName: string) => Weathering;
  } = {},
): Promise<Group> {
  const { scene } = await new GLTFLoader().loadAsync(url);
  const adopted = new Map<Material, Material>();
  const adopt = (material: Material): Material => {
    const known = adopted.get(material);
    if (known) return known;
    let result = material;
    if (material instanceof MeshStandardMaterial) {
      const weathering = options.weathering?.(material.name) ?? {};
      if (material.name.startsWith('ground')) result = surfaces.ground;
      else if (material.name.startsWith('glass')) {
        result = surfaces.createGlass({ tint: material.color.clone() });
      } else if (material.name.startsWith('room')) {
        surfaces.weather(material, { dust: 0, ...weathering, room: options.room });
      } else if (!material.name.startsWith('glow')) surfaces.weather(material, weathering);
    }
    adopted.set(material, result);
    return result;
  };
  scene.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const mesh = child as Mesh<Mesh['geometry'], Material | Material[]>;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(adopt) : adopt(mesh.material);
    const isGlass = !Array.isArray(mesh.material) && mesh.material.transparent;
    mesh.castShadow = !isGlass;
    mesh.receiveShadow = !isGlass;
  });
  return scene;
}
