/**
 * Finds the eyes for a few worlds and moments and writes them down, so that `tools/shoot.ts` can draw
 * them beside the view of today and beside one by lot.
 *
 *   node tools/cinema/pick.ts <out.json> <seed> <year> <world>...
 */

import { writeFileSync } from 'node:fs';
import { RandomStream } from '../../src/core/random.ts';
import { chooseVantage, vantagesOf, type Vantage } from '../../src/view/vantage.ts';
import { clocksOf, openWorld, planetByName, whyNot, whyNotOn } from './scene.ts';

const [out = '', seed = '3', year = '25', ...names] = process.argv.slice(2);
const found: unknown[] = [];

for (const name of names) {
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
      ...{ best, lot, today: scene.today, resting: scene.resting, top: all.slice(0, 12) },
    });
  }
}
writeFileSync(out, JSON.stringify(found, null, 1));
