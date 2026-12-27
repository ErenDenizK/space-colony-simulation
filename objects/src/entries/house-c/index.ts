import { Color, Group, Mesh, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ObjectDefinition } from '../../contract';
import { buildRoom, LANTERN, WINDOW_LAMP } from './room';
import { buildFillGeometry, buildShellGeometry, planShell } from './shell';
import { buildDriftGeometry, buildPavingGeometry } from './site';
import { buildVessel } from './vessel';

/** One printed line that starts on the ground, winds once around the home, and ends on top. */
export const definition: ObjectDefinition = {
  id: 'house-c',
  title: 'Wound house',
  radiusMeters: 6.2,
  heightMeters: 4.6,
  shots: {
    close: { position: [-0.8, 1.72, 5.4], target: [-2.05, 1.5, 2], fovDegrees: 46 },
    door: { position: [1.3, 1.7, 7.4], target: [2.75, 1.45, 2.4], fovDegrees: 44 },
    ground: { position: [6.6, 1.5, 7.6], target: [4.6, 0.3, 3.8], fovDegrees: 38 },
    room: { position: [-1.75, 1.62, 3.05], target: [-2.3, 1.35, 0], fovDegrees: 62 },
  },
  build: (context) => {
    const { surfaces, nightness } = context;
    const root = new Group();
    const plan = planShell();
    // The wall is the ground of the place, baked and bound, so it takes its color from the dust.
    const dust = surfaces.world.worldDust.value;
    const wallColor = dust.clone().lerp(new Color(0.74, 0.69, 0.6), 0.74);
    const shell = new Mesh(
      mergeGeometries([buildShellGeometry(plan), buildPavingGeometry(plan)]),
      surfaces.createSurface({
        color: wallColor,
        roughness: 0.9,
        vertexColors: true,
        dust: 0.4,
        dustBandMeters: 0.35,
        variation: 0.2,
        variationMeters: 2.4,
      }),
    );
    shell.castShadow = shell.receiveShadow = true;
    const fill = new Mesh(
      mergeGeometries([buildFillGeometry(plan), buildDriftGeometry(plan)]),
      surfaces.ground,
    );
    fill.castShadow = fill.receiveShadow = true;
    const vessel = buildVessel(context, plan);
    root.add(shell, fill, vessel.group, buildRoom(context, 1 + nightness * 0.1));
    return {
      root,
      lamps: [
        ...vessel.lamps,
        {
          position: LANTERN.clone().add(new Vector3(0, 0.1, 0.06)),
          target: new Vector3(-1.95, 2.9, 3),
          halfAngle: 0.95,
          color: new Color(1, 0.62, 0.32),
          intensity: 0.45,
        },
        {
          position: WINDOW_LAMP.clone(),
          target: new Vector3(-2.1, 0.3, 5.2),
          halfAngle: 1,
          color: new Color(1, 0.68, 0.38),
          intensity: 5,
          sizeMeters: 0.06,
        },
      ],
    };
  },
};
