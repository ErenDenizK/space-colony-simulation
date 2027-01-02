/**
 * The front of a dust storm: a body that stands at the horizon, comes nearer over hours, swallows the star,
 * the hills, and the next house, and goes again. This is its law. `shaders/dust-front.ts` draws it.
 *
 * Cold air that sinks and spreads runs under warmer air as water runs over a floor, and its nose lifts
 * whatever lies loose. So height and speed follow from wind, gravity, and heat, and how much dust there is
 * follows from loose ground, from gusts that can lift it, and from the storm of the record. Nothing here
 * asks which world it is.
 *
 * A planet in the picture is far smaller than a real one. A front therefore needs as long from the horizon
 * to the town as a real one would, and not the minutes that the short way in the picture would take.
 */

import { RandomStream } from '../core/random.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { flashIn, sparkIn, FLASH_SLOT } from '../core/planet/lightning.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import type { Look, Rgb } from './look.ts';
import type { Surface } from './surface.ts';
import type { StormRecord } from './weather.ts';

/** Three directions among which Eren chooses: a brown wall, a black one with sparks, and a low river of sand. */
export const DUST_KINDS = ['wall', 'night', 'river'] as const;
export type DustKind = (typeof DUST_KINDS)[number];

/** What a direction makes of the same front. All chosen by eye. */
interface Manner {
  /** Height against that of the law. A river of sand has one of its own. */
  tall: number;
  /** Dust overhead, against that of the storm in the record. */
  dense: number;
  /** How far its crest leans ahead of its foot, in heights. */
  leans: number;
  /** Size of its billows, in heights. */
  billows: number;
  /** How many times its dust darkens its own color, as light that wanders in it does. */
  darkens: number;
  /** How much of the light of the sky finds its way into it. */
  open: number;
  /** Flashes in a minute where the wind lifts as much as it can. */
  sparks: number;
  /** 1 where the dust runs along the ground in streams instead of standing. */
  runs: number;
}

const MANNERS: Record<DustKind, Manner> = {
  wall: {
    ...{ tall: 1, dense: 2, leans: 0.12, billows: 0.38 },
    ...{ darkens: 1, open: 2.2, sparks: 0, runs: 0 },
  },
  night: {
    ...{ tall: 1.7, dense: 3.2, leans: 0.75, billows: 0.34 },
    ...{ darkens: 1.5, open: 0.14, sparks: 11, runs: 0 },
  },
  river: {
    ...{ tall: 1, dense: 0.15, leans: 0, billows: 0.8 },
    ...{ darkens: 1.6, open: 0.8, sparks: 0, runs: 1 },
  },
};

/** Wind of a storm against the mean one, as the gusts in `footing.ts`. */
const STORM_WIND = 2;
/** Speed of a front against that of a wave on its layer of cold air (Simpson 1997, from memory). */
const FROUDE = 0.8;
/** How much colder that air is, in kelvins. Fronts on Earth have 5 to 15 (from memory). */
const COLDER = 10;
/** Share of a scale height that a front reaches at most. Above it, air is no longer stirred (estimate). */
const HIGHEST = 0.35;
/** Grains that hop fly so high: a part of speed squared over gravity, and what gusts add, in meters (estimate). */
const HOPS = { share: 0.12, least: 6 };
/** What a meter of sand takes that runs along the ground, for each unit of depth of the storm. */
const RUNS = 0.02;
/**
 * How many times denser a body is than its dust overhead alone asks for. Else one would look so far into it
 * that its billows would have no skin (chosen by eye).
 */
const PACKED = 3;
/** Gusts over the wind that lifts grains, from which on a front carries some dust, and all that it can. */
const LIFTS = { some: 0.15, all: 0.45 };
/** Air thinner than this, in bar, carries none. `power.ts` draws the same line for panels. */
const THINNEST = 0.001;
/** Hours that it takes to pass, and ways to the horizon from which it starts and at which it is gone. */
const PASSES_HOURS = 1.25;
const BEYOND = 1.5;
/** Half its width, in radii of the planet. */
const HALF_WIDTH = 0.42;
/** Depth overhead past which the tables of the air know no more, see `weather.ts`. */
const DEEPEST = 10;

/** What the front of a planet is like. Lengths are meters in the picture. */
export interface FrontLaw {
  kind: DustKind;
  /** Direction toward which it goes, as an angle around y. */
  way: number;
  height: number;
  /** From its nose to the last of its dust. */
  length: number;
  halfWidth: number;
  /** Way from the place where it rises over the horizon to the town. */
  sight: number;
  metersPerHour: number;
  /** Its optical depth over a place, as the light that arrives there knows it. */
  overhead: number;
  /** What a meter of it takes of the light, in its middle. */
  extinction: number;
  tint: Rgb;
  /** Height of a real one, in meters, and its speed in meters per second. */
  real: { height: number; speed: number };
  sparks: { color: Rgb; perMinute: number };
}

/** The front of a planet, or null where no storm carries dust or nothing lies loose. */
export function frontLawOf(
  look: Look,
  facts: PlanetFacts,
  { footing, wind }: Pick<Surface, 'footing' | 'wind'>,
  kind: DustKind,
): FrontLaw | null {
  const { site, gravity, scaleHeightKilometers, radiusKilometers } = facts;
  // `isDusty` in the environment of the colony draws the same line.
  if (site.kind !== 'ground' || look.stormFog > 0 || look.cloudWorld) return null;
  if (site.pressureBar < THINNEST || look.sea.kind !== 'none') return null;
  const loose = footing.loose * (1 - footing.snow) * (1 - footing.frozen) * (1 - footing.wet);
  const lifted = loose * smoothstep(LIFTS.some, LIFTS.all, footing.windReach);
  if (lifted < 0.05) return null;
  const manner = MANNERS[kind];
  const speed = STORM_WIND * site.windMetersPerSecond;
  const buoyancy = (gravity * COLDER) / site.temperatureKelvin;
  const highest = HIGHEST * scaleHeightKilometers * 1000;
  const real = Math.min(speed ** 2 / (FROUDE ** 2 * buoyancy), highest);
  // The air of the picture is pressed flat, and with the same share of it a front would be a low hedge. Its
  // square root keeps the order of worlds and lets it stand over hills.
  const stands =
    look.gas.scaleHeight * 2 * Math.sqrt(real / (scaleHeightKilometers * 1000)) * manner.tall;
  const height = manner.runs ? HOPS.least + (HOPS.share * speed ** 2) / gravity : stands;
  // A river of sand runs under the same wind, so it comes from as far away as a wall would.
  const sight = Math.sqrt(2 * look.radius * stands);
  const overhead = manner.dense * lifted * facts.stormOpticalDepth;
  const hours = Math.sqrt(2 * radiusKilometers * 1000 * real) / speed / 3600;
  const metersPerHour = sight / clamp(hours, 0.75, 12);
  const peak = Math.max(...look.ground.plain);
  return {
    kind,
    way: wind,
    height,
    length: clamp(PASSES_HOURS * metersPerHour, 6 * stands, 0.5 * look.radius),
    halfWidth: HALF_WIDTH * look.radius,
    sight,
    metersPerHour,
    overhead,
    extinction: manner.runs
      ? RUNS * lifted * facts.stormOpticalDepth
      : (PACKED * overhead) / height,
    // Light that wanders from grain to grain takes on the color of the ground that the grains come from.
    tint: look.ground.plain.map((c, i) =>
      Math.pow(0.94 * lerp(c / peak, look.haze.albedo[i]!, 0.35), manner.darkens),
    ) as unknown as Rgb,
    real: { height: real, speed },
    sparks: {
      color: sparkIn(facts.air),
      // Grains that rub charge each other. Denser air carries more of them and lets a field grow.
      perMinute: manner.sparks * lifted,
    },
  };
}

/** Where a front is at a moment. */
export interface FrontMoment {
  law: FrontLaw;
  /** Hours since its nose reached the middle of the town, below 0 while it comes. */
  hours: number;
  /** Against the storm that the law has in mind. */
  strength: number;
  /** Less than 1 while the page fades it, because years begin to race or have stopped. */
  shown?: number;
}

/** Hours from the day on which a storm begins until its front is there, and until nothing of it is left. */
export const arrivesAfter = ({ sight, metersPerHour }: FrontLaw): number =>
  (BEYOND * sight) / metersPerHour;
export const leavesAfter = ({ sight, length, metersPerHour }: FrontLaw): number =>
  (BEYOND * sight + length) / metersPerHour;

/** Meters that the nose has come past the town. Below 0, it is still on its way. */
export const noseOf = ({ law, hours }: FrontMoment): number => hours * law.metersPerHour;

/** How far it has risen, from 0 to 1. It rises and sinks behind the horizon, so nothing pops up. */
export function risenOf({ law, hours, shown = 1 }: FrontMoment): number {
  const before = arrivesAfter(law);
  const after = leavesAfter(law);
  return (
    shown *
    smoothstep(-before, -0.72 * before, hours) *
    (1 - smoothstep(after - 0.28 * before, after, hours))
  );
}

/**
 * The front of the record on a day, or null. It sets out with the first day of a storm and never before, so
 * nobody learns of a storm too early.
 */
export function frontOn(
  law: FrontLaw,
  { environment }: StormRecord,
  day: number,
  usualDepth: number,
): FrontMoment | null {
  const before = arrivesAfter(law);
  const last = environment.storms.findLast(({ startDay }) => startDay <= day);
  if (!last) return null;
  const hours = (day - last.startDay) * 24 - before;
  if (hours > leavesAfter(law)) return null;
  return { law, hours, strength: clamp(last.opticalDepth / usualDepth, 0.4, 2) };
}

/** Optical depth of its middle over a place, as far as the tables of the air can tell. */
const wholeOver = (moment: FrontMoment): number =>
  Math.min(moment.law.overhead * moment.strength * risenOf(moment), DEEPEST);

/**
 * Heights, before its nose and behind it, over which its dust closes over a town. A river of sand is low and
 * sends its tongues far ahead, so it takes as long as they do.
 */
const CLOSES = { wall: [-0.2, 1.1], night: [-0.2, 1.1], river: [-20, 50] } as const;

/** How far the town lies under it, from 0 to 1, whatever the strength of its storm. */
export function buriedUnder(moment: FrontMoment): number {
  if (risenOf(moment) <= 0) return 0;
  const { height, length, kind } = moment.law;
  const inside = noseOf(moment);
  const [from, to] = CLOSES[kind];
  return (
    smoothstep(from * height, to * height, inside) *
    (1 - smoothstep(length - 1.15 * to * height, length + 0.2 * height, inside))
  );
}

/**
 * Optical depth of it over the town, for the light that arrives there. Steps of a twentieth keep the tables
 * of the air from being mixed anew for nothing.
 */
export const frontDepthOver = (moment: FrontMoment): number =>
  Math.round(20 * wholeOver(moment) * buriedUnder(moment)) / 20;

/** A spark in the body of a front, in meters behind its nose, beside its middle, and above the ground. */
export interface FrontSpark {
  behind: number;
  across: number;
  up: number;
  power: number;
}
/** Seconds over which a spark fades. */
const SPARK_FADES = 0.34;
/** Seconds after which a spark glows up once more, and how much. Two peaks in two seconds are allowed. */
const AGAIN = { after: 0.42, share: 0.55 };

/** The spark of a moment, in seconds of the visitor. Whoever asks for less motion gets none. */
export function sparkOn(
  { law }: FrontMoment,
  seconds: number,
  seed: number,
  isStill: boolean,
): FrontSpark | null {
  if (law.sparks.perMinute <= 0 || isStill) return null;
  const slot = Math.floor(seconds / FLASH_SLOT);
  const flash = flashIn(['dust-front', seed], slot, law.sparks.perMinute);
  if (!flash) return null;
  const since = seconds - flash.begins;
  if (since < 0) return null;
  const peak = (age: number): number => (age < 0 ? 0 : Math.exp(-age / SPARK_FADES));
  const rest = 1 - smoothstep(1.1, 1.38, since);
  const power = flash.power * rest * Math.max(peak(since), AGAIN.share * peak(since - AGAIN.after));
  const lot = new RandomStream('dust-front', seed, 'place', slot);
  return {
    behind: law.height * lerp(0.15, 0.7, lot.uniform()),
    across: law.sight * lerp(-0.45, 0.45, lot.uniform()),
    up: law.height * lerp(0.2, 0.75, lot.uniform()),
    power,
  };
}

/** What the shaders read: see `shaders/dust-front.ts`. */
export interface FrontNumbers {
  /** Way that it goes, x and z; meters of its nose past the town; and how far it has risen. */
  place: [number, number, number, number];
  /** Height, length, half the width, and what a meter takes. */
  size: [number, number, number, number];
  /** Lean and billows in meters, 1 for a river of sand, and light of the sky that finds its way in. */
  shape: [number, number, number, number];
  tint: Rgb;
}

export function numbersOf(moment: FrontMoment): FrontNumbers {
  const { law, strength } = moment;
  const manner = MANNERS[law.kind];
  return {
    place: [Math.sin(law.way), Math.cos(law.way), noseOf(moment), risenOf(moment)],
    size: [law.height, law.length, law.halfWidth, law.extinction * strength],
    shape: [manner.leans * law.height, manner.billows * law.height, manner.runs, manner.open],
    tint: law.tint,
  };
}

/** So many numbers of a front lie in the alpha of the tables of the air, one in each texel. */
export const FRONT_TEXELS = 8;

/** What `pastFront` reads: see `shaders/dust-front.ts`. Halves are coarse far out, so the nose counts in heights. */
export function texelsOf(front: FrontNumbers | null): readonly number[] {
  const numbers = new Array<number>(FRONT_TEXELS).fill(0);
  if (!front) return numbers;
  const [x, z, nose, risen] = front.place;
  const [height, length, halfWidth, extinction] = front.size;
  const high = height * risen;
  if (high < 0.5) return numbers;
  return [high, x, z, nose / high, length, halfWidth, extinction, front.shape[0]];
}
