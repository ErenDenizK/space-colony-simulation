/**
 * Draws moments by lot and takes their pictures: any world, any year, any hour, any height.
 * Nobody chooses, so whatever is poor shows. Look at every picture, also at the poor ones.
 *
 *   node tools/lots.ts <folder> [lot=1] [count=12] [width=960] [height=600]
 *
 * The same lot gives the same moments. `<folder>/lots.json` says what each picture shows.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { RandomStream } from '../src/core/random.ts';
import { PRESETS } from '../src/core/planet/presets.ts';

const YEARS = 100;
/** Share of the draws that take a known world. The others are imagined. */
const KNOWN = 0.4;
/** Where the eye is, and how often. Most visitors spend their time on the hill and at a window. */
const PLACES = [
  { name: 'orbit', share: 0.15, shot: () => ({ s: 0 }) },
  {
    name: 'on the way',
    share: 0.2,
    shot: (random: RandomStream) => ({ s: random.between(0.1, 0.5) }),
  },
  { name: 'hill', share: 0.4, shot: () => ({ rest: true }) },
  { name: 'window', share: 0.25, shot: () => ({ s: 1 }) },
];

const [folder, ...rest] = process.argv.slice(2);
if (!folder) throw new Error('Usage: node tools/lots.ts <folder> [lot=1] [count=12]');
const options = Object.fromEntries(rest.map((option) => option.split('='))) as Record<
  string,
  string
>;
const number = (name: string, otherwise: number): number => Number(options[name] ?? otherwise);

const lot = number('lot', 1);
const jobs = Array.from({ length: number('count', 12) }, (_, i) => {
  const random = new RandomStream('lots', lot, i);
  const planet = random.chance(KNOWN)
    ? PRESETS[random.integer(0, PRESETS.length - 1)]!.id
    : `r${random.integer(1, 99999)}`;
  const seed = random.integer(1, 999);
  const year = random.integer(1, YEARS);
  const clock = Math.round(random.uniform() * 1000) / 1000;
  const place = PLACES[random.weighted(PLACES.map(({ share }) => share))]!;
  const name = `${String(lot)}-${String(i + 1).padStart(2, '0')}`;
  return {
    load: {
      planet,
      seed,
      years: YEARS,
      quality: 'medium',
      width: number('width', 960),
      height: number('height', 600),
    },
    shots: [{ name, year, clock, ...place.shot(random) }],
    place: place.name,
  };
});

mkdirSync(folder, { recursive: true });
writeFileSync(`${folder}/lots.json`, JSON.stringify(jobs, null, 2));
execFileSync('node', ['tools/shoot.ts', folder, `${folder}/lots.json`], { stdio: 'inherit' });
