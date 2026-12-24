import { BoxGeometry, Color, Mesh, Vector3 } from 'three';
import type { ObjectDefinition } from '../../contract';

/** A plain stand-in that tests the stage. It is not an entry of the contest. */
export const definition: ObjectDefinition = {
  id: 'house-block',
  title: 'Stand-in block',
  radiusMeters: 6,
  heightMeters: 3.4,
  shots: { close: { position: [1.5, 1.6, 6.5], target: [0, 1.5, 3], fovDegrees: 40 } },
  build: ({ surfaces }) => {
    const wall = new Mesh(new BoxGeometry(9, 3.2, 6), surfaces.createSurface({ color: 0xd8d2c6 }));
    wall.position.y = 1.6;
    const window_ = new Mesh(new BoxGeometry(2, 1.1, 0.1), surfaces.createGlow(0xffc27a, 2));
    window_.position.set(0, 1.6, 3.02);
    wall.castShadow = wall.receiveShadow = true;

    const root = wall.clone();
    root.position.set(0, 1.6, 0);
    window_.position.set(0, 0, 3.02);
    root.add(window_);
    return {
      root,
      lamps: [
        {
          position: new Vector3(0, 1.8, 3.1),
          target: new Vector3(0, 0, 6),
          halfAngle: 1,
          color: new Color(1, 0.7, 0.4),
          intensity: 1,
        },
      ],
    };
  },
};
