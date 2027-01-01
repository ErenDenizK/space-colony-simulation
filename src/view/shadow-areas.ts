/**
 * What each of the four maps of the star's shadows covers.
 *
 * Near the eye, one still sees the short shadows of a high star, if the finest map reaches there. The
 * film ends at one window, so its finest map ends there too. On the way, it is wider and reaches toward
 * the eye. The others lie around the town. A free eye may look at any place, in a picture of any size.
 * For it, the first two maps lie around what it looks at and grow with the picture, so that a texel stays
 * about as large as a pixel. Along a street, the finest one grows toward the eye, but only where it can
 * reach the foot of the picture and still be fine enough for its middle. Once the whole town is a small
 * part of the picture, the finest map covers just the town, because the shadows of houses would be the
 * first to go.
 */

import { OrthographicCamera, Vector3 } from 'three';
import { clamp } from '../core/math.ts';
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
/** The same for the finest map of the film. */
const FILM_SLACK = 0.1;
/** In a picture higher than this, in meters, shadows of hills are too small to follow. */
const TOO_HIGH = 12000;
/**
 * The finest map of the film reaches over this share of the way from the window to the eye. Closer
 * things lie below the picture. At the glass, its usual width is enough for that, so it lies around the
 * window.
 */
const FILM_REACH = 0.8;
/**
 * It changes its width in so small steps, each this many doublings, that no edge of a shadow moves by more
 * than about a pixel.
 */
const FILM_STEP = 0.25;
/** Share of the half of a map in which it counts fully. Farther out, it fades into the next one. */
const FULL = 0.8;
/** The same share for the finest map of the film, wherever in its slack it lies. */
const FILM_SURE = FULL - FILM_SLACK;
/**
 * For a level look along a street, the finest map grows to at most this many times what it has to reach
 * over. Without growing, it may be as wide as that too before it changes.
 */
const MOST_LEVEL = 2.05;
/** It takes this much more than it needs, so that it can stay for a while. */
const ROOM = 1.06;

export interface ShadowArea {
  center: Vector3;
  /** Half its width in meters. */
  half: number;
  /** Whether it goes along with an eye, so that its texels have to keep to a grid. */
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

/**
 * How far the ground at the lower edge of the picture lies in front of what a free eye looks at, in
 * meters. In a level look, that is most of the way to the eye.
 */
function foreground({ focus, size, above }: HandPose, eye: Vector3): number {
  const away = eye.distanceTo(focus);
  const ahead = Math.sqrt(Math.max(away ** 2 - above ** 2, 0));
  const edge = Math.atan2(above, ahead) + Math.atan(size / 2 / away);
  return edge < Math.PI / 2 ? ahead - above / Math.tan(edge) : ahead;
}

/** What the finest map has to reach over in a picture of some height, both in meters. */
function shareOf(size: number): number {
  return Math.max(SHARE.wide * size, SHARE.close * Math.min(size, SHARE.from));
}

/** Half the width of the finest map for a picture of some height, both in meters. */
function finestHalf(size: number, now: number): number {
  const least = Math.max(shareOf(size), FINEST);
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

  /** Half the width that a map needs to cover the whole town, in meters. */
  private town: number = SHADOW_HALVES[1];
  /** What `finestHalf` said last. */
  private finest = FINEST;
  /** Half the width to which the finest map has grown along a street, or 0 if it has not. */
  private grown = 0;
  /** Whether the finest map reaches toward the eye. Without it, maps lie as before, to compare. */
  reaches = true;

  setWindow(at: Vector3): void {
    this.window.copy(at);
  }

  /** `reach` is how far the farthest building stands from the middle, in meters. */
  setTown(reach: number): void {
    this.town = Math.max(SHADOW_HALVES[1], reach * AROUND_TOWN);
  }

  /**
   * What the finest map of the film covers, for an eye on the way to the window: all from what it covers
   * in the end to what is close to the eye. It never gets wider than the next one, which lies around the
   * town, or it would hide that under larger texels. From farther away, it leaves the window to that one,
   * if the window lies in it.
   */
  private filmArea(eye: Vector3): ShadowArea {
    const now = this.all[0]!;
    const center = this.window.clone();
    const [usual, next, far] = SHADOW_HALVES;
    const away = eye.distanceTo(center);
    const reach = FILM_REACH * away;
    // So far away, the eye moves fast, and the near end of the picture lies outside of the third map.
    if (!this.reaches || away > far || reach <= FILM_SURE * usual)
      return { center, half: usual, isHeld: false };
    const behind = FULL * usual;
    const least = Math.min((reach + behind) / (2 * FILM_SURE), next);
    const steps = Math.ceil(Math.log2(least / usual) / FILM_STEP - 1e-6);
    const stays = now.isHeld && now.half >= least && now.half <= least * 2 ** (1.5 * FILM_STEP);
    const half = stays ? now.half : usual * 2 ** (steps * FILM_STEP);
    const isInNext = Math.hypot(center.x, center.z) + behind <= FULL * next;
    const most = isInNext ? Infinity : FILM_SURE * half - behind;
    const ahead = eye.clone().sub(center).setY(0);
    // Not past the eye, if that is high above.
    center.add(ahead.clampLength(0, clamp(reach - FILM_SURE * half, 0, most)));
    return { center, half, isHeld: true };
  }

  /**
   * Half the width to which the finest map has to grow so that it reaches the foot of the picture and
   * still covers what it did, or 0 if it lies better around the middle.
   */
  private growth(hand: HandPose, eye: Vector3, half: number): number {
    const before = foreground(hand, eye);
    const sure = FULL - SLACK[0];
    const need = (before + FULL * half) / (FULL + sure);
    const most = MOST_LEVEL * shareOf(hand.size);
    if (before <= (this.grown > 0 ? FULL / ROOM ** 2 : FULL) * half) return 0;
    const stays = this.grown * ROOM >= need && this.grown <= need * ROOM ** 2;
    if (stays && this.grown <= most * PATIENCE) return this.grown;
    return need > most ? 0 : Math.min(need * ROOM, most);
  }

  /** What a map should cover now, or null if it may stay as it is. */
  private wanted(i: number, hand: HandPose | undefined, eye?: Vector3): ShadowArea | null {
    const { center, half, isHeld } = this.all[i]!;
    if (!hand) {
      const film =
        i === 0
          ? this.filmArea(eye ?? this.window)
          : { center: new Vector3(), half: SHADOW_HALVES[i]!, isHeld: false };
      const slack = film.isHeld ? FILM_SLACK * half : 0.01;
      const isSame = isHeld === film.isHeld && half === film.half;
      return isSame && center.distanceTo(film.center) <= slack ? null : film;
    }
    const { focus, size, up } = hand;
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
    const middle = focus.clone();
    if (i === 0) {
      this.grown = this.reaches && eye ? this.growth(hand, eye, finest) : 0;
      if (eye && this.grown > 0) {
        wide = this.grown;
        const ahead = eye.clone().sub(focus);
        ahead.addScaledVector(up, -ahead.dot(up)).normalize();
        middle.addScaledVector(ahead, FULL * (wide - finest));
      }
    }
    return half === wide && center.distanceTo(middle) <= SLACK[i]! * half
      ? null
      : { center: middle, half: wide, isHeld: true };
  }

  private take(i: number, { center, half, isHeld }: ShadowArea): void {
    const area = this.all[i]!;
    area.center.copy(center);
    area.half = half;
    area.isHeld = isHeld;
  }

  /** Brings maps to where they should be, for when each of them is drawn anew in any case. */
  settle(
    hand: HandPose | undefined,
    eye?: Vector3,
    maps: Iterable<number> = this.all.keys(),
  ): void {
    for (const i of maps) {
      const area = this.wanted(i, hand, eye);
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
      const area = this.wanted(i, hand, eye);
      if (!area) continue;
      const amiss = center.distanceTo(area.center) / half + Math.abs(Math.log2(area.half / half));
      if (!worst || amiss > worst.amiss) worst = { i, area, amiss };
    }
    if (!worst) return null;
    this.take(worst.i, worst.area);
    return worst.i;
  }
}
