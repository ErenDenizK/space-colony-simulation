/** What the page may ask of the machine that it runs on. */

import { QUALITIES, type Quality } from '../view/stage.ts';
import { WEARS_LAND } from '../view/world.ts';
import { isHeld } from './fingers.ts';

/** Shortest side of a screen, in points, below which it is that of a phone. */
const PHONE = 600;

/**
 * How fine the pictures are. Whoever holds the screen in the hands gets no more than its memory can
 * hold, whatever the address asks for. `isSparing` takes the least of all.
 */
export function chooseQuality(options: URLSearchParams, isSparing = false): Quality {
  if (isSparing) return QUALITIES.low;
  const wish = options.get('quality');
  const isPhone = Math.min(screen.width, screen.height) < PHONE;
  const usual = isPhone ? 'low' : isHeld() ? 'tablet' : 'medium';
  if (wish === 'low' || wish === 'tablet') return QUALITIES[wish];
  if (usual === 'medium' && (wish === 'medium' || wish === 'high')) return QUALITIES[wish];
  return QUALITIES[usual];
}

/**
 * Whether every picture has to be whole, however long it takes. Tools say so with `pace=no`, and `scale` in the
 * address holds one size, to look at it. Everybody else gets smaller pictures where the card falls behind.
 * Most of all whoever has asked for a plainer one.
 */
export const wantsWhole = (options: URLSearchParams): boolean =>
  options.get('pace') === 'no' || options.has('scale');

/** Whether the land away from a town is drawn as water and slides have worn it: `?worn=1`, or `?worn=0`. */
export function wearsLand(options: URLSearchParams): boolean {
  const asked = options.get('worn');
  return asked === null ? WEARS_LAND : asked !== '0';
}
