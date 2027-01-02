/** What a program reads, from its own text. */

import type { IUniform } from 'three';

/** What three.js sets itself for each mesh and eye. */
const GIVEN = new Set(['modelViewMatrix', 'projectionMatrix', 'viewMatrix', 'cameraPosition']);

/** The names of all uniforms that a shader declares. */
export const uniformsIn = (shader: string): string[] =>
  [...shader.matchAll(/^\s*uniform\s+(?:(?:lowp|mediump|highp)\s+)?\w+\s+(\w+)/gm)].map(
    ([, name]) => name!,
  );

/**
 * The values for a shader: its `own`, and for everything else that it declares those that all programs
 * `shared`. One that nobody has is an error, because WebGL would read it as 0 and say nothing. That is how sand
 * once buried the stones in the shadow maps alone.
 */
export function readBy(
  declared: readonly string[],
  shared: Readonly<Record<string, IUniform>>,
  own: Readonly<Record<string, IUniform>>,
): Record<string, IUniform> {
  const reads: Record<string, IUniform> = { ...own };
  for (const name of declared) {
    if (GIVEN.has(name) || name in reads) continue;
    const value = shared[name];
    if (!value) throw new Error(`A program reads "${name}", and nobody sets it.`);
    reads[name] = value;
  }
  return reads;
}
