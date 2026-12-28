/** What the still pictures show, for the tool that makes them and the page that lays them out. */

import type { Reach } from '../../src/view/orbit-view.ts';

/**
 * Part of the view in orbit that the still pictures show, as tangents from the middle of the lens. It
 * holds all that the page shows between a phone held upright (9 : 19) and a window of 2.2 : 1.
 */
export const REACH: Reach = { left: 0.72, right: 0.9, up: 0.62, down: 0.4 };
/** Pixels of a still picture. */
export const SIZE = { width: 1620, height: 1020 };
