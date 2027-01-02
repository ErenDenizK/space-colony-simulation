import { Color, Group, Vector3 } from 'three';
import { finishes } from '../../../../buildings/power-kit/materials';
import type { ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { boxLoop, contactMesh, contactShade } from '../../kit/soft-parts';
import { CRATES, RACK } from './form';
import { addCloth, addFoot, addFrame, addLadder } from './frame';
import { addGoods } from './goods';

export { CRATES, RACK } from './form';

const WARM = new Color(1, 0.72, 0.42);

/** An open shelf for what a town keeps, as full as its stores are. */
export const definition: ObjectDefinition = {
  id: 'stores-rack',
  title: 'Shelf for spare parts',
  radiusMeters: 3.4,
  heightMeters: 3.3,
  parameters: {
    crates: { label: 'Crates', min: 0, max: CRATES, step: 1, initial: CRATES },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.3 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  shots: {
    close: { position: [-3, 1.9, 6], target: [0, 1.4, 0], fovDegrees: 46 },
    behind: { position: [3.6, 1.9, -6.4], target: [0, 1.4, 0], fovDegrees: 46 },
    sixty: { position: [16, 8, 57], target: [0, 1.4, 0], fovDegrees: 14 },
  },
  build: ({ surfaces, nightness, footing }, values) => {
    const { crates = CRATES, wear = 0.4, dust = 0.3, lit = 1 } = values;
    const parts = new PartBin();
    addFrame(parts);
    addCloth(parts);
    addLadder(parts, footing);
    addGoods(parts, Math.round(crates));
    addFoot(parts, footing);
    contactShade(parts, boxLoop(new Vector3(), RACK.width, RACK.depth, 0.1), {
      reachMeters: 0.5,
      strength: 0.5,
      detail: 0.3,
      steps: 3,
    });
    const { canvas, hard } = finishes(surfaces, { wear, dust });
    const root = new Group();
    root.add(
      parts.mesh('canvas', canvas),
      parts.mesh('hard', hard),
      parts.mesh('glow', surfaces.createGlow(WARM, (0.8 + nightness * 1.8) * lit), false),
      contactMesh(parts),
    );
    if (footing !== 'deck') root.add(parts.mesh('ground', surfaces.ground));
    return {
      root,
      lamps: [-1.5, 1.5].map((x) => ({
        position: new Vector3(x, RACK.roof - 0.05, RACK.depth / 2 + 0.55),
        target: new Vector3(x, 1, 0),
        halfAngle: 1.25,
        color: WARM,
        intensity: 0.7 * lit * nightness,
        sizeMeters: 0.5,
      })),
    };
  },
};
