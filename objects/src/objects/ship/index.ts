import { Color, DoubleSide, FrontSide, Group, Vector3 } from 'three';
import type { ObjectDefinition } from '../../contract';
import { lerp, PartBin } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import { addCabin, DOOR_LAMP, WINDOW } from './cabin';
import { addCloak, createCloth } from './cloak';
import { addCargo, cargoOf } from './crates';
import { addEngines } from './engines';
import { addScour } from './ground';
import { addLegs } from './legs';
import { addRoom, ROOM_LAMP } from './room';
import { FRONT_Z, OUTER_X, UPPER_BOTTOM } from './layout';
import { addSpine, WORK_LAMP } from './spine';
import { addStair } from './stair';

const WARM = new Color(1, 0.66, 0.36);

/**
 * The ship that brings the crates. Two stacks hang on one dark spine; the quilted heat shield that
 * wrapped them is unlaced, rolled up, and drawn back over one shoulder like a cloak.
 */
export const definition: ObjectDefinition = {
  id: 'ship',
  title: 'Landing ship',
  radiusMeters: 7.4,
  heightMeters: 13.1,
  parameters: {
    cargo: { label: 'Cargo still aboard', min: 0, max: 1, step: 0.1, initial: 0.7 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.1, initial: 0.5 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.1, initial: 0.5 },
    lit: { label: 'Lights', min: 0, max: 1, step: 0.1, initial: 1 },
  },
  shots: {
    close: { position: [6.75, 4.35, 6.2], target: [2.62, 3.95, 0.9], fovDegrees: 38 },
    foot: { position: [7.7, 1.35, 6.1], target: [4.35, 0.85, 2.2], fovDegrees: 38 },
    engine: { position: [-3.0, 0.34, 4.1], target: [-1.0, 1.5, 0], fovDegrees: 44 },
    cargo: { position: [-1.2, 4.6, 8.4], target: [-1.9, 4.5, 1.8], fovDegrees: 40 },
  },
  build: ({ surfaces, random, nightness, footing }, values) => {
    const { cargo = 0.7, wear = 0.5, dust = 0.5, lit = 1 } = values;
    const parts = new PartBin();
    const load = cargoOf(cargo);
    addSpine(parts, (side, y) => {
      if (y < UPPER_BOTTOM) return side > 0 || load.lowerLeft;
      return side > 0 ? load.upperRight : load.upperLeft;
    });
    addCloak(parts, wear, random());
    addCargo(parts, load);
    addCabin(parts);
    addRoom(parts);
    addStair(parts, footing);
    addLegs(parts, footing);
    addEngines(parts, random());
    addScour(parts, footing, random);

    const root = new Group();
    const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
    const settle = 0.1 + 0.5 * dust;
    const hard = surfaces.createSurface({
      ...base,
      roughness: 0.62,
      metalness: 0.05,
      dust: settle,
      dustBandMeters: 0.4 + dust * 0.5,
      variation: 0.15 + 0.3 * wear,
    });
    const canvas = surfaces.createSurface({
      ...base,
      roughness: 0.86,
      dust: settle * 0.8,
      dustBandMeters: 0.5,
      variation: 0.18,
    });
    // Seen from outside only: its far side must not take light at the outline.
    const roll = parts.mesh(
      'roll',
      surfaces.createSurface({
        ...base,
        side: FrontSide,
        roughness: 0.86,
        dust: settle * 0.8,
        variation: 0.18,
      }),
    );
    // Along the edge of its own shade the shadow map draws its rings as steps. Shading alone is smooth.
    roll.receiveShadow = false;
    root.add(
      roll,
      createCloth(surfaces, wear, settle * 0.8, lit * lerp(0.02, 1.25, nightness)),
      parts.mesh('canvas', canvas),
      parts.mesh('hard', hard),
      parts.mesh(
        'porch',
        surfaces.createSurface({
          ...base,
          roughness: 0.62,
          dust: settle,
          dustBandMeters: 0.4,
          room: {
            position: DOOR_LAMP,
            color: new Color(1, 0.76, 0.48),
            intensity: 0.28 * nightness * lit,
          },
        }),
      ),
      parts.mesh(
        'fittings',
        surfaces.createSurface({ ...base, roughness: 0.38, metalness: 0.55, dust: settle * 0.7 }),
      ),
      // Closed shells: with their far sides alone in the shadow map, they do not shade themselves.
      parts.mesh(
        'bell',
        surfaces.createSurface({
          ...base,
          side: FrontSide,
          roughness: 0.46,
          metalness: 0.45,
          dust: settle * 0.5,
        }),
      ),
      parts.mesh('soot', surfaces.createSurface({ ...base, roughness: 0.9, dust: settle * 0.5 })),
      parts.mesh(
        'room',
        surfaces.createSurface({
          ...base,
          roughness: 0.8,
          dust: 0,
          room: { position: ROOM_LAMP, color: WARM, intensity: 1.2 * lit },
        }),
      ),
      parts.mesh(
        'glow',
        surfaces.createGlow(new Color(1, 0.8, 0.56), (1.5 + nightness * 3) * lit),
        false,
      ),
      parts.mesh('glass', surfaces.createGlass(), false),
      contactMesh(parts),
    );
    if (footing === 'ice')
      root.add(
        parts.mesh('melt', surfaces.createSurface({ ...base, roughness: 0.14, dust: 0 }), true),
      );
    if (footing !== 'deck') {
      // Heaps a hand high would draw a hard line of shadow along their rims, where the plain starts.
      const ground = parts.mesh('ground', surfaces.ground);
      ground.castShadow = false;
      root.add(ground);
    }
    return {
      root,
      lamps: [
        {
          position: ROOM_LAMP.clone().add(new Vector3(0.1, -0.1, 0)),
          target: new Vector3(OUTER_X + 2.4, 0, WINDOW.z),
          halfAngle: 0.9,
          color: WARM,
          intensity: 2.6 * lit,
          sizeMeters: 0.1,
        },
        {
          position: DOOR_LAMP,
          target: new Vector3(DOOR_LAMP.x, 0.3, FRONT_Z + 1.2),
          halfAngle: 1.2,
          color: new Color(1, 0.76, 0.48),
          intensity: 2 * lit,
          sizeMeters: 0.2,
        },
        // The work light under the crane arm.
        {
          position: WORK_LAMP.position,
          target: WORK_LAMP.target,
          halfAngle: 0.62,
          color: new Color(1, 0.86, 0.68),
          intensity: 0.75 * lit,
          sizeMeters: 0.2,
        },
      ],
    };
  },
};
