import { type PerspectiveCamera, Vector3 } from 'three';
import type { CameraShot, ObjectDefinition } from '../contract';

/** Shared viewpoints. They depend only on an object's size, so entries are framed alike. */
export function standardShots(definition: ObjectDefinition): Record<string, CameraShot> {
  const reach = Math.max(definition.radiusMeters, definition.heightMeters * 0.8);
  const middle = definition.heightMeters * 0.42;
  const place = (
    azimuthDegrees: number,
    distance: number,
    height: number,
    targetHeight: number,
    fovDegrees: number,
  ): CameraShot => {
    const azimuth = (azimuthDegrees * Math.PI) / 180;
    return {
      position: [Math.sin(azimuth) * distance, height, Math.cos(azimuth) * distance],
      target: [0, targetHeight, 0],
      fovDegrees,
    };
  };
  return {
    far: place(24, reach * 9 + 14, reach * 1.1 + 3, middle + reach * 0.75, 30),
    near: place(32, reach * 2.55 + 1.2, Math.max(1.7, definition.heightMeters * 0.62), middle, 40),
    side: place(100, reach * 2.6 + 1.2, Math.max(1.7, definition.heightMeters * 0.7), middle, 40),
    back: place(205, reach * 2.6 + 1.2, Math.max(1.9, definition.heightMeters * 0.9), middle, 40),
    above: place(38, reach * 2.6, reach * 2.6, middle * 0.6, 38),
  };
}

/** Height of the picture, in pixels, and the field of view that the page uses for a free camera. */
const PAGE = { heightPixels: 1080, fovDegrees: 45 };

/**
 * A walk around the object for a camera that goes anywhere: eight directions from eye height, eight
 * from above, and four each from 40 m and 150 m. The last two show as many pixels for a meter as
 * the page does, so a tile of `tilePixels` tells honestly what is left of the object out there.
 */
export function roundShots(
  definition: ObjectDefinition,
  tilePixels: number,
): Record<string, CameraShot> {
  const reach = Math.max(definition.radiusMeters, definition.heightMeters * 0.8);
  const middle = definition.heightMeters * 0.42;
  const place = (degrees: number, distance: number, height: number, fovDegrees: number) => {
    const azimuth = (degrees * Math.PI) / 180;
    const shot: CameraShot = {
      position: [Math.sin(azimuth) * distance, height, Math.cos(azimuth) * distance],
      target: [0, middle, 0],
      fovDegrees,
    };
    return shot;
  };
  const tile = Math.tan((PAGE.fovDegrees * Math.PI) / 360) * (tilePixels / PAGE.heightPixels);
  const tileDegrees = (Math.atan(tile) * 360) / Math.PI;
  const shots: Record<string, CameraShot> = {};
  const eighths = [0, 45, 90, 135, 180, 225, 270, 315];
  const quarters = [20, 110, 200, 290];
  for (const turn of eighths) shots[`round-${turn}`] = place(turn, reach * 2.6 + 1.2, 1.7, 40);
  for (const turn of eighths)
    shots[`over-${turn}`] = place(turn, reach * 1.9 + 1, reach * 2 + middle, 40);
  for (const turn of quarters) shots[`40m-${turn}`] = place(turn, 40, 6, tileDegrees);
  for (const turn of quarters) shots[`150m-${turn}`] = place(turn, 150, 16, tileDegrees);
  return shots;
}

export function allShots(definition: ObjectDefinition): Record<string, CameraShot> {
  return { ...standardShots(definition), ...definition.shots };
}

export function applyShot(camera: PerspectiveCamera, shot: CameraShot): Vector3 {
  const target = new Vector3(...shot.target);
  camera.position.set(...shot.position);
  // On a narrow window, such as a phone, widen the view so that the object keeps its full width.
  const vertical = (shot.fovDegrees * Math.PI) / 360;
  const squeeze = Math.max(1, 1.45 / camera.aspect);
  camera.fov = (Math.atan(Math.tan(vertical) * squeeze) * 360) / Math.PI;
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  return target;
}
