import type { CameraShot, ParameterValues } from './contract';

/** One object in a settlement. A floating platform is placed first; the rest stands on its deck. */
export interface Placement {
  object: string;
  x: number;
  z: number;
  /** Height above the ground or the deck, for example for somebody who sits on an edge. */
  y?: number;
  /** Turn to the left, seen from above; 0 faces +z, toward the usual camera. */
  turnDegrees?: number;
  seed?: number;
  values?: ParameterValues;
}

export interface Settlement {
  title: string;
  /** Light, air, and ground; an id from `stage/settings.ts`. */
  setting: string;
  /** Radius in meters around the middle that needs sharp sun shadows. */
  radiusMeters: number;
  placements: readonly Placement[];
  shots: Record<string, CameraShot>;
}

export const SETTLEMENTS: Record<string, Settlement> = {
  soil: {
    title: 'A sand plain in the afternoon',
    setting: 'day',
    radiusMeters: 34,
    placements: [
      { object: 'house', x: -7, z: -3, turnDegrees: 8, seed: 1 },
      { object: 'house', x: 9, z: -8, turnDegrees: -22, seed: 2 },
    ],
    shots: {
      wide: { position: [14, 7, 34], target: [0, 2, -3], fovDegrees: 38 },
      street: { position: [4, 1.7, 12], target: [-2, 1.9, -2], fovDegrees: 50 },
    },
  },
};

export const SETTLEMENT_IDS: readonly string[] = Object.keys(SETTLEMENTS);

export function findSettlement(id: string): Settlement {
  const settlement = SETTLEMENTS[id];
  if (!settlement)
    throw new Error(`Unknown settlement "${id}". Known: ${SETTLEMENT_IDS.join(', ')}`);
  return settlement;
}
