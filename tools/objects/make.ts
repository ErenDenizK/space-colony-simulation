/**
 * Makes the meshes of all objects, or finds the ones made before.
 *
 *   node tools/objects/make.ts
 *
 * The page never runs the code in `objects/`. That would cost a visitor
 * seconds for each object. The results stay in a cache that is not committed,
 * because the code can always make them again. A change to one object makes
 * only that object again.
 */

import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { build, type Plugin } from 'vite';
import type { ObjectEntry } from '../../src/view/objects/manifest.ts';
import type { OutlineEntry } from '../../src/view/objects/outline.ts';
import { isTorn } from '../../src/view/objects/torn.ts';
import { bulkIn } from './bulk.ts';
import type { Made, Order } from './made.ts';
import { outlineIn, outlineKey } from './outline.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CACHE = path.join(ROOT, 'node_modules/.cache/colony-objects');
/** Milliseconds that results stay which nobody asked for: three days. */
const KEPT_FOR = 3 * 86_400_000;
const WORKER = path.join(ROOT, 'tools/objects/thread/worker.ts');
/** Begins the name of the file with the plainest mesh of every object. */
const PLAINEST = 'plainest';
const RECIPES = path.join(ROOT, 'tools/objects/thread/recipes');

/** An object as the page gets it. See `bulk.ts` and `outline.ts` in `src/view/objects/`. */
export type MeasuredEntry = ObjectEntry & { bulk?: string; outline: OutlineEntry };

export interface Objects {
  manifest: Readonly<Record<string, MeasuredEntry>>;
  /** Where each file of the manifest is. */
  files: ReadonlyMap<string, string>;
}

interface Bundle {
  code: string;
  /** Changes whenever anything changes that the objects of a recipe file depend on. */
  keys: ReadonlyMap<string, string>;
}

/** Puts the object code and the tools here into one file that a thread can run. */
async function bundle(): Promise<Bundle> {
  const imports = new Map<string, readonly string[]>();
  const graph: Plugin = {
    name: 'graph',
    buildEnd() {
      for (const id of this.getModuleIds()) imports.set(id, this.getModuleInfo(id)!.importedIds);
    },
  };
  const result = await build({
    configFile: false,
    root: ROOT,
    logLevel: 'error',
    plugins: [graph],
    build: { ssr: WORKER, write: false, minify: false, target: 'node22' },
  });
  const { output } = (Array.isArray(result) ? result[0]! : result) as {
    output: { type: string; code?: string }[];
  };
  const code = output.find((chunk) => chunk.type === 'chunk')?.code;
  if (!code || output.length !== 1) throw new Error('The object code did not fit into one file.');

  const isRecipe = (id: string): boolean => path.dirname(id) === RECIPES;
  const keyOf = (recipe: string): string => {
    const needed = new Set([recipe, WORKER]);
    for (const id of needed)
      for (const other of imports.get(id) ?? []) if (!isRecipe(other)) needed.add(other);
    const hash = createHash('sha256');
    for (const id of [...needed].sort())
      if (existsSync(id)) hash.update(path.relative(ROOT, id)).update(readFileSync(id));
    return hash.digest('hex').slice(0, 10);
  };
  const recipes = [...imports.keys()].filter(isRecipe);
  return { code, keys: new Map(recipes.map((id) => [path.basename(id, '.ts'), keyOf(id)])) };
}

/** Works through the orders on as many threads as there are processors. */
async function carryOut(
  orders: readonly Order[],
  worker: string,
  finish: (made: Made, order: Order) => void,
): Promise<void> {
  const waiting = [...orders];
  const serve = (): Promise<void> =>
    new Promise((resolve, reject) => {
      const thread = new Worker(worker);
      let order: Order | undefined;
      const next = (): void => {
        order = waiting.shift();
        if (order) thread.postMessage(order);
        else {
          resolve();
          void thread.terminate();
        }
      };
      thread.on('error', reject);
      thread.on('message', ({ made, error }: { made?: Made; error?: string }) => {
        if (made) {
          finish(made, order!);
          next();
          return;
        }
        waiting.length = 0;
        void thread.terminate();
        reject(new Error(error));
      });
      next();
    });
  await Promise.all(
    Array.from({ length: Math.min(availableParallelism(), orders.length) }, serve),
  );
}

/** Keeps two processes from doing the same work at once. Returns how to let the next one in. */
async function lockCache(): Promise<() => void> {
  const lock = path.join(CACHE, 'lock');
  mkdirSync(CACHE, { recursive: true });
  for (;;) {
    try {
      writeFileSync(lock, String(process.pid), { flag: 'wx' });
      return () => rmSync(lock, { force: true });
    } catch {
      try {
        process.kill(Number(readFileSync(lock, 'utf8')) || 0, 0);
      } catch {
        // Whoever held it is gone.
        rmSync(lock, { force: true });
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
}

async function findOrMake(): Promise<Objects> {
  const { code, keys } = await bundle();
  const release = await lockCache();
  const worker = path.join(CACHE, `worker-${process.pid}.mjs`);
  try {
    // Inside the project, so that the code finds its packages.
    writeFileSync(worker, code);
    const { recipes } = (await import(pathToFileURL(worker).href)) as {
      recipes: Record<string, string[]>;
    };
    const orders = Object.entries(recipes).flatMap(([file, ids]) =>
      ids.map((id): Order => ({ id, name: `${id}-${keys.get(file)!}` })),
    );
    const missing = orders.filter(({ name }) => !existsSync(path.join(CACHE, name)));
    if (missing.length > 0) {
      console.log(`Making ${missing.length} objects. This happens once after a change to them.`);
      const start = Date.now();
      await carryOut(missing, worker, ({ entry, files, notes = [] }, { name }) => {
        const draft = path.join(CACHE, `draft-${name}`);
        rmSync(draft, { recursive: true, force: true });
        mkdirSync(draft);
        for (const file of files) writeFileSync(path.join(draft, file.name), file.bytes);
        writeFileSync(path.join(draft, 'entry.json'), JSON.stringify(entry));
        renameSync(draft, path.join(CACHE, name));
        console.log(`  ${entry.id}, ${Math.round((Date.now() - start) / 1000)} s`);
        for (const note of notes) console.log(`    ${note}`);
      });
    }
    const names = new Set(orders.map(({ name }) => name));
    // Another branch may still need what this one does not, so only old results are thrown away.
    for (const name of readdirSync(CACHE)) {
      const place = path.join(CACHE, name);
      if (name !== 'lock' && !names.has(name) && Date.now() - statSync(place).mtimeMs > KEPT_FOR)
        rmSync(place, { recursive: true, force: true });
    }
    const files = new Map<string, string>();
    const key = outlineKey(ROOT);
    const manifest = Object.fromEntries(
      orders.map(({ id, name }) => {
        const folder = path.join(CACHE, name);
        const entry = JSON.parse(
          readFileSync(path.join(folder, 'entry.json'), 'utf8'),
        ) as ObjectEntry;
        for (const { file } of entry.levels) files.set(file, path.join(folder, file));
        const bulk = bulkIn(folder, entry);
        const outline = outlineIn(folder, name, key, entry);
        if (outline.contact)
          files.set(outline.contact.file, path.join(folder, outline.contact.file));
        return [id, { ...entry, ...(bulk !== undefined && { bulk }), outline }];
      }),
    );
    return { manifest: withPlainest(manifest, files), files };
  } finally {
    rmSync(worker, { force: true });
    release();
  }
}

/**
 * Puts the plainest mesh of every object into one small file, so that the page can ask for all of
 * them at once and nothing is ever missing. Returns the entries, which know it by its place there.
 */
function withPlainest(
  manifest: Readonly<Record<string, MeasuredEntry>>,
  files: Map<string, string>,
): Record<string, MeasuredEntry> {
  const parts: Buffer[] = [];
  let start = 0;
  const placed = Object.entries(manifest).map(([id, entry]) => {
    const plainest = entry.levels.findLast((level) => !isTorn(id, level))!;
    const { file, length } = plainest;
    const from = plainest.start;
    parts.push(readFileSync(files.get(file)!).subarray(from, from + length));
    start += length;
    return { id, entry, plainest, start: start - length };
  });
  const bytes = Buffer.concat(parts);
  const name = `${PLAINEST}-${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}.bin`;
  const place = path.join(CACHE, name);
  if (!existsSync(place)) writeFileSync(place, bytes);
  files.set(name, place);
  return Object.fromEntries(
    placed.map(({ id, entry, plainest, start }) => {
      const levels = entry.levels.map((level) =>
        level === plainest ? { ...level, file: name, start } : level,
      );
      return [id, { ...entry, levels }];
    }),
  );
}

let known: Promise<Objects> | null = null;

/** The first call after a change takes up to a minute for each object. */
export function makeObjects(): Promise<Objects> {
  known ??= findOrMake();
  return known;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { manifest } = await makeObjects();
  for (const { id, levels } of Object.values(manifest)) {
    const size = levels.map(
      ({ triangles, length }) => `${triangles} (${Math.round(length / 1024)} kB)`,
    );
    console.log(id.padEnd(22), size.join(', '));
  }
}
