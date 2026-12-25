/**
 * The places that the eye can go to, and where it is. The free camera is built in `src/view/camera`
 * and is on its way. Until it lands, this leads the eye along the one way that there is, so that a
 * page can already be made for the free one.
 */

import type { Visit } from '../visit.ts';

/** From close by to far away. */
export const SCALES = ['window', 'town', 'planet', 'system'] as const;
export type Scale = (typeof SCALES)[number];

export const SCALE_WORDS: Record<Scale, string> = {
  window: 'Window',
  town: 'Town',
  planet: 'Planet',
  system: 'System',
};

export class Eye {
  private readonly visit: Visit;

  constructor(visit: Visit) {
    this.visit = visit;
  }

  /** Where the eye is, or where it is going. */
  get scale(): Scale {
    const { visit } = this;
    if (visit.isOutside) return 'system';
    if (visit.isDown) return 'window';
    return visit.isInOrbit ? 'planet' : 'town';
  }

  canGoTo(scale: Scale): boolean {
    const { visit } = this;
    if (!visit.worldReady) return false;
    if (scale === 'system') return visit.mayGoOut;
    return scale === 'planet' || visit.run !== null;
  }

  goTo(scale: Scale): void {
    if (this.canGoTo(scale)) this.visit.goTo(scale);
  }

  /** One step nearer or further away. */
  step(by: 1 | -1): void {
    const next = SCALES[SCALES.indexOf(this.scale) - by];
    if (next) this.goTo(next);
  }
}
