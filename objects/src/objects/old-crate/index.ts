import { Group } from 'three';
import type { ObjectDefinition } from '../../contract';
import { createRandom } from '../../kit/random';
import { definition as grown } from '../grown-crate';
import { definition as house } from '../house';

/** Seed, bays, and windows of the six houses on the page; see `tools/objects/thread/recipes/house.ts`. */
const HOUSES = [
  { bays: 6, windows: 1, seed: 27 },
  { bays: 4, windows: 2, seed: 50 },
  { bays: 7, windows: 2, seed: 53 },
  { bays: 5, windows: 1, seed: 29 },
  { bays: 6, windows: 2, seed: 81 },
  { bays: 5, windows: 2, seed: 73 },
] as const;

/** A house from the hold with all that was added to it, only to look at the two together. */
export const definition: ObjectDefinition = {
  ...grown,
  id: 'old-crate',
  title: 'The first house, years later',
  parameters: {
    house: { label: 'Which of the six houses', min: 0, max: 5, step: 1, initial: 0 },
    stage: grown.parameters!.stage!,
    world: grown.parameters!.world!,
  },
  build: async (context, { house: number = 0, stage = 2, world = 0 }) => {
    const { bays, windows, seed } = HOUSES[Math.round(number)]!;
    const first = await house.build(
      { ...context, random: createRandom(seed) },
      { bays, windows, wear: 0.4, dust: 0.5, lit: 1 },
    );
    const added = await grown.build(
      { ...context, random: createRandom(seed) },
      { bays, windows, stage, world },
    );
    return { ...first, root: new Group().add(first.root, added.root) };
  },
};
