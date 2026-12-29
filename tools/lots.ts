/**
 * Draws views by lot, as a visitor with a free camera could come upon them, and takes their
 * pictures: any world, any year, any hour, any height, any direction, looking at something that is
 * there. Nobody chooses, so whatever is poor shows. Look at every picture, also at the poor ones.
 *
 *   node tools/lots.ts <folder> [lot=1] [worlds=8] [views=3] [from=1] [width=640] [height=400] [eye=free]
 *
 * The same lot gives the same views, before and after a change. Each world is looked at in some
 * views of other years, hours, and places, because building a world takes long. `<folder>/lots.json` says what each
 * picture shows, `said.json` what the lab found there, and `sheet-*.jpg` puts each view beside a
 * frame of the same kind that the owner loves (see `tools/look/loved-frames.ts`). `from` goes on
 * with a round that broke off, at that world, `sheets=only` draws nothing anew, and `eye=film` keeps to the way
 * down that the page flies by itself.
 *
 * `<folder>/judge/` holds the same pictures and the loved frames, mixed and numbered, for somebody
 * who has not built any of them. `<folder>/key.json` says which is which. Do not show it to them.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import type { LabShot } from '../src/app/lab.ts';
import type { Look } from '../src/app/lab-places.ts';
import { RandomStream } from '../src/core/random.ts';
import { PRESETS } from '../src/core/planet/presets.ts';
import { drawSheet } from './look/compare.ts';
import { drawnAt, typeOf } from './look/drawn.ts';
import { takeTurn } from './turns.ts';
import { drawAway, NOT_YET } from './workshop/send.ts';

const YEARS = 100;
/** Share of the draws that take a known world. The others are imagined. */
const KNOWN = 0.4;
/** Where the eye is on the way of the film, and how often. */
const FILM = [
  { share: 0.15, shot: () => ({ s: 0 }) },
  { share: 0.2, shot: (random: RandomStream) => ({ s: random.between(0.1, 0.5) }) },
  { share: 0.4, shot: () => ({ rest: true }) },
  { share: 0.25, shot: () => ({ s: 1 }) },
];
/** What a visitor looks at, and how often. */
const SUBJECTS: readonly { at: Look['at']; share: number }[] = [
  { at: 'town', share: 0.22 },
  { at: 'edge', share: 0.18 },
  { at: 'house', share: 0.22 },
  { at: 'shore', share: 0.14 },
  { at: 'hill', share: 0.12 },
  { at: 'land', share: 0.12 },
];
/** Degrees by which a visitor looks down less or more steeply than the camera does by itself. */
const LEAN = { least: -25, most: 35 };
const PER_SHEET = 8;

const [folder, ...rest] = process.argv.slice(2);
if (!folder) throw new Error('Usage: node tools/lots.ts <folder> [lot=1] [worlds=8] [views=3]');
const options = Object.fromEntries(rest.map((option) => option.split('='))) as Record<
  string,
  string
>;
const number = (name: string, otherwise: number): number => Number(options[name] ?? otherwise);
const lot = number('lot', 1);

function freeEye(random: RandomStream): { look: Look } {
  const { at } = SUBJECTS[random.weighted(SUBJECTS.map(({ share }) => share))]!;
  return {
    look: {
      at,
      pick: [random.uniform(), random.uniform()],
      far: Math.round(random.uniform() * 1000) / 1000,
      heading: Math.round(random.between(0, 360)),
      // Two draws, so that most stay close to how the camera looks by itself.
      lean: Math.round(
        (random.between(LEAN.least, LEAN.most) + random.between(LEAN.least, LEAN.most)) / 2,
      ),
    },
  };
}

interface Job {
  load: { planet: string } & Record<string, unknown>;
  shots: (LabShot & { name: string })[];
}

const all = Array.from({ length: number('worlds', 8) }, (_, i): Job => {
  const world = new RandomStream('lots', lot, i);
  const planet = world.chance(KNOWN)
    ? PRESETS[world.integer(0, PRESETS.length - 1)]!.id
    : `r${world.integer(1, 99999)}`;
  const seed = world.integer(1, 999);
  const shots = Array.from({ length: number('views', 3) }, (_, k) => {
    const random = new RandomStream('views', lot, i, k);
    return {
      name: `${lot}-${String(i + 1).padStart(2, '0')}${'abcdefghij'[k] ?? k}`,
      year: random.integer(1, YEARS),
      clock: Math.round(random.uniform() * 1000) / 1000,
      ...(options.eye === 'film'
        ? FILM[random.weighted(FILM.map(({ share }) => share))]!.shot(random)
        : freeEye(random)),
    };
  });
  return {
    load: {
      planet,
      seed,
      years: YEARS + 1,
      quality: 'medium',
      width: number('width', 640),
      height: number('height', 400),
    },
    shots,
  };
});

mkdirSync(`${folder}/judge`, { recursive: true });
writeFileSync(`${folder}/lots.json`, JSON.stringify(all, null, 2));
const away =
  options.sheets === 'only' ? 0 : await drawAway(folder, all.slice(number('from', 1) - 1));
if (away === NOT_YET) {
  console.log('And then run this again with sheets=only.');
  process.exit(away);
}
// What did not come through at the workshop is missing from the sheets, as it would be here.
if (away === null) {
  await takeTurn();
  for (const [i, job] of all.entries()) {
    if (i < number('from', 1) - 1) continue;
    writeFileSync(`${folder}/job.json`, JSON.stringify(job, null, 2));
    // Each world gets its own browser, so that a page that dies takes no other world with it.
    const { status } = spawnSync('node', ['tools/shoot.ts', folder, `${folder}/job.json`], {
      stdio: 'inherit',
    });
    if (status !== 0) console.log(`World ${i + 1} (${job.load.planet}) did not come through.`);
  }
}

/** The loved frames that a view is measured by, by how much is in the picture and by the light. */
const LOVED: readonly { most: number; day: readonly string[]; night: readonly string[] }[] = [
  {
    most: 60,
    day: ['wind-home', 'home-trappist-1e', 'home-maren', 'home-mars', 'wind-low-sun'],
    night: ['neral-window-night', 'home-starless', 'night-round-window'],
  },
  {
    most: 5000,
    day: ['trappist-1e-town-dusk', 'wind-hill', 'volcano-noon', 'shore-bench'],
    night: ['volcano-night', 'volcano-evening'],
  },
  { most: 25000, day: ['mars-above'], night: ['volcano-night'] },
  { most: Infinity, day: ['mars-space'], night: ['mars-space'] },
];

const said = JSON.parse(readFileSync(`${folder}/said.json`, 'utf8')) as Record<
  string,
  { star: number; found?: { size: number } }
>;
const drawn = all
  .flatMap(({ shots }) => shots)
  .filter(({ name }) => drawnAt(folder, name) !== null);
const pairs = drawn.map(({ name }, i) => {
  const size = said[name]?.found?.size ?? 300;
  const row = LOVED.find(({ most }) => size <= most)!;
  const group = (said[name]?.star ?? 1) < -0.05 ? row.night : row.day;
  return { name, loved: group[i % group.length]! };
});
const browser = await chromium.launch();
const page = await browser.newPage();
const picture = (path: string): string =>
  `data:image/${typeOf(path)};base64,${readFileSync(path, 'base64')}`;
/** What the owner saw is the floor, so it goes first where today's frame shows something else. */
const lovedPath = (name: string): string => {
  const seen = `tools/look/loved/as-seen/${name}.jpg`;
  return existsSync(seen) ? seen : `tools/look/loved/${name}.jpg`;
};
for (let i = 0; i < pairs.length; i += PER_SHEET) {
  const rows = pairs
    .slice(i, i + PER_SHEET)
    .map(({ name, loved }) => [
      picture(drawnAt(folder, name)!),
      ...(existsSync(lovedPath(loved)) ? [picture(lovedPath(loved))] : []),
    ]);
  const path = `${folder}/sheet-${i / PER_SHEET + 1}.jpg`;
  writeFileSync(path, await drawSheet(page, rows, 640, 0.88));
}
/** The loved ones go among the views, so that nobody judges by knowing which they are. */
const loved = [...new Set(pairs.map((pair) => pair.loved))].filter((name) =>
  existsSync(lovedPath(name)),
);
const order = new RandomStream('judge', lot);
const mixed = [
  ...drawn.map(({ name }) => ({ name, path: drawnAt(folder, name)! })),
  ...loved.map((name) => ({ name, path: lovedPath(name) })),
]
  .map((one) => ({ ...one, at: order.uniform() }))
  .sort((a, b) => a.at - b.at);
const key: Record<string, string> = {};
for (const [i, { name, path }] of mixed.entries()) {
  const called = String(i + 1).padStart(2, '0');
  key[called] = name;
  const sheet = await drawSheet(page, [[picture(path)]], 640, 0.9);
  writeFileSync(`${folder}/judge/${called}.jpg`, sheet);
}
writeFileSync(`${folder}/key.json`, JSON.stringify(key, null, 2));
await browser.close();
console.log(`${drawn.length} views and ${loved.length} loved frames in ${folder}/judge`);
