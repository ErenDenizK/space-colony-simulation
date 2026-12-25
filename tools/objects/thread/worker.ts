/** Makes one object after another in a thread of its own. */

import { parentPort } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { FINISH } from '../../../src/view/objects/model.ts';
import type { LevelEntry, ObjectEntry, Point } from '../../../src/view/objects/manifest.ts';
import type { Made, Order } from '../made.ts';
import { encodeTracks } from '../../../src/view/objects/tracks.ts';
import { bake } from './bake.ts';
import { posed } from './joints.ts';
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
  const { levels, errors, about, moving } = await bake(recipe, log);
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  // A skin takes the space of the pose that the design was built in, not that of its bones at rest.
  const { corners } = moving?.built ? posed(levels[0]!, moving.built) : levels[0]!;
  for (let i = 0; i < corners.length; i += STRIDE)
    // Heaped soil runs out into the ground, so it takes no space.
    for (let k = 0; k < 3 && corners[i + AT.finish] !== FINISH.soil; k += 1) {
      low[k] = Math.min(low[k]!, corners[i + k]!);
      high[k] = Math.max(high[k]!, corners[i + k]!);
    }
  const parts = levels.map((level) => packed(level, moving !== null));
  const files: Made['files'] = [];
  const entries: LevelEntry[] = [];
  const coarse = `${name}-far.bin`;
  let start = 0;
  levels.forEach((level, i) => {
    const near = i < FIRST_COARSE;
    const file = near ? `${name}-${i}.bin` : coarse;
    if (near) files.push({ name: file, bytes: parts[i]! });
    entries.push({
      error: errors[i]!,
      corners: level.corners.length / STRIDE,
      triangles: level.indices.length / 3,
      file,
      start: near ? 0 : start,
      length: parts[i]!.length,
    });
    if (!near) start += parts[i]!.length;
  });
  const tracks = moving && gzipSync(encodeTracks(moving.tracks), { level: 9 });
  const far = [...parts.slice(FIRST_COARSE), ...(tracks ? [tracks] : [])];
  files.push({ name: coarse, bytes: Uint8Array.from(Buffer.concat(far)) });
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
  if (about.door) entry.door = about.door;
  if (about.doorstep) entry.doorstep = about.doorstep;
  if (!moving || !tracks) return { entry, files };
  let strays = 0;
  for (const matrices of moving.seen) {
    const there = posed(levels[FIRST_COARSE]!, matrices).corners;
    for (let i = 0; i < there.length; i += STRIDE)
      if (there[i + AT.finish] !== FINISH.soil)
        for (let k = 0; k < 3; k += 1)
          strays = Math.max(strays, there[i + k]! - high[k]!, low[k]! - there[i + k]!);
  }
  const { motions, bones } = moving;
  const count = moving.tracks.joints;
  entry.joints = { count, strays, file: coarse, start, length: tracks.length, motions, bones };
  return { entry, files, notes: moving.notes };
}

parentPort?.on('message', (order: Order) => {
  make(order).then(
    (made) => parentPort!.postMessage({ made }),
    (error: Error) => parentPort!.postMessage({ error: `${order.id}: ${error.stack ?? error.message}` }),
  );
});
