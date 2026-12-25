/** Makes one object after another in a thread of its own. */

import { parentPort } from 'node:worker_threads';
import { FINISH } from '../../../src/view/objects/model.ts';
import type { LevelEntry, ObjectEntry, Point } from '../../../src/view/objects/manifest.ts';
import type { Made, Order } from '../made.ts';
import { bake, LEVEL_ERRORS } from './bake.ts';
import { packed } from './pack.ts';
import { AT, STRIDE } from './raw.ts';
import type { Recipe } from './recipe.ts';

const found = import.meta.glob<{ recipes: Recipe[] }>('./recipes/*.ts', { eager: true });
const all = Object.values(found).flatMap(({ recipes: list }) => list);

/** The objects of each recipe file, by its name. */
export const recipes = Object.fromEntries(
  Object.entries(found).map(([file, { recipes: list }]) => [
    file.replace(/^.*\/|\.ts$/g, ''),
    list.map(({ id }) => id),
  ]),
);

/** Coarse levels share a file, because every settlement needs them at once. */
const FIRST_COARSE = 2;

export async function make({ id, name }: Order, log?: (text: string) => void): Promise<Made> {
  const recipe = all.find((r) => r.id === id);
  if (!recipe) throw new Error(`Unknown object "${id}"`);
  const { levels, about } = await bake(recipe, log);
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  const { corners } = levels[0]!;
  for (let i = 0; i < corners.length; i += STRIDE)
    // Heaped soil runs out into the ground, so it takes no space.
    for (let k = 0; k < 3 && corners[i + AT.finish] !== FINISH.soil; k += 1) {
      low[k] = Math.min(low[k]!, corners[i + k]!);
      high[k] = Math.max(high[k]!, corners[i + k]!);
    }
  const parts = levels.map((level) => packed(level));
  const files: Made['files'] = [];
  const entries: LevelEntry[] = [];
  const coarse = `${name}-far.bin`;
  let start = 0;
  levels.forEach((level, i) => {
    const near = i < FIRST_COARSE;
    const file = near ? `${name}-${i}.bin` : coarse;
    if (near) files.push({ name: file, bytes: parts[i]! });
    entries.push({
      error: LEVEL_ERRORS[i]!,
      corners: level.corners.length / STRIDE,
      triangles: level.indices.length / 3,
      file,
      start: near ? 0 : start,
      length: parts[i]!.length,
    });
    if (!near) start += parts[i]!.length;
  });
  files.push({ name: coarse, bytes: Uint8Array.from(Buffer.concat(parts.slice(FIRST_COARSE))) });
  const { lamps, windows = [], outside } = about;
  const entry: ObjectEntry = {
    id,
    low: low as unknown as Point,
    high: high as unknown as Point,
    lamps,
    windows,
    stands: about.stands ?? [],
    outside: outside?.room ?? null,
    levels: entries,
  };
  return { entry, files };
}

parentPort?.on('message', (order: Order) => {
  make(order).then(
    (made) => parentPort!.postMessage({ made }),
    (error: Error) => parentPort!.postMessage({ error: `${order.id}: ${error.stack ?? error.message}` }),
  );
});
