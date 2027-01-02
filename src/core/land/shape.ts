/**
 * What a planet gives the shape of its ground: the few numbers from which every height follows.
 *
 * The picture and the rules read the same ones, so a slope that somebody sees is a slope that a
 * house stands on. Sizes are those of the picture, whose planet is small. Around a town, a meter is
 * a meter.
 */

import { clamp, exp, lerp, log, power, smoothstep } from '../math.ts';
import { deriveFooting, type Footing } from '../planet/footing.ts';
import type { Planet } from '../planet/parameters.ts';
import {
  derivePlanet,
  frostCoverAt,
  frostPressureBar,
  groundKelvinAt,
  type PlanetFacts,
} from '../planet/physics.ts';
import { isAllIce } from '../planet/water.ts';
import { homeOf } from './point.ts';
import { stormReach } from './storm-reach.ts';

/** Which shapes the ground takes. Each runs from 0 to 1, and several can mix. */
export interface Landforms {
  /** Stepped walls of layered rock, laid down by water and wind and cut open later. */
  mesas: number;
  /** Ridges and dark seams where a shell of ice cracked. */
  plates: number;
  /** Mountain ranges, pushed up from below and cut by weather. */
  ranges: number;
  /** Rims of old basins and steps of faults, which need no air: tall, round, and under dust. */
  massifs: number;
  /** Broad volcanoes with a sunken top. */
  volcanoes: number;
  /** How rough the planet is as a whole: 0 is a plain, and from `ROUGH_FROM` on it is 1. */
  rugged: number;
  /** Width of walls, basins, and ranges, where 1 is usual. */
  span: number;
}

/**
 * Snow and sea ice from one end of the planet's axis to the other.
 *
 * On a tidally locked planet the axis points at the star instead, so the last
 * entry is the place where it stands overhead.
 */
export interface Climate {
  /** Share of flat ground under frost or snow, from 0 to 1. */
  snow: readonly number[];
  /** Share of the sea that is frozen over, from 0 to 1. */
  ice: readonly number[];
}

/** Every number of a planet that its heights depend on. The look of a planet has them all. */
export interface LandShape {
  /** Names the planet in every draw of its landforms. */
  key: string;
  /** Radius of the planet in the picture, in meters. */
  radius: number;
  /** How far the ground rises and falls, in meters. */
  relief: number;
  landforms: Landforms;
  /** There is no ground, only clouds. */
  cloudWorld: boolean;
  /** The sea covers all of it. */
  landless: boolean;
  floatHeight: number;
  sea: {
    kind: 'none' | 'water' | 'methane';
    /** Share of the planet below the sea. */
    coverage: number;
    /** How high the worst storm climbs an open beach, in meters above the still water. */
    stormReach: number;
  };
  climate: Climate;
  dunes: number;
  longDunes: number;
  grain: { pits: number };
  ground: { lava: number };
  surfaceBar: number;
  craters: number;
  smallestCrater: number;
  gravity: number;
}

const EARTH_RADIUS_KM = 6371;

/** Height above the storms at which people feel safe, in meters: tides, surges, and doubt (invented). */
const DOUBT_METERS = 2.5;
/** Nobody has seen the worst storm yet, so people count on more than the worst that they expect. */
const CAUTION = 1.4;
/** Height to which wind pushes slabs of ice up a shore, in meters (invented). */
const ICE_PUSH_METERS = 2.2;

/** How high above the still water a sea reaches at its worst, in meters: waves, or ice. */
export function highestReach(
  { sea, climate }: Pick<LandShape, 'sea' | 'climate'>,
  along: number,
): number {
  return lerp(sea.stormReach, ICE_PUSH_METERS, climateAt(climate.ice, along));
}

/** Height above the sea at which people build, in meters. The number along lies between the poles. */
export function safeHeight(look: Pick<LandShape, 'sea' | 'climate'>, along: number): number {
  if (look.sea.kind === 'none') return -Infinity;
  return DOUBT_METERS + CAUTION * highestReach(look, along);
}

const CLIMATE_STEPS = 128;

/** Reads a climate band. `along` runs from -1 to 1 on the planet's axis. */
export function climateAt(band: readonly number[], along: number): number {
  const at = clamp((along * 0.5 + 0.5) * (band.length - 1), 0, band.length - 1);
  const low = Math.floor(at);
  return lerp(band[low]!, band[Math.min(low + 1, band.length - 1)]!, at - low);
}

/** Snow lies where it is cold enough for the planet's own water or air to freeze. */
function climateOf(planet: Planet, facts: PlanetFacts): Climate {
  const { parameters } = planet;
  const bar = facts.surfacePressureBar;
  const wet = smoothstep(0.1, 0.5, parameters.waterCoverage) * 0.85;
  // Water leaves warm ground and settles in the coldest places, as at the poles of Mars.
  const moving =
    clamp(parameters.waterCoverage * 8 + parameters.groundIceShare * 1.6, 0, 1) *
    smoothstep(0.0003, 0.004, bar);
  const snow: number[] = [];
  const ice: number[] = [];
  for (let i = 0; i < CLIMATE_STEPS; i += 1) {
    const along = (i / (CLIMATE_STEPS - 1)) * 2 - 1;
    const height = parameters.tidallyLocked ? along : Math.sqrt(1 - along * along);
    const kelvin = groundKelvinAt(parameters, facts, height);
    const cold = smoothstep(268, 240, kelvin);
    const trap =
      smoothstep(0.915, 0.845, kelvin / facts.surfaceKelvin) * smoothstep(262, 230, kelvin);
    let air = frostCoverAt(facts, kelvin);
    for (const gas of ['co2', 'n2', 'ch4'] as const) {
      const partial = facts.air[gas] * bar;
      const settles = smoothstep(0.75, 1.5, partial / frostPressureBar(gas, kelvin));
      air = Math.max(air, settles * smoothstep(0.0002, 0.004, partial));
    }
    snow.push(clamp(Math.max(cold * wet, trap * moving, air), 0, 1));
    ice.push(bar > 0.006 ? smoothstep(271, 262, kelvin) : 1);
  }
  return { snow, ice };
}

/**
 * Kilometers of relief below which a planet begins to turn into a plain, and the least that the dial
 * knows. Of real worlds with solid ground, hardly one is smoother than the first (Titan, Europa).
 */
const ROUGH_FROM = 1.5;
const LEAST_RELIEF = 0.2;
/** What is left of `LandShape.relief` on a plain, in meters. */
const PLAIN_RELIEF = 60;

/**
 * Share of its craters that a surface still shows. Io gives off about 2.5 W/m2 and has not one known
 * crater, because lava buries each faster than the next one comes. Where the burying begins is a guess.
 */
function unburiedBy(heatFromBelow: number): number {
  return 1 - 0.97 * smoothstep(0.3, 1.5, heatFromBelow);
}

/** Decides from heat, water, and air which shapes the ground takes. */
function landformsOf(planet: Planet, facts: PlanetFacts): Landforms {
  const { parameters } = planet;
  const bar = facts.surfacePressureBar;
  const heat = facts.heatFromBelow;
  const shell = isAllIce(facts.water, parameters.waterCoverage)
    ? 1
    : smoothstep(195, 120, facts.surfaceKelvin) *
      smoothstep(0.15, 0.6, Math.max(parameters.waterCoverage, parameters.groundIceShare));
  const weather = smoothstep(0.0008, 0.005, bar);
  const rugged = smoothstep(
    log(LEAST_RELIEF),
    log(ROUGH_FROM),
    log(Math.max(parameters.reliefKilometers, 1e-3)),
  );
  const ranges = smoothstep(0.05, 0.2, heat) * (1 - shell) * smoothstep(0.004, 0.2, bar) * rugged;
  // Water lays down rock in layers. Wind alone does it too, though less.
  const layers = lerp(0.4, 1, waterPast(planet));
  return {
    mesas: weather * layers * (1 - 0.45 * shell) * (1 - 0.7 * ranges) * rugged,
    plates: shell * lerp(0.4, 1, smoothstep(0.02, 0.2, heat)),
    ranges,
    // Impacts and faults raise mountains everywhere. Weather turns them into the other kinds.
    massifs: (1 - weather) * (1 - 0.6 * shell) * rugged,
    rugged,
    volcanoes: smoothstep(0.08, 0.6, heat) * (1 - 0.8 * shell),
    // Weak gravity lets the same rock stand farther apart and higher.
    span: clamp(power(6 / facts.gravity, 0.45), 0.65, 1.5),
  };
}

/** How much water the ground has seen, as far as today's planet tells. */
export function waterPast(planet: Planet): number {
  const { waterCoverage, groundIceShare } = planet.parameters;
  return smoothstep(0.004, 0.06, waterCoverage + groundIceShare * 0.15);
}

/**
 * Dunes a hundred meters high take air that lifts loose grains and is dense enough to carry many of
 * them. Low weight helps, so on Titan a wind below 1 m/s does it. In the thin air of Mars, a dune of
 * that size would need far longer than the ground around the town stays as it is. All limits are invented.
 */
function longDunesOf({ windReach, loose, snow }: Footing, bar: number): number {
  const lifted = smoothstep(0.25, 0.45, windReach) * smoothstep(0.2, 0.5, loose);
  return lifted * smoothstep(0.02, 0.4, bar) * (1 - snow);
}

/**
 * Whether methane can lie open on the ground: above its melting point at 90.7 K, and with enough of
 * it in the air that a sea does not dry up. The pressure of its vapor follows Clausius and
 * Clapeyron from the boiling point, 111.7 K at 1.013 bar, with 8.2 kJ/mol (textbook values).
 */
function methaneRuns({ surfaceKelvin, surfacePressureBar, air }: PlanetFacts): boolean {
  if (surfaceKelvin < 90.7 || surfaceKelvin > 125) return false;
  const saturated = 1.013 * exp(986 * (1 / 111.7 - 1 / surfaceKelvin));
  return air.ch4 * surfacePressureBar > 0.4 * saturated;
}

/**
 * Largest share of a planet under methane. Starlight takes it apart within millions of years, so
 * there is never enough of it to drown all land, and a town always finds a shore (invented).
 */
const MOST_METHANE = 0.75;

/**
 * The ground of a planet belongs to all who land there, so it follows from the angle at which the planet
 * was described and not from the place that somebody has chosen since.
 */
export function landShape(landed: Planet, landedFacts: PlanetFacts): LandShape {
  const planet = homeOf(landed);
  const facts = planet === landed ? landedFacts : derivePlanet(planet.parameters);
  const { parameters } = planet;
  const kelvin = facts.surfaceKelvin;
  const bar = facts.surfacePressureBar;
  const floating = facts.site.kind === 'floating';
  const dry = 1 - smoothstep(0.05, 0.5, parameters.waterCoverage);
  const landforms = landformsOf(planet, facts);
  const climate = climateOf(planet, facts);
  const hasSea =
    !floating &&
    !isAllIce(facts.water, parameters.waterCoverage) &&
    parameters.waterCoverage > 0.12 &&
    kelvin < 390 &&
    (kelvin <= 268 || bar > 0.01);
  // Where it rains methane, it gathers in the basins that water ice would fill elsewhere.
  const methane = !floating && parameters.waterCoverage > 0.12 && methaneRuns(facts);
  const kind = methane ? 'methane' : hasSea ? 'water' : 'none';
  const footing = deriveFooting(parameters, facts);
  const sand = floating ? 0 : dry * longDunesOf(footing, facts.site.pressureBar);
  const relief =
    lerp(PLAIN_RELIEF, 190 + 330 * Math.sqrt(parameters.reliefKilometers / 30), landforms.rugged) *
    // Strong gravity keeps rock low.
    clamp(power(9.8 / facts.gravity, 0.2), 0.7, 1.35);
  const unburied = unburiedBy(facts.heatFromBelow);
  return {
    key: planet.id,
    // The picture planet is small, but a larger world still looks larger.
    radius: clamp(46_000 * Math.sqrt(facts.radiusKilometers / EARTH_RADIUS_KM), 26_000, 60_000),
    relief: floating ? 420 : relief,
    landforms,
    cloudWorld: floating,
    landless: facts.landless,
    floatHeight: floating ? 900 : 0,
    sea: {
      kind,
      coverage: methane
        ? Math.min(parameters.waterCoverage, MOST_METHANE)
        : hasSea
          ? parameters.waterCoverage
          : 0,
      stormReach: stormReach(kind, facts),
    },
    climate: methane ? { ...climate, ice: climate.ice.map(() => 0) } : climate,
    dunes: floating
      ? 0
      : dry * smoothstep(0.001, 0.01, bar) * smoothstep(1, 7, parameters.windMetersPerSecond),
    // Half a dune is only a bump, so there are rows or there are none.
    longDunes: sand < 0.15 ? 0 : sand,
    grain: { pits: smoothstep(0.012, 0.0008, bar) * unburied },
    ground: {
      lava: floating ? 0 : smoothstep(0.7, 1.8, facts.heatFromBelow) * (1 - landforms.plates),
    },
    surfaceBar: bar,
    craters: floating
      ? 0
      : clamp(exp(-facts.columnGrams / 120) * (1 - 0.6 * (1 - dry)), 0, 1) * unburied,
    smallestCrater: 0.1 * facts.columnGrams,
    gravity: facts.gravity,
  };
}
