/**
 * Works out how bright sea, land, snow, and clouds look from orbit, for many worlds, in seconds and
 * without a graphics card.
 *
 *   node tools/light.ts [sine of the star's height, 0.8 if left out] [ids of planets, with commas]
 *
 * Colors are those of the screen, straight below the eye. A photograph shows the sea darkest and
 * thick clouds brighter than any land but snow, so the last column tells what breaks that order.
 * `tools/pixels.ts` compares these colors with drawn pictures. See `look/from-orbit.ts` for what is
 * left out here.
 */

import { PRESETS } from '../src/core/planet/presets.ts';
import type { Rgb } from '../src/view/look.ts';
import { complaintsAbout, planetNamed, seenFromOrbit, type Seen } from './look/from-orbit.ts';

/** Imagined planets that are looked at beside the presets. */
const IMAGINED = 30;

const [height = '0.8', wanted] = process.argv.slice(2);
const sine = Number(height);
if (!(sine > 0 && sine <= 1)) throw new Error('Usage: node tools/light.ts [sine] [planets]');
const names = wanted?.split(',') ?? [
  ...PRESETS.map(({ id }) => id),
  ...Array.from({ length: IMAGINED }, (_, i) => `r${i + 1}`),
];

const text = (color: Rgb): string => color.map((c) => Math.round(c)).join('/');
const cell = (seen: Seen | null | undefined): string => (seen ? text(seen.codes) : '-').padEnd(13);

console.log(
  `The star stands at a sine of ${sine}. Clouds: near their edge, inside, thickest, and there on\na side that faces the star.\n`,
);
console.log(
  ['World', 'Land', 'Sea', 'Ice', 'Snow', 'Cloud 0.2', 'Cloud 0.6', 'Cloud 0.9', 'Lit side']
    .map((word) => word.padEnd(13))
    .join(''),
);
let broken = 0;
for (const name of names) {
  const planet = planetNamed(name);
  const from = seenFromOrbit(planet, sine);
  const complaints = complaintsAbout(from);
  if (complaints.length > 0) broken += 1;
  const { land, sea, ice, snow, clouds, cloudSide } = from;
  console.log(
    name.padEnd(13) +
      [land, sea, ice, snow, clouds?.[0], clouds?.[1], clouds?.[2], cloudSide].map(cell).join('') +
      complaints.join(', '),
  );
}
console.log(`\n${broken} of ${names.length} worlds break the order.`);
