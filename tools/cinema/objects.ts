/**
 * Gives Node the sizes of all objects, so that a tool can lay out a town without a browser. It only
 * reads what `tools/objects/make.ts` has made before, and neither makes nor clears away anything.
 *
 * Call `giveObjects` before anything of `src/view/` is imported.
 */

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';
import type { MeasuredEntry } from '../objects/make.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CACHE = path.join(ROOT, 'node_modules/.cache/colony-objects');
const WORKER = path.join(ROOT, 'tools/objects/thread/worker.ts');
const RECIPES = path.join(ROOT, 'tools/objects/thread/recipes');
const LIST = 'virtual:objects';

/** The end of the folder names for each file of recipes, worked out as in `tools/objects/make.ts`. */
async function keysOfRecipes(): Promise<Map<string, string>> {
  const imports = new Map<string, readonly string[]>();
  const graph: Plugin = {
    name: 'graph',
    buildEnd() {
      for (const id of this.getModuleIds()) imports.set(id, this.getModuleInfo(id)!.importedIds);
    },
  };
  await build({
    configFile: false,
    root: ROOT,
    logLevel: 'error',
    plugins: [graph],
    build: { ssr: WORKER, write: false, minify: false, target: 'node22' },
  });
  const isRecipe = (id: string): boolean => path.dirname(id) === RECIPES;
  const keys = new Map<string, string>();
  for (const recipe of [...imports.keys()].filter(isRecipe)) {
    const needed = new Set([recipe, WORKER]);
    for (const id of needed)
      for (const other of imports.get(id) ?? []) if (!isRecipe(other)) needed.add(other);
    const hash = createHash('sha256');
    for (const id of [...needed].sort())
      if (existsSync(id)) hash.update(path.relative(ROOT, id)).update(readFileSync(id));
    keys.set(path.basename(recipe, '.ts'), hash.digest('hex').slice(0, 10));
  }
  return keys;
}

/** Everything that is known about each object, and where the files with its meshes are. */
async function madeObjects(): Promise<{
  manifest: Record<string, MeasuredEntry>;
  files: Map<string, string>;
}> {
  const keys = await keysOfRecipes();
  const folders = existsSync(CACHE) ? readdirSync(CACHE) : [];
  const manifest: Record<string, MeasuredEntry> = {};
  const files = new Map<string, string>();
  for (const [recipe, key] of keys) {
    const made = folders.filter((name) => name.endsWith(`-${key}`) && !name.startsWith('draft-'));
    if (made.length === 0)
      throw new Error(`Nobody has made "${recipe}" yet. Run node tools/objects/make.ts first.`);
    for (const name of made) {
      const folder = path.join(CACHE, name);
      const entry = JSON.parse(
        readFileSync(path.join(folder, 'entry.json'), 'utf8'),
      ) as MeasuredEntry;
      const bulk = path.join(folder, 'bulk-2.txt');
      if (existsSync(bulk)) entry.bulk = readFileSync(bulk, 'utf8');
      for (const { file } of entry.levels) files.set(file, path.join(folder, file));
      manifest[entry.id] = entry;
    }
  }
  return { manifest, files };
}

/** Answers every import of the list of objects from now on. Returns where each file of meshes is. */
export async function giveObjects(): Promise<ReadonlyMap<string, string>> {
  const { manifest, files } = await madeObjects();
  const source = `export default ${JSON.stringify(manifest)};`;
  registerHooks({
    resolve: (name, context, next) =>
      name === LIST ? { url: LIST, format: 'module', shortCircuit: true } : next(name, context),
    load: (url, context, next) =>
      url === LIST ? { format: 'module', source, shortCircuit: true } : next(url, context),
  });
  return files;
}
