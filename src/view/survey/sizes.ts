/** How much ground each kind of building needs, and what kind of ground. */

import type { StructureKind } from '../../core/colony/types.ts';

/**
 * Width and depth of the largest version of each kind, in meters, with everything that people ever
 * add to it. A test compares them with the objects, so an object that grows is found there and does
 * not move a town.
 */
export const SIZES = {
  house: [16.8, 11],
  greenhouse: [34.8, 18.9],
  'oxygen-plant': [15.5, 11.5],
  'water-plant': [19.3, 11.6],
  'heat-well': [16.1, 6.9],
  workshop: [25, 15.8],
  foundry: [24, 13],
  clinic: [24.4, 13.3],
  school: [27.5, 19.2],
  'electronics-works': [17.2, 11.3],
  reactor: [14.7, 14.7],
  'battery-bank': [12.3, 7.3],
  'high-kite': [12.3, 7.3],
  'wind-turbine': [27.1, 25],
  'solar-field': [60.1, 64.1],
} as const satisfies Partial<Record<StructureKind, readonly [width: number, depth: number]>>;

/** What stands on the ground of a survey. Rafts and envelopes do not. */
export type Sized = keyof typeof SIZES;
export const isSized = (kind: StructureKind): kind is Sized => kind in SIZES;

/**
 * Lots for 40 years of a town of 80 people: as many as the greediest of 24 rehearsals of the trial
 * needed. Whatever comes later gets a sheet of its own. See `docs/working/founding-picture.md`.
 */
export const ROOM = {
  house: 48,
  greenhouse: 19,
  'oxygen-plant': 7,
  'water-plant': 4,
  'heat-well': 9,
  workshop: 5,
  foundry: 3,
  clinic: 2,
  school: 1,
  'electronics-works': 3,
} as const satisfies Partial<Record<Sized, number>>;

/**
 * Kinds that turn their right side to the street. The tunnels of a greenhouse have their doors there,
 * and a heat well would only take the front of two houses.
 */
const ENDWAYS: ReadonlySet<StructureKind> = new Set(['greenhouse', 'heat-well']);
export const isEndways = (kind: StructureKind): boolean => ENDWAYS.has(kind);

/**
 * The day on which people stake out the first of each kind, the second, and so on: the middle of 24
 * rehearsals of the trial. Whatever comes earlier chooses its ground earlier, so the town grows
 * outward as people build it, and no gap waits for years between two houses.
 */
const COMES: Partial<Record<Sized, readonly number[]>> = {
  house: [
    ...[0, 60, 90, 120, 150, 180, 210, 240, 270, 440, 540, 670, 750, 900, 970, 1060, 1120, 1220],
    ...[1340, 1420, 1470, 1530, 1650, 1830, 1980, 2400, 2690, 3250, 3840, 4400, 4590, 6960, 12080],
    ...[13290, 14580],
  ],
  greenhouse: [0, 60, 120, 240, 320, 580, 650, 820, 1020, 1270, 1540, 2150, 3080, 5370],
  'oxygen-plant': [0, 0, 60, 520, 3950, 10400],
  'water-plant': [0, 480, 700],
  'heat-well': [0, 210, 750, 1220, 1710, 2760, 7730],
  foundry: [0, 150, 400],
  workshop: [350, 1170, 1250, 2450],
  clinic: [0],
  school: [870],
  'electronics-works': [1650, 1770, 3310],
};
/** What came in less than half of the rehearsals chooses after all that did. */
const RARE = 15000;
/** The day on which people will stake out a building, by its number from 1. A guess for the sheet. */
export const comesOn = (kind: Sized, number: number): number => COMES[kind]?.[number - 1] ?? RARE;

/**
 * From one to the next of a kind, in meters from middle to middle. Wells that stand close together
 * cool the same rock, each oxygen plant serves its own part of the town, and nobody wants a row of
 * water plants between the houses and the sea.
 */
const SPREAD: Partial<Record<StructureKind, number>> = {
  'heat-well': 45,
  'oxygen-plant': 34,
  'water-plant': 90,
};
export const spreadOf = (kind: StructureKind): number => SPREAD[kind] ?? 0;

/** What nobody wants beside a home stays so far from the square, in meters. */
const AWAY: Partial<Record<StructureKind, number>> = {
  reactor: 170,
  'wind-turbine': 170,
  'high-kite': 170,
  'solar-field': 170,
};
export const awayFor = (kind: StructureKind): number => AWAY[kind] ?? 0;
/** Whoever stands among the dead hears nothing of them either. From wall to stone, in meters. */
const QUIET = { usual: 10, away: 85 };
export const quietFor = (kind: StructureKind): number =>
  awayFor(kind) > 0 ? QUIET.away : QUIET.usual;

/**
 * Most by which the ground under a building may differ in height, in meters. People level it behind
 * the cloth of a scaffold. The towns of `settlement.ts` allow 1.5 m up or down from the middle.
 */
const RELIEF = 2.6;
/** Each tunnel of a greenhouse and each row of panels follows the ground on its own. */
const RELIEF_IN_PARTS: Partial<Record<StructureKind, number>> = {
  greenhouse: 3.4,
  'wind-turbine': 4,
  'solar-field': 8,
};
export const reliefFor = (kind: StructureKind): number => RELIEF_IN_PARTS[kind] ?? RELIEF;
