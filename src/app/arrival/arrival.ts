/**
 * What stands on the page until the live picture is there: a still picture of the same world from the
 * same eye, and one line that says what is being done. `early.ts` puts it up before anything else has
 * loaded, and leaves it to the visit in `window.arrival`.
 */

import type { Margins } from '../../view/orbit-view.ts';

export interface Arrival {
  /** Whether it covers for the live picture now. */
  readonly isUp: boolean;
  /** The still picture. What lies below it on the page is drawn, and nobody sees it. */
  readonly picture: HTMLImageElement;
  /**
   * Covers for a world that is on its way, and takes the live picture away. Returns whether there is a still
   * picture of that world. It slides in if another world has just left that way.
   */
  cover(world: string | null, slides?: boolean): boolean;
  /** Whether there is a still picture of a preset as it is. */
  hasStill(world: string): boolean;
  /** Says what is being done now. After a while, it adds that this machine needs longer. */
  say(step: string): void;
  /** The same for something that is counted. `note` stands below it, and a line fills. */
  count(step: string, progress: { done: number; all: number | null }, note: string): void;
  /** Says what will follow by itself, because somebody has asked for it, or takes that back with null. */
  promise(words: string | null): void;
  /** Keeps the picture where the live one will be, behind whatever a face lays over the canvas. */
  fit(margins: Margins): void;
  /** Fades over to the live picture, which has to be there. Resolves when the fade has begun. */
  leave(): Promise<void>;
  /** Says that nothing will follow, and why. Whatever is said after it no longer counts. */
  fail(words: string): void;
  /** Ends it because something went wrong. The page says elsewhere what. */
  give(): void;
}

declare global {
  interface Window {
    arrival?: Arrival;
  }
}
