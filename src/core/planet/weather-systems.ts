/**
 * What the storms of a planet are like: how large they are, how tightly they wind, and the shape of the
 * arm of cloud that winds out of a low. When they come and where they go is in `weather-course.ts`.
 *
 * Each shower of a storm is a band of deeper cloud with the shape of that arm. It turns around the low
 * and sweeps over the town, and the rain in the street falls from it. So whoever looks at the planet
 * from space sees the weather of the town, and there is only one of it.
 *
 * All lengths of a front count in its reach: the way from the town to the middle of a low that passes.
 */

import { atan2, clamp, cos, DEGREES, exp, log, sin, smoothstep, TAU } from '../math.ts';
import type { PlanetParameters } from './parameters.ts';
import type { PlanetFacts } from './physics.ts';
import { COMES_BEFORE, LEAVES_AFTER, OPENS } from './showers.ts';

/** What the arm of cloud that winds out of a low is like, and the bands of rain that turn around it. */
export interface Front {
  /** Way from the town to the middle of the low, in radii of the planet. */
  reach: number;
  /** How tightly it winds: 1 is a full whirl, and 0 a straight wall, where the planet hardly turns. */
  wound: number;
  /** 1 where weather turns to the left as seen from above, as in the north of Earth, and else -1. */
  turns: 1 | -1;
}

/** How fast a planet turns, for its clouds: 1 is a day of 24 hours. */
export const spinOf = ({ tidallyLocked, rotationHours }: PlanetParameters): number =>
  tidallyLocked ? 0.15 : clamp(24 / Math.max(rotationHours, 6), 0.05, 2.2);

/** Share of the speed of thin waves of cold air that is left in moist air full of storms (estimate). */
const STEADY = 0.5;
/** Latitude at which most lows form, as a sine. */
const STORMY_SINE = 0.5;
/** Reach of a front against the distance at which rotation takes hold of moving air (estimate). */
const REACHES = 0.6;
/**
 * Least and most reach, in radii. A smaller one is no weather of a planet, and none is larger than it.
 * Between the two, worlds keep their order: `half` is the reach before that which lies in the middle.
 */
const REACH = { least: 0.16, most: 0.46, half: 0.25, steep: 1.6 };

/**
 * The front of a storm. Its size follows from how far cold air flows before the rotation of the planet
 * turns it aside (the radius of deformation). On Earth, that is about 1,000 km.
 */
export function frontOf(parameters: PlanetParameters, facts: PlanetFacts): Front {
  // Gas constant and heat of a kilogram of air whose molecules have two atoms.
  const gas = 8314 / facts.meanMolarMass;
  const speed = STEADY * gas * Math.sqrt(facts.site.temperatureKelvin / (3.5 * gas));
  const turning = (2 * TAU * STORMY_SINE) / (Math.abs(parameters.rotationHours) * 3600);
  const flows = speed / Math.max(turning, 1e-9) / (facts.radiusKilometers * 1000);
  const { least, most, half, steep } = REACH;
  return {
    reach: least + (most - least) / (1 + exp(steep * log(half / Math.max(REACHES * flows, 1e-6)))),
    wound: 1 - smoothstep(1, 4, flows),
    turns: sin(parameters.siteAngleDegrees * DEGREES) < 0 ? -1 : 1,
  };
}

/** Shape of the arm. Near the town it is nearly straight. Inward it winds up, and outward it falls behind. */
export const ARM = {
  /** Its width where it passes over the town (from pictures of lows over the Atlantic). */
  band: 0.8,
  /** Angle by which it falls behind for each reach at the town, and for the square of the way beyond. */
  lags: 0.3,
  bends: 0.1,
  /** How it winds up inward, for the square of the logarithm of the way that is left to the middle. */
  winds: 1.3,
  /** Nearer to the middle than this, it does not wind up any further. */
  core: 0.14,
  /** Angle before its edge that still counts as before it, and not as behind it. */
  before: 1.2,
  /** It gets narrower toward the middle by this power, and farther out by this share. */
  narrows: 0.25,
  tapers: { from: 1.2, to: 2.8, share: 0.5 },
  /** Beyond so many reaches from the middle of the low, it is gone. */
  ends: { from: 2.2, to: 3 },
} as const;

/**
 * Behind a band the deck of a storm tears, because air sinks there. It opens between two parts of the
 * band, and closes again between two angles around the low, so that it is closed all around before the next
 * front. Such gaps follow many fronts on Earth. How wide they are is an estimate.
 */
export const TEAR = { from: 1, open: 1.45, closing: 2.4, shut: 3.5 } as const;

/** Angle around the low by which a band has turned past the town once this part of it is over the town. */
export const turnedBy = (part: number): number => part * ARM.band;

/**
 * How much of a band has passed over a place: 0 at its edge, 1 at its end, and less than 0 where it has
 * not come yet. `ahead` and `aside` lie along the way of the wind and toward the low, in reaches, and
 * count from the town. `turned` is how far the band has turned past the town. See `turnedBy`.
 */
export const passedOver = (
  front: Pick<Front, 'wound'>,
  ahead: number,
  aside: number,
  turned: number,
): number => armOver(front, ahead, aside, turned).part;

/** The same, and the angle around the low by which the edge of the band has turned past that place. */
export function armOver(
  { wound }: Pick<Front, 'wound'>,
  ahead: number,
  aside: number,
  turned: number,
): { part: number; behind: number } {
  const away = aside - 1;
  const r = Math.max(Math.sqrt(ahead * ahead + away * away), ARM.core);
  const angle = atan2(ahead, -away);
  const out = r - 1;
  const inward = r < 1 ? -log(r) : 0;
  const edge =
    wound *
    (r < 1 ? (ARM.lags + ARM.winds * inward) * inward : -(ARM.lags + ARM.bends * out) * out);
  const turn = (turned + edge - angle + ARM.before) / TAU;
  const behind = (turn - Math.floor(turn)) * TAU - ARM.before;
  const { from, to, share } = ARM.tapers;
  const width =
    ARM.band * (r < 1 ? exp(-ARM.narrows * inward) : 1 - share * smoothstep(from, to, r));
  return { part: (behind * r) / width, behind };
}

/**
 * How much of a band is there while so much of it has passed over the town, from 0 to 1. It gathers
 * upwind and dissolves downwind, both far from the town, so none of them ever leaps to its place.
 */
export const bandAt = (part: number): number =>
  smoothstep(-COMES_BEFORE, -0.5, part) * (1 - smoothstep(OPENS[1], 1 + LEAVES_AFTER, part));

/**
 * How far the deck is torn in a direction from the center of the planet, as the town sees it: east, up,
 * and south. So much of the band has passed over the town.
 */
export function tornOver(
  { front, way }: { front: Front; way: number },
  part: number,
  [x, y, z]: readonly [number, number, number],
): number {
  const reaches = Math.sqrt(2 / Math.max(1 + y, 0.05)) / front.reach;
  const [s, c] = [sin(way), cos(way)];
  const ahead = (x * s + z * c) * reaches;
  const aside = front.turns * (x * c - z * s) * reaches;
  const over = armOver(front, ahead, aside, turnedBy(part));
  const opens = smoothstep(TEAR.from, TEAR.open, over.part);
  return bandAt(part) * opens * (1 - smoothstep(TEAR.closing, TEAR.shut, over.behind));
}

/**
 * Share of a star's light that reaches the town beneath the edge of the cloud above it, where the star
 * stands lower than one sees that edge. `ahead` and `aside` are the way to the place at which its ray
 * meets the base of the cloud, in reaches, and `part` is how much of its band has passed over the town.
 */
export function lightBeneath(front: Front, part: number, ahead: number, aside: number): number {
  const there = passedOver(front, ahead, aside, turnedBy(part));
  return 1 - smoothstep(-0.16, -0.06, there) * (1 - smoothstep(0.98, 1.1, there));
}
