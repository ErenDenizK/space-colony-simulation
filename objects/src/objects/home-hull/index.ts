import type { ObjectDefinition } from '../../contract';
import { HOME_PARAMETERS, type HomeModule } from '../../homes/description';
import { buildBorn, describeBorn } from './born';
import { buildLanded, describeLanded } from './landed';

/**
 * A home for people whose world hangs in the air. Every kilogram has to be carried, so it is ribs
 * and a stretched skin, as light as a boat, and tied down against tilt and wind. Whoever came by
 * ship lives in its tank. Whoever was born here lives in husks that hang like lanterns.
 */
export const definition: ObjectDefinition = {
  id: 'home-hull',
  title: 'Home, ribs and skin',
  radiusMeters: 7,
  heightMeters: 9.7,
  parameters: {
    ...HOME_PARAMETERS,
    size: { label: 'Room: small, usual, large', min: 0, max: 2, step: 1, initial: 1 },
    windows: { label: 'Small windows', min: 0, max: 2, step: 1, initial: 1 },
  },
  shots: {
    // The two houses have their windows and doors in different places. These fit the landed one.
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
  build: (context, values) =>
    (values.hands ?? 0) >= 0.5 ? buildBorn(context, values) : buildLanded(context, values),
};

export const describeHome: HomeModule['describeHome'] = (_built, values) =>
  (values.hands ?? 0) >= 0.5 ? describeBorn(values) : describeLanded(values);
