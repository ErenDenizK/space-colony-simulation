import type { ObjectDefinition } from './contract';

type Entry = () => Promise<{ definition: ObjectDefinition }>;

/**
 * Every folder in `entries/`, `objects/`, and `buildings/` registers itself by exporting
 * `definition`. Where a building has been made anew in `objects/`, the new one keeps the name.
 */
const modules = new Map<string, Entry>();
const older = import.meta.glob<{ definition: ObjectDefinition }>('../../buildings/*/index.ts');
const own = import.meta.glob<{ definition: ObjectDefinition }>([
  './entries/*/index.ts',
  './objects/*/index.ts',
]);
for (const [path, load] of [...Object.entries(older), ...Object.entries(own)])
  modules.set(path.split('/').at(-2) ?? '', load);

export const OBJECT_IDS: readonly string[] = [...modules.keys()].sort();

export async function loadDefinition(id: string): Promise<ObjectDefinition> {
  const load = modules.get(id);
  if (!load) throw new Error(`Unknown object "${id}". Known: ${OBJECT_IDS.join(', ')}`);
  return (await load()).definition;
}
