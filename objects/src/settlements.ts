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
    radiusMeters: 36,
    placements: [
      { object: 'house', x: -9.5, z: -2, turnDegrees: 16, seed: 1 },
      {
        object: 'house',
        x: 6.5,
        z: -12,
        turnDegrees: -10,
        seed: 5,
        values: { bays: 4, windows: 2, wear: 0.8, dust: 0.8 },
      },
      {
        object: 'greenhouse',
        x: 16.5,
        z: -2.5,
        turnDegrees: -24,
        seed: 3,
        values: { length: 6, blanket: 0.3 },
      },
      { object: 'airlock', x: 15, z: -20, turnDegrees: -10, seed: 4, values: { dust: 0.8 } },
      { object: 'ship', x: 25, z: -30, turnDegrees: -10, seed: 1, values: { cargo: 0.4 } },
      { object: 'antenna', x: -1.6, z: -19, turnDegrees: 4, seed: 1 },
      { object: 'rover', x: 2, z: 5.5, turnDegrees: 28, seed: 2, values: { load: 0.9 } },
      { object: 'person', x: 4.9, z: 8.8, turnDegrees: 100, seed: 2, values: { accent: 1 } },
      { object: 'person', x: -3.4, z: 5, turnDegrees: 60, seed: 3, values: { pose: 1 } },
      { object: 'person', x: -7.6, z: 3.6, turnDegrees: 25, seed: 5, values: { pose: 3 } },
      {
        object: 'person',
        x: 6.4,
        z: 8.3,
        turnDegrees: -75,
        seed: 4,
        values: { accent: 2 },
      },
    ],
    shots: {
      wide: { position: [1.4, 3.7, 30], target: [2, 4.1, -6], fovDegrees: 42 },
      street: { position: [-7.2, 1.7, 14.5], target: [1.4, 2.3, -4], fovDegrees: 54 },
    },
  },
  ice: {
    title: 'An ice plain with a low sun',
    setting: 'ice',
    radiusMeters: 34,
    placements: [
      {
        object: 'house',
        x: 8,
        z: -6,
        turnDegrees: -20,
        seed: 7,
        values: { bays: 7, windows: 2, dust: 0.1 },
      },
      { object: 'airlock', x: -4.4, z: -13, turnDegrees: 18, seed: 2, values: { dust: 0.1 } },
      { object: 'ship', x: -19, z: -17, turnDegrees: 24, seed: 3, values: { cargo: 1, dust: 0.1 } },
      { object: 'antenna', x: 17, z: -24, turnDegrees: -10, seed: 2, values: { tilt: 58 } },
      { object: 'rover', x: -4, z: 5, turnDegrees: 160, seed: 5, values: { load: 0.4, dust: 0.1 } },
      { object: 'person', x: 2.6, z: 5.1, turnDegrees: 40, seed: 6, values: { accent: 2 } },
      { object: 'person', x: 4, z: 4.7, turnDegrees: -60, seed: 1, values: { accent: 1 } },
      { object: 'person', x: -13, z: -4, turnDegrees: 110, seed: 8, values: { pose: 1 } },
    ],
    shots: {
      wide: { position: [6, 3.4, 27], target: [-1, 4, -8], fovDegrees: 44 },
      street: { position: [6.2, 1.7, 10.5], target: [-1.2, 2.5, -3], fovDegrees: 54 },
    },
  },
  clouds: {
    title: 'Two platforms above a sea of clouds',
    setting: 'clouds',
    radiusMeters: 30,
    placements: [
      { object: 'platform', x: 0, z: 0, seed: 1, values: { length: 34, dust: 0 } },
      {
        object: 'house',
        x: -7.4,
        z: -2.2,
        seed: 3,
        values: { bays: 5, dust: 0, wear: 0.5 },
      },
      {
        object: 'greenhouse',
        x: 8,
        z: -2.4,
        seed: 2,
        values: { length: 6, dust: 0, blanket: 0.2 },
      },
      {
        object: 'person',
        x: 2.2,
        z: 2.9,
        turnDegrees: 40,
        seed: 4,
        values: { accent: 1, dust: 0 },
      },
      { object: 'person', x: 3.3, z: 4.2, turnDegrees: 220, seed: 7, values: { dust: 0 } },
      { object: 'person', x: -11, z: 4.4, turnDegrees: 70, seed: 2, values: { pose: 1, dust: 0 } },
      {
        object: 'platform',
        x: 74,
        y: -13,
        z: -64,
        turnDegrees: 24,
        seed: 2,
        values: { length: 20, dust: 0 },
      },
      {
        object: 'house',
        x: 73,
        y: -13,
        z: -66,
        turnDegrees: 24,
        seed: 6,
        values: { bays: 4, dust: 0 },
      },
    ],
    shots: {
      wide: { position: [-9, 6, 52], target: [9, 6.5, -2], fovDegrees: 44 },
      street: { position: [13.5, 1.75, 5.6], target: [-4, 2.1, 1], fovDegrees: 58 },
    },
  },
  arrival: {
    title: 'The ship that everybody still sleeps in, and the first house',
    setting: 'night',
    radiusMeters: 44,
    placements: [
      { object: 'home-ship', x: -9, z: -8, turnDegrees: 6, seed: 7, values: { cargo: 2 } },
      { object: 'house', x: 16, z: 1, turnDegrees: -22, seed: 1 },
      { object: 'solar-field', x: 26, z: -26, turnDegrees: -10, seed: 1 },
      { object: 'battery-bank', x: 13, z: -20, turnDegrees: -16, seed: 2 },
      { object: 'rover', x: -17.5, z: 9.5, turnDegrees: 62, seed: 2, values: { load: 0.9 } },
      { object: 'person', x: -9.4, z: 7.6, turnDegrees: 160, seed: 2, values: { accent: 1 } },
      { object: 'person', x: 3.4, z: 8.2, turnDegrees: 235, seed: 4, values: { pose: 1 } },
    ],
    shots: {
      wide: { position: [6, 2.2, 44], target: [2, 11.5, -6], fovDegrees: 46 },
      street: { position: [9, 1.7, 17], target: [-7.6, 7.2, -4], fovDegrees: 58 },
      far: { position: [50, 9, 165], target: [4, 12, -8], fovDegrees: 20 },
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
