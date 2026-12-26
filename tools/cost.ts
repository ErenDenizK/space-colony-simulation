/**
 * Shows what each picture costs: triangles, draw calls, and work of the processor.
 *
 *   npm run cost                        the views of `tools/measure.json`
 *   npm run cost -- house               only views with this in their name, with every part
 *   npm run cost -- --look titan        the frames of `tools/look/frames.ts`
 *
 * It needs no graphics card, so it cannot say how long a card would take. `npm run measure` does
 * that. A picture is counted in three ways: with every map of shadows drawn anew, as in the first
 * picture of a town, then the largest while the town goes on for a second, and the largest while
 * years pass. The work of the processor leaves out the browser and its driver.
 */

import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { LAPTOP, overBudget } from './cost/budget.ts';
import { groupedBy, totalOf, type Share } from './cost/shares.ts';
import type { Job, Measured } from './cost/views.ts';
import { FRAMES } from './look/frames.ts';
import { makeObjects } from './objects/make.ts';

const words = process.argv.slice(2);
const isLook = words[0] === '--look';
const [wanted] = isLook ? words.slice(1) : words;
const all = isLook ? lookJobs() : readJobs();
const jobs = all
  .map(({ load, shots }) => ({
    load: { ...load, quality: LAPTOP.quality },
    shots: shots.filter(({ name }) => !wanted || name.includes(wanted)),
  }))
  .filter(({ shots }) => shots.length > 0);
if (jobs.length === 0) throw new Error(`No view has "${wanted}" in its name.`);

const server = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: 'custom',
  logLevel: 'error',
});
try {
  const { files } = await makeObjects();
  const { measureViews } = (await server.ssrLoadModule(
    '/tools/cost/views.ts',
  )) as typeof import('./cost/views.ts');
  report(await measureViews(jobs, files, LAPTOP));
} finally {
  await server.close();
}

function readJobs(): Job[] {
  return JSON.parse(readFileSync(`${import.meta.dirname}/measure.json`, 'utf8')) as Job[];
}

function lookJobs(): Job[] {
  const worlds = new Map<string, typeof FRAMES>();
  for (const frame of FRAMES) {
    // Where a planet never turns away from its star, every hour is a town of its own.
    const key = `${frame.world}/${JSON.stringify(frame.setting.planet.parameters)}`;
    worlds.set(key, [...(worlds.get(key) ?? []), frame]);
  }
  return [...worlds.values()].map((frames) => {
    const { planet, seed, crew } = frames[0]!.setting;
    return {
      load: { planet: planet.id, custom: planet, seed, crew, years: 25 },
      shots: frames.map(({ name, shot }) => ({ name, ...shot })),
    };
  });
}

function report(found: readonly Measured[]): void {
  const write = (cells: string[]): void => {
    console.log(cells.map((cell, i) => (i === 0 ? cell.padEnd(28) : cell.padStart(17))).join(''));
  };
  const cost = (shares: readonly Share[]): string => {
    const { triangles, calls } = totalOf(shares);
    return `${(triangles / 1e6).toFixed(2)} M / ${calls}`;
  };
  const { width, height, sharpness, quality } = LAPTOP;
  console.log(`\n${width} x ${height} at ${sharpness}x, ${quality} quality`);
  console.log('Millions of triangles / draw calls, and milliseconds of the processor\n');
  write(['View', 'all anew', 'living', 'work', 'years pass', 'work']);
  for (const { name, anew, living, passing, livingMs, passingMs } of found)
    write([
      name,
      cost(anew),
      cost(living),
      `${livingMs.toFixed(1)} ms`,
      cost(passing),
      `${passingMs.toFixed(1)} ms`,
    ]);
  for (const { name, living } of found) {
    const over = overBudget(totalOf(living));
    if (over) console.log(`\n${name} costs too much: ${over}`);
  }
  if (!wanted) return;
  for (const { name, anew, living, passing } of found)
    for (const [title, shares] of [
      ['all anew', anew],
      ['living', living],
      ['years pass', passing],
    ] as const) {
      console.log(`\n${name}, ${title}`);
      for (const [pass, { triangles, calls }] of groupedBy(shares, (share) => share.pass)) {
        const things = groupedBy(
          shares.filter((share) => share.pass === pass),
          (share) => share.thing,
        );
        const largest = things
          .slice(0, 6)
          .map(([thing, one]) => `${thing} ${Math.round(one.triangles / 1000)}k`);
        console.log(
          `  ${pass.padEnd(16)}${`${Math.round(triangles / 1000)}k`.padStart(7)}` +
            `${String(calls).padStart(5)}  ${triangles > 5000 ? largest.join(', ') : ''}`,
        );
      }
    }
}
