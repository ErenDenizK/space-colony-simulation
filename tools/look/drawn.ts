/** Pictures that were drawn here or by the workshop, which sends them as JPG. */

import { existsSync, rmSync } from 'node:fs';

/** Where a picture lies, or null if it was not drawn. */
export const drawnAt = (folder: string, name: string): string | null =>
  [`${folder}/${name}.png`, `${folder}/${name}.jpg`].find((path) => existsSync(path)) ?? null;

/** Takes away the older picture of the same name in the other form, so that nobody reads that one. */
export function dropTwin(path: string): void {
  const twin = path.endsWith('.png') ? path.replace(/png$/, 'jpg') : path.replace(/jpg$/, 'png');
  if (twin !== path) rmSync(twin, { force: true });
}

/** A picture as text that a page can show. */
export const typeOf = (path: string): 'png' | 'jpeg' => (path.endsWith('.png') ? 'png' : 'jpeg');
