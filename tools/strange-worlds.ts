/**
 * Looks for faults in worlds that nobody designed, without drawing them.
 *
 *   node tools/strange-worlds.ts numbers                 every end of every dial, 200 by lot, 200 thrown
 *   node tools/strange-worlds.ts towns [names...]        builds the land and a town of 30 years there
 *   node tools/strange-worlds.ts towns part=1/4 [names]  only the first of four parts, to run side by side
 *
 *   node tools/shoot.ts <folder> "$(node tools/strange-worlds.ts jobs [names...])" png
 *   node tools/strange-worlds.ts light <folder>          which of those pictures are black, blown out, or empty
 *
 * A name is a preset, `r12` for a world by lot, `t12` for one with all dials thrown, or
 * `mars:massEarth:most` for one dial at its end. Without names, `towns` takes `ROUND`. Each fault is
 * one line, and the sum by kind comes last. A town takes some seconds.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { PRESETS } from '../src/core/planet/presets.ts';
import { makeObjects } from './objects/make.ts';
import { atTheEnds, byLot, thrown, worldNamed, type StrangeWorld } from './strange/draw.ts';
import { jobOf, lightOf } from './strange/pictures.ts';
import { faultsOfNumbers, type Fault } from './strange/numbers.ts';
import type * as Towns from './strange/towns.ts';

const BY_LOT = 200;
const [what, ...rest] = process.argv.slice(2);
if (what === 'light') {
  for (const line of lightOf(rest[0]!)) console.log(line);
  process.exit();
}
if (what === 'jobs') {
  console.log(JSON.stringify(rest.map(worldNamed).map(jobOf)));
  process.exit();
}
if (what !== 'numbers' && what !== 'towns')
  throw new Error(
    'Usage: node tools/strange-worlds.ts <numbers | towns | jobs | light> [names...]',
  );
const [part = 1, parts = 1] = (rest.find((word) => word.startsWith('part='))?.slice(5) ?? '1/1')
  .split('/')
  .map(Number);
const names = rest.filter((word) => !word.includes('='));

const many = (draw: (number: number) => StrangeWorld): StrangeWorld[] =>
  Array.from({ length: BY_LOT }, (_, i) => draw(i + 1));
const all = names.length
  ? names.map(worldNamed)
  : [...PRESETS.map(({ id }) => worldNamed(id)), ...many(byLot), ...many(thrown), ...atTheEnds()];
const worlds = all.filter((_, i) => i % parts === part - 1);

/** The towns need the sizes of the objects, which only the page's own plugin knows. */
async function townsReader(): Promise<{
  find: typeof Towns.faultsOfTown;
  close: () => Promise<void>;
}> {
  const server = await createServer({
    root: path.resolve(import.meta.dirname, '..'),
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: 'custom',
    logLevel: 'error',
  });
  await server.environments.ssr.transformRequest('virtual:objects');
  const { faultsOfTown, readingWith } = (await server.ssrLoadModule(
    '/tools/strange/towns.ts',
  )) as typeof Towns;
  const { files } = await makeObjects();
  readingWith(async (file) => Uint8Array.from(readFileSync(files.get(file)!)).buffer);
  return { find: faultsOfTown, close: () => server.close() };
}

const { find, close } =
  what === 'numbers' ? { find: faultsOfNumbers, close: async () => {} } : await townsReader();
const sum = new Map<string, Set<string>>();
for (const world of worlds) {
  let faults: Fault[];
  try {
    faults = await find(world);
  } catch (error) {
    const { message, stack = '' } = error as Error;
    const where =
      stack
        .split('\n')
        .find((line) => line.includes('/src/'))
        ?.trim() ?? '';
    faults = [{ world: world.name, kind: 'throws', what: `${message} ${where}` }];
  }
  for (const { kind, what: said } of faults) {
    console.log(`${world.name}\t${kind}\t${said}`);
    sum.set(kind, (sum.get(kind) ?? new Set()).add(world.name));
  }
}
await close();
console.log(`${worlds.length} worlds looked at.`);
for (const [kind, where] of sum) console.log(`${kind}: ${where.size} worlds`);
