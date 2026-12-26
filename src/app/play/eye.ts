/** The places that the eye can go to, and where it is, in words that a page can show. */

import { smoothstep } from '../../core/math.ts';
import type { CameraScale, CameraTarget } from '../../view/camera/camera.ts';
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

/** Heights of the picture over a window and over the town, in meters. */
const AT_WINDOW = 5;
const AT_TOWN = 260;
/** The same at the planet, and where the system begins, in radii of the planet. */
const AT_PLANET = 2.5;
const AT_SYSTEM = 12;
/** What may lie between the middle of the picture and the edge of a large town, in meters. */
const TOWN_REACH = 300;

/** Where the eye is in one picture. */
export interface Stand {
  readonly scale: Scale;
  /** The same as a way: 0 at a window, 1 over the town, 2 at the planet, 3 in the system. */
  readonly depth: number;
  /** Direction in which a free eye looks, in degrees from north. Null while the film has it. */
  readonly heading: number | null;
  /** Whom or what the eye goes along with. */
  readonly followed: Thing | null;
  /** Whether it is over the land, and the town has slid out of the picture. */
  readonly isAstray: boolean;
}

export class Eye {
  private readonly visit: Visit;
  /** Where somebody has sent the eye that has not arrived yet. */
  private goal: Scale | null = null;

  constructor(visit: Visit) {
    this.visit = visit;
  }

  /** Whether somebody has sent the eye somewhere, and it is still on its way. */
  get isTravelling(): boolean {
    const { visit } = this;
    return visit.view.camera.isFlying || visit.isTravelling;
  }

  /** Where the eye is now, or where it has just been sent. Reads the camera once. */
  get now(): Stand {
    const { visit } = this;
    const { camera, position } = visit.view;
    if (this.goal && !this.isTravelling) this.goal = null;
    const { goal } = this;
    if (!camera.isFree) {
      const film: Scale = visit.isOutside
        ? 'system'
        : visit.isDown
          ? 'window'
          : visit.isInOrbit
            ? 'planet'
            : 'town';
      const depth = goal ? SCALES.indexOf(goal) : settled(depthOfFilm(position, visit.restOn));
      return { scale: goal ?? film, depth, heading: null, followed: null, isAstray: false };
    }
    const { scale: seen, size, heading, followed, focus } = camera.at;
    const scale = goal ?? SCALE_OF[seen];
    const { radius } = visit.view;
    return {
      scale,
      depth: goal ? SCALES.indexOf(goal) : settled(depthOf(size, radius)),
      heading: (heading * 180) / Math.PI,
      followed: followed === null ? null : thingFollowed(followed),
      isAstray:
        scale === 'town' && focus !== null && focus.length() > size * 0.8 + TOWN_REACH && !goal,
    };
  }

  get scale(): Scale {
    return this.now.scale;
  }

  /** Whom or what the eye goes along with, or null. */
  get followed(): Thing | null {
    return this.now.followed;
  }

  /** Turns the eye by an angle in degrees, clockwise. */
  turn(degrees: number): void {
    this.visit.view.camera.turn((degrees * Math.PI) / 180);
    this.visit.redraw();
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
    this.goal = scale;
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
}

function thingFollowed(target: CameraTarget): Thing | null {
  if (typeof target === 'string') return null;
  if ('person' in target) return { kind: 'person', person: target.person };
  return 'structure' in target ? { kind: 'structure', structure: target.structure } : null;
}

/** How far a picture of a certain height is on the way from a window to the system. */
function depthOf(size: number, radius: number): number {
  const stops = [AT_WINDOW, AT_TOWN, AT_PLANET * radius, AT_SYSTEM * radius].map(Math.log);
  const at = Math.log(size);
  const next = stops.findIndex((stop) => at < stop);
  if (next < 0) return stops.length - 1;
  if (next === 0) return 0;
  return next - 1 + (at - stops[next - 1]!) / (stops[next]! - stops[next - 1]!);
}

/** The same for a place on the way of the film: -1 in the system, 0 in orbit, 1 at a window. */
function depthOfFilm(position: number, restOn: number): number {
  if (position <= 0) return 2 - position;
  return position < restOn ? 2 - position / restOn : (1 - position) / (1 - restOn);
}

/** Near a stop, a depth holds on to it, so that a light at rest nearly always stands on a key. */
function settled(depth: number): number {
  const stop = Math.floor(depth);
  return stop + smoothstep(0.4, 0.6, depth - stop);
}
