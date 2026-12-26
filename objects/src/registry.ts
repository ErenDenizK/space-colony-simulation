import type { ObjectDefinition } from './contract';

type Entry = () => Promise<{ definition: ObjectDefinition }>;

/**
 * Every folder in `entries/`, `objects/`, and `buildings/` registers itself by exporting
 * `definition`. What lies in `buildings/` answers to `buildings/<folder>`, and to its bare name as
 * long as nothing here has taken that name over.
 */
const buildings = import.meta.glob<{ definition: ObjectDefinition }>('../../buildings/*/index.ts');
const own = import.meta.glob<{ definition: ObjectDefinition }>([
  './entries/*/index.ts',
  './objects/*/index.ts',
]);
const folderOf = (path: string): string => path.split('/').at(-2) ?? '';
const entries = new Map<string, Entry>();
for (const [path, load] of Object.entries(buildings)) {
  entries.set(folderOf(path), load);
  entries.set(`buildings/${folderOf(path)}`, load);
}
for (const [path, load] of Object.entries(own)) entries.set(folderOf(path), load);

export const OBJECT_IDS: readonly string[] = [...entries.keys()].sort();

export async function loadDefinition(id: string): Promise<ObjectDefinition> {
  const load = entries.get(id);
  if (!load) throw new Error(`Unknown object "${id}". Known: ${OBJECT_IDS.join(', ')}`);
  return (await load()).definition;
}
