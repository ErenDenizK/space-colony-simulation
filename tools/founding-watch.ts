/**
 * Watches a founding that takes time, and counts whatever may never be seen in it.
 *
 *   node tools/founding-watch.ts                                the trial world, its first 300 days
 *   node tools/founding-watch.ts --world "lot 1" --world undine others, one after the other
 *   node tools/founding-watch.ts --from 40 --to 70 --every 2    closer, in a shorter time
 *   node tools/founding-watch.ts --luck 4 --json                another luck, for other tools
 *
 * It draws nothing. It lets the colony live as in front of the quiet window, where a week passes in
 * an hour, and looks at twelve pictures a second through short stretches (`--seconds 60`): one every
 * so many days, and one whenever a site begins, its cloth closes, its last poles are due, or a
 * building is done. What it counts:
 *
 *   alone    something moves, rises, or fills, and nobody is within reach
 *   pops     something of hands, or somebody, appears or vanishes in the open, or jumps
 *   inside   somebody is in cloth, a rack, a cart, a leg of the ship, or the wall of a building
 *   through  a scaffold or a porch goes through a neighbor, its scaffold, a rack, or the ship
 *   floats   poles or things end above the ground
 *   leaps    a building, a scaffold, a cloth, or a pile changes by more than one act at once
 *
 * One picture counts once for each thing, and a case is what nobody saw for ten seconds before. To see
 * the first one again, begin with the day in the last column, as in `--from 53.81 --to 53.95`. It
 * ends with 1 if it has found any of these, and with 0 otherwise. Then it lists which kinds of
 * buildings people put up act by act, and who works where. `lot <number>` is the first planet from
 * that number on with firm ground. On any world but that of the trial, it surveys the town first.
 */

import { createServer } from 'vite';
import { makeObjects } from './objects/make.ts';
import type { Found, Wish } from './founding-watch/watch.ts';

const args = process.argv.slice(2);
const KNOWN = ['world', 'luck', 'from', 'to', 'every', 'seconds'];
const worlds: string[] = [];
const numbers = { luck: 0, from: 0, to: 300, every: 20, seconds: 60 };
let isJson = false;
for (let i = 0; i < args.length; i += 1) {
  const name = args[i]!.replace('--', '');
  if (name === 'json') {
    isJson = true;
    continue;
  }
  const value = args[(i += 1)];
  if (!KNOWN.includes(name) || value === undefined)
    throw new Error(
      `What is "${name}"? There are --json and --${KNOWN.join(', --')}, with a value.`,
    );
  if (name === 'world') {
    // "lot 7" may come as one word or as two.
    const number = value === 'lot' ? args[(i += 1)] : null;
    worlds.push(number ? `lot ${number}` : value);
  } else numbers[name as keyof typeof numbers] = Number(value);
}
if (worlds.length === 0) worlds.push('maren');
const { luck, from, to: until, every, seconds } = numbers;
if (!(every > 0 && seconds > 0 && until > from && Number.isFinite(luck)))
  throw new Error('--every and --seconds are more than 0, and --to is after --from.');

const SHIPS = {
  home: 'the ship in which people live stands there',
  hull: 'only an empty hull lies there, and NOT THE SHIP IN WHICH PEOPLE LIVE',
  none: 'NO SHIP IS IN THE PICTURE',
};

/** One line for each fault at all buildings of one kind, with the plots on which it was seen. */
function tableOf({ lines }: Pick<Found, 'lines'>): string {
  const groups = new Map<string, { rows: Found['lines']; where: string; plots: string[] }>();
  for (const line of lines) {
    const [, plot, kind] = /^plot (\d+) (.*)$/.exec(line.where) ?? [];
    const where = kind ?? line.where;
    const key = `${line.sort} ${line.what} ${where}`;
    const group = groups.get(key) ?? { rows: [], where, plots: [] };
    groups.set(key, group);
    group.rows.push(line);
    if (plot) group.plots.push(plot);
  }
  const rows = [...groups.values()].map(({ rows: same, where, plots }) => {
    const first = same.reduce((a, b) => (b.first < a.first ? b : a));
    const most = Math.max(...same.map(({ size }) => size));
    const sum = (of: 'pictures' | 'cases'): string =>
      String(same.reduce((all, line) => all + line[of], 0));
    return [
      ...[first.sort, first.what, where, plots.sort((a, b) => Number(a) - Number(b)).join(' ')],
      ...[sum('pictures'), sum('cases'), most > 0 ? most.toFixed(2) : ''],
      ...[first.first.toFixed(2), String(first.from)],
    ];
  });
  const head = ['', 'what', 'where', 'plots', 'pictures', 'cases', 'most', 'first day', '--from'];
  const all = [head, ...rows];
  const wide = head.map((_, i) => Math.max(...all.map((row) => row[i]!.length)));
  const line = (row: readonly string[]): string =>
    row.map((cell, i) => (i < 4 ? cell.padEnd(wide[i]!) : cell.padStart(wide[i]!))).join('  ');
  return all.map((row) => line(row).trimEnd()).join('\n');
}

function totalsOf(all: readonly Found[]): string {
  const sorts = new Map<string, { pictures: number; cases: number }>();
  for (const { lines } of all)
    for (const { sort, pictures, cases } of lines) {
      const sum = sorts.get(sort) ?? { pictures: 0, cases: 0 };
      sorts.set(sort, { pictures: sum.pictures + pictures, cases: sum.cases + cases });
    }
  const counted = [...sorts].map(
    ([sort, { pictures, cases }]) => `${sort} ${cases} (${pictures} pictures)`,
  );
  return counted.join(', ') || 'nothing that may not be';
}

const server = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false },
  ...{ appType: 'custom', logLevel: 'error' },
});
let hasFaults: boolean;
try {
  const say = (text: string): void => console.error(text);
  say('Reading the objects. If one has changed, it is made first, which can take minutes.');
  const { files } = await makeObjects();
  // `ssrLoadModule` gives up after a minute.
  await server.environments.ssr.transformRequest('virtual:objects');
  const watching = (await server.ssrLoadModule('/tools/founding-watch/watch.ts')) as {
    readObjectsFrom: (files: ReadonlyMap<string, string>) => void;
    watchFounding: (wish: Wish, say: (text: string) => void) => Promise<Found>;
  };
  watching.readObjectsFrom(files);
  const all: Found[] = [];
  for (const world of worlds) {
    const found = await watching.watchFounding({ world, luck, from, until, every, seconds }, say);
    all.push(found);
    if (isJson) continue;
    console.log(`\n${found.planet} (${world}), luck ${luck}, days ${from} to ${until}`);
    console.log(
      `${found.pictures} pictures in ${found.stretches} stretches. ` +
        `${found.isSurveyed ? 'The town is surveyed' : 'Nobody has surveyed the town'}, and ` +
        `${SHIPS[found.ship ?? 'none']}. ` +
        `${found.outside.toFixed(1)} people are outside on average.\n`,
    );
    console.log(tableOf(found));
    console.log(`\nAct by act: ${found.byHand.join(', ') || 'nothing'}`);
    console.log(`By nobody: ${found.byNobody.join(', ') || 'nothing'}\n`);
    for (const [key, { people, counted }] of Object.entries(found.sites)) {
      const names = Object.entries(people)
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => `${name} ${Math.round((100 * count) / counted)}%`);
      console.log(`${key}: ${names.join(', ') || 'nobody'}`);
    }
  }
  hasFaults = all.some(({ lines }) => lines.length > 0);
  if (isJson) console.log(JSON.stringify(all, null, 2));
  else console.log(`\nIn all: ${totalsOf(all)}.`);
} finally {
  await server.close();
}
process.exitCode = hasFaults ? 1 : 0;
