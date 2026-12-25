import { Color, DoubleSide, Group, Vector3 } from 'three';
import type { ObjectDefinition } from '../../contract';
import { addCanvas, createSkylight } from './canvas';
import { createContactShade } from './contact';
import { addCrate, BAY_LAMP, DOOR_LAMP, LOCK_LAMP } from './crate';
import { PORTHOLE, WINDOW } from './form';
import { addCrateClamp, addFrame, HOOD_LAMP } from './frame';
import { PartBin } from './geometry';
import { addGround } from './ground';
import { addRoom, createLantern, LANTERN } from './room';
import { addWindows } from './window';

const WARM = new Color(1, 0.66, 0.36);

/**
 * Arrived folded: a hard crate landed, its front opened, and a canvas house was drawn out of it
 * along a jointed spine until the end frame pulled it tight.
 */
export const definition: ObjectDefinition = {
  id: 'house-b',
  title: 'Arrived folded',
  radiusMeters: 6.4,
  heightMeters: 5,
  shots: {
    close: { position: [-0.1, 1.72, 5.0], target: [-1.3, 1.5, 1.4], fovDegrees: 42 },
    door: { position: [3.0, 1.75, 6.4], target: [4.35, 1.45, 2.2], fovDegrees: 42 },
    ground: { position: [-2.9, 0.75, 5.1], target: [-4.6, 0.55, 2.3], fovDegrees: 40 },
    room: { position: [-1.38, 1.7, 2.72], target: [-1.96, 1.4, -0.6], fovDegrees: 58 },
    end: { position: [-13.6, 2.4, 1.3], target: [-4.8, 2.3, 0], fovDegrees: 38 },
    foot: { position: [-8.2, 2.7, -4.6], target: [-4.8, 1.3, -1.6], fovDegrees: 40 },
    rear: { position: [-1.4, 2.2, -8.6], target: [-2.0, 2.0, -1.6], fovDegrees: 42 },
    side2: { position: [9.4, 1.75, 3.2], target: [5.4, 1.4, -0.1], fovDegrees: 40 },
    ridge: { position: [-0.6, 3.7, 4.4], target: [-2.3, 3.5, 0.4], fovDegrees: 44 },
    neck: { position: [2.0, 2.3, 5.2], target: [3.0, 2.2, 1.6], fovDegrees: 40 },
    hood: { position: [-10.2, 1.9, 3.4], target: [-5.1, 2.1, 0], fovDegrees: 42 },
    lacing: { position: [-3.4, 2.6, 5.2], target: [-4.7, 2.6, 1.6], fovDegrees: 36 },
  },
  build: ({ surfaces, random, nightness }) => {
    const parts = new PartBin();
    addCanvas(parts, random);
    addFrame(parts);
    addCrateClamp(parts);
    addCrate(parts);
    addWindows(parts);
    addRoom(parts);
    addGround(parts);

    const root = new Group();
    const base = { vertexColors: true, color: 0xffffff } as const;
    const canvas = surfaces.createSurface({
      ...base,
      roughness: 0.86,
      side: DoubleSide,
      dust: 0.3,
      dustBandMeters: 0.45,
      variation: 0.18,
      // The lit ridge spills a little light on the upper canvas and shines through the rest.
      ...(nightness > 0 && {
        room: { position: new Vector3(-2.7, 5.1, 0), color: WARM, intensity: 0.1 * nightness },
      }),
    });
    const shadowless = parts.mesh('shadowless', canvas);
    shadowless.castShadow = false;
    const rearRoof = parts.mesh('rearRoof', canvas);
    rearRoof.receiveShadow = false;
    const hard = surfaces.createSurface({
      ...base,
      roughness: 0.62,
      metalness: 0.05,
      side: DoubleSide,
      dust: 0.35,
      dustBandMeters: 0.4,
      variation: 0.25,
    });
    root.add(
      parts.mesh('canvas', canvas),
      shadowless,
      rearRoof,
      parts.mesh('hard', hard),
      // The pale lining of the porch takes the light of its lamp evenly, up to the hood itself.
      parts.mesh(
        'porch',
        surfaces.createSurface({
          ...base,
          roughness: 0.62,
          side: DoubleSide,
          dust: 0.35,
          dustBandMeters: 0.4,
          variation: 0.25,
          room: {
            position: DOOR_LAMP.clone().add(new Vector3(0, -0.22, -0.1)),
            color: new Color(1, 0.76, 0.48),
            intensity: 0.28 * nightness,
          },
        }),
      ),
      parts.mesh(
        'fittings',
        surfaces.createSurface({
          ...base,
          roughness: 0.38,
          metalness: 0.55,
          side: DoubleSide,
          dust: 0.25,
        }),
      ),
      createSkylight(surfaces, nightness),
      createLantern(surfaces),
      parts.mesh('glow', surfaces.createGlow(new Color(1, 0.8, 0.56), 1.5 + nightness * 3), false),
      parts.mesh(
        'room',
        surfaces.createSurface({
          ...base,
          roughness: 0.8,
          side: DoubleSide,
          dust: 0,
          room: { position: LANTERN, color: WARM, intensity: 1.45 - 0.4 * nightness },
        }),
      ),
      parts.mesh(
        'lock',
        surfaces.createSurface({
          ...base,
          roughness: 0.7,
          side: DoubleSide,
          dust: 0,
          room: { position: LOCK_LAMP, color: new Color(1, 0.8, 0.56), intensity: 1.1 },
        }),
      ),
      parts.mesh(
        'bay',
        surfaces.createSurface({
          ...base,
          roughness: 0.5,
          side: DoubleSide,
          dust: 0.12,
          room: {
            position: BAY_LAMP,
            color: new Color(1, 0.68, 0.38),
            intensity: 0.08 + 0.27 * nightness,
          },
        }),
      ),
      createContactShade(surfaces),
      parts.mesh('ground', surfaces.ground),
      parts.mesh('glass', surfaces.createGlass(), false),
    );

    return {
      root,
      lamps: [
        // A little in front of the lantern, so that the table does not stand in the light.
        {
          position: new Vector3(-1.45, 1.74, 0.62),
          target: new Vector3(WINDOW.center.x, 0.55, 3.4),
          halfAngle: 0.84,
          color: WARM,
          intensity: 3.4,
          sizeMeters: 0.08,
        },
        {
          position: DOOR_LAMP,
          // Tilted to the door, so that the edge of its cone does not cross the wall.
          target: new Vector3(DOOR_LAMP.x, 0.3, 1.25),
          halfAngle: 1.25,
          color: new Color(1, 0.76, 0.48),
          intensity: 1.5,
          sizeMeters: 0.2,
        },
        {
          position: HOOD_LAMP,
          target: new Vector3(-4.7, 1.0, 0),
          halfAngle: 1.1,
          color: WARM,
          intensity: 1.1,
          sizeMeters: 0.14,
        },
        {
          position: new Vector3(-0.6, 2.05, -0.35),
          target: new Vector3(PORTHOLE.center.x, 0.6, -3.6),
          halfAngle: 0.5,
          color: WARM,
          intensity: 1.5,
          sizeMeters: 0.1,
        },
      ],
    };
  },
};
