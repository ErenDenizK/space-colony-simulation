/**
 * What each of the four maps of the star's shadows covers.
 *
 * The film ends at one window, so its finest map stays there and the others around the town. A free
 * eye may look at any place, in a picture of any size. For it, the first two maps lie around what it
 * looks at and grow with the picture, so that a texel stays about as large as a pixel. Once the whole
 * town is a small part of the picture, the finest map covers just the town, because the shadows of
 * houses would be the first to go.
 */

import { OrthographicCamera, Vector3 } from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import type { HandPose } from './stage.ts';

/** Half the width of each map for the film, in meters. The last two always keep theirs. */
export const SHADOW_HALVES = [15, 120, 700, 6500] as const;
/** So many maps grow with the picture of a free eye. */
const GROWING = 2;
/** The least half of the finest map. There a shadow is as soft as a star with a disk makes it. */
const FINEST = 7.5;
/**
 * Half the width of the finest map reaches over at least this share of the picture's height. The
 * second map is not much coarser in larger pictures, so there a smaller part has to be the finest.
 */
const SHARE = { close: 0.75, wide: 0.5, from: 80 };
/** How much wider the second map is, unless that of the film is wider still. */
const WIDER = 4;
/** Room around the town in a map that covers all of it. The outer part of a map fades out. */
const AROUND_TOWN = 1.3;
/** How far a map may be too small or too large before it changes, so that no zoom flickers. */
const PATIENCE = 1.15;
/** The middle of a map may lie so far from what it should cover, as shares of its half. */
const SLACK = [0.22, 0.22, 0.4, 0.4] as const;
/** In a picture higher than this, in meters, shadows of hills are too small to follow. */
const TOO_HIGH = 12000;
/**
 * Half the width of the finest map of the film, as a share of the way from the lookout to the window.
 * A texel is then about as wide as a pixel there. Without this, a town seen from its hill lies in the
 * third map, whose texels are longer than the shadow of a house at noon.
 */
const FILM_SHARE = 0.6;
/** Most times that it halves on the way down. */
const MOST_HALVINGS = 3;
/** Share of the half of a map in which it counts fully. */
const FULL = 0.8;
/**
 * Before a map of the film takes another width, it fades out, and afterwards in, each while the way to
 * the window shrinks by this many halves of itself. Then nobody sees it change.
 */
const FADE = 0.25;

export interface ShadowArea {
  center: Vector3;
  /** Half its width in meters. */
  half: number;
  /** Whether it lies where a free eye looks. */
  isHeld: boolean;
}

/**
 * What the star sees of an area. `relief` is how high hills may stand between the two, and `texel`
 * the width of a texel, both in meters.
 */
export function starCamera(
  { center, half, isHeld }: ShadowArea,
  star: Vector3,
  relief: number,
  texel: number,
): OrthographicCamera {
  const camera = new OrthographicCamera(-half, half, half, -half, 0, 1);
  const back = Math.min(half * 3 + relief, half * 3 + 2600);
  camera.position.copy(center).addScaledVector(star, back);
  camera.up.set(0, Math.abs(star.y) > 0.95 ? 0 : 1, Math.abs(star.y) > 0.95 ? 1 : 0);
  camera.lookAt(center);
  if (isHeld) {
    // Wherever the area lies, its texels meet the ground at the same places. Else edges would crawl.
    camera.updateMatrixWorld();
    const [right, up] = [new Vector3(), new Vector3()];
    camera.matrixWorld.extractBasis(right, up, new Vector3());
    for (const axis of [right, up])
      camera.position.addScaledVector(axis, -(center.dot(axis) % texel));
  }
  camera.near = 0;
  camera.far = back * 2;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}

/** Half the width of the finest map for a picture of some height, both in meters. */
function finestHalf(size: number, now: number): number {
  const share = Math.max(SHARE.wide * size, SHARE.close * Math.min(size, SHARE.from));
  const least = Math.max(share, FINEST);
  if (now >= least / PATIENCE && now <= 2 * least * PATIENCE) return now;
  return FINEST * 2 ** Math.ceil(Math.log2(least / FINEST) - 1e-6);
}

export class ShadowAreas {
  /** From the finest to the widest. */
  readonly all: readonly ShadowArea[] = SHADOW_HALVES.map((half) => ({
    center: new Vector3(),
    half,
    isHeld: false,
  }));
  /** The window that the film ends at, or the middle of the town. */
  private readonly window = new Vector3();

  private core = 0;
  private lookout: Vector3 | null = null;
  private nearest = Infinity;

  /** Half the width that a map needs to cover the whole town, in meters. */
  private town: number = SHADOW_HALVES[1];
  /** What `finestHalf` said last. */
  private finest = FINEST;

  setWindow(at: Vector3): void {
    this.window.copy(at);
  }

  /** Where the film rests on its way, or null, and how far the nearest thing in view is from there. */
  setLookout(eye: Vector3 | null, nearest: number): void {
    this.lookout = eye;
    this.nearest = nearest;
  }

  /** The same for all but the few things that lie far out. */
  setCore(reach: number): void {
    this.core = reach;
  }

  /** `reach` is how far the farthest building stands from the middle, in meters. */
  setTown(reach: number): void {
    this.town = Math.max(SHADOW_HALVES[1], reach * AROUND_TOWN);
  }

  /** What a map should cover now, or null if it may stay as it is. */
  private wanted(i: number, hand: HandPose | undefined, away: number): ShadowArea | null {
    const { center, half, isHeld } = this.all[i]!;
    if (!hand) {
      const { usual, middle } = this.filmArea(i, away);
      return !isHeld && half === usual && center.distanceTo(middle) < 0.01
        ? null
        : { center: middle, half: usual, isHeld: false };
    }
    const { focus, size } = hand;
    if (size > TOO_HIGH) return null;
    let wide: number = SHADOW_HALVES[i]!;
    const finest = finestHalf(size, this.finest);
    this.finest = finest;
    if (i === 0 && finest > this.town && focus.length() < 2 * size)
      return half === this.town && center.length() < 0.01
        ? null
        : { center: new Vector3(), half: this.town, isHeld: true };
    const second = Math.max(finest * WIDER, SHADOW_HALVES[1]);
    if (i < GROWING) wide = i === 0 ? finest : second;
    // Inside one that is finer and wider, nobody would see it.
    else if (wide <= second) return null;
    return half === wide && center.distanceTo(focus) <= SLACK[i]! * half
      ? null
      : { center: focus, half: wide, isHeld: true };
  }

  /** Meters from the lookout to the window, and how often the finest map halves on the way there. */
  private get way(): { long: number; halvings: number } {
    const long = this.lookout?.distanceTo(this.window) ?? 0;
    const wanted = Math.log2(Math.max(long * FILM_SHARE, 1) / SHADOW_HALVES[0]);
    return { long, halvings: clamp(Math.round(wanted), 0, MOST_HALVINGS) };
  }

  /**
   * What a map of the film covers for an eye that is `away` from the window, in meters. It halves in
   * the middle between two places, counted from the lookout, so where the film rests nothing changes.
   */
  private filmArea(i: number, away: number): { usual: number; middle: Vector3 } {
    const [finest, second, third] = SHADOW_HALVES;
    const { long, halvings } = this.way;
    const closer = halvings === 0 ? 0 : Math.log2(long / Math.max(away, 0.1));
    if (i > 0) {
      // The second one stands between its neighbors, until the eye is close to the window.
      const wide = Math.min(this.core * 1.15, Math.sqrt(finest * 2 ** halvings * third));
      const usual = i === 1 && closer < halvings ? Math.max(second, wide) : SHADOW_HALVES[i]!;
      return { usual, middle: new Vector3() };
    }
    const left = halvings - clamp(Math.round(closer), 0, halvings);
    const middle = this.window.clone();
    if (left > 0 && this.lookout) {
      // Toward the lookout, but only as far as it takes to have the nearest things in view inside.
      const widest = finest * 2 ** halvings;
      const missing = Math.max(0, long - this.nearest - FULL * widest);
      const share = (2 ** left - 1) / (2 ** halvings - 1);
      middle.lerp(this.lookout, (missing * share) / long);
    }
    return { usual: finest * 2 ** left, middle };
  }

  /** How much a map counts for an eye of the film, from 0 to 1. Zero where it takes another width. */
  shareOf(i: number, hand: HandPose | undefined, eye: Vector3): number {
    const { long, halvings } = this.way;
    if (hand || i > 1 || halvings === 0) return 1;
    const closer = Math.log2(long / Math.max(eye.distanceTo(this.window), 0.1));
    if (i === 1) {
      const isSame = this.filmArea(1, long).usual === SHADOW_HALVES[1];
      return isSame ? 1 : smoothstep(0, FADE, Math.abs(closer - halvings));
    }
    const change = clamp(Math.floor(closer), 0, halvings - 1) + 0.5;
    return smoothstep(0, FADE, Math.abs(closer - change));
  }

  private take(i: number, { center, half, isHeld }: ShadowArea): void {
    const area = this.all[i]!;
    area.center.copy(center);
    area.half = half;
    area.isHeld = isHeld;
  }

  /** Brings all maps to where they should be, for when each is drawn anew in any case. */
  settle(hand: HandPose | undefined, eye?: Vector3): void {
    for (const i of this.all.keys()) {
      const area = this.wanted(i, hand, eye?.distanceTo(this.window) ?? 0);
      if (area) this.take(i, area);
    }
  }

  /**
   * Moves the one map that is most out of place, and returns its number, or null if all are where
   * they should be. The others still show true shadows, only not everywhere that the eye looks.
   */
  follow(hand: HandPose | undefined, eye?: Vector3): number | null {
    let worst: { i: number; area: ShadowArea; amiss: number } | null = null;
    for (const [i, { center, half }] of this.all.entries()) {
      const area = this.wanted(i, hand, eye?.distanceTo(this.window) ?? 0);
      if (!area) continue;
      const amiss = center.distanceTo(area.center) / half + Math.abs(Math.log2(area.half / half));
      if (!worst || amiss > worst.amiss) worst = { i, area, amiss };
    }
    if (!worst) return null;
    this.take(worst.i, worst.area);
    return worst.i;
  }
}
