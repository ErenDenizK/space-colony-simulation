/**
 * What a town can do to its planet within a century, at true size, and what it cannot.
 *
 * Every law here gives a size in meters or a share of the planet, so that a rule, a picture, and a
 * reader mean the same thing. Numbers marked as assumed are ours. Those from the literature were
 * written down from memory and have to be opened before a decision rests on them.
 */

import { PI, clamp, cos, exp, power, smoothstep } from '../math.ts';
import type { AirMix, PlanetParameters } from './parameters.ts';
import type { GasName, PlanetFacts } from './physics.ts';

const SECONDS_PER_YEAR = 365 * 86_400;
const STEFAN_BOLTZMANN = 5.670374419e-8;

/** Width of the smallest thing that a naked eye finds from 400 km up, at 0.3 milliradians. */
export const SEEN_FROM_ORBIT_METERS = 120;

/** Ground that one building claims, with its share of the streets, in square meters (assumed). */
const PLOT_SQUARE_METERS = 1_200;

/** What a town spends and moves, as far as its planet notices it. */
export interface TownLoad {
  people: number;
  buildings: number;
  /** All power that it uses. Every kilowatt of it ends as heat. */
  kilowatts: number;
  /** Heat that reactors give off beside their power. */
  wasteKilowatts: number;
}

export const heatWatts = ({ kilowatts, wasteKilowatts }: TownLoad): number =>
  1000 * (kilowatts + wasteKilowatts);

/* ---- Frozen air ---- */

/** Heat that turns a kilogram of frozen gas into gas, in joules (from memory, rounded). */
const SUBLIMATION: Record<GasName, number> = {
  n2: 2.5e5,
  co2: 5.9e5,
  o2: 2.8e5,
  ch4: 6e5,
  h2: 5e5,
};
/** Share of the warmth of a town that reaches the ice around it before the sky does (assumed). */
const HEAT_INTO_ICE = 0.3;
/**
 * Walls of frozen carbon dioxide around the pits of the Martian south pole step back by 1 to 4 m a
 * year, under a mean of about 100 W/m² of sunlight (from memory).
 */
const EDGE_METERS_PER_YEAR = 2.5 / 100;

/** Frozen air on each square meter of ground, in kilograms. */
export function frozenAirKilograms({ frostBar, gravity }: PlanetFacts): number {
  return (frostBar * 1e5) / gravity;
}

function sublimationJoules(frozen: AirMix): number {
  let sum = 0;
  let heat = 0;
  for (const gas of Object.keys(SUBLIMATION) as GasName[]) {
    sum += frozen[gas];
    heat += frozen[gas] * SUBLIMATION[gas];
  }
  return sum > 0 ? heat / sum : SUBLIMATION.n2;
}

/**
 * How far the bare ground around a town grows in a year, where air lies frozen on it. The frost
 * holds one temperature, so whatever warmth reaches it turns some of it into gas. The edge also
 * steps back by itself where starlight falls on it, because bare ground is darker.
 */
export function clearedMetersPerYear(facts: PlanetFacts, load: TownLoad, radius: number): number {
  const layer = frozenAirKilograms(facts);
  if (layer < 1) return 0;
  const area =
    (HEAT_INTO_ICE * heatWatts(load) * SECONDS_PER_YEAR) /
    (layer * sublimationJoules(facts.frozenBar));
  const wider = Math.sqrt(radius * radius + area / PI) - radius;
  return wider + (radius > 0 ? EDGE_METERS_PER_YEAR * facts.site.panelLight : 0);
}

/* ---- Dust on snow ---- */

/** Dust that wheels and feet raise, in grams for each person and year (assumed from road tables). */
const DUST_GRAMS = 27_000;
/** Dust that makes snow visibly darker, in grams on each square meter (assumed). */
const DULL_GRAMS = 5;

/** Radius of the dark ring around a town on snow or ice, in meters, after some person-years. */
export function stainMeters(facts: PlanetFacts, personYears: number): number {
  const { windMetersPerSecond: wind, airDensity } = facts.site;
  // Without air, grains fly like stones. With it, the fine ones drift for a while.
  const farthest = 60 + 3_000 * smoothstep(0.005, 0.6, airDensity) * clamp(wind / 6, 0.1, 1.6);
  const area = (personYears * DUST_GRAMS) / DULL_GRAMS;
  return Math.min(farthest, Math.sqrt(area / PI));
}

/* ---- Warm ground ---- */

/**
 * How much warmer ground gets that takes in some watts per square meter more than the land around
 * it. It gives them off to the wind and, with the fourth power of its warmth, to the sky.
 */
export function warmerBy(facts: PlanetFacts, wattsPerSquareMeter: number): number {
  const { temperatureKelvin: cold, airDensity, windMetersPerSecond } = facts.site;
  const wind = ((5.7 + 3.8 * windMetersPerSecond) * airDensity) / 1.2;
  let low = 0;
  let high = 600;
  for (let i = 0; i < 40; i += 1) {
    const middle = (low + high) / 2;
    const lost = STEFAN_BOLTZMANN * (power(cold + middle, 4) - power(cold, 4)) + wind * middle;
    if (lost > wattsPerSquareMeter) high = middle;
    else low = middle;
  }
  return low;
}

/** How much warmer the ground of the town is than the land around it, in kelvin. */
export function townWarmthKelvin(facts: PlanetFacts, load: TownLoad): number {
  if (load.buildings === 0) return 0;
  return warmerBy(facts, heatWatts(load) / (load.buildings * PLOT_SQUARE_METERS));
}

/** Share of starlight that dirty snow swallows, and clean snow sends back (as in `physics.ts`). */
const DIRT_SWALLOWS = 0.4;

/** How much warmer dirty snow gets than clean snow, in kelvin. */
export const dirtWarmthKelvin = (facts: PlanetFacts): number =>
  warmerBy(facts, DIRT_SWALLOWS * facts.site.panelLight);

/** Warmth at which the ice in the ground lets go. Under almost no air it leaves as vapor. */
export const thawKelvin = ({ site }: PlanetFacts): number =>
  site.pressureBar > 0.0061 ? 273 : 255;

/* ---- A lake under the reactors ---- */

/** Thickness of the ice that is left above the lake, in meters (assumed). */
const LID_METERS = 2;

/** Radius of a lake that waste heat keeps open under a lid of ice, in meters. */
export function lakeMeters(facts: PlanetFacts, wasteKilowatts: number): number {
  const { temperatureKelvin } = facts.site;
  if (facts.water !== 'ice' || temperatureKelvin >= 273) return 0;
  const conducts = 567 / ((temperatureKelvin + 273) / 2);
  const lost = (conducts * (273 - temperatureKelvin)) / LID_METERS;
  return Math.sqrt((1000 * wasteKilowatts) / lost / PI);
}

/* ---- Life that gets out ---- */

/** Growth of simple green cells at 293 K in good light, a day (cultures: 0.3 to 1). */
const GROWTH_PER_DAY = 0.5;
/** What dies, sinks, or is lost to rays, a day. Nothing in this sea eats them (assumed). */
const LOSS_PER_DAY = 0.04;
/** Starlight that lets them grow half as fast as they can, in W/m² of sunlight (assumed). */
const HALF_LIGHT = 100;
/** How fast eddies stir a sea sideways, in m²/s. Measured values run from 100 to 10,000. */
const STIRRING = 300;

/**
 * How fast green cells from a town multiply in the open water beside it, a day, after losses. Zero
 * where they die: without open water, in the dark, in the cold, or in heat.
 */
export function greenPerDay(facts: PlanetFacts): number {
  const { star, site, water, air } = facts;
  if (water !== 'sea' || !star || air.co2 * site.pressureBar < 1e-5) return 0;
  const kelvin = site.temperatureKelvin;
  if (kelvin < 271.5) return 0;
  const warmth = power(2, (Math.min(kelvin, 308) - 293) / 10) * (1 - smoothstep(308, 330, kelvin));
  const light = site.panelLight * star.plantLightQuality;
  return Math.max(0, (GROWTH_PER_DAY * warmth * light) / (light + HALF_LIGHT) - LOSS_PER_DAY);
}

/**
 * How fast the green front moves over an open sea, in meters a year: twice the root of stirring
 * times growth, the law of Fisher and Kolmogorov.
 */
export function greenMetersPerYear(facts: PlanetFacts): number {
  return 2 * Math.sqrt((STIRRING * greenPerDay(facts)) / 86_400) * SECONDS_PER_YEAR;
}

/** Share of the planet within a distance of the town, as the crow flies. */
export function shareWithin(facts: PlanetFacts, meters: number): number {
  return (1 - cos(Math.min(PI, meters / (facts.radiusKilometers * 1000)))) / 2;
}

/**
 * What a sea without grazers can feed, from 0 to 1. Rivers wash phosphorus out of the land, and an
 * ocean without land starves for it.
 */
export function seaRichness({ waterCoverage }: PlanetParameters): number {
  return 0.25 + 0.75 * clamp((1 - waterCoverage) / 0.3, 0, 1);
}

/** Years in which a new bloom eats what the water had gathered since the sea was made (assumed). */
const BOOM_YEARS = 8;
/** What deep water brings up year after year, as a share of the first bloom (assumed). */
const LEAN = 0.3;

/** How green the water is, from 0 to 1, some years after the front has passed. */
export function greenAfter(parameters: PlanetParameters, years: number): number {
  if (years <= 0) return 0;
  const grown = 1 - exp(-years / 0.8);
  return seaRichness(parameters) * grown * (LEAN + (1 - LEAN) * exp(-years / BOOM_YEARS));
}

/**
 * Poisonous blooms a year in thick green water. The cells that make poison like it warm and still:
 * on Earth, above about 25 °C and in little wind (the form and the rate are assumed).
 */
export function poisonPerYear({ site }: PlanetFacts): number {
  const warm = smoothstep(283, 303, site.temperatureKelvin);
  const still = 1 - smoothstep(3, 9, site.windMetersPerSecond);
  return 0.004 + 0.12 * warm * still;
}
