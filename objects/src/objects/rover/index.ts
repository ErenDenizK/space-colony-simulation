import { Color, DoubleSide, Group, Vector3 } from 'three';
import type { ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import { addCab } from './cab';
import { addChassis, addStep, addSuspension, addTowHook } from './chassis';
import { AXLE_HEIGHT, FRONT_AXLE, loadShape, REAR_AXLE, sinkMeters, TRACK_HALF } from './form';
import { addGroundContact } from './ground';
import { addInterior, CAB_LAMP } from './interior';
import { addHeadlights, headBeams, roverLamps } from './lights';
import { addLoad, addRoofPad } from './load';
import { addSpare } from './spare';
import { addSpine, createCoverMap, createSeamGlow, mapCover } from './spine';
import { addWheel, groundBelowAxle } from './wheel';

const WARM = new Color(1, 0.66, 0.36);

/**
 * The crate of the house on wheels: a hard cab with its door in a deep frame, a load under a quilted
 * cover, and one dark spar that runs up the ridge of the load and bends over the door as a lantern.
 */
export const definition: ObjectDefinition = {
  id: 'rover',
  title: 'Rover',
  radiusMeters: 3.1,
  heightMeters: 3.9,
  parameters: {
    load: { label: 'Load', min: 0, max: 1, step: 0.05, initial: 0.8 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.4 },
    lit: { label: 'Lights', min: 0, max: 1, step: 0.05, initial: 1 },
    steer: { label: 'Steering (radians)', min: -0.2, max: 0.2, step: 0.01, initial: 0.12 },
  },
  shots: {
    close: { position: [5.7, 2.2, 3.0], target: [1.72, 1.72, 0.3], fovDegrees: 38 },
    wheel: { position: [3.2, 0.85, 3.9], target: [1.95, 0.62, 1.2], fovDegrees: 36 },
    rear: { position: [-6.2, 2.0, 3.2], target: [-1.8, 1.3, 0], fovDegrees: 40 },
    inside: { position: [3.55, 2.2, 0.5], target: [0.9, 1.75, -0.1], fovDegrees: 50 },
  },
  build: ({ surfaces, random, nightness, footing }, values) => {
    const { load, wear, dust, lit, steer } = values as Record<
      'load' | 'wear' | 'dust' | 'lit' | 'steer',
      number
    >;
    const parts = new PartBin();
    const shape = loadShape(load);
    const seed = random() * 6;
    addCab(parts);
    addInterior(parts, random);
    addRoofPad(parts, seed + 2);
    const cover = addLoad(parts, shape, { seed, wear, patchAt: random() });
    addSpine(parts, shape, cover);
    addChassis(parts);
    addStep(parts);
    addTowHook(parts);
    addHeadlights(parts);
    const groundBelow = groundBelowAxle(footing);
    for (const x of [FRONT_AXLE, REAR_AXLE])
      for (const side of [-1, 1] as const) {
        const turn = x > 0 ? steer : 0;
        addSuspension(parts, { x, side, steer: turn }, wear);
        addWheel(parts, {
          center: new Vector3(x, AXLE_HEIGHT, side * TRACK_HALF),
          outward: new Vector3(0, 0, side).applyAxisAngle(new Vector3(0, 1, 0), turn),
          groundBelow,
          roll: random() * Math.PI,
          dust,
          wear,
        });
      }
    addSpare(parts, { roll: random() * Math.PI, dust: dust * 0.4, wear: wear * 0.5 });
    addGroundContact(parts, footing, steer, seed);

    const root = new Group();
    // Everything that rolls stands a little in the ground. What belongs to the ground does not.
    const sink = sinkMeters(footing);
    const vehicle = new Group();
    vehicle.position.y = -sink;
    root.add(vehicle, contactMesh(parts));
    const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
    const glow = lit * (0.25 + 0.75 * nightness);
    const hard = surfaces.createSurface({
      ...base,
      roughness: 0.62,
      metalness: 0.05,
      dust: dust * 0.9,
      dustBandMeters: 0.45,
      variation: 0.25,
    });
    const canvas = {
      ...base,
      roughness: 0.86,
      dust: dust * 0.8,
      dustBandMeters: 0.6,
      variation: 0.18,
    };
    vehicle.add(
      parts.mesh('canvas', surfaces.createSurface(canvas)),
      mapCover(
        parts.mesh(
          'cover',
          surfaces.createSurface({
            ...canvas,
            emissive: new Color(1, 1, 1),
            emissiveMap: createCoverMap(),
            emissiveIntensity: 1.25 * lit * nightness,
          }),
        ),
        shape,
      ),
      parts.mesh('hard', hard),
      parts.mesh('grip', hard),
      parts.mesh(
        'room',
        surfaces.createSurface({
          ...base,
          roughness: 0.75,
          dust: 0,
          room: {
            position: CAB_LAMP,
            color: WARM,
            intensity: (0.35 + 0.65 * lit) * (1.2 - 0.35 * nightness),
          },
        }),
      ),
      parts.mesh(
        'fittings',
        surfaces.createSurface({ ...base, roughness: 0.38, metalness: 0.55, dust: dust * 0.6 }),
      ),
      parts.mesh(
        'dish',
        surfaces.createSurface({
          ...base,
          roughness: 0.3,
          dust: 0,
          emissive: new Color(1, 0.86, 0.66),
          emissiveIntensity: 1.5 * lit * nightness,
        }),
      ),
      parts.mesh(
        'headlight',
        surfaces.createGlow(new Color(1, 0.88, 0.7), 0.3 + 5 * lit * nightness),
        false,
      ),
      parts.mesh('lantern', surfaces.createGlow(new Color(1, 0.8, 0.54), 0.3 + 3.6 * glow), false),
      parts.mesh('cabGlow', surfaces.createGlow(new Color(1, 0.8, 0.56), 0.4 + 2.6 * lit), false),
      parts.mesh('tail', surfaces.createGlow(new Color(1, 0.13, 0.06), 0.12 + 1.6 * glow), false),
      parts.mesh('glass', surfaces.createGlass({ dust: 0.05 + dust * 0.25 }), false),
      createSeamGlow(surfaces, cover, 2.6 * lit * nightness),
    );
    if (lit * nightness > 0.02) vehicle.add(...headBeams(surfaces, 0.38 * lit * nightness));
    if (footing !== 'deck') {
      // Low walls of soil under a low sun: their shadows on themselves would only show the grid.
      const ground = parts.mesh('ground', surfaces.ground);
      ground.castShadow = false;
      root.add(ground);
    }
    return { root, lamps: roverLamps(lit, sink) };
  },
};
