/**
 * Says which places the program proposes on some planets, and why.
 *
 *   node tools/places.ts <planet>... [--shots <file.json>]
 *
 * With `--shots`, it also writes a job for `tools/shoot.ts`: the globe with a light on each place from
 * two sides, and each place on natural ground from 40 m and from the height of a person.
 */

import { writeFileSync } from 'node:fs';
import { directionOf, pointOf, writePoint } from '../src/core/land/point.ts';
import { proposePlaces, type Proposal } from '../src/core/land/proposals.ts';
import { KIND_WORDS, whyWords } from '../src/core/land/why.ts';
import { generatePlanet } from '../src/core/planet/generate.ts';
import type { Point } from '../src/core/planet/parameters.ts';
import { PRESETS } from '../src/core/planet/presets.ts';
import type { Vector } from '../src/core/land/terrain.ts';

const words = process.argv.slice(2);
const at = words.indexOf('--shots');
const file = at < 0 ? null : words.splice(at, 2)[1];
const SIZE = { width: 1280, height: 720 };
const jobs: unknown[] = [];

/** The point over which an eye sees the most of the places, and the one across the globe. */
function sides(places: readonly Proposal[], isLocked: boolean): Point[] {
  const ways = places.map(({ point }) => directionOf(point));
  const seen = (from: Vector): number =>
    ways.reduce((sum, [x, y, z]) => {
      const ahead = x * from[0] + y * from[1] + z * from[2];
      return sum + (ahead > 0.4 ? 1 + 0.1 * ahead : 0);
    }, 0);
  const all: Vector[] = [];
  for (let latitude = isLocked ? 10 : -40; latitude <= 40; latitude += 10)
    for (let longitude = -180; longitude < 180; longitude += 10)
      all.push(directionOf({ latitude, longitude }));
  const best = all.reduce((a, b) => (seen(b) > seen(a) ? b : a));
  const other = all
    .filter((one) => one[0] * best[0] + one[1] * best[1] + one[2] * best[2] < -0.3)
    .reduce((a, b) => (seen(b) > seen(a) ? b : a));
  return [best, other].map((one) => pointOf(one));
}

for (const id of words) {
  const planet = PRESETS.find((one) => one.id === id) ?? generatePlanet(Number(id.slice(1)));
  const places = proposePlaces(planet);
  console.log(`\n${id} ${planet.name}`);
  for (const one of places)
    console.log(`  ${KIND_WORDS[one.kind]}, ${writePoint(one.point)}: ${whyWords(one)}`);
  const marks = places.map(({ point }) => writePoint(point));
  const { tidallyLocked } = planet.parameters;
  sides(places, tidallyLocked).forEach((side, i) =>
    jobs.push({
      load: { planet: id, at: writePoint(side), isWild: true, marks, width: 1000, height: 1000 },
      shots: [
        {
          name: `${id}-globe-${i + 1}`,
          clock: 0.6,
          space: { radii: 3.4, height: 80, fromStar: 0, toMiddle: 1, fov: 30, shift: [0, 0] },
        },
      ],
    }),
  );
  places.forEach(({ kind, point, heading, clock, down }, i) => {
    const shot = (name: string, above: number, lower: number): unknown => ({
      name: `${id}-${i + 1}-${kind}-${name}`,
      clock,
      here: { above, heading, down: down + lower },
    });
    jobs.push({
      load: { planet: id, at: writePoint(point), isWild: true, ...SIZE },
      shots: [shot('eye', 1.7, 0), shot('40m', 40, 5)],
    });
  });
}
if (file) writeFileSync(file, JSON.stringify(jobs, null, 1));
