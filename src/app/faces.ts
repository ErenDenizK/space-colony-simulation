/**
 * Which face of the page an address asks for. The first words of the page, the page itself, and the
 * tools have to agree on it, so it stands in one place.
 */

export const FACE_NAMES = ['edges', 'old', 'window', 'bare'] as const;
export type FaceName = (typeof FACE_NAMES)[number];

/** What everybody sees who asks for no face, or for one that is gone. */
export const USUAL: FaceName = 'edges';

export function faceIn(options: URLSearchParams): FaceName {
  const wish = options.get('ui');
  return FACE_NAMES.find((name) => name === wish) ?? USUAL;
}
