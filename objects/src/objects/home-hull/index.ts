import type { Object3D } from 'three';
import type { ObjectDefinition } from '../../contract';
import { HOME_PARAMETERS, type HomeDescription, type HomeModule } from '../../homes/description';
import { buildBorn } from './born';
import { buildLanded } from './landed';

/**
 * A home for people whose world hangs in the air. Every kilogram has to be carried, so it is ribs
 * and a stretched skin, as light as a boat, and tied down against tilt and wind. Whoever came by
 * ship lives in its tank. Whoever was born here lives in husks that hang like lanterns.
 */
export const definition: ObjectDefinition = {
  id: 'home-hull',
  title: 'Home, ribs and skin',
  radiusMeters: 7.5,
  heightMeters: 9.7,
  parameters: {
    ...HOME_PARAMETERS,
    size: { label: 'Room: small, usual, large', min: 0, max: 2, step: 1, initial: 1 },
    shape: { label: 'Plan: by seed, first, second', min: 0, max: 2, step: 1, initial: 0 },
    windows: { label: 'Small windows', min: 0, max: 2, step: 1, initial: 1 },
  },
  shots: {
    // Every plan has its window and door elsewhere. These fit the first plan of the landed house,
    // the next ones the first plan of the born one.
    close: { position: [-0.2, 2.9, 8.2], target: [-1.2, 2.4, 1], fovDegrees: 44 },
    window: { position: [-0.76, 2.58, 5.6], target: [-1.64, 2.43, 1.9], fovDegrees: 44 },
    door: { position: [5.2, 2.9, 8.4], target: [3.6, 2.2, 1.2], fovDegrees: 46 },
    back: { position: [-8.5, 3.6, -9], target: [0, 2.6, 0], fovDegrees: 48 },
    bornClose: { position: [0.9, 2.75, 7.4], target: [0, 2.5, 1], fovDegrees: 42 },
    bornWindow: { position: [0.88, 2.71, 6.47], target: [0, 2.56, 2.77], fovDegrees: 44 },
    bornDoor: { position: [6.6, 2.5, 6.8], target: [4.1, 1.9, 1.2], fovDegrees: 40 },
    nest: { position: [-7.6, 1.2, 4.2], target: [-4.3, 1.8, -0.6], fovDegrees: 42 },
    whole: { position: [6.5, 3.6, 16.5], target: [0, 3.1, 0], fovDegrees: 42 },
  },
  build: (context, values) => {
    const isSecond = isSecondShape(context.random(), values.shape);
    const { built, description } =
      (values.hands ?? 0) >= 0.5
        ? buildBorn(context, values, isSecond)
        : buildLanded(context, values, isSecond);
    descriptions.set(built.root, description);
    return built;
  },
};

/** What a home is follows from its seed, so its description is kept with what was built. */
const descriptions = new WeakMap<Object3D, HomeDescription>();

export const describeHome: HomeModule['describeHome'] = ({ root }) => {
  const description = descriptions.get(root);
  if (!description) throw new Error('This home was not built here');
  return description;
};

/** `shape` chooses between the two plans. At 0 the seed does, and neighbors in the list differ. */
function isSecondShape(draw: number, shape = 0): boolean {
  return shape > 0 ? shape >= 1.5 : Math.floor(draw * 15) % 2 === 1;
}
