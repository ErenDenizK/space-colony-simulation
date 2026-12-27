/**
 * Brings the showers of a storm into the picture. When each of them falls follows from the record of
 * the colony alone, see `core/planet/showers.ts`. Here, the picture follows them: softly wherever
 * somebody jumps from one day to another, and not at all while years pass, because then a shower would
 * be over within one picture.
 */

import { lerp, smoothstep } from '../core/math.ts';
import { DRY, showerClimate, Showers, type Wetness } from '../core/planet/showers.ts';
import { dampOf, fallingNow, type RainFacts, type Shower } from './rain.ts';
import type { Place } from './reading.ts';
import type { ShownColony } from './shown.ts';
import { stormDepthOn, wetStorm } from './weather.ts';

/** Seconds in which the picture goes over from one weather to another that does not follow from it. */
const TURNS_SECONDS = 1.6;
/** So many days between two pictures are a jump. */
const JUMP_DAYS = 0.02;
/** Less water than this shows nowhere, in millimeters. A change of it does not need another picture. */
const LEAST_WATER = 0.004;

export interface RainyMoment {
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

interface Followed {
  seed: number;
  /** The record from which its storms are known. */
  state: ShownColony['state'];
  showers: Showers;
  facts: RainFacts;
  shown: Wetness;
  /** What was shown before the picture began to go over to something else, and how far it has come. */
  before: Wetness;
  turned: number;
  day: number;
  skims: boolean;
}

/** What a planet says about its rain. */
export const rainFactsOf = ({ facts }: Pick<Place, 'facts'>): RainFacts => ({
  gravity: facts.gravity,
  airDensity: facts.site.airDensity,
  windMetersPerSecond: facts.site.windMetersPerSecond,
  light: facts.site.panelLight,
});

export class Rains {
  private followed = new WeakMap<ShownColony, Followed>();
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
    const { day, seconds, skims, storm } = moment;
    const hasNews = colony.state !== one.state;
    if (hasNews) one.showers.forget();
    one.state = colony.state;
    if (hasNews || skims !== one.skims || (!skims && Math.abs(day - one.day) > JUMP_DAYS)) {
      one.before = one.shown;
      one.turned = 0;
    }
    one.skims = skims;
    one.day = day;
    one.turned = Math.min(1, one.turned + seconds / TURNS_SECONDS);
    const wanted: Wetness = skims
      ? { ...DRY, peak: one.shown.peak, water: dampOf(wetStorm(place.world.look, storm)) }
      : one.showers.at(day);
    const last = one.shown;
    one.shown = one.turned < 1 ? between(one.before, wanted, smoothstep(0, 1, one.turned)) : wanted;
    const { rate, water, eaves, closes } = one.shown;
    const isMoving = rate > 0 || eaves > 0.05;
    this.isMoving ||= isMoving;
    const isSame =
      !isMoving && Math.abs(water - last.water) < LEAST_WATER && closes === last.closes;
    if (isSame) {
      // Many small steps are a large one, so the next picture is compared with what was drawn.
      one.shown = last;
      return undefined;
    }
    if (rate <= 0 && eaves < 1e-3 && closes <= 0 && water < LEAST_WATER) return null;
    return fallingNow(one.shown, one.showers.climate.liquid, one.facts);
  }

  private follow(colony: ShownColony, place: Place, { day, skims, seed }: RainyMoment): Followed {
    const { facts, world } = place;
    const { liquid } = world.surface.footing;
    if (!liquid) throw new Error('Nothing here is liquid.');
    const strengthAt = (on: number): number => wetStorm(world.look, stormDepthOn(colony.state, on));
    const one: Followed = {
      seed,
      state: colony.state,
      showers: new Showers(showerClimate(facts, liquid), seed, strengthAt),
      facts: rainFactsOf(place),
      shown: DRY,
      before: DRY,
      // Whoever opens the page finds the weather as it is.
      turned: 1,
      day,
      skims,
    };
    this.followed.set(colony, one);
    return one;
  }
}

/** A drop keeps its size while the weather changes, or all of them would jump. */
const between = (a: Wetness, b: Wetness, share: number): Wetness => ({
  rate: lerp(a.rate, b.rate, share),
  peak: b.rate > 0 || a.rate <= 0 ? b.peak : a.peak,
  water: lerp(a.water, b.water, share),
  eaves: lerp(a.eaves, b.eaves, share),
  closes: lerp(a.closes, b.closes, share),
});
