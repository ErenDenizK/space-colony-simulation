/**
 * What the air and the light need to know about an eye that a visitor moves.
 *
 * The film always looks at the town with the same lens, and much of the picture relies on that: the
 * hour of the town is the hour of the picture, y is the height, and the eye passes the clouds
 * through a gap that the weather leaves above the town. A free eye looks at any place of the globe,
 * through a lens that lets it stand far away. Without a `hand`, all numbers here are those of the
 * film.
 */

import { Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { CLEAR_AIR } from './cloud-deck.ts';
import type { Look, Medium } from './look.ts';
import type { EyePose } from './stage.ts';

export interface FreeAir {
  /** Way up at the place in the picture. Its hour is the hour of the picture. */
  up: Vector3;
  /** Height of the eye above the town's level, in meters, as it would be with the usual lens. */
  altitude: number;
  /** 1 where the eye looks at the place below the star, and -1 where it has it behind. */
  toward: number;
  /** How much closer the lens makes things look. 1 is the usual one. */
  closer: number;
  /** Way in front of the eye whose air is left out, in meters. */
  skipped: number;
  /** How far a line of sight falls per meter of its way, at least a little. 0 for the film. */
  steep: number;
  /** Height of the ground that the eye looks at above the town's level, in meters. */
  ground: number;
  /** Radius of the hole in the clouds in front of the place that the eye looks at, in meters. */
  opening: number;
  /** How far the eye sees clouds below it instead of land, from 0 to 1. */
  aboveClouds: number;
  /** Share of the shade of the clouds that is left on the ground. 1 for the film. */
  shade: number;
  /** How far the lit air below makes the eye close, from 0 to 1. */
  glare: number;
}

const TOWN_UP = new Vector3(0, 1, 0);
/** Heights of the picture, in meters, between which clouds open for whoever comes nearer. */
const OPENS = { from: 12_000, to: 2_000 };
/** The same for smog and storms. They have no gaps, so an eye would be lost in them much earlier. */
const CLEARS = { from: 40_000, to: 5_000 };
/** Radius of the whole opening in heights of the picture. The corners lie at 0.94 of them. */
const OPEN_WIDE = 0.95;
/**
 * Share of their shade that clouds keep on the ground when they have opened. A closed deck shades all
 * of it alike, and without that the weather would be gone. Single clouds would leave stains whose
 * cause nobody sees, so between these shares of the sky, less and less is left.
 */
const SHADE_KEPT = 0.4;
const EVEN_SHADE = { from: 0.7, to: 0.95 };
/** The clouds begin to open this far on the way from the ground up to them. */
const OPENS_BELOW = 0.7;
/** Optical depth, along the line of sight, behind which land is still told apart from sky. */
const CLEAR_DEPTH = 0.9;
/** Angles of the upper edge of the picture to the horizon in which the bright sky comes in. */
const SKY_SHOWS = { from: 0.25, to: -0.2 };
/** What `toward` counts as where no sky is in the picture: the star stands to the side. */
const ASIDE = -0.1;
/**
 * How far an eye closes as it is turned toward a low star, next to the film. The film turns once and
 * slowly. Under a hand, the same change would look as if somebody dimmed the ground.
 */
const TURNED = 0.45;

/**
 * How far an eye closes per optical depth of the lit air below it. The film falls through that air
 * in a moment and closes in front of nearly any of it. A free eye rests there, and it would see clear
 * land lie in the dark.
 */
const GLARE = { film: 2.2, free: 0.8 };

const half = (degrees: number): number => (degrees * Math.PI) / 360;

/** How far a picture of some height has come between two others, on a scale of powers. */
const cameTo = (size: number, { from, to }: { from: number; to: number }): number =>
  1 - smoothstep(Math.log(to), Math.log(from), Math.log(Math.max(size, 1)));

/** Cosine between the ways to two things over level ground. 0 where one of them is straight up. */
function levelCosine(a: Vector3, b: Vector3, up: Vector3): number {
  const [flatA, flatB] = [a, b].map((way) => way.clone().addScaledVector(up, -way.dot(up)));
  return flatA!.dot(flatB!) / Math.max(flatA!.length() * flatB!.length(), 1e-6);
}

/**
 * The longest way to the ground through which an eye still sees something, in meters, for a line of
 * sight that falls by `sine` per meter.
 */
function clearWay(media: readonly Medium[], sine: number): number {
  const depthTo = (way: number): number =>
    media.reduce(
      (sum, { extinction, scaleHeight }) =>
        sum - (extinction[1] * scaleHeight * Math.expm1((-way * sine) / scaleHeight)) / sine,
      0,
    );
  let [near, far] = [0, 1e5];
  if (depthTo(far) <= CLEAR_DEPTH) return Infinity;
  for (let i = 0; i < 24; i += 1) {
    const middle = (near + far) / 2;
    if (depthTo(middle) > CLEAR_DEPTH) far = middle;
    else near = middle;
  }
  return near;
}

/**
 * @param media The gas and the haze of this day.
 * @param usualLens Field of view of the film for this shape of the picture, in degrees.
 * @param distance From the middle of the globe to the town, in meters.
 */
export function freeAir(
  { position, target, fieldOfView, focus, hand }: EyePose,
  star: Vector3,
  {
    cloud,
    cloudWorld,
    radius,
    gas,
    haze,
  }: Pick<Look, 'cloud' | 'cloudWorld' | 'radius' | 'gas' | 'haze'>,
  media: readonly Medium[],
  distance: number,
  usualLens: number,
): FreeAir {
  const look = target.clone().sub(position).normalize();
  // Below a floating town lie bright clouds and no land, through air that is clearer than elsewhere.
  const layer =
    (haze.extinction[1] * haze.scaleHeight + gas.extinction[1] * gas.scaleHeight) *
    (cloudWorld ? CLEAR_AIR.share : 1);
  const film: FreeAir = {
    up: TOWN_UP,
    altitude: position.y,
    toward: levelCosine(look, star, TOWN_UP),
    closer: 1,
    skipped: 0,
    steep: 0,
    ground: 0,
    opening: 0,
    aboveClouds: smoothstep(cloud.base, cloud.top * 1.25, position.y),
    shade: 1,
    glare: 1 - Math.exp(-GLARE.film * layer),
  };
  if (!hand) return film;
  // Right after the film, the lens is still that of the film. So this follows the lens itself.
  const closer = Math.min(1, Math.tan(half(fieldOfView)) / Math.tan(half(usualLens)));
  const share = hand.share ?? 1;
  const near = cameTo(hand.size, OPENS) * share;
  // Under thick smog or in a storm, nothing would be left of the land long before the clouds begin.
  const usualWay = focus * closer;
  const steep = clamp(-look.dot(hand.up), -1, 1);
  const clear = clearWay(media, Math.max(steep, 0.2));
  const skipped =
    focus - usualWay * Math.pow(Math.min(1, clear / usualWay), cameTo(hand.size, CLEARS) * share);
  const center = new Vector3(0, -distance, 0);
  const altitude = position.clone().addScaledVector(look, skipped).distanceTo(center) - distance;
  const ground = hand.focus.distanceTo(center) - distance;
  // Clouds keep their height over the globe, while a town may lie high up on it. Where a mountain
  // reaches into them, they are open from the ground on.
  const risen = distance - radius;
  const opensAt = lerp(Math.min(ground + risen, cloud.base), cloud.base, OPENS_BELOW);
  // With a deck of clouds for ground, a hole in it would lead nowhere.
  const above = cloudWorld ? 0 : smoothstep(opensAt - 1, cloud.base, altitude + risen);
  const edge = Math.asin(steep) - half(fieldOfView);
  const sky = 1 - smoothstep(SKY_SHOWS.to, SKY_SHOWS.from, edge);
  const toward = lerp(ASIDE, levelCosine(look, star, hand.up), sky * TURNED);
  const opened = above * near;
  const over = smoothstep(cloud.base, cloud.top * 1.25, altitude + risen) * (1 - opened);
  return {
    up: film.up.clone().lerp(hand.up, share).normalize(),
    altitude: lerp(film.altitude, altitude, share),
    toward: lerp(film.toward, toward, share),
    closer,
    skipped,
    steep: Math.max(steep, 0.05),
    ground: ground * share,
    opening: OPEN_WIDE * hand.size * opened,
    aboveClouds: lerp(film.aboveClouds, over, share),
    shade: lerp(1, SHADE_KEPT * smoothstep(EVEN_SHADE.from, EVEN_SHADE.to, cloud.coverage), opened),
    glare: lerp(film.glare, -Math.expm1(-GLARE.free * Math.min(layer, CLEAR_DEPTH)), share),
  };
}
