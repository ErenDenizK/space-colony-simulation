/**
 * Draws the frames that the owner loves, and compares them with the kept ones.
 *
 *   node tools/look/loved.ts <folder> [beginnings of names, with commas] [--keep] [--drawn]
 *
 * Run it before and after a change that touches the picture. It writes the frames, a sheet with the
 * kept frame on the left and the new one on the right, and a table, and it ends with an error when
 * a frame has moved further than two runs of the same code do. The numbers only say where to look:
 * whether a frame got worse is for somebody who sees `sheet.jpg`.
 *
 * `--drawn` takes the frames that lie in the folder already and draws nothing. Use it after the workshop has
 * said that it was not done yet, and then was.
 * `--keep` replaces the kept frames. Only do that after the owner or a judge has seen the pair.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { compareFrames, drawSheet, type Pair } from './compare.ts';
import { LOVED, type LovedFrame } from './loved-frames.ts';
import { takeTurn } from '../turns.ts';
import { drawAway, NOT_YET } from '../workshop/send.ts';
import { drawnAt, typeOf } from './drawn.ts';

const KEPT = 'tools/look/loved';
const SIZE = { width: 640, height: 400, quality: 'medium' };
/**
 * Below this likeness, between 0 and 1, the shapes in a frame are no longer the same. The same code
 * drawn twice gives 0.98, because the kept frames are JPEGs, and three walkers in another step 0.94.
 */
const LEAST_LIKENESS = 0.96;
/** Changes of brightness and of fine contrast, as shares. The same code gives up to 0 and 0.04. */
const MOST_CHANGE = { light: 0.03, detail: 0.1 };

const options = process.argv.slice(2);
const keep = options.includes('--keep');
const isDrawn = options.includes('--drawn');
const [folder, wanted = ''] = options.filter((option) => !option.startsWith('--'));
if (!folder) throw new Error('Usage: node tools/look/loved.ts <folder> [names] [--keep]');
const names = wanted.split(',');
const frames = LOVED.filter(({ name }) => names.some((part) => name.startsWith(part)));
if (frames.length === 0) throw new Error(`No loved frame is called ${wanted}.`);

/** Frames of one run share a page, because building a planet takes seconds. */
async function draw(into: string): Promise<void> {
  const groups = new Map<string, LovedFrame[]>();
  for (const frame of frames) {
    const key = JSON.stringify(frame.load);
    groups.set(key, [...(groups.get(key) ?? []), frame]);
  }
  const jobs = [...groups.values()].map((group) => ({
    load: { ...group[0]!.load, ...SIZE },
    shots: group.map(({ name, shot }) => ({ name, ...shot })),
  }));
  mkdirSync(into, { recursive: true });
  writeFileSync(`${into}/jobs.json`, JSON.stringify(jobs, null, 2));
  const away = await drawAway(into, jobs);
  if (away === NOT_YET) console.log('And then run this again with --drawn.');
  if (away === 0) return;
  if (away !== null) process.exit(away);
  await takeTurn();
  const { status } = spawnSync('node', ['tools/shoot.ts', into, `${into}/jobs.json`], {
    stdio: 'inherit',
  });
  if (status !== 0) process.exit(status ?? 1);
}
if (!isDrawn) await draw(folder);

const browser = await chromium.launch();
const page = await browser.newPage();
const picture = (path: string): string =>
  `data:image/${typeOf(path)};base64,${readFileSync(path).toString('base64')}`;
const drawn = (name: string): string => picture(drawnAt(folder, name)!);
if (keep) {
  mkdirSync(KEPT, { recursive: true });
  for (const { name } of frames) {
    const sheet = await drawSheet(page, [[drawn(name)]], 640, 0.86);
    writeFileSync(`${KEPT}/${name}.jpg`, sheet);
  }
  console.log(`Kept ${frames.length} frames in ${KEPT}.`);
} else {
  const pairs: Pair[] = frames
    .filter(({ name }) => existsSync(`${KEPT}/${name}.jpg`))
    .map(({ name }) => ({
      name,
      before: picture(`${KEPT}/${name}.jpg`),
      now: drawn(name),
    }));
  console.log(['Frame'.padEnd(24), 'likeness', '   light', '  detail'].join(''));
  for (const pair of pairs) {
    const { likeness, light, detail } = await compareFrames(page, pair);
    const moved =
      likeness < LEAST_LIKENESS ||
      Math.abs(light) > MOST_CHANGE.light ||
      Math.abs(detail) > MOST_CHANGE.detail;
    const share = (value: number): string =>
      `${value >= 0 ? '+' : ''}${Math.round(value * 100)}%`.padStart(8);
    console.log(
      pair.name.padEnd(24) +
        likeness.toFixed(3).padStart(8) +
        share(light) +
        share(detail) +
        (moved ? '  look at this one' : ''),
    );
    if (moved) process.exitCode = 1;
  }
  const rows = pairs.map(({ before, now }) => [before, now]);
  writeFileSync(`${folder}/sheet.jpg`, await drawSheet(page, rows, 480, 0.88));
  console.log(`Kept on the left, new on the right: ${folder}/sheet.jpg`);
}
await browser.close();
