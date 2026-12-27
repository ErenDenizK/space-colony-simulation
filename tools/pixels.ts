/**
 * Counts what makes a planet look like a photograph from space, in pictures that have been drawn.
 *
 *   node tools/shoot.ts <folder> tools/look/space.json
 *   node tools/pixels.ts <folder> [beginnings of names, with commas]
 *
 * Sea, land, and clouds are told apart by color, which only holds for Maren, with its yellow land and
 * yellow star. For other worlds, `tools/look/space-areas.json` says where to look: a part that shows
 * nothing else, as left, top, width, and height in pixels. Whoever moves clouds has to look again.
 *
 * Beside each color stands the one that `tools/light.ts` works out for the same height of the star.
 * The PNGs hold exactly what the canvas held, so no browser is needed.
 *
 * The goals are estimates. Nobody has measured a real photograph yet.
 */

import { existsSync, readFileSync } from 'node:fs';
import type { LabShot } from '../src/app/lab.ts';
import type { Rgb } from '../src/view/look.ts';
import {
  linearOf,
  luminance,
  planetNamed,
  seenFromOrbit,
  type FromOrbit,
} from './look/from-orbit.ts';
import {
  burnt,
  count,
  readPng,
  rimOf,
  shrunk,
  sineIn,
  type Area,
  type Kind,
} from './look/picture.ts';

interface Job {
  load: { planet: string; changes?: object };
  shots: (LabShot & { name: string })[];
}

/** The picture in which the numbers of the table were chosen, and the ones that show the rest. */
const TABLE = { near: 'maren-space-near', whole: 'maren-space-whole', first: 'maren-first' };
/** Where the giant stands in the first picture of Maren. What is darker than this lies in its night. */
const GIANT: Area = [670, 60, 260, 270];
const NIGHT = 16;
/** The goals for detail were chosen in pictures of a third of this size. */
const SMALLER = 3;
const KINDS: readonly Kind[] = ['sea', 'land', 'cloud'];

const [folder, wanted = ''] = process.argv.slice(2);
if (!folder) throw new Error('Usage: node tools/pixels.ts <folder> [names]');
const read = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const jobs = read('look/space.json') as Job[];
const areas = read('look/space-areas.json') as Record<string, Partial<Record<Kind, Area>>>;
const said = JSON.parse(readFileSync(`${folder}/said.json`, 'utf8')) as Record<
  string,
  { star: number }
>;

const isWanted = (name: string): boolean =>
  wanted.split(',').some((part) => name.startsWith(part)) && existsSync(`${folder}/${name}.png`);
const text = (color: Rgb): string => color.map((c) => Math.round(c)).join('/');
const lightOf = (color: Rgb): number => luminance(linearOf(color));
const pictureOf = (name: string): ReturnType<typeof readPng> =>
  readPng(readFileSync(`${folder}/${name}.png`));

/** What the other tool says about the same kind of surface. The middle one of the clouds stands for all. */
function workedOut(from: FromOrbit, kind: Kind): Rgb | null {
  return (kind === 'cloud' ? from.clouds?.[1] : from[kind])?.codes ?? null;
}

console.log(
  [
    'Picture'.padEnd(22),
    'kind '.padEnd(7),
    'sine',
    '  median     ',
    ' worked out ',
    ' most',
    ' change',
  ].join(' '),
);
for (const { load, shots } of jobs)
  for (const { name, space } of shots) {
    if (!isWanted(name)) continue;
    const isMaren = load.planet === 'maren' && space !== undefined;
    if (!isMaren && !areas[name]) continue;
    const picture = pictureOf(name);
    for (const kind of KINDS) {
      const area = areas[name]?.[kind];
      if (!isMaren && !area) continue;
      const counted = count(picture, area ? null : kind, area);
      if (!counted) continue;
      const sine = sineIn(picture, space!, said[name]!.star, area);
      const other =
        sine === null
          ? null
          : workedOut(seenFromOrbit(planetNamed(load.planet, load.changes), sine), kind);
      const apart = other && Math.max(...counted.median.map((c, i) => Math.abs(c - other[i]!)));
      console.log(
        [
          name.padEnd(22),
          kind.padEnd(7),
          sine?.toFixed(2) ?? '   -',
          text(counted.median).padStart(12),
          (other ? text(other) : '-').padStart(12),
          (apart?.toFixed(0) ?? '-').padStart(5),
          counted.change.toFixed(2).padStart(7),
        ].join(' '),
      );
    }
  }

if (isWanted(TABLE.near)) table();

/** The table that every step of the work on the planet from space is measured by. */
function table(): void {
  const near = pictureOf(TABLE.near);
  const small = shrunk(near, SMALLER);
  const [sea, land, cloud] = KINDS.map((kind) => count(near, kind));
  const changes = KINDS.map((kind) => [count(small, kind), count(near, kind)]);
  if (!sea || !land || !cloud)
    throw new Error(`${TABLE.near} does not show sea, land, and clouds.`);
  const core = lightOf(cloud.brightest);
  const rows: [what: string, now: string, goal: string][] = [
    ['Open sea, median', text(sea.median), '60/80/108, each +-15'],
    ['Land, median', text(land.median), '155/145/130, each +-15'],
    [
      'Cloud, darkest and brightest 5 %',
      [cloud.darkest, cloud.brightest].map((c) => Math.round(luminance(c))).join(' and '),
      'at least 60 apart, the brightest at 212 to 225',
    ],
    ['Sea / cloud core, linear light', (lightOf(sea.median) / core).toFixed(2), 'below 0.15'],
    ['Land / cloud core, linear light', (lightOf(land.median) / core).toFixed(2), '0.25 to 0.45'],
    ...(['1.5 at most', '2 to 6', '3.5 to 8'] as const).map((goal, i): [string, string, string] => [
      `Change between neighbors, ${KINDS[i]!}`,
      changes[i]!.map((one) => one?.change.toFixed(2) ?? '-').join(', whole size '),
      goal,
    ]),
    ['Pixels above 250', `${(burnt(near) * 100).toFixed(2)} %`, 'below 0.1 %, glint apart'],
  ];
  const whole = jobs.flatMap(({ shots }) => shots).find(({ name }) => name === TABLE.whole);
  if (whole?.space && existsSync(`${folder}/${TABLE.whole}.png`)) {
    const rim = rimOf(pictureOf(TABLE.whole), whole.space);
    rows.push([
      'Blue rim, share of the radius',
      `${((rim ?? 0) * 100).toFixed(1)} %`,
      'at most 7.5 %',
    ]);
  }
  if (existsSync(`${folder}/${TABLE.first}.png`)) {
    const giant = count(pictureOf(TABLE.first), (_r, g) => g > NIGHT, GIANT);
    rows.push([
      'The giant, mean of its lit part',
      giant ? luminance(giant.mean).toFixed(0) : '-',
      'as today, +-4',
    ]);
  }
  console.log(`\n${'Maren, near'.padEnd(34)}${'here'.padEnd(26)}goal (an estimate)`);
  for (const [what, now, goal] of rows) console.log(what.padEnd(34) + now.padEnd(26) + goal);
}
