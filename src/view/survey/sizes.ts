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
 * Lots for 40 years of a town of 80 people. In 24 rehearsals of the trial, none needed more. See
 * `docs/working/founding-picture.md`.
 */
export const ROOM = {
  house: 48,
  greenhouse: 20,
  'oxygen-plant': 8,
  'water-plant': 4,
  'heat-well': 9,
  workshop: 6,
  foundry: 4,
  clinic: 2,
  school: 2,
  'electronics-works': 4,
} as const satisfies Partial<Record<Sized, number>>;

/**
 * Kinds that turn their right side to the street. The tunnels of a greenhouse have their doors there,
 * and a heat well would only take the front of two houses.
 */
const ENDWAYS: ReadonlySet<StructureKind> = new Set(['greenhouse', 'heat-well']);
export const isEndways = (kind: StructureKind): boolean => ENDWAYS.has(kind);

/** Large halls choose their ground first. What is small still fits in between. */
const LARGE: ReadonlySet<StructureKind> = new Set(['workshop', 'foundry', 'school', 'greenhouse']);
export const isLarge = (kind: StructureKind): boolean => LARGE.has(kind);

/**
 * From one to the next of a kind, in meters from middle to middle. Wells that stand close together
 * cool the same rock, and each oxygen plant serves its own part of the town.
 */
const SPREAD: Partial<Record<StructureKind, number>> = { 'heat-well': 45, 'oxygen-plant': 34 };
export const spreadOf = (kind: StructureKind): number => SPREAD[kind] ?? 0;

/** What nobody wants beside a home stays so far from the square, in meters. */
const AWAY: Partial<Record<StructureKind, number>> = {
  reactor: 170,
  'wind-turbine': 170,
  'high-kite': 170,
  'solar-field': 170,
};
export const awayFor = (kind: StructureKind): number => AWAY[kind] ?? 0;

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
