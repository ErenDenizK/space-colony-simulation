import { Color, DoubleSide, Group, type Object3D, Vector3 } from 'three';
import type { BuildContext, ColonyObject, Lamp, ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { addBerths, type Lit, type Pane } from './berths';
import { addCargo } from './cargo';
import { addHull } from './hull';
import { CLOAKS, cloakHeight, COMMON, MAST, RING_METERS } from './plan';
import { Veils } from './veils';
import type { Leaf } from '../../kit/hall/door';

const WARM = new Color(1, 0.72, 0.42);
const NEUTRAL = new Color(1, 0.9, 0.76);

export interface ShipDescription {
  lamps: Lit[];
  panes: Pane[];
}
const descriptions = new WeakMap<Object3D, ShipDescription>();
export function describeShip(root: Object3D): ShipDescription {
  const description = descriptions.get(root);
  if (!description) throw new Error('This ship was not built here');
  return description;
}

function dress(parts: PartBin, veils: Veils, { surfaces, footing }: BuildContext, lampOf: (name: string) => Vector3 | undefined, wear: number, leaf?: Leaf): Group {
  const root = new Group();
  const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
  const add = (name: string, material: Parameters<PartBin['mesh']>[1], shadows = true): void => {
    root.add(parts.mesh(name, material, shadows));
    leaf?.dress(name, material, shadows);
  };
  for (const name of Object.keys(parts.count())) {
    const lamp = lampOf(name);
    if (name === 'canvas') add(name, surfaces.createSurface({ ...base, roughness: 0.86, dust: 0.16, variation: 0.12 + 0.2 * wear }));
    else if (name === 'hard') add(name, surfaces.createSurface({ ...base, roughness: 0.62, metalness: 0.05, dust: 0.2, variation: 0.14 + 0.25 * wear }));
    else if (name === 'fittings') add(name, surfaces.createSurface({ ...base, roughness: 0.38, metalness: 0.55, dust: 0.1 }));
    else if (name === 'glass') add(name, surfaces.createGlass({ dust: 0.1 }), false);
    else if (name === 'ground') { if (footing !== 'deck') add(name, surfaces.ground); }
    else if (name === 'contact') continue;
    else if (name === 'doorlamp') add(name, surfaces.createGlow(NEUTRAL, 3), false);
    else if (lamp) add(name, surfaces.createSurface({ ...base, roughness: 0.8, dust: 0, room: { position: lamp, color: name === 'lock' ? NEUTRAL : WARM, intensity: 1 } }));
    else throw new Error(name);
  }
  root.add(...veils.meshes(surfaces, WARM, 2.4));
  if (leaf) root.add(leaf.hinge);
  return root;
}

export const definition: ObjectDefinition = {
  id: 'home-ship',
  title: 'Ship that people live in',
  radiusMeters: 12,
  heightMeters: 28.5,
  parameters: {
    piece: { label: 'Piece: whole, hull, wide cabins, narrow cabins, cargo', min: 0, max: 4, step: 1, initial: 0 },
    cargo: { label: 'Hold: full to empty', min: 0, max: 5, step: 1, initial: 0 },
    wear: { label: 'Worn', min: 0, max: 1, step: 0.05, initial: 0 },
  },
  shots: {
    close: { position: [7, 2.4, 17], target: [0.5, 4.6, 3], fovDegrees: 48 },
    whole: { position: [16, 3, 44], target: [1, 13, 0], fovDegrees: 40 },
    door: { position: [6.4, 3, 11.2], target: [2.6, 3, 4], fovDegrees: 46 },
    hold: { position: [-2.6, 2.4, 11.5], target: [-1.5, 3.4, 3], fovDegrees: 50 },
    windows: { position: [13, 14, 15], target: [2.4, 13.4, 1], fovDegrees: 34 },
    back: { position: [-30, 8, -30], target: [0, 13, 0], fovDegrees: 42 },
  },
  build: (context, values): ColonyObject => {
    const parts = new PartBin();
    const veils = new Veils();
    const wear = values.wear ?? 0;
    const piece = Math.round(values.piece ?? 0);
    const lamps: Lamp[] = [];
    if (piece === 2 || piece === 3) {
      const berths = addBerths(parts, veils, piece === 3 ? 'narrow' : 'wide', { wear, random: context.random });
      const root = dress(parts, veils, context, (name) => berths.lamps[Number(name.slice(5))]?.lamp, wear);
      descriptions.set(root, berths);
      return { root };
    }
    if (piece === 4) {
      const lamp = addCargo(parts, veils, Math.round(values.cargo ?? 0), context.random);
      const root = dress(parts, veils, context, () => lamp, wear);
      descriptions.set(root, { lamps: [{ room: 0, lamp }], panes: [] });
      return { root };
    }
    const hull = addHull(parts, veils, context, wear);
    const group = dress(parts, veils, context, (name) => (name === 'common' ? hull.common[0] : name === 'lock' ? hull.lock : undefined), wear, hull.leaf);
    if (piece === 0) {
      let foot = RING_METERS + cloakHeight(COMMON);
      for (const name of ['wide', 'narrow'] as const) {
        const own = new PartBin();
        const shades = new Veils();
        const berths = addBerths(own, shades, name, { wear, random: context.random });
        const upper = dress(own, shades, context, (n) => berths.lamps[Number(n.slice(5))]?.lamp, wear);
        upper.position.set(MAST.x, foot, MAST.z);
        group.add(upper);
        foot += cloakHeight(CLOAKS[name]);
      }
    }
    if (piece === 0) {
      const own = new PartBin();
      const lamps = new Veils();
      const lamp = addCargo(own, lamps, Math.round(values.cargo ?? 0), context.random);
      group.add(dress(own, lamps, context, () => lamp, wear));
    }
    return { root: group, lamps, motions: { door: hull.leaf.motion } };
  },
};
