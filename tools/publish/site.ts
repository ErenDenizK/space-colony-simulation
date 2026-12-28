/**
 * The folder that goes out: `builds/<name>/` for each build that is kept, `models/` with the meshes of all of
 * them, and a few files that lead there. Nothing here knows git or the net.
 */

import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { Gate } from './gate.ts';
import { goneTo, leadingTo, UNLISTED } from './pages.ts';

/** What `builds.json` says of a build. */
export interface Listed {
  name: string;
  commit: string;
  at: string;
}

export interface Builds {
  /** The build to which `index.html` leads, and the one to which it led before. */
  current: string;
  before: string | null;
  /** The last one that Eren called good. */
  good: string | null;
  /** All builds that are kept, the oldest first. */
  builds: Listed[];
}

/** What `build.json` beside a build says. */
export interface Built extends Listed {
  /** Stands for everything that the build was made from. See `sourcesOf`. */
  sources: string;
  /** The same for everything that its tests and shaders were checked with. See `checkedOf`. */
  checked: string;
  /** Said until somebody has held it in their hands there. */
  tablet: string;
  gate: Gate;
  models: string[];
}

/** So many of the last builds are kept. */
const KEPT = 3;
/** GitHub takes no file above 100 MB, and no site above 1 GB. Some room is left. */
const MOST = { file: 95e6, site: 900e6 };

export const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
const writeJson = (path: string, what: unknown): void =>
  writeFileSync(path, `${JSON.stringify(what, null, 1)}\n`);

export const folderOf = (site: string, name: string): string => join(site, 'builds', name);

export function buildsIn(site: string): Builds | null {
  const path = join(site, 'builds.json');
  return existsSync(path) ? readJson<Builds>(path) : null;
}

export const builtIn = (site: string, name: string): Built =>
  readJson<Built>(join(folderOf(site, name), 'build.json'));

export function writeBuilt(site: string, built: Built): void {
  writeJson(join(folderOf(site, built.name), 'build.json'), built);
}

/** The day and the next free letter, such as `2026-12-28-b`. */
export function nextName(day: string, taken: readonly string[]): string {
  const letters = taken
    .filter((name) => name.startsWith(`${day}-`))
    .map((name) => name.charCodeAt(day.length + 1));
  const next = letters.length > 0 ? Math.max(...letters) + 1 : 'a'.charCodeAt(0);
  if (next > 'z'.charCodeAt(0)) throw new Error(`No letter is left for ${day}.`);
  return `${day}-${String.fromCharCode(next)}`;
}

/** Which builds stay: the last three, the last good one, and those that `index.html` leads to or led to. */
export function kept({ builds, current, before, good }: Builds): Listed[] {
  const named = new Set([current, before, good]);
  return builds.filter(({ name }, i) => i >= builds.length - KEPT || named.has(name));
}

function filesUnder(folder: string, way = ''): string[] {
  return readdirSync(join(folder, way), { withFileTypes: true }).flatMap((one) => {
    if (one.name === '.git') return [];
    const path = way ? `${way}/${one.name}` : one.name;
    return one.isDirectory() ? filesUnder(folder, path) : [path];
  });
}

/** Writes all files that depend on which builds there are, and takes away what belongs to none of them. */
export function settle(site: string, wish: Builds): void {
  const builds = { ...wish, builds: kept(wish) };
  const names = builds.builds.map(({ name }) => name);
  if (!names.includes(builds.current)) throw new Error(`There is no build ${builds.current}.`);
  for (const name of readdirSync(join(site, 'builds')))
    if (!names.includes(name)) rmSync(folderOf(site, name), { recursive: true });
  const used = new Set(names.flatMap((name) => builtIn(site, name).models));
  const models = join(site, 'models');
  for (const file of readdirSync(models)) if (!used.has(file)) rmSync(join(models, file));
  for (const file of used)
    if (!existsSync(join(models, file))) throw new Error(`The mesh ${file} is missing.`);
  writeJson(join(site, 'builds.json'), builds);
  writeFileSync(join(site, 'index.html'), leadingTo(builds.current));
  writeFileSync(join(site, '404.html'), goneTo(builds.current, names));
  // Without it, GitHub would look for pages to make from these files.
  writeFileSync(join(site, '.nojekyll'), '');
  const sizes = filesUnder(site).map((path) => ({ path, size: statSync(join(site, path)).size }));
  const large = sizes.find(({ size }) => size > MOST.file);
  if (large) throw new Error(`${large.path} is too large for GitHub.`);
  const whole = sizes.reduce((sum, { size }) => sum + size, 0);
  if (whole > MOST.site)
    throw new Error(`The site has ${(whole / 1e6).toFixed(0)} MB, which is too much for GitHub.`);
}

/** The first page with its files beside it, for one build. `source` is the folder `start`. */
function layStart(source: string, folder: string, name: string): void {
  const assets = readdirSync(join(folder, 'assets'));
  const only = (what: string, pattern: RegExp): string => {
    const found = assets.filter((file) => pattern.test(file));
    if (found.length !== 1) throw new Error(`The build has ${found.length} files for ${what}.`);
    return found[0]!;
  };
  const text = readFileSync(join(source, 'index.html'), 'utf8')
    .replace(/\.\/assets\/(atkinson[\w-]+-normal)\.woff2/g, (_, font: string) => {
      return `./assets/${only(font, new RegExp(`^${font}-[\\w-]{8}\\.woff2$`))}`;
    })
    .replace('Sürüm BUILD', `Sürüm ${name}`);
  writeFileSync(join(folder, 'start.html'), text);
  mkdirSync(join(folder, 'start'));
  for (const file of readdirSync(source))
    if (file.endsWith('.jpg')) copyFileSync(join(source, file), join(folder, 'start', file));
}

/**
 * Puts a build that Vite has just made into the site. Its maps go to a folder of their own, because nobody
 * outside needs them. `index.html` goes on leading to where it led, unless there was nothing before.
 */
export function layOut(
  site: string,
  made: string,
  start: string,
  maps: string,
  about: Omit<Built, 'models'>,
): void {
  const { name, commit, at } = about;
  const folder = folderOf(site, name);
  if (existsSync(folder)) throw new Error(`There is a build ${name} already.`);
  mkdirSync(join(site, 'builds'), { recursive: true });
  mkdirSync(join(site, 'models'), { recursive: true });
  const models = readdirSync(join(made, 'models')).sort();
  for (const file of models) {
    const place = join(site, 'models', file);
    // Their names carry what is in them, so one that is there is the same.
    if (!existsSync(place)) copyFileSync(join(made, 'models', file), place);
  }
  cpSync(made, folder, {
    recursive: true,
    filter: (path) => path !== join(made, 'models'),
  });
  mkdirSync(maps, { recursive: true });
  for (const file of filesUnder(folder).filter((path) => path.endsWith('.map')))
    renameSync(join(folder, file), join(maps, file.split('/').at(-1)!));
  const page = join(folder, 'index.html');
  const text = readFileSync(page, 'utf8');
  if (!text.includes('<head>')) throw new Error('The page of the build has no head.');
  writeFileSync(page, text.replace('<head>', `<head>\n    ${UNLISTED}`));
  layStart(start, folder, name);
  writeBuilt(site, { ...about, models });
  const old = buildsIn(site);
  settle(site, {
    current: old?.current ?? name,
    before: old?.before ?? null,
    good: old?.good ?? null,
    builds: [...(old?.builds ?? []), { name, commit, at }],
  });
}

/**
 * Takes builds out of the site that are not ready to go out. Whoever is led to one of them would find nothing,
 * so that is refused.
 */
export function without(site: string, held: readonly string[]): void {
  const builds = buildsIn(site)!;
  const known = (name: string | null): string | null =>
    name !== null && held.includes(name) ? null : name;
  settle(site, {
    current: builds.current,
    before: known(builds.before),
    good: known(builds.good),
    builds: builds.builds.filter(({ name }) => !held.includes(name)),
  });
}

/** Lets `index.html` lead to another build. */
export function lead(site: string, name: string): void {
  const builds = buildsIn(site);
  if (!builds?.builds.some((one) => one.name === name))
    throw new Error(
      `There is no build ${name}. There are ${namesOf(builds).join(', ') || 'none'}.`,
    );
  if (builds.current === name) return;
  settle(site, { ...builds, current: name, before: builds.current });
}

export const namesOf = (builds: Builds | null): string[] =>
  (builds?.builds ?? []).map(({ name }) => name);

/** The build to go back to: the one before in time, or else the last good one. */
export function earlier({ builds, current, before, good }: Builds): string {
  const at = builds.findIndex(({ name }) => name === current);
  const last = builds[at - 1]?.name;
  // Two steps back would lead forward again if only `before` counted.
  const isOlder = (name: string | null): name is string =>
    name !== null && name < current && builds.some((one) => one.name === name);
  const found = isOlder(before) ? before : (last ?? (isOlder(good) ? good : undefined));
  if (!found) throw new Error(`There is no build before ${current}.`);
  return found;
}
