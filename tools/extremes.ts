/**
 * Lists worlds with a setting pushed to its end, as jobs for `shoot.ts`:
 *
 *     node tools/shoot.ts output/extremes "$(node tools/extremes.ts)"
 *
 * Random planets hardly ever reach these ends, and visitors do so in a minute.
 */

import type { PlanetParameters } from '../src/core/planet/parameters.ts';

const WORLDS: readonly (readonly [name: string, planet: string, Partial<PlanetParameters>])[] = [
  ['crushing-air', 'mars', { pressureBar: 90 }],
  ['no-air', 'mars', { massEarth: 0.02, pressureBar: 0 }],
  ['thick-haze', 'mars', { hazeOpticalDepth: 4 }],
  ['thick-cloud', 'mars', { cloudOpticalDepth: 40, pressureBar: 0.5 }],
  ['far-out', 'mars', { orbitAu: 12 }],
  ['no-star', 'mars', { starMassSolar: 0 }],
  ['bright-star', 'mars', { starMassSolar: 1.6, orbitAu: 3 }],
  ['heavy', 'mars', { massEarth: 8 }],
  ['steep', 'mars', { reliefKilometers: 30 }],
  ['all-sea', 'mars', { waterCoverage: 1, orbitAu: 1, pressureBar: 1 }],
  ['at-the-pole', 'mars', { siteAngleDegrees: 89 }],
  ['hot-inside', 'mars', { internalHeat: 3 }],
  ['dark-and-dense', 'starless', { pressureBar: 60 }],
  ['dark-and-hazy', 'starless', { hazeOpticalDepth: 4 }],
  ['deep-in-the-cloud', 'venus', { siteAltitudeKilometers: 30 }],
  ['dry-and-thin', 'trappist-1e', { waterCoverage: 0, pressureBar: 0.01 }],
];

/** From space, above the town, and in front of a house. */
const PLACES = [0, 0.45, 0.75];

const jobs = WORLDS.map(([name, planet, changes]) => ({
  load: { planet, seed: 2, quality: 'low', width: 480, height: 300, years: 13, changes },
  shots: PLACES.map((s) => ({ name: `${name}-${s}`, s, year: 12, sine: 0.35 })),
}));

process.stdout.write(JSON.stringify(jobs));
