/** Knobs of a sketch, set for each picture by the lab. Not for the main line. */
export const tune = (name: string, usual: number): number =>
  (globalThis as { tune?: Record<string, number> }).tune?.[name] ?? usual;
