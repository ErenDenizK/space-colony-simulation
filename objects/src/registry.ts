import type { ObjectDefinition } from './contract';

/** Every folder in `entries/` and `objects/` registers itself by exporting `definition`. */
const modules = import.meta.glob<{ definition: ObjectDefinition }>([
  './entries/*/index.ts',
  './objects/*/index.ts',
]);

export const OBJECT_IDS: readonly string[] = Object.keys(modules)
  .map((path) => path.split('/').at(-2) ?? '')
  .sort();

export async function loadDefinition(id: string): Promise<ObjectDefinition> {
  const path = Object.keys(modules).find((candidate) => candidate.split('/').at(-2) === id);
  const load = path ? modules[path] : undefined;
  if (!load) throw new Error(`Unknown object "${id}". Known: ${OBJECT_IDS.join(', ')}`);
  return (await load()).definition;
}
