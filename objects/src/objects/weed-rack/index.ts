import type { ObjectDefinition } from '../../contract';
import { dressSea } from '../../kit/sea';
import { PartBin } from '../../kit/shapes';
import { addFrame, stool, v3 } from './frame';
import { hang, type Load } from './hanging';
import { weedMesh } from './kelp';
import { basket, foldedSack, heapOfWeed, sack } from './stores';

interface Season {
  loads: readonly Load[];
  /** 1 while it drips. */
  wet: number;
  beside: (parts: PartBin, weed: PartBin, random: () => number) => void;
}

const SEASONS: readonly Season[] = [
  {
    wet: 1,
    loads: [
      { cane: 0, from: -1.7, to: 1.7, count: 10, dry: 0.08, long: 0.47 },
      { cane: 1, from: -1.66, to: 1.7, count: 10, dry: 0.02, long: 0.92 },
      { cane: 2, from: -1.7, to: 1.1, count: 8, dry: 0.05, long: 0.88 },
    ],
    beside: (parts, weed, random) => {
      basket(parts, v3(2.92, 0, 0.12));
      heapOfWeed(
        weed,
        v3(2.92, 0.32, 0.12),
        { radius: 0.29, high: 0.14, dry: 0.05, count: 13 },
        random,
      );
      stool(parts, v3(2.2, 0, 0.42), 0.5);
    },
  },
  {
    wet: 0.4,
    loads: [
      { cane: 0, from: -1.7, to: 1.7, count: 10, dry: 0.78, long: 0.46, taken: [8, 9] },
      { cane: 1, from: -1.66, to: 1.7, count: 10, dry: 0.55, long: 0.86, taken: [9] },
      { cane: 2, from: -1.7, to: 1.7, count: 10, dry: 0.38, long: 0.84, taken: [0] },
    ],
    beside: (parts, weed, random) => {
      basket(parts, v3(2.95, 0, 0.05));
      heapOfWeed(
        weed,
        v3(2.95, 0.12, 0.05),
        { radius: 0.27, high: 0.07, dry: 0.75, count: 7 },
        random,
      );
      stool(parts, v3(2.24, 0, 0.44), -0.4);
      foldedSack(parts, v3(2.24, 0.36, 0.44), -0.3);
    },
  },
  {
    wet: 0,
    loads: [
      {
        cane: 0,
        from: -1.7,
        to: 1.7,
        count: 10,
        dry: 1,
        long: 0.44,
        taken: [2, 3, 4, 5, 6, 7, 8, 9],
      },
      {
        cane: 1,
        from: -1.66,
        to: 1.7,
        count: 10,
        dry: 1,
        long: 0.76,
        taken: [3, 4, 5, 6, 7, 8, 9],
      },
      { cane: 2, from: -1.7, to: 1.7, count: 10, dry: 0.92, long: 0.74, taken: [5, 6, 7, 8, 9] },
    ],
    beside: (parts, weed, random) => {
      sack(parts, weed, { at: v3(2.98, 0, -0.14), lean: [-0.1, 0.05], height: 0.72 }, random);
      sack(
        parts,
        weed,
        { at: v3(2.45, 0, -0.31), lean: [0.1, 0.06], height: 0.68, radius: 0.23 },
        random,
      );
      sack(
        parts,
        weed,
        { at: v3(2.76, 0, 0.36), lean: [0.03, -0.1], height: 0.62, radius: 0.24 },
        random,
      );
      sack(parts, weed, { at: v3(1.25, 0, 0.36), isOpen: true, height: 0.6, radius: 0.25 }, random);
      stool(parts, v3(0.62, 0, 0.46), 0.2);
      foldedSack(parts, v3(0.62, 0.36, 0.46), 0.35);
    },
  },
];

const seasonOf = (value = 0): Season =>
  SEASONS[Math.max(0, Math.min(SEASONS.length - 1, Math.round(value)))]!;

/**
 * Weed dries in the wind before it is eaten: just hung and dripping, half dry, and nearly all of it in
 * sacks. The origin is the deck in the middle, the canes lie along x, and the wind goes toward +z.
 */
export const definition: ObjectDefinition = {
  id: 'weed-rack',
  title: 'Weed rack',
  radiusMeters: 3.2,
  heightMeters: 2,
  atSea: { origin: 'deck' },
  shots: {
    close: { position: [2.6, 1.9, 4.4], target: [0.3, 0.95, 0], fovDegrees: 46 },
    back: { position: [-2.8, 1.7, -4.2], target: [0, 0.95, 0], fovDegrees: 46 },
    end: { position: [4.9, 1.6, 1.6], target: [1.6, 0.8, 0], fovDegrees: 42 },
    detail: { position: [-0.6, 1.5, 1.7], target: [-1.2, 1.25, 0], fovDegrees: 44 },
    forty: { position: [14, 8, 37], target: [0, 1, 0], fovDegrees: 12 },
  },
  parameters: {
    variant: { label: 'Season', min: 0, max: SEASONS.length - 1, step: 1, initial: 0 },
  },
  build: (context, { variant }) => {
    const { loads, wet, beside } = seasonOf(variant);
    const parts = new PartBin();
    const weed = new PartBin();
    addFrame(parts);
    for (const load of loads) hang(parts, weed, load, context.random);
    beside(parts, weed, context.random);
    const root = dressSea(parts, context);
    const plants = weedMesh(weed, context, wet);
    if (plants) root.add(plants);
    return { root };
  },
};
