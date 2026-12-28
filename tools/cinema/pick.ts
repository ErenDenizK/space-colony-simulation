/**
 * Finds the eyes for a few worlds and moments and writes them down, so that `tools/shoot.ts` can draw
 * them beside the view of today and beside one by lot.
 *
 *   node tools/cinema/pick.ts <out.json> <seed> <year> <world>...
 *   node tools/cinema/pick.ts <out.json> <seed> <year> 12 from r5001
 *
 * The second form takes the first worlds that can take part, and says why others cannot.
 */

import { writeFileSync } from 'node:fs';
import { RandomStream } from '../../src/core/random.ts';
import {
  Surroundings,
  chooseVantage,
  vantagesOf,
  type Eye,
  type Scene,
  type Vantage,
} from '../../src/view/vantage.ts';
import { clocksOf, openWorld, planetByName, whyNot, whyNotOn } from './scene.ts';

const [out = '', seed = '3', year = '25', ...rest] = process.argv.slice(2);
const isRow = rest[1] === 'from';
const wanted = isRow ? Number(rest[0]) : Infinity;
const names = isRow
  ? Array.from({ length: 400 }, (_, i) => `r${Number(rest[2]!.slice(1)) + i}`)
  : rest;

/** The simplest rival: 14 m before the lit home that has the star best to one side. */
function simplest(scene: Scene): { eye: Eye; nearest: number; focus: number } | null {
  const around = new Surroundings(scene);
  const { star, solids } = scene;
  const light = star ? Math.atan2(star[0], star[2]) : 0;
  let [best, least]: [Eye | null, number] = [null, Infinity];
  for (const { kind, lit, x, y, z, heading, depth } of solids) {
    if (kind !== 'home' || !lit) continue;
    const away = 14 + depth / 2;
    const [ex, ez] = [x + Math.sin(heading) * away, z + Math.cos(heading) * away];
    const height = scene.groundAt(ex, ez).y + 1.65;
    if (around.isWet(ex, ez) || around.roomAt(ex, height, ez) < 1.2) continue;
    const aside = Math.abs(Math.atan2(Math.sin(light - heading), Math.cos(light - heading)));
    const off = Math.abs(Math.PI - aside - 0.8);
    if (off < least) [best, least] = [{ from: [ex, height, ez], to: [x, y + 2, z], fov: 40 }, off];
  }
  return best && { eye: best, nearest: 9, focus: 14 };
}

let taking = 0;
const found: unknown[] = [];

for (const name of names) {
  if (taking >= wanted) break;
  const refused = whyNotOn(planetByName(name));
  if (refused) {
    console.log(name, 'refused:', refused);
    continue;
  }
  const world = openWorld(name, Number(seed), Number(year));
  const why = whyNot(world, Number(year));
  const low = why ? null : world.lowStar(Number(year));
  if (why || !low) {
    console.log(name, 'refused:', why ?? 'the land hides every low star');
    continue;
  }
  taking += 1;
  const { noon, noonSine } = clocksOf(world.planet);
  for (const [hour, clock, sine] of [
    ['low', low.clock, low.sine],
    ['noon', noon, noonSine],
  ] as const) {
    const scene = world.sceneAt(Number(year), clock);
    const from = performance.now();
    const all = vantagesOf(scene, `${name}-${seed}-${hour}`);
    const best = chooseVantage(all);
    const lot = all[Math.floor(new RandomStream(name, seed, hour, 'lot').uniform() * all.length)];
    const show = (v: Vantage | null | undefined): string =>
      v
        ? `${v.score.toFixed(2)} ${v.place} (${Object.values(v.marks)
            .map((mark) => mark.toFixed(1))
            .join(' ')})`
        : 'none';
    console.log(
      name,
      hour,
      `sine ${sine?.toFixed(2)}, ${scene.solids.length} solids, ${all.length} eyes taken,`,
      `${Math.round(performance.now() - from)} ms | best ${show(best)} | lot ${show(lot)}`,
    );
    found.push({
      ...{ name, seed: Number(seed), year: Number(year), hour, clock, sine },
      ...{
        best,
        lot,
        simple: simplest(scene),
        today: scene.today,
        resting: scene.resting,
        top: all.slice(0, 12),
      },
    });
  }
}
writeFileSync(out, JSON.stringify(found, null, 1));
