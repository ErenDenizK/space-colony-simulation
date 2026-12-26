import type { ObjectDefinition } from './contract';

/**
 * Every folder in `entries/` and `objects/` registers itself by exporting `definition`. The halls
 * of the page are called `buildings/<folder>`, because some share a name with an object here.
 */
const modules = import.meta.glob<{ definition: ObjectDefinition }>([
  './entries/*/index.ts',
  './objects/*/index.ts',
  '../../buildings/*/index.ts',
]);

const idOf = (path: string): string => {
  const folder = path.split('/').at(-2) ?? '';
  return path.includes('/buildings/') ? `buildings/${folder}` : folder;
};

export const OBJECT_IDS: readonly string[] = Object.keys(modules).map(idOf).sort();

export async function loadDefinition(id: string): Promise<ObjectDefinition> {
  const path = Object.keys(modules).find((candidate) => idOf(candidate) === id);
  const load = path ? modules[path] : undefined;
  if (!load) throw new Error(`Unknown object "${id}". Known: ${OBJECT_IDS.join(', ')}`);
  return (await load()).definition;
}
