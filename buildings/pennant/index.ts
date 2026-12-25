import { Group } from 'three';
import type { ObjectDefinition } from '../../objects/src/contract';
import { PartBin } from '../../objects/src/kit/shapes';
import { contactMesh } from '../../objects/src/kit/soft-parts';
import { withMotions } from '../motion';
import { nearFinishes } from '../lookout-bench/materials';
import { addPole, HOIST } from './pole';
import { addStreamer, FlyingStreamer } from './streamer';

/** Below this, the wind does not lift the cloth, and nothing moves. */
const LEAST_LIFT = 0.05;

/**
 * A streamer on a pole. It tells what the wind does before anybody opens a door. The wind comes
 * from +z, as it does for the turbines, so the cloth flies toward -z.
 */
export const definition: ObjectDefinition = {
  id: 'pennant',
  title: 'Pennant',
  radiusMeters: 2.3,
  heightMeters: 3.45,
  parameters: {
    lift: { label: 'Wind', min: 0, max: 1, step: 0.05, initial: 0.75 },
    moment: { label: 'Moment', min: 0, max: 1, step: 0.05, initial: 0 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.3 },
  },
  shots: {
    close: { position: [-2.4, 2.3, 0.6], target: [0, 2.9, -0.7], fovDegrees: 42 },
    side: { position: [-4.6, 1.7, -0.6], target: [0, 1.9, -0.6], fovDegrees: 46 },
    along: { position: [-1.6, 1.7, 5], target: [0, 1.9, -0.6], fovDegrees: 46 },
    foot: { position: [-1.3, 1.2, 1.5], target: [0, 0.6, 0], fovDegrees: 50 },
    fifteen: { position: [-15, 1.7, 0.5], target: [0, 1.7, -0.5], fovDegrees: 40 },
  },
  build: ({ surfaces, footing }, values) => {
    const { lift = 0.75, moment = 0, wear = 0.4, dust = 0.3 } = values;
    const parts = new PartBin();
    addPole(parts, footing);
    const turn = moment * Math.PI * 2;
    const cloth = new PartBin();
    addStreamer(cloth, HOIST, lift, turn);
    const { canvas, hard, fittings } = nearFinishes(surfaces, { wear, dust });
    const root = new Group();
    const hanging = cloth.mesh('canvas', canvas);
    const streamer = lift > LEAST_LIFT ? new FlyingStreamer(HOIST, lift, turn) : null;
    if (streamer) streamer.hangIn(root, hanging);
    else root.add(hanging);
    root.add(parts.mesh('hard', hard), parts.mesh('fittings', fittings), contactMesh(parts));
    if (footing !== 'deck') root.add(parts.mesh('ground', surfaces.ground));
    if (!streamer) return { root };
    return withMotions(
      { root },
      {
        // One wave. The wind says how many of them pass in a second.
        fly: {
          seconds: 1,
          loops: true,
          pose: (seconds) => streamer.pose(turn + seconds * Math.PI * 2),
        },
      },
    );
  },
};
