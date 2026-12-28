/**
 * Makes the still pictures that the page shows before the live one: the first picture of each preset, from
 * the eye with which the page opens.
 *
 *   node tools/stills.ts [presets]
 *
 * Without names, it makes all of them. `shoot.ts` draws them, on a real graphics card if one is within
 * reach. Look at them afterwards, and commit them. A test tells when a planet has changed since. It
 * does not know about shaders, so make them anew as well after a change to how planets look.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { REACH, type Made } from '../src/app/arrival/stills.ts';
import { PRESETS } from '../src/core/planet/presets.ts';
import type { Lens } from '../src/view/orbit-view.ts';
import { traitsOf } from './stills/traits.ts';

/** Pixels from side to side. A large screen shows them a little softer than the live picture. */
const WIDTH = 1620;
const HEIGHT = Math.round((WIDTH * (REACH.up + REACH.down)) / (REACH.left + REACH.right));
/** Most bytes of one picture, and the qualities to try for that, from 0 to 1. */
const MOST_BYTES = 60_000;
const QUALITIES = [0.86, 0.8, 0.74, 0.68, 0.6, 0.5];

const KEPT = 'src/app/arrival/stills';
const DRAWN = 'output/stills';

const wanted = process.argv.slice(2);
const presets = PRESETS.filter(({ id }) => wanted.length === 0 || wanted.includes(id));
mkdirSync(DRAWN, { recursive: true });
const jobs = presets.map(({ id }) => ({
  // The same land as in the live picture, which most people see in medium.
  load: { planet: id, empty: true, years: 1, quality: 'medium', width: WIDTH, height: HEIGHT },
  shots: [{ name: id, first: REACH, s: 0, year: 0, seconds: 0 }],
}));
writeFileSync(`${DRAWN}/jobs.json`, JSON.stringify(jobs));
const { status } = spawnSync('node', ['tools/shoot.ts', DRAWN, `${DRAWN}/jobs.json`], {
  stdio: 'inherit',
});
// Not yet: the same command goes on from there, once the pictures have come.
if (status !== 0) process.exit(status ?? 1);

const said = JSON.parse(readFileSync(`${DRAWN}/said.json`, 'utf8')) as Record<
  string,
  { lens: Lens }
>;
const list = `${KEPT}/stills.json`;
const made = (existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : {}) as Record<
  string,
  Made
>;
mkdirSync(KEPT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const planet of presets) {
  const { id, name } = planet;
  const kind = existsSync(`${DRAWN}/${id}.jpg`) ? 'jpeg' : 'png';
  const drawn = readFileSync(`${DRAWN}/${id}.${kind === 'jpeg' ? 'jpg' : 'png'}`);
  const packed = await page.evaluate(
    async ({ source, qualities, most }) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext('2d')!.drawImage(image, 0, 0);
      for (const quality of qualities) {
        const text = canvas.toDataURL('image/webp', quality).split(',')[1]!;
        if ((text.length * 3) / 4 <= most) return text;
      }
      return null;
    },
    {
      source: `data:image/${kind};base64,${drawn.toString('base64')}`,
      qualities: QUALITIES,
      most: MOST_BYTES,
    },
  );
  if (!packed) throw new Error(`The picture of ${id} does not get small enough.`);
  const { fieldOfView, shift } = said[id]!.lens;
  // Only a giant that rises beside the planet leaves the middle of the lens in the middle.
  made[id] = { name, rising: shift[0] === 0 ? fieldOfView : null, traits: traitsOf(planet) };
  const bytes = Buffer.from(packed, 'base64');
  writeFileSync(`${KEPT}/${id}.webp`, bytes);
  console.log(id, `${(bytes.length / 1000).toFixed(1)} kB`, JSON.stringify(made[id]));
}
await browser.close();
const sorted = Object.fromEntries(
  PRESETS.flatMap(({ id }) => (made[id] ? [[id, made[id]] as const] : [])),
);
writeFileSync(list, `${JSON.stringify(sorted, null, 2)}\n`);
