/**
 * Brings the showers of a storm into the picture. When each of them falls follows from the record of
 * the colony alone, see `core/planet/showers.ts`. Here, the picture follows them: softly wherever
 * somebody jumps from one day to another, and not at all while years pass, because then a shower would
 * be over within one picture.
 */

import { lerp, smoothstep } from '../core/math.ts';
import {
  closesAt,
  DRY,
  dryingIn,
  showerClimate,
  Showers,
  type Wetness,
} from '../core/planet/showers.ts';
import { dampOf, fallingNow, type RainFacts, type Shower } from './rain.ts';
import type { Place } from './reading.ts';
import type { ShownColony } from './shown.ts';
import { opensUnder } from './weather-field.ts';
import { stormDepthOn, wetStorm, type StormRecord } from './weather.ts';
import { WATER_ANSWERS } from './wet-switch.ts';

/** Seconds in which the picture goes over from one weather to another that does not follow from it. */
const TURNS_SECONDS = 1.6;
/** So many days between two pictures are a jump. */
const JUMP_DAYS = 0.02;
/** Less water than this shows nowhere, in millimeters. A change of it does not need another picture. */
const LEAST_WATER = 0.004;

export interface RainyMoment {
  /** The record from which the storms are known. */
  record: StormRecord;
  /** The day of the colony, with its fraction. */
  day: number;
  /** Seed of the colony, from which its showers are drawn. */
  seed: number;
  /** Depth of the storm as it is shown. */
  storm: number;
  /** Seconds since the last picture. */
  seconds: number;
  /** Whether nobody can or wants to follow a shower. */
  skims: boolean;
}

/** The weather as the picture shows it. */
interface Pictured extends Wetness {
  /** How much of the cloud of this shower is shown, from 0 to 1. */
  shown: number;
}

interface Followed {
  seed: number;
  record: StormRecord;
  showers: Showers;
  facts: RainFacts;
  shown: Pictured;
  /** What was shown before the picture began to go over to something else, and how far it has come. */
  before: Pictured;
  turned: number;
  /** What the record asked for in the last picture. */
  wanted: Pictured;
  /** Whether anybody has been told of it yet. */
  isKnown: boolean;
  day: number;
  skims: boolean;
}

/** What a planet says about its rain. */
export const rainFactsOf = ({ facts }: Pick<Place, 'facts'>): RainFacts => ({
  gravity: facts.gravity,
  airDensity: facts.site.airDensity,
  windMetersPerSecond: facts.site.windMetersPerSecond,
  light: facts.site.panelLight,
  ...(WATER_ANSWERS && {
    dries: {
      kelvin: facts.site.temperatureKelvin,
      airDensity: facts.site.airDensity,
      molarMass: facts.meanMolarMass,
      windMetersPerSecond: facts.site.windMetersPerSecond,
      light: facts.site.panelLight,
      gravity: facts.gravity,
    },
  }),
});

const NOTHING: Pictured = { ...DRY, shown: 0 };

export class Rains {
  private followed = new WeakMap<ShownColony, Followed>();
  /** What falls in each town in an hour, in millimeters, also where nobody wants to see it fall. */
  private readonly rates = new WeakMap<ShownColony, number>();
  /**
   * Whether anything falls or runs that has to move from picture to picture, in any of the towns.
   * Whoever begins a new picture sets it back.
   */
  isMoving = false;

  /**
   * Lets seconds pass, and returns what falls and lies in a town then, or null where it is dry.
   * Undefined says that nothing has changed that one could see.
   */
  pass(colony: ShownColony, place: Place, moment: RainyMoment): Shower | null | undefined {
    const known = this.followed.get(colony);
    const one = known?.seed === moment.seed ? known : this.follow(colony, place, moment);
    const { record, day, seconds, skims, storm } = moment;
    const hasNews = record !== one.record;
    one.record = record;
    if (hasNews) one.showers.forget();
    const now = one.showers.at(day);
    this.rates.set(colony, now.rate);
    const wanted: Pictured = skims
      ? { ...DRY, water: dampOf(wetStorm(place.world.look, storm)), shown: 0 }
      : {
          ...now,
          tears: now.tears * opensUnder(place.world.look.cloud.coverage),
          shown: Number.isFinite(now.part) ? 1 : 0,
        };
    // Each shower has a cloud and drops of its own, so one never turns into the next.
    const isOther = wanted.begins !== one.wanted.begins && one.wanted.shown + wanted.shown > 0;
    const hasJumped = !skims && Math.abs(day - one.day) > JUMP_DAYS;
    if (hasNews || skims !== one.skims || hasJumped || (isOther && !isApart(one.wanted, wanted))) {
      one.before = one.shown;
      one.turned = 0;
    }
    one.wanted = wanted;
    one.skims = skims;
    one.day = day;
    one.turned = Math.min(1, one.turned + seconds / TURNS_SECONDS);
    const last = one.shown;
    one.shown = one.turned < 1 ? between(one.before, wanted, one.turned) : wanted;
    const { rate, water, eaves, shown } = one.shown;
    // The cloud of a shower drifts from picture to picture, also while nothing falls yet.
    const isMoving = rate > 0 || eaves > 0.05 || shown > 0 || (one.turned < 1 && wanted.shown > 0);
    this.isMoving ||= isMoving;
    const isFirst = !one.isKnown;
    one.isKnown = true;
    if (!isFirst && !isMoving && last.shown === 0 && Math.abs(water - last.water) < LEAST_WATER) {
      // Many small steps are a large one, so the next picture is compared with what was drawn.
      one.shown = last;
      return undefined;
    }
    if (rate <= 0 && eaves < 1e-3 && shown <= 0 && water < LEAST_WATER) return null;
    return fallingNow(one.shown, one.showers.climate.liquid, one.facts);
  }

  /** Millimeters that fall on a colony in an hour, whether or not the picture shows the drops. */
  rateOver(colony: ShownColony): number {
    return this.rates.get(colony) ?? 0;
  }

  private follow(colony: ShownColony, place: Place, moment: RainyMoment): Followed {
    const { record, day, skims, seed } = moment;
    const { facts, world } = place;
    const { liquid } = world.surface.footing;
    if (!liquid) throw new Error('Nothing here is liquid.');
    const strengthAt = (on: number): number => wetStorm(world.look, stormDepthOn(one.record, on));
    const rain = rainFactsOf(place);
    const drying = rain.dries ? dryingIn(liquid, rain.dries) : null;
    const one: Followed = {
      seed,
      record,
      showers: new Showers(showerClimate(facts, liquid), seed, strengthAt, drying),
      facts: rain,
      shown: NOTHING,
      before: NOTHING,
      wanted: NOTHING,
      isKnown: false,
      // Whoever opens the page finds the weather as it is.
      turned: 1,
      day,
      skims,
    };
    this.followed.set(colony, one);
    return one;
  }
}

/** Whether two showers follow each other so far apart that neither shows while the other does. */
const isApart = (a: Pictured, b: Pictured): boolean => a.shown === 0 || b.shown === 0;

/**
 * The picture on its way from one weather to another. The water changes all the time. What falls and the
 * cloud that it falls from belong to one shower, so the old one is gone before the new one comes.
 */
function between(a: Pictured, b: Pictured, turned: number): Pictured {
  const share = smoothstep(0, 1, turned);
  const isOne = a.begins === b.begins;
  const one = isOne || turned >= 0.5 ? b : a;
  const strength = isOne
    ? 1
    : one === a
      ? 1 - smoothstep(0, 0.5, turned)
      : smoothstep(0.5, 1, turned);
  const part = isOne && Number.isFinite(a.part) ? lerp(a.part, b.part, share) : one.part;
  return {
    begins: one.begins,
    peak: one.peak,
    rate: isOne ? lerp(a.rate, b.rate, share) : one.rate * strength,
    part,
    hours: one.hours,
    tears: isOne ? lerp(a.tears, b.tears, share) : one.tears * strength,
    closes: isOne ? closesAt(part) : one.closes * strength,
    shown: isOne ? lerp(a.shown, b.shown, share) : one.shown * strength,
    water: lerp(a.water, b.water, share),
    eaves: lerp(a.eaves, b.eaves, share),
  };
}
