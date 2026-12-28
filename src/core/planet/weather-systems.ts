/**
 * The large weather of a planet: which systems there are on a day, where, and what each is like.
 *
 * Whirls belong to the planet and stand where they are. A storm in the record of a colony is one more
 * of them, with a front of its own: a low beside the way of the wind, and an arm of deep cloud that
 * winds out of it and passes over the town. The rain that falls in the street falls from this arm. So
 * whoever looks at the planet from space sees the weather of the town, and there is only one of it.
 *
 * All lengths of a front count in its reach: the way from the town to the middle of the low.
 */

import { atan2, clamp, DEGREES, exp, log, sin, smoothstep, TAU } from '../math.ts';
import { RandomStream } from '../random.ts';
import type { PlanetParameters } from './parameters.ts';
import type { PlanetFacts } from './physics.ts';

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

/** The arm of deep cloud that winds out of a low. */
export interface Front {
  /** Way from the town to the middle of the low, in radii of the planet. */
  reach: number;
  /** Width of the arm where it passes over the town. */
  band: number;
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
/** Least and most reach, in radii. A smaller one is no weather of a planet, and none is larger than it. */
const REACH = { least: 0.2, most: 0.44 };
/** Width of an arm against its reach (from pictures of lows over the Atlantic). */
const BAND = 0.8;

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
  return {
    reach: clamp(REACHES * flows, REACH.least, REACH.most),
    band: BAND,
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
} as const;

/**
 * How much of an arm has passed over a place: 0 at its edge, 1 at its end, and less than 0 where it has
 * not come yet. `ahead` and `aside` lie along the way of the front and toward its low, in reaches, and
 * count from where its edge meets the way of the town.
 */
export function passedOver(
  { band, wound }: Pick<Front, 'band' | 'wound'>,
  ahead: number,
  aside: number,
): number {
  const away = aside - 1;
  const r = Math.max(Math.sqrt(ahead * ahead + away * away), ARM.core);
  const angle = atan2(ahead, -away);
  const out = r - 1;
  const inward = r < 1 ? -log(r) : 0;
  const edge =
    wound *
    (r < 1 ? (ARM.lags + ARM.winds * inward) * inward : -(ARM.lags + ARM.bends * out) * out);
  const turn = (edge - angle + ARM.before) / TAU;
  const behind = (turn - Math.floor(turn)) * TAU - ARM.before;
  const { from, to, share } = ARM.tapers;
  const width = band * (r < 1 ? exp(-ARM.narrows * inward) : 1 - share * smoothstep(from, to, r));
  return (behind * r) / width;
}

/** How far a front has moved past the town, in reaches, once this part of its arm is over it. */
export function movedBy(front: Pick<Front, 'band' | 'wound'>, part: number): number {
  let [low, high] = [-1.4, 4];
  for (let i = 0; i < 30; i += 1) {
    const middle = (low + high) / 2;
    if (passedOver(front, -middle, 0) < part) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/**
 * Share of a star's light that reaches the town beneath the edge of an arm above it, where the star
 * stands lower than one sees that edge. `ahead` and `aside` are the way to the place at which its ray
 * meets the base of the cloud, in reaches, and `moved` is how far the front has moved past the town.
 */
export function lightBeneath(front: Front, moved: number, ahead: number, aside: number): number {
  const part = passedOver(front, ahead - moved, aside);
  return 1 - smoothstep(-0.16, -0.06, part) * (1 - smoothstep(0.98, 1.1, part));
}
