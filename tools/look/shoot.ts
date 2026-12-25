/**
 * Draws the frames of `frames.ts`.
 *
 *   node tools/look/shoot.ts <folder> [part of a name, or several with commas] [draft|full]
 *
 * A draft is half as wide and takes a few seconds per frame. Names look like `titan-town-night`.
 */

import { spawnSync } from 'node:child_process';
import { FRAMES, type Frame } from './frames.ts';

const [folder, wanted = '', size = 'draft'] = process.argv.slice(2);
if (!folder || !['draft', 'full'].includes(size))
  throw new Error('Usage: node tools/look/shoot.ts <folder> [names] [draft|full]');
const names = wanted.split(',');
const chosen = FRAMES.filter(({ name }) => names.some((part) => name.includes(part)));
if (chosen.length === 0) throw new Error(`No frame is called ${wanted}.`);

const picture =
  size === 'full'
    ? { width: 1600, height: 1000, quality: 'high' }
    : { width: 800, height: 500, quality: 'medium' };

/** Frames of one run on one planet share a page, because building a planet takes seconds. */
const groups = new Map<string, Frame[]>();
for (const frame of chosen) {
  const { planet, seed, crew } = frame.setting;
  const key = `${planet.id} ${planet.parameters.siteAngleDegrees} ${seed} ${crew}`;
  groups.set(key, [...(groups.get(key) ?? []), frame]);
}
const jobs = [...groups.values()].map((frames) => {
  const { planet, seed, crew, year } = frames[0]!.setting;
  // The same evening for all, or the window would depend on which frames are asked for.
  const aim = { year, sine: 0.1 };
  return {
    load: { planet: planet.id, custom: planet, seed, crew, years: 25, aim, ...picture },
    shots: frames.map(({ name, shot }) => ({ name, ...shot })),
  };
});
const { status } = spawnSync('node', ['tools/shoot.ts', folder, JSON.stringify(jobs)], {
  stdio: 'inherit',
});
process.exitCode = status ?? 1;
