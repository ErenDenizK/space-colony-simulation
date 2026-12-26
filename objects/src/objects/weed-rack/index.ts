import type { ObjectDefinition } from '../../contract';
import { dressSea } from '../../kit/sea';
import { PartBin } from '../../kit/shapes';
import { addFrame, stool, v3 } from './frame';
import { hang, type Load } from './hanging';
import { weedMesh } from './kelp';
import { basket, foldedSack, fullSacks, heapOfWeed, openSack } from './stores';

interface Season {
  loads: readonly Load[];
  /** 1 while it drips. */
  wet: number;
  beside: (parts: PartBin, weed: PartBin, random: () => number) => void;
}

const SEASONS: readonly Season[] = [
  {
    // Two have worked toward each other from both ends, and have not met yet.
    wet: 1,
    loads: [
      {
        cane: 0,
        dry: 0.03,
        long: 0.9,
        straps: [
          [-1.7, 0.42, 17],
          [0.98, 1.68, 6],
        ],
        slipped: 0.7,
      },
      {
        cane: 1,
        dry: 0,
        long: 1.17,
        straps: [
          [-1.72, -0.42, 18],
          [-0.12, 0.94, 11],
        ],
      },
      {
        cane: 2,
        dry: 0.02,
        long: 1.17,
        straps: [
          [-1.55, 0.3, 15],
          [0.62, 1.7, 13],
        ],
      },
    ],
    beside: (parts, weed, random) => {
      basket(parts, v3(2.92, 0, 0.12));
      heapOfWeed(
        weed,
        v3(2.92, 0.32, 0.12),
        { radius: 0.29, high: 0.14, dry: 0, count: 16 },
        random,
      );
      stool(parts, v3(2.2, 0, 0.42), 0.5);
    },
  },
  {
    wet: 0.4,
    loads: [
      {
        cane: 0,
        dry: 0.8,
        long: 0.6,
        straps: [[-1.7, -0.1, 13]],
        sheaves: [0.5, 0.78, 1.2],
        cords: [1.62],
      },
      {
        cane: 1,
        dry: 0.5,
        long: 1.06,
        straps: [
          [-1.7, -0.62, 14],
          [-0.3, 0.86, 11],
        ],
      },
      {
        cane: 2,
        dry: 0.36,
        long: 1.1,
        straps: [
          [-1.6, 0.1, 14],
          [0.44, 1.66, 13],
        ],
      },
    ],
    beside: (parts, weed, random) => {
      basket(parts, v3(2.95, 0, 0.05));
      heapOfWeed(
        weed,
        v3(2.95, 0.12, 0.05),
        { radius: 0.27, high: 0.07, dry: 0.75, count: 9 },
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
        dry: 1,
        long: 0.5,
        sheaves: [-1.62, -1.38, -0.96],
        cords: [-0.62, -0.31, 0.04, 0.3, 0.72, 1.06, 1.5],
      },
      { cane: 1, dry: 0.95, long: 0.95, straps: [[-1.7, -0.78, 11]], cords: [0.2, 0.55, 1.3] },
      {
        cane: 2,
        dry: 0.9,
        long: 0.95,
        sheaves: [-1.5, -1.17],
        cords: [-0.7, -0.35, 0.1, 0.62, 1.4],
      },
    ],
    beside: (parts, weed, random) => {
      fullSacks(parts);
      openSack(parts, weed, { at: v3(1.25, 0, 0.36), height: 0.6, radius: 0.25 }, random);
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
