/** The still pictures of the presets: what they show, and which one belongs to an address. */

import type { Reach } from '../../view/orbit-view.ts';

/**
 * Part of the view in orbit that every still picture shows, as tangents from the middle of the lens. It
 * holds all that the page shows between a phone held upright (9 : 19) and a window of 2.2 : 1.
 */
export const REACH: Reach = { left: 0.72, right: 0.9, up: 0.62, down: 0.4 };

/** What the page has to know about a still picture before anything else is there. */
export interface Still {
  /** The name of the world. */
  name: string;
  /** The field of view that a rising giant needs, in degrees. See `orbitLens`. */
  rising: number | null;
  /** The picture itself, or where it lies. */
  url: string;
}

/** What `tools/stills.ts` writes down about each picture. */
export interface Made {
  name: string;
  rising: number | null;
  /** Stands for all numbers that the picture was made from. See `traitsOf` in `tools/stills/traits.ts`. */
  traits: string;
}

/**
 * Whether the page opens an address with the first picture of a preset as it is. A changed world looks
 * different, and the shared colony stands in the light of this very hour.
 */
export function stillFor(options: URLSearchParams, first: string): string | null {
  if (options.has('shared') || options.get('ui') === 'window' || options.get('change')) return null;
  return options.get('planet') ?? first;
}
