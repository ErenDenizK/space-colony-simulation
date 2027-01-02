/**
 * Showers of a storm: when they come, how hard, for how long, and what they leave on the ground.
 *
 * A storm in the record says only that the weather is bad for some weeks. Here, it gets its showers.
 * How much one of them holds, how long it falls, and how long the pauses are follows from the planet
 * and its liquid. Which one comes when is drawn by lot from the seed of the colony and the day. So
 * everybody who looks at the same colony at the same moment sees the same shower, and any moment can
 * be asked for, in any order.
 *
 * All times are those of the colony. At a week an hour, a shower of an hour passes in 21 seconds.
 */

import { clamp, exp, log, sin, smoothstep, TAU } from '../math.ts';
import { RandomStream } from '../random.ts';
import type { Footing } from './footing.ts';
import type { PlanetFacts } from './physics.ts';

export type Liquid = NonNullable<Footing['liquid']>;

/** What is known of a liquid that falls as rain. */
export interface LiquidFacts {
  kilogramsPerCubicMeter: number;
  /** Heat that turns a kilogram of it to vapor, in joules. */
  vaporHeat: number;
  /** In joules per kilogram and kelvin, for its vapor. */
  gasConstant: number;
  /** Its vapor pressure at one temperature, from which the others follow. */
  known: { kelvin: number; pascals: number };
  /** Surface tension in newtons per meter. */
  tension: number;
  /** Share of the light that it mirrors where one looks straight down, and how strongly it bends light. */
  mirrors: number;
  refraction: number;
  /** How slowly it seeps, in pascal seconds. */
  viscosity: number;
}

/**
 * Water at 0.01 °C and about 15 °C, methane at its triple point and about 94 K (all from memory of
 * tables, rounded). How methane bends light is from an excerpt: about 1.286 at 111 K. Water flows as at
 * 20 °C, and methane as at 94 K.
 */
export const LIQUIDS: Record<Liquid, LiquidFacts> = {
  water: {
    kilogramsPerCubicMeter: 1000,
    vaporHeat: 2.45e6,
    gasConstant: 461.5,
    known: { kelvin: 273.16, pascals: 611 },
    tension: 0.073,
    mirrors: 0.02,
    refraction: 1.333,
    viscosity: 1e-3,
  },
  methane: {
    kilogramsPerCubicMeter: 447,
    vaporHeat: 5.1e5,
    gasConstant: 518.3,
    known: { kelvin: 90.7, pascals: 11_700 },
    tension: 0.017,
    mirrors: 0.0155,
    refraction: 1.286,
    viscosity: 1.9e-4,
  },
};

/** How full of vapor the air near the ground is before a shower (estimate). */
const HUMID = 0.75;
/** In rising air that gives up its vapor, it gets colder by this share of what dry air does (estimate). */
const MOIST_LAPSE = 0.66;
/** Share of the vapor above a place that one shower brings down (estimate). */
const FALLS_OUT = 0.35;
/** Storm clouds tower to so many scale heights of the vapor. On Earth, that is about 7 km. */
const TOWERS = 3;
/** Speed of rising air against that of air which is 1 K warmer and meets nothing (estimate). */
const HELD_BACK = 0.25;
/** Share of the star's light that lifts vapor, and how much more a storm gathers than falls on average. */
const LIFTS = 0.35;
const GATHERS = 8;
/** Diameter in meters and drag of the drops that bring most of the water. */
const USUAL_DROP = { meters: 0.002, drag: 0.6 };
/** Longest and shortest times that a page can show, in hours: a pause ends before the storm does. */
const LONGEST = { shower: 8, pause: 96 };

/** Water that dents and prints of trodden ground hold, in millimeters (estimate). */
export const HOLDS = 6;
/** Share of all water above that which runs off in an hour (estimate for a village). */
const RUNS_OFF = 4;
/** Millimeters that such ground lets through in an hour once it is full (estimate for trodden loam). */
export const SEEPS = 1.6;
/** Hours after which a roof has shed most of what lay on it (estimate). */
const ROOF_HOURS = 0.3;
/** Share of the star's light that dries the ground (estimate). */
const DRYING = 0.6;

/** The showers of a storm on one planet. */
export interface ShowerClimate {
  liquid: Liquid;
  /** Millimeters that an ordinary one brings. */
  millimeters: number;
  /** Hours for which an ordinary one falls. */
  hours: number;
  /** Hours from one to the next in the middle of a great storm. */
  apart: number;
  /** Millimeters that the light of the star takes from wet ground in an hour. */
  drying: number;
}

/** Millimeters that light of so many watts per square meter dries in an hour. */
export const dryingBy = (light: number, liquid: Liquid): number =>
  ((light * DRYING) / (LIQUIDS[liquid].vaporHeat * LIQUIDS[liquid].kilogramsPerCubicMeter)) * 3.6e6;

/** Pressure at which the air can hold no more of it, in pascals (Clausius and Clapeyron). */
export function vaporPascals(liquid: Liquid, kelvin: number): number {
  const { vaporHeat, gasConstant, known } = LIQUIDS[liquid];
  return known.pascals * exp((vaporHeat / gasConstant) * (1 / known.kelvin - 1 / kelvin));
}

/**
 * What a shower is like on a planet. A cloud lifts the vapor above a place, and it lasts until its air
 * has risen to the top and its drops have come all the way down. The next one has to wait until the
 * storm has gathered as much vapor again, and it is the star that lifts it.
 */
export function showerClimate(facts: PlanetFacts, liquid: Liquid): ShowerClimate {
  const { kilogramsPerCubicMeter, vaporHeat, gasConstant } = LIQUIDS[liquid];
  const { temperatureKelvin: kelvin, airDensity, panelLight } = facts.site;
  const { gravity } = facts;
  // Air of molecules with two atoms: 3.5 times its gas constant.
  const heatOfAir = (3.5 * 8314) / facts.meanMolarMass;
  const lapse = (MOIST_LAPSE * gravity) / heatOfAir;
  const height = (gasConstant * kelvin * kelvin) / (vaporHeat * lapse);
  const vapor = (HUMID * vaporPascals(liquid, kelvin)) / (gasConstant * kelvin);
  const fallsOut = FALLS_OUT * vapor * height;
  const top = TOWERS * height;
  const rises = HELD_BACK * Math.sqrt((2 * gravity * top) / kelvin);
  const sinks = Math.sqrt(
    (4 * kilogramsPerCubicMeter * gravity * USUAL_DROP.meters) / (3 * airDensity * USUAL_DROP.drag),
  );
  const gathered = (GATHERS * LIFTS * Math.max(panelLight, 1) * 3600) / vaporHeat;
  const hours = clamp((top / rises + top / sinks) / 3600, 0.3, LONGEST.shower);
  const apart = clamp(fallsOut / gathered, 3 * hours, LONGEST.pause);
  return {
    liquid,
    // Where the pause is cut, the storm has gathered less than the air could hold.
    millimeters: (Math.min(fallsOut, gathered * apart) / kilogramsPerCubicMeter) * 1000,
    hours,
    apart,
    drying: dryingBy(panelLight, liquid),
  };
}

/**
 * Water on open ground after some hours of even rain, in millimeters. Dents hold the first of it.
 * What is more than they hold runs off, faster the more it is. Light and soil take their share all
 * the time.
 */
export function standingWater(
  before: number,
  hours: number,
  rate: number,
  dryingPerHour: number,
  seeps = SEEPS,
): number {
  const gains = rate - dryingPerHour - seeps;
  // Above the brim, it goes on until as much runs off as falls.
  const rests = HOLDS + gains / RUNS_OFF;
  let water = before;
  let left = hours;
  if (water > HOLDS) {
    const until = rests >= HOLDS ? Infinity : log((water - rests) / (HOLDS - rests)) / RUNS_OFF;
    if (until >= left) return rests + (water - rests) * exp(-RUNS_OFF * left);
    water = HOLDS;
    left -= until;
  }
  if (gains <= 0) return Math.max(0, water + gains * left);
  const full = (HOLDS - water) / gains;
  if (full >= left) return water + gains * left;
  return rests + (HOLDS - rests) * exp(-RUNS_OFF * (left - full));
}

/** Water that the uppermost grains of soil hold once nothing stands on it any more, in millimeters (estimate). */
export const SKIN = 1.2;
/** With less than that, the way through the dry grains on top slows the rest down (estimate). */
export const SLOWS = 0.7;
/** Millimeters that the soil below draws out of that skin in an hour, also where the air takes none (estimate). */
const SINKS = 0.01;
/** Share of the wind at a height of 10 m that carries vapor away from rough, open ground (estimate). */
const CARRIES = 0.003;
/** How much air that lies still because it is colder below holds that back (after Louis 1979). */
const LIES_STILL = { first: 15, then: 5 };

/** What dries the ground of a place. */
export interface Drying {
  /** Millimeters that leave wet ground in an hour. */
  takes: number;
  /** Millimeters that it lets through in an hour while water stands on it. */
  seeps: number;
}

/** The air over a place, and the light that falls through it. */
export interface DryingAir {
  kelvin: number;
  /** In kilograms per cubic meter. */
  airDensity: number;
  /** In grams per mole. */
  molarMass: number;
  windMetersPerSecond: number;
  /** Mean light of the star, in watts per square meter. */
  light: number;
  gravity: number;
}

/**
 * How fast ground dries (Penman 1948). Light brings the heat that turns liquid to vapor, and wind
 * carries the vapor away, as long as the air is not full of it. Wet ground is colder than the air, so
 * that air lies still over it unless the wind stirs it. In the faint wind of a cold world that is what
 * keeps the ground wet for days, although the air there could hold a lot more.
 */
export function dryingIn(liquid: Liquid, air: DryingAir): Drying {
  const { vaporHeat, gasConstant, kilogramsPerCubicMeter, viscosity } = LIQUIDS[liquid];
  const { kelvin, airDensity, molarMass, windMetersPerSecond: wind, light, gravity } = air;
  const pascals = (airDensity * 8314 * kelvin) / molarMass;
  const heatOfAir = (3.5 * 8314) / molarMass;
  const holds = vaporPascals(liquid, kelvin);
  // How much more vapor air can hold for each kelvin, and how much its own heat counts against that.
  const grows = (vaporHeat * holds) / (gasConstant * kelvin * kelvin);
  const against = (heatOfAir * pascals * molarMass * gasConstant) / (vaporHeat * 8314);
  const lacks = (1 - HUMID) * holds;
  const colder = lacks / (grows + against);
  // Vapor that is lighter than the air lifts it, and makes up for some of the cold.
  const lifted = kelvin * (lacks / pascals) * (1 - 8314 / (gasConstant * molarMass));
  const still = clamp(
    ((gravity / kelvin) * Math.max(colder - lifted, 0) * 10) / Math.max(wind * wind, 0.01),
    0,
    1e3,
  );
  const stirs =
    (CARRIES * wind) / (1 + LIES_STILL.first * still * Math.sqrt(1 + LIES_STILL.then * still));
  const watts = light * DRYING * grows + airDensity * heatOfAir * lacks * stirs;
  const kilograms = watts / (grows + against) / vaporHeat;
  const flows = (one: Liquid, pull: number): number =>
    (LIQUIDS[one].kilogramsPerCubicMeter * pull) / LIQUIDS[one].viscosity;
  return {
    takes: SINKS + (kilograms / kilogramsPerCubicMeter) * 3.6e6,
    // The numbers of `SEEPS` are those of water on Earth.
    seeps: (SEEPS * ((kilogramsPerCubicMeter * gravity) / viscosity)) / flows('water', 9.81),
  };
}

/**
 * Water on open ground and in its skin after some hours of even rain, in millimeters. Up to `SKIN`, the
 * ground is only damp, and what is more stands on it. Damp soil dries in two stages: first as fast as
 * the air takes the vapor, and below `SLOWS` slower and slower, because it has to find its way through
 * dry grains.
 */
export function waterAfter(
  before: number,
  hours: number,
  rate: number,
  { takes, seeps }: Drying,
): number {
  const gains = rate - takes;
  let water = before;
  let left = hours;
  if (water > SKIN || (water === SKIN && gains > seeps)) {
    const stands = water - SKIN;
    const until = emptyAfter(stands, seeps - gains);
    if (until >= left) return SKIN + standingWater(stands, left, rate, takes, seeps);
    water = SKIN;
    left -= until;
  }
  // As much seeps away as is too much for the skin, and none of it stands.
  if (water === SKIN && gains >= 0) return SKIN;
  if (water < SLOWS || (water === SLOWS && gains < 0)) {
    const rests = (rate * SLOWS) / takes;
    const until =
      rests <= SLOWS ? Infinity : (log((rests - water) / (rests - SLOWS)) * SLOWS) / takes;
    if (until >= left) return rests + (water - rests) * exp((-takes * left) / SLOWS);
    water = SLOWS;
    left -= until;
  }
  if (gains === 0) return water;
  const until = ((gains > 0 ? SKIN : SLOWS) - water) / gains;
  if (until >= left) return water + gains * left;
  return waterAfter(gains > 0 ? SKIN : SLOWS, left - until, rate, { takes, seeps });
}

/** Hours until nothing stands on the ground any more that loses so many millimeters in an hour. */
function emptyAfter(stands: number, loses: number): number {
  if (loses <= 0) return Infinity;
  const over = Math.max(stands - HOLDS, 0);
  return log(1 + (over * RUNS_OFF) / loses) / RUNS_OFF + Math.min(stands, HOLDS) / loses;
}

/** One shower. Times are hours of the colony since it was founded. */
export interface Fall {
  begins: number;
  hours: number;
  millimeters: number;
  /** Millimeters per hour where it falls hardest. It decides how large the drops are. */
  peak: number;
  /** Where its gusts lie, from 0 to 1. */
  phase: number;
  /** How far the deck of the storm tears behind it, from 0 to 1. Behind about half of them it does not. */
  tears: number;
}

/** The weather that showers bring at one moment. */
export interface Wetness {
  /** Millimeters that fall in an hour, now. */
  rate: number;
  /** The same where this shower falls hardest, or fell. A gust can bring more, see `GUSTS`. */
  peak: number;
  /**
   * The hour at which the first drop of this shower falls. It tells one shower from the next, for each
   * comes with a cloud and with drops of its own.
   */
  begins: number;
  /**
   * How much of this shower has passed over the town: 0 at its first drop, 1 at its last. Below 0, its
   * cloud is on the way, and above 1 it is leaving.
   */
  part: number;
  /** Hours for which it falls. */
  hours: number;
  /** Millimeters that stand on open ground, or lie on it and in its skin, see `waterAfter`. */
  water: number;
  /** Millimeters that run off the roofs in an hour. */
  eaves: number;
  /** How far the cloud of a shower has closed the sky over the town, from 0 to 1. */
  closes: number;
  /** How far the deck of the storm is torn behind that cloud now, from 0 to 1. */
  tears: number;
}

export const DRY: Wetness = {
  rate: 0,
  peak: 1,
  begins: -Infinity,
  part: -Infinity,
  hours: 1,
  water: 0,
  eaves: 0,
  closes: 0,
  tears: 0,
};

/** Parts in which the water of a shower is added up. */
const PARTS = 48;
/** Mean of `shapeAt` over a shower without gusts. */
const SHAPE_MEAN = 0.6;
/**
 * The cloud of a shower drifts over the land with the wind. It rises over the horizon so much before its
 * first drop and has sunk below it so much after the last, as a share of the shower.
 */
export const COMES_BEFORE = 0.8;
export const LEAVES_AFTER = 0.9;
/** Parts of a shower between which its cloud takes the light from the town, and gives it back. */
export const CLOSES = [-0.2, 0.06] as const;
export const OPENS = [0.94, 1.25] as const;
/**
 * Hours that are looked back upon at first to learn what still lies on the ground, how often that time is
 * doubled at most, and the millimeters by which it may then still be wrong.
 */
const REMEMBERS = 60;
const DOUBLED = 5;
const AGREES = 0.005;
/** More water than any shower leaves on open ground, in millimeters. */
const DROWNED = 200;

/** How far the cloud of a shower closes the sky over the town at a part of it, from 0 to 1. */
export const closesAt = (part: number): number =>
  smoothstep(...CLOSES, part) * (1 - smoothstep(...OPENS, part));

/** Luck from which on the deck tears behind a shower, and from which it tears as far as it can (estimate). */
const TEARING = [0.45, 0.75] as const;
/**
 * How much of that tear there is at a part of a shower. It forms behind the cloud, where nobody in the
 * town sees it, and closes before that cloud is gone.
 */
export const tearsAt = (part: number): number =>
  smoothstep(0, 0.4, part) * (1 - smoothstep(1.3, 1 + LEAVES_AFTER, part));

/** By how much a gust adds to a shower, or takes from it. */
export const GUSTS = 0.3;

/** How hard it falls at a part of a shower, from 0 to about 1: a few drops, two gusts, and the last drops. */
export function shapeAt(part: number, phase: number): number {
  if (part <= 0 || part >= 1) return 0;
  const gusts = 1 + GUSTS * sin(TAU * (2.3 * part + phase));
  return smoothstep(0, 0.3, part) * (1 - smoothstep(0.5, 1, part)) * gusts;
}

/** All showers of a colony. `strengthAt` tells how strong its storm is on a day, from 0 to 1. */
export class Showers {
  readonly climate: ShowerClimate;
  private readonly seed: number;
  private readonly strengthAt: (day: number) => number;
  private readonly drying: Drying | null;
  /** What lay on the ground and on the roofs when a span of time began, for the last few of them. */
  private readonly known = new Map<number, readonly [water: number, eaves: number]>();

  /** With `drying`, the ground stays damp once its puddles are gone, and dries as the air there lets it. */
  constructor(
    climate: ShowerClimate,
    seed: number,
    strengthAt: (day: number) => number,
    drying: Drying | null = null,
  ) {
    this.climate = climate;
    this.drying = drying;
    this.seed = seed;
    this.strengthAt = strengthAt;
  }

  /**
   * The shower of one span of time, or null where none falls. Each span has at most one. Its cloud
   * takes the strength that the storm has when it begins to gather, and nobody sees anything of it
   * before. So no cloud tells how the storm goes on, or when it ends.
   */
  fallIn(span: number): Fall | null {
    const { millimeters, hours, apart } = this.climate;
    const lot = new RandomStream(this.seed, 'shower', span);
    const comes = lot.uniform();
    const lasts = Math.min(hours * lot.logBetween(0.7, 1.4), 0.8 * apart);
    // Large ones are rare.
    const amount = millimeters * clamp(exp(lot.normal(0, 0.5)), 0.25, 2.2);
    const begins = (span + lot.uniform() * (1 - lasts / apart)) * apart;
    const phase = lot.uniform();
    // Weak storms have fewer showers, and lighter ones.
    const strength = this.strengthAt((begins - COMES_BEFORE * lasts) / 24);
    if (comes >= strength) return null;
    const falls = amount * strength;
    return {
      begins,
      hours: lasts,
      millimeters: falls,
      peak: falls / (lasts * SHAPE_MEAN),
      phase,
      tears: smoothstep(...TEARING, lot.uniform()),
    };
  }

  /** Forgets what it has worked out, because the record of the storms has grown. */
  forget(): void {
    this.known.clear();
  }

  /** Weather at a moment, in days since the colony was founded. */
  at(day: number): Wetness {
    const { apart } = this.climate;
    const now = day * 24;
    const span = Math.floor(now / apart);
    const [before, on] = this.stateAt(span);
    const fall = this.fallIn(span);
    const [water, eaves] = this.passed(before, on, span * apart, now, fall);
    const shown = this.shownOf([this.fallIn(span - 1), fall, this.fallIn(span + 1)], now);
    if (!shown) return { ...DRY, water, eaves };
    const part = (now - shown.begins) / shown.hours;
    return {
      rate: rateOf(shown, now),
      peak: shown.peak,
      begins: shown.begins,
      part,
      hours: shown.hours,
      water,
      eaves,
      closes: closesAt(part),
      tears: shown.tears * tearsAt(part),
    };
  }

  /**
   * The shower that one sees at an hour. The one that falls comes first, then the one whose cloud is
   * about to close the sky. A cloud that leaves hides the next one, which is still far away.
   */
  private shownOf(near: readonly (Fall | null)[], now: number): Fall | null {
    let shown: Fall | null = null;
    for (const one of near) {
      if (!one) continue;
      const part = (now - one.begins) / one.hours;
      if (part < -COMES_BEFORE || part > 1 + LEAVES_AFTER) continue;
      if (part >= 0 && part <= 1) return one;
      if (!shown || part > CLOSES[0]) shown = one;
    }
    return shown;
  }

  /** What lies on the ground and on the roofs when a span begins. */
  private stateAt(span: number): readonly [number, number] {
    const known = this.known.get(span);
    if (known) return known;
    const { apart } = this.climate;
    let state: readonly [number, number] = [0, 0];
    // Dry ground and drowned ground have the same water in the end. Only then does nothing count that was
    // before, and two spans that follow each other agree. Nobody's answer depends on what they have
    // looked at so far, because the way back is always the same.
    for (let turn = 0, days = REMEMBERS; turn <= DOUBLED; turn += 1, days *= 2) {
      state = [0, 0];
      let drowned: readonly [number, number] = [DROWNED, 0];
      const back = Math.ceil(days / apart) + 1;
      for (let i = span - back; i < span; i += 1) {
        const fall = this.fallIn(i);
        state = this.passed(...state, i * apart, (i + 1) * apart, fall);
        drowned = this.passed(...drowned, i * apart, (i + 1) * apart, fall);
      }
      if (drowned[0] - state[0] < AGREES) break;
    }
    if (this.known.size > 8) this.known.clear();
    this.known.set(span, state);
    return state;
  }

  /** Lets time pass over wet ground and wet roofs, from one hour to another within a span. */
  private passed(
    water: number,
    eaves: number,
    from: number,
    to: number,
    fall: Fall | null,
  ): readonly [number, number] {
    const { drying } = this;
    let at = from;
    const pass = (until: number, rate: number): void => {
      const hours = until - at;
      if (hours <= 0) return;
      water = drying
        ? waterAfter(water, hours, rate, drying)
        : standingWater(water, hours, rate, this.climate.drying);
      eaves = rate + (eaves - rate) * exp(-hours / ROOF_HOURS);
      at = until;
    };
    if (fall) {
      pass(Math.min(to, fall.begins), 0);
      for (let i = 0; i < PARTS && at < to; i += 1) {
        const middle = fall.begins + ((i + 0.5) / PARTS) * fall.hours;
        pass(Math.min(to, fall.begins + ((i + 1) / PARTS) * fall.hours), rateOf(fall, middle));
      }
    }
    pass(to, 0);
    return [water, eaves];
  }
}

/** Millimeters per hour of a shower at one hour. */
export const rateOf = ({ begins, hours, peak, phase }: Fall, now: number): number =>
  peak * shapeAt((now - begins) / hours, phase);
