/**
 * Stores the towns that the tests of the picture look at, so that new rules do not move them.
 *
 *   node tools/picture-towns.ts                 those that are not there yet
 *   node tools/picture-towns.ts mars-2-45 ...   these again, by the rules of this checkout
 *
 * A name says the world, the luck, and the years. A test reads such a town with `storedTown` of
 * `test/view/stored.ts`, and the ways in `colony/upgrade.ts` bring it up to the rules of today. The
 * towns of today were written by rules 20. Write one again only to look at another town.
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { RULES_VERSION, runColony } from '../src/core/colony/engine.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { findPreset } from '../src/core/planet/presets.ts';
import { writeCheckpoint } from '../src/core/shared.ts';

const TOWNS = [
  ...['undine-1-60', 'undine-2-60', 'undine-3-60', 'undine-4-90', 'undine-1-90', 'undine-3-100'],
  ...['undine-3-20', 'mars-2-45', 'mars-3-12', 'mars-3-40', 'mars-3-60', 'mars-3-100'],
  ...['starless-3-60', 'starless-5-15', 'starless-5-60'],
  ...['trappist-1e-1-60', 'trappist-1e-3-40', 'trappist-1e-3-60'],
  ...['mars-924-40', 'maren-924-100', 'trappist-1e-3-100', 'undine-5-100', 'venus-7-60'],
];
const folder = new URL('../test/fixtures/towns/', import.meta.url);
mkdirSync(folder, { recursive: true });
const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
const given = process.argv.slice(2);
for (const name of given.length > 0 ? given : TOWNS) {
  const file = new URL(`${name}.json.br`, folder);
  if (given.length === 0 && existsSync(file)) continue;
  const [, world, luck, years] = /^(.+)-(\d+)-(\d+)$/.exec(name)!;
  const experiment = createExperiment(findPreset(world!), Number(luck), {}, Number(years));
  const text = writeCheckpoint(runColony(experiment), [{ from: 0, rules: RULES_VERSION, commit }]);
  const packed = brotliCompressSync(text, { params: { [constants.BROTLI_PARAM_LGWIN]: 24 } });
  writeFileSync(file, packed);
  console.log(`${name}: ${Math.round(packed.length / 1024)} KB`);
}
