/** The places that the eye can go to, and where it is, in words that a page can show. */

import type { CameraScale } from '../../view/camera/camera.ts';
import type { Visit } from '../visit.ts';
import type { Thing } from './things.ts';

/** From close by to far away. */
export const SCALES = ['window', 'town', 'planet', 'system'] as const;
export type Scale = (typeof SCALES)[number];

export const SCALE_WORDS: Record<Scale, string> = {
  window: 'Window',
  town: 'Town',
  planet: 'Planet',
  system: 'System',
};

const SCALE_OF: Record<CameraScale, Scale> = {
  window: 'window',
  home: 'window',
  town: 'town',
  land: 'town',
  planet: 'planet',
  system: 'system',
};

export class Eye {
  private readonly visit: Visit;

  constructor(visit: Visit) {
    this.visit = visit;
  }

  /** Where the eye is, or where the film is taking it. */
  get scale(): Scale {
    const { visit } = this;
    const { camera } = visit.view;
    if (camera.isFree) return SCALE_OF[camera.at.scale];
    if (visit.isOutside) return 'system';
    if (visit.isDown) return 'window';
    return visit.isInOrbit ? 'planet' : 'town';
  }

  /** The direction in which the eye looks, in degrees from north. 0 while the film has it. */
  get heading(): number {
    const { camera } = this.visit.view;
    return camera.isFree ? (camera.at.heading * 180) / Math.PI : 0;
  }

  /** Whom or what the eye goes along with, or null. */
  get followed(): Thing | null {
    const { followed } = this.visit.view.camera.at;
    if (!followed || typeof followed === 'string') return null;
    if ('person' in followed) return { kind: 'person', person: followed.person };
    return 'structure' in followed ? { kind: 'structure', structure: followed.structure } : null;
  }

  canGoTo(scale: Scale): boolean {
    const { visit } = this;
    if (!visit.worldReady) return false;
    if (scale === 'system') return visit.mayGoOut;
    return scale === 'planet' || visit.run !== null;
  }

  /** Flies there, and leaves the eye in the hand of the visitor. Only a window is the film's. */
  goTo(scale: Scale): void {
    const { visit } = this;
    if (!this.canGoTo(scale)) return;
    if (scale === 'window' || !visit.view.camera.goTo(scale)) visit.goTo(scale);
    visit.redraw();
  }

  /** Flies to a thing. Returns whether it is somewhere now. */
  goToThing(thing: Thing): boolean {
    const { camera } = this.visit.view;
    if (thing.kind === 'structure') return camera.goTo({ structure: thing.structure });
    return thing.kind === 'person' && camera.goTo({ person: thing.person });
  }

  /** Goes along with a thing, or with nobody. */
  goAlongWith(thing: Thing | null): boolean {
    const { camera } = this.visit.view;
    if (thing?.kind === 'person') return camera.follow({ person: thing.person });
    if (thing?.kind === 'structure') return camera.follow({ structure: thing.structure });
    return camera.follow(null);
  }

  /** One step nearer or further away. */
  step(by: 1 | -1): void {
    const next = SCALES[SCALES.indexOf(this.scale) - by];
    if (next) this.goTo(next);
  }
}
