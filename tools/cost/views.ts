/**
 * Runs the scene without a card and measures its pictures. `tools/cost.ts` prints what comes out,
 * and `test/view/budget.test.ts` holds it to the budget.
 */

import { readFile } from 'node:fs/promises';
import { setReader } from '../../src/view/objects/library.ts';
import { pretendPage } from './card.ts';
import { watch } from './count.ts';
import { totalOf, type Share } from './shares.ts';

export interface Job {
  load: Record<string, unknown>;
  shots: (Record<string, unknown> & { name: string })[];
}

export interface Measured {
  name: string;
  /** A picture in which every map is drawn anew, as the first one of a town is. */
  anew: Share[];
  /** The picture with the most triangles while the view goes on for a second. */
  living: Share[];
  /** Mean of that second. */
  mean: { triangles: number; calls: number };
  /** The picture with the most triangles while years pass. */
  passing: Share[];
  /** Work of the processor for one picture, without a driver, in milliseconds. */
  livingMs: number;
  passingMs: number;
}

const SECOND = 60;
/** Days between two pictures of a town, and pictures from one of them to the next, as on the page. */
const DAYS = 50;
const PASSING = 6;

/**
 * Milliseconds that this process worked for a picture. The middle of many, because other programs
 * and the collector of garbage come in between.
 */
function middle(times: number[]): number {
  return times.sort((a, b) => a - b)[times.length >> 1] ?? 0;
}

function timed(work: () => void): number {
  const before = process.cpuUsage();
  work();
  const { user, system } = process.cpuUsage(before);
  return (user + system) / 1000;
}

function largest(pictures: readonly Share[][]): Share[] {
  return pictures.reduce((a, b) => (totalOf(b).triangles > totalOf(a).triangles ? b : a));
}

/** `files` says where the meshes are. `size` is in pixels of the page, and `sharpness` per pixel. */
export async function measureViews(
  jobs: readonly Job[],
  files: ReadonlyMap<string, string>,
  size: { width: number; height: number; sharpness: number },
  wanted: { times: boolean; passing: boolean } = { times: true, passing: true },
): Promise<Measured[]> {
  pretendPage();
  globalThis.devicePixelRatio = size.sharpness;
  setReader(async (file) => Uint8Array.from(await readFile(files.get(file)!)).buffer);
  const { lab } = await import('../../src/app/lab.ts');
  const found: Measured[] = [];
  for (const { load, shots } of jobs) {
    lab.load({ ...load, width: size.width, height: size.height } as never);
    for (const { name, ...shot } of shots) {
      await lab.prepare(shot);
      const counted = watch(lab.renderer!);
      lab.forget();
      lab.shoot(shot);
      const anew = counted.take();
      const pictures: Share[][] = [];
      for (let i = 0; i < SECOND; i += 1) {
        lab.goOn(1 / 60);
        pictures.push(counted.take());
      }
      counted.stop();
      const times: number[] = [];
      if (wanted.times)
        for (let i = 0; i < 3 * SECOND; i += 1) times.push(timed(() => lab.goOn(1 / 60)));
      const years: Share[][] = [];
      const yearTimes: number[] = [];
      if (wanted.passing) {
        const again = watch(lab.renderer!);
        for (let i = 0; i < 4 * PASSING; i += 1) {
          lab.goOn(1 / 60, i % PASSING === 0 ? DAYS : 0);
          years.push(again.take());
        }
        again.stop();
        if (wanted.times)
          for (let i = 0; i < 20; i += 1) yearTimes.push(timed(() => lab.goOn(1 / 60, DAYS)));
      }
      const sum = totalOf(pictures.flat());
      found.push({
        name,
        anew,
        living: largest(pictures),
        mean: { triangles: sum.triangles / SECOND, calls: sum.calls / SECOND },
        passing: years.length > 0 ? largest(years) : [],
        livingMs: middle(times),
        passingMs: middle(yearTimes),
      });
    }
  }
  return found;
}
