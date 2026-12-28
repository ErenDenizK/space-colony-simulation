/**
 * The large weather of a planet: which systems there are on a day, where, and what each is like.
 *
 * Whirls belong to the planet and stand where they are. A storm in the record of a colony is one more
 * of them: a low that stands beside the town for as long as the record says that there is a storm. An
 * arm of cloud winds out of it and lies over the town all that time. Each shower is a band of deeper
 * cloud with the same shape. It turns around the low and sweeps over the town, and the rain in the
 * street falls from it. So whoever looks at the planet from space sees the weather of the town, and
 * there is only one of it.
 *
 * All lengths of a front count in its reach: the way from the town to the middle of the low.
 */

import { atan2, clamp, DEGREES, exp, log, sin, smoothstep, TAU } from '../math.ts';
import { RandomStream } from '../random.ts';
import type { PlanetParameters } from './parameters.ts';
import type { PlanetFacts } from './physics.ts';
import { COMES_BEFORE, LEAVES_AFTER, OPENS } from './showers.ts';

/** A place around which weather winds up. */
export interface Whirl {
  /** In radians. The map of a world whose star never moves has the star over its pole. */
  latitude: number;
  longitude: number;
  /** In radii of the planet. */
  radius: number;
  /** How far its middle has turned the weather, in radians. */
  twist: number;
}

/** What the arm of cloud that winds out of a low is like, and the bands of rain that turn around it. */
export interface Front {
  /** Way from the town to the middle of the low, in radii of the planet. */
  reach: number;
  /** How tightly it winds: 1 is a full whirl, and 0 a straight wall, where the planet hardly turns. */
  wound: number;
  /** 1 where weather turns to the left as seen from above, as in the north of Earth, and else -1. */
  turns: 1 | -1;
}

/** A storm of the record, as weather that has a place. */
export interface Spell {
  kind: 'spell';
  /** Day of the record on which it begins. */
  begins: number;
  front: Front;
}

/** A storm as the record tells it. */
export interface StormOnRecord {
  startDay: number;
  opticalDepth: number;
}

/** How fast a planet turns, for its clouds: 1 is a day of 24 hours. */
export const spinOf = ({ tidallyLocked, rotationHours }: PlanetParameters): number =>
  tidallyLocked ? 0.15 : clamp(24 / Math.max(rotationHours, 6), 0.05, 2.2);

/** The whirls of a planet. `key` is its own, so each planet has others. */
export function whirlsOf(random: RandomStream, parameters: PlanetParameters): Whirl[] {
  const count = Math.round(4 + 9 * smoothstep(0.1, 1.6, spinOf(parameters)));
  return Array.from({ length: count }, (_, i) => {
    const latitude = random.between(0.25, 1.05) * (i % 2 === 0 ? 1 : -1);
    return {
      latitude,
      longitude: random.between(0, Math.PI * 2),
      radius: random.between(0.16, 0.42),
      twist: random.between(1.6, 3.4) * (latitude > 0 ? 1 : -1),
    };
  });
}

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

/** The storm of the record that is under way on a day, as weather with a place, or null. */
export function spellOn(
  storms: readonly StormOnRecord[],
  day: number,
  parameters: PlanetParameters,
  facts: PlanetFacts,
): Spell | null {
  // The page may not tell the end of a storm before it has come, so nobody asks for it here.
  const storm = storms.findLast(({ startDay }) => startDay <= day);
  return storm
    ? { kind: 'spell', begins: storm.startDay, front: frontOf(parameters, facts) }
    : null;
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

/** Part of the standing arm that lies over the town. */
const STANDS = 0.5;
/** Parts between which the standing arm begins, and ends. Its border is wide, so that it frays. */
const STANDING = { begins: [-0.42, 0.12], ends: [0.88, 1.42] } as const;

/** Angle around the low by which a band has turned past the town once this part of it is over the town. */
export const turnedBy = (part: number): number => part * ARM.band;

/**
 * How much of a band has passed over a place: 0 at its edge, 1 at its end, and less than 0 where it has
 * not come yet. `ahead` and `aside` lie along the way of the wind and toward the low, in reaches, and
 * count from the town. `turned` is how far the band has turned past the town. See `turnedBy`.
 */
export function passedOver(
  { wound }: Pick<Front, 'wound'>,
  ahead: number,
  aside: number,
  turned: number,
): number {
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
  return (behind * r) / width;
}

/** The same for the arm that stands over the town as long as the storm lasts. */
export const standingPart = (front: Pick<Front, 'wound'>, ahead: number, aside: number): number =>
  passedOver(front, ahead, aside, turnedBy(STANDS));

/** How far that arm covers a place at a part of it, from 0 to 1. */
export const standsAt = (part: number): number =>
  smoothstep(...STANDING.begins, part) * (1 - smoothstep(...STANDING.ends, part));

/** How far a place that is so many reaches away from the low still belongs to its storm, from 0 to 1. */
export const withinStorm = (away: number): number =>
  1 - smoothstep(ARM.ends.from, ARM.ends.to, away);

/**
 * How much of a band is there while so much of it has passed over the town, from 0 to 1. It gathers
 * upwind and dissolves downwind, both far from the town, so none of them ever leaps to its place.
 */
export const bandAt = (part: number): number =>
  smoothstep(-COMES_BEFORE, -0.5, part) * (1 - smoothstep(OPENS[1], 1 + LEAVES_AFTER, part));

/**
 * Share of a star's light that reaches the town beneath the edge of the cloud above it, where the star
 * stands lower than one sees that edge. `ahead` and `aside` are the way to the place at which its ray
 * meets the base of the cloud, in reaches. `part` is how much of a band has passed over the town, and
 * null asks for the arm that stands there between two of them.
 */
export function lightBeneath(
  front: Front,
  part: number | null,
  ahead: number,
  aside: number,
): number {
  if (part === null) {
    const away = Math.sqrt(ahead * ahead + (aside - 1) * (aside - 1));
    return 1 - standsAt(standingPart(front, ahead, aside)) * withinStorm(away);
  }
  const there = passedOver(front, ahead, aside, turnedBy(part));
  return 1 - smoothstep(-0.16, -0.06, there) * (1 - smoothstep(0.98, 1.1, there));
}
