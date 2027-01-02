/**
 * Derives everything about a planet that follows from its parameters.
 *
 * The relations are deliberately simple. Each one names its source, and
 * `docs/model.md` lists how far they miss the real planets. They keep a planet
 * consistent with itself; they do not predict real climates.
 */

import { DEGREES, PI, clamp, cos, exp, lerp, power, sin, smoothstep } from '../math.ts';
import { SHEET_FROM, isIceBedrock, smallBodyFactor } from './body.ts';
import { heavyAir } from './evenness.ts';
import { deriveHighWind, type HighWind } from './high-wind.ts';
import { warmerMethaneIce } from './ices.ts';
import { normalizeAir, type AirMix, type PlanetParameters } from './parameters.ts';
import {
  auroraLatitude,
  deriveGiant,
  beltDose,
  beltDoseOutside,
  cutoffGigavolts,
  fieldShield,
  outsideShare,
  stonesPulledIn,
  throughBelt,
  YEARLY_LIMIT,
  settle,
  tidalHeat,
  tideMeters,
  type GiantFacts,
} from './neighbors.ts';
import { deriveSupply, type SupplyFacts } from './orbits.ts';
import { HOURS_OUTSIDE, HOURS_OUTSIDE_OTHERS } from './rays.ts';
import { deriveSeasons, type Seasons } from './seasons.ts';
import { findFarRock, isLandless, shellKilometers, type FarRock } from './water.ts';
import { moltenKilometers } from './below.ts';
import { NO_SMOG, SMOG_ALBEDO, deriveSmog, shadeOf, smogAbove, type Smog } from './smog.ts';
import { suitFor, type Suit } from './suit.ts';

const STEFAN_BOLTZMANN = 5.670374419e-8;
const GAS_CONSTANT = 8.314462618;
const EARTH_GRAVITY = 9.80665;
const EARTH_RADIUS_KM = 6371;
const EARTH_ESCAPE_KMS = 11.186;
const SOLAR_CONSTANT = 1361;
const SOLAR_TEMPERATURE = 5772;
const BAR = 100_000;
/** How warm the thin air high up stays, as a share of the warmth at which its planet glows (Eddington). */
const SKIN = 0.841;

/** Grams per mole. */
const MOLAR_MASS: AirMix = { co2: 44.01, n2: 28.01, o2: 32.0, h2: 2.016, ch4: 16.04 };

/** Rayleigh scattering per molecule relative to Earth's air. */
const RAYLEIGH_RELATIVE: AirMix = { co2: 2.25, n2: 1.0, o2: 0.86, h2: 0.23, ch4: 2.1 };

export type GasName = keyof AirMix;
export const GAS_NAMES: readonly GasName[] = ['co2', 'n2', 'o2', 'h2', 'ch4'];

/** What the clouds are made of, as far as it matters to a settlement inside them. */
export type CloudKind = 'acid' | 'mild';

export type WaterState = 'sea' | 'ice' | 'ground-ice' | 'cloud-droplets' | 'scarce';

/**
 * Whether people search the ground for their water, so that it can run thin or turn out
 * better than hoped. A sheet of ice to the horizon does neither.
 */
export function isDug(water: WaterState): boolean {
  return water === 'ground-ice' || water === 'scarce';
}

/** What a colony stands on or in. It decides which structures make sense. */
export type SiteKind = 'ground' | 'floating' | 'sea';

export interface StarFacts {
  luminositySolar: number;
  radiusSolar: number;
  temperatureKelvin: number;
  /** Flares strong enough to disturb a colony, per Earth year. */
  strongFlaresPerYear: number;
  /** How hard such a flare hits this planet, relative to one from the Sun at Earth. */
  flareReach: number;
  /** Share of starlight that plants can use, relative to sunlight. */
  plantLightQuality: number;
}

export interface SiteFacts {
  kind: SiteKind;
  pressureBar: number;
  temperatureKelvin: number;
  /** Difference between the warmest and coldest hour. */
  temperatureSwingKelvin: number;
  airDensity: number;
  /** Dust, haze, and smog between the settlement and space in calm weather (optical depth). */
  hazeAbove: number;
  /** The part of it that is smog from methane. Its amount does not change from year to year. */
  smogAbove: number;
  /** Clouds and gas above, which scatter light but hardly swallow any (optical depth). */
  cloudAbove: number;
  /** Sine of the star's height that counts for the panels. */
  starSine: number;
  /** Mean starlight on a well-placed panel, day and night averaged. */
  panelLight: number;
  /** The longest darkness that stores have to bridge. */
  nightHours: number;
  /** Length of one cycle of light and darkness. Zero when there is none. */
  dayHours: number;
  /** From cosmic rays, on open ground. */
  radiationMilliSievertPerYear: number;
  /** Energy below which magnetic fields turn cosmic rays away. */
  cutoffGigavolts: number;
  /** Rays from the belts of the giant, on open ground. */
  beltMilliSievertPerDay: number;
  /** What the belts add to the dose of everyone who works outside, within the yearly limit. */
  beltAtWorkMilliSievertPerYear: number;
  /** The same for everyone else, who seldom goes out. */
  beltForOthersMilliSievertPerYear: number;
  /** Share of the usual work outside that the belts leave possible. */
  outsideShare: number;
  windMetersPerSecond: number;
  seasons: Seasons;
  suit: Suit;
}

export interface PlanetFacts {
  star: StarFacts | null;
  /** Starlight at the top of the air, in watts per square meter. */
  starlight: number;
  /** Starlight relative to what Earth receives. */
  insolationEarth: number;
  yearDays: number | null;
  /** The giant that this world circles, or null where it has its own orbit. */
  giant: GiantFacts | null;
  /** When ships can come, or null where nobody will. */
  supply: SupplyFacts | null;

  radiusKilometers: number;
  gravity: number;
  escapeVelocityKms: number;
  densityGramsPerCubicCentimeter: number;

  /** The gas that is left after some of it froze, and its pressure. */
  air: AirMix;
  surfacePressureBar: number;
  /**
   * How much dust, mist, and cloud hangs over the ground (optical depths). That is what the
   * parameters say, as far as the air is dense enough to carry it.
   */
  hazeOpticalDepth: number;
  cloudOpticalDepth: number;
  /** Pressure of each gas that lies frozen on the ground. */
  frozenBar: AirMix;
  /** Total of `frozenBar`. More than about 0.0001 whitens the ground. */
  frostBar: number;
  meanMolarMass: number;

  albedo: number;
  equilibriumKelvin: number;
  surfaceKelvin: number;
  /** Fall of temperature with height, in kelvin per kilometer. */
  lapseRate: number;
  scaleHeightKilometers: number;
  /** Mass of air above each square centimeter, in grams. */
  columnGrams: number;
  /** Vertical optical depth from gas alone at 650, 550, and 450 nm. */
  rayleighOpticalDepth: readonly [number, number, number];

  /** Whether people can breathe the air at the site as it is. */
  breathable: boolean;

  water: WaterState;
  /** Whether an open sea covers everything. */
  landless: boolean;
  clouds: CloudKind;
  /** Energy to win one kilogram of clean water. */
  waterKilowattHoursPerKilogram: number;
  /** Heat from tides, in watts per square meter of ground. */
  tidalHeat: number;
  /** All heat that comes out of the ground: from inside, and from tides. */
  heatFromBelow: number;
  /** How far the sea falls and rises on the shore in one turn. */
  tideMeters: number;
  /** Latitude of the northern lights, or null where none can stand. */
  auroraLatitude: number | null;
  /** Rise of temperature with depth, in kelvin per kilometer. */
  geothermalGradient: number;
  /** Depth at which the rock is molten, in kilometers. */
  moltenKilometers: number;

  /** Regional or global dust and haze storms per Earth year. */
  stormsPerYear: number;
  stormOpticalDepth: number;
  quakesPerYear: number;
  impactsPerYear: number;

  /** Smog that starlight makes out of methane. */
  smog: Smog;
  /** The wind that kites reach. */
  highWind: HighWind;
  /** The ground is ice down to a great depth. */
  iceBedrock: boolean;
  /** The way to the nearest rock where it is out of reach, and with it all metal. Else null. */
  farRock: FarRock | null;

  site: SiteFacts;
}

/**
 * Light of a star on the main sequence, relative to the Sun.
 *
 * Follows the ranges of mass in Eker et al. 2018, with the exponents changed a
 * little so that the pieces meet and the Sun comes out as 1.
 */
function mainSequenceLight(massSolar: number): number {
  if (massSolar < 0.45) return 0.0207 * power(massSolar / 0.45, 2.028);
  if (massSolar < 0.72) return 0.0207 * power(massSolar / 0.45, 4.38);
  if (massSolar < 1) return 0.162 * power(massSolar / 0.72, 5.54);
  return power(massSolar, 4.4);
}

/** Everything about the star that follows from its mass and age. */
function deriveStar(parameters: PlanetParameters): StarFacts | null {
  const mass = parameters.starMassSolar;
  if (mass < 0.075) return null;
  const luminositySolar = mainSequenceLight(mass) * parameters.calibration.starLuminosity;
  // A textbook power law for the radius.
  const radiusSolar = power(mass, mass < 1 ? 0.9 : 1.05) * parameters.calibration.starRadius;
  const temperatureKelvin =
    SOLAR_TEMPERATURE * power(luminositySolar / (radiusSolar * radiusSolar), 0.25);
  // Small stars stay active for billions of years; stars like the Sun calm down early.
  const activity = power(clamp(0.6 / mass, 0.3, 8), 1.6);
  const youth = 1 + 3 * exp(-parameters.systemAgeGigayears / 1.2);
  const strongFlaresPerYear = 0.12 * activity * youth;
  // Small stars throw less, but their planets sit close to them (our estimate).
  const flareReach = clamp(mass * power(parameters.orbitAu, -1.2), 0.01, 12);
  return {
    luminositySolar,
    radiusSolar,
    temperatureKelvin,
    strongFlaresPerYear,
    flareReach,
    plantLightQuality: plantLightShare(temperatureKelvin) / plantLightShare(SOLAR_TEMPERATURE),
  };
}

/** Share of a black body's light between 400 and 700 nm. */
function plantLightShare(temperatureKelvin: number): number {
  let inside = 0;
  const steps = 24;
  for (let i = 0; i < steps; i += 1) {
    const meters = (400 + (300 * (i + 0.5)) / steps) * 1e-9;
    const x = 0.014387769 / (meters * temperatureKelvin);
    inside += 3.741771852e-16 / (power(meters, 5) * (exp(x) - 1)) / steps;
  }
  return (inside * 300e-9) / (STEFAN_BOLTZMANN * power(temperatureKelvin, 4));
}

/** Warmth of the triple point, above which a gas that condenses runs (textbook values). */
export const MELTING_KELVIN: AirMix = { co2: 216.6, n2: 63.15, o2: 54.36, h2: 13.8, ch4: 90.69 };

/** Vapor pressure of a gas over its own ice, in bar. Infinite where it cannot freeze. */
export function frostPressureBar(gas: GasName, temperatureKelvin: number): number {
  const t = Math.max(temperatureKelvin, 5);
  switch (gas) {
    case 'co2':
      // James et al. 1992, https://doi.org/10.1002/2016JE005034 quotes the fit.
      return exp(23.3494 - 3182.48 / t) / 1000;
    case 'n2':
      return 0.125 * exp(-815 * (1 / t - 1 / 63.15));
    case 'o2':
      return 0.0015 * exp(-1100 * (1 / t - 1 / 54.36));
    case 'ch4':
      return 0.117 * exp(-1165 * (1 / t - 1 / 90.69));
    case 'h2':
      return 0.0704 * exp(-124 * (1 / t - 1 / 13.8));
  }
}

function meanMolarMass(air: AirMix): number {
  let sum = 0;
  for (const gas of GAS_NAMES) sum += air[gas] * MOLAR_MASS[gas];
  return sum;
}

/**
 * Infrared optical depth of the air (theoretical).
 *
 * The carbon dioxide term is a power law through Mars and Venus. The others
 * are fitted to Earth, Titan, and Stevenson's hydrogen worlds
 * (https://www.nature.com/articles/21811), one point each.
 */
function infraredDepth(
  pressures: AirMix,
  totalBar: number,
  temperature: number,
  wet: number,
): number {
  const co2 =
    pressures.co2 > 0 ? 3.6 * power(pressures.co2, 0.8) * power(totalBar / pressures.co2, 0.35) : 0;
  const vapor = wet * 0.8 * exp((Math.min(temperature, 340) - 288) / 38);
  const hydrogen = 0.012 * power(pressures.h2, 1.9);
  // In the cold, gas molecules stay close to each other for longer, and pairs of them stop far
  // more warmth (fitted to Titan, where gas warms the ground by about 21 K).
  const pairs = 1 + 2.6 * smoothstep(220, 110, temperature);
  const methane =
    pressures.ch4 > 0 ? 1.6 * power(pressures.ch4, 0.35) * Math.min(1, totalBar) * pairs : 0;
  return co2 + vapor + hydrogen + methane;
}

/** Between which temperatures a sea stays open, and the least air that keeps it from boiling away. */
const SEA = { fromKelvin: 268, toKelvin: 390, leastBar: 0.01 };

/** Whether a sea would stay open in this climate, if there were one. */
export const isOpenSea = (surfaceKelvin: number, pressureBar: number): boolean =>
  surfaceKelvin > SEA.fromKelvin && surfaceKelvin < SEA.toKelvin && pressureBar > SEA.leastBar;

function deriveWaterState(
  parameters: PlanetParameters,
  surfaceKelvin: number,
  pressureBar: number,
): WaterState {
  if (parameters.siteAltitudeKilometers > 0) {
    return parameters.cloudOpticalDepth > 0.5 ? 'cloud-droplets' : 'scarce';
  }
  if (parameters.waterCoverage > SHEET_FROM) {
    if (isOpenSea(surfaceKelvin, pressureBar)) return 'sea';
    if (surfaceKelvin <= SEA.fromKelvin) return 'ice';
  }
  if (isIceBedrock(parameters, surfaceKelvin)) return 'ice';
  if (parameters.groundIceShare > 0.02 && surfaceKelvin < 300) return 'ground-ice';
  return 'scarce';
}

/** Energy to win a kilogram of water: dig, warm, melt, and clean (engineering estimate). */
function deriveWaterEnergy(
  water: WaterState,
  clouds: CloudKind,
  temperature: number,
  iceShare: number,
): number {
  const warming = (Math.max(0, 273 - temperature) * 2.0 + 334) / 3600;
  switch (water) {
    case 'sea':
      return 0.01;
    case 'ice':
      return 0.1 + warming * 1.5;
    case 'ground-ice':
      return 0.25 + (warming * 1.5) / clamp(iceShare, 0.05, 1) + 0.08 / clamp(iceShare, 0.05, 1);
    case 'cloud-droplets':
      // Sulfuric acid has to be split into water and sulfur trioxide. Other clouds only have to
      // be caught and cleaned.
      return clouds === 'acid' ? 4.5 : 1.6;
    case 'scarce':
      // Baked out of dry ground: warming 100 kg of rock by 400 K for one liter takes about 9 kWh,
      // and the rest is digging and lost heat.
      return 16;
  }
}

/**
 * Dose from cosmic rays under a column of air, in millisieverts per year.
 *
 * Two exponentials through half of the deep-space dose (1.84 mSv a day in
 * cruise), Curiosity's 0.64 mSv a day under about 19 g/cm², and Earth's sea level.
 */
export function cosmicDose(columnGrams: number, cutoff: number, hasStar: boolean): number {
  const shield = 0.35 * exp(-columnGrams / 25) + 0.65 * exp(-columnGrams / 165);
  // The wind of a star keeps out part of the rays between the stars (our estimate).
  const open = hasStar ? 336 : 336 * 2.3;
  return open * shield * fieldShield(columnGrams, cutoff);
}

/**
 * Share of its dust that the air can carry. On Pluto, a hundred-thousandth of Earth's air still holds
 * thin haze. Without any, each grain falls at once, as on the Moon (limits estimated).
 */
const carriesDust = (bar: number): number => smoothstep(1e-6, 1e-4, bar);

/** The same for clouds. Mars has thin ones at 6 millibars, and less air holds too little that could freeze. */
const carriesClouds = (bar: number): number => smoothstep(5e-5, 5e-3, bar);

/**
 * People need between about 0.16 and 0.4 bar of oxygen, fall ill from one hundredth of a bar of
 * carbon dioxide, and grow numb from about 3.5 bar of nitrogen. Methane or hydrogen would burn.
 */
function isBreathable(air: AirMix, pressureBar: number, clouds: CloudKind): boolean {
  const oxygen = air.o2 * pressureBar;
  return (
    clouds !== 'acid' &&
    oxygen >= 0.16 &&
    oxygen <= 0.4 &&
    air.co2 * pressureBar < 0.01 &&
    air.n2 * pressureBar < 3.5 &&
    air.h2 + air.ch4 < 0.04
  );
}

export function derivePlanet(stated: PlanetParameters): PlanetFacts {
  const parameters = settle(stated);
  const star = deriveStar(parameters);
  const calibration = parameters.calibration;

  const starlight = star
    ? (SOLAR_CONSTANT * star.luminositySolar) /
      (parameters.orbitAu * parameters.orbitAu * Math.sqrt(1 - power(parameters.eccentricity, 2)))
    : 0;
  const yearDays = star
    ? 365.25 *
      Math.sqrt(
        (parameters.orbitAu * parameters.orbitAu * parameters.orbitAu) / parameters.starMassSolar,
      )
    : null;

  // Zeng et al. 2016 for rock and iron, widened for water-rich planets.
  const radiusEarth =
    (1.07 - 0.21 * parameters.ironShare) *
    power(parameters.massEarth, 1 / 3.7) *
    smallBodyFactor(parameters.massEarth) *
    (1 + 0.55 * parameters.waterShare) *
    calibration.planetRadius;
  const radiusKilometers = radiusEarth * EARTH_RADIUS_KM;
  const gravity = (EARTH_GRAVITY * parameters.massEarth) / (radiusEarth * radiusEarth);
  const escapeVelocityKms = EARTH_ESCAPE_KMS * Math.sqrt(parameters.massEarth / radiusEarth);
  const densityGramsPerCubicCentimeter =
    (5.514 * parameters.massEarth) / (radiusEarth * radiusEarth * radiusEarth);

  const kneading = tidalHeat(parameters, radiusKilometers);
  const heatFromBelow = parameters.internalHeat + kneading;

  const mix = normalizeAir(parameters.air);
  const pressure = parameters.pressureBar;
  // Temperature, frozen gas, and albedo depend on each other, so settle them together.
  // Starting warm picks the warm answer where both a thawed and a frozen planet are stable.
  let surfaceKelvin = 290;
  let equilibriumKelvin = 0;
  let albedo = 0.2;
  let surfacePressureBar = pressure;
  const pressures: AirMix = { co2: 0, n2: 0, o2: 0, h2: 0, ch4: 0 };
  const frozenBar: AirMix = { co2: 0, n2: 0, o2: 0, h2: 0, ch4: 0 };
  let frostBar = 0;
  let smog = NO_SMOG;
  for (let i = 0; i < 90; i += 1) {
    // Air passes over the side that never sees its star, and freezes there before anywhere else.
    // The thinner it is, the less warmth it brings along, so a thin one can vanish altogether.
    const coldest =
      star && parameters.tidallyLocked
        ? surfaceKelvin * localWarmth(parameters, surfacePressureBar, gravity, -1)
        : surfaceKelvin;
    const warmer = warmerMethaneIce(surfacePressureBar, frozenBar.n2);
    surfacePressureBar = 0;
    frostBar = 0;
    for (const gas of GAS_NAMES) {
      const present = mix[gas] * pressure;
      const allowed = Math.min(
        present,
        frostPressureBar(gas, gas === 'ch4' ? coldest + warmer : coldest),
      );
      pressures[gas] = allowed;
      frozenBar[gas] = present - allowed;
      surfacePressureBar += allowed;
      frostBar += present - allowed;
    }
    const icy = surfaceKelvin < 265 ? parameters.waterCoverage : 0;
    const frosty = smoothstep(0.0001, 0.01, frostBar);
    const ground =
      0.17 + 0.4 * Math.max(icy, frosty) - 0.09 * (icy > 0 ? 0 : parameters.waterCoverage);
    smog = deriveSmog({
      pressures,
      bar: surfacePressureBar,
      light: starlight / SOLAR_CONSTANT,
      gravity,
      waterCoverage: parameters.waterCoverage,
      surfaceKelvin,
    });
    const { veil, swallowedHigh } = shadeOf(smog);
    const clouds = parameters.cloudOpticalDepth * carriesClouds(surfacePressureBar);
    const below = ground + (0.76 - ground) * (1 - exp(-clouds * 0.11));
    albedo = clamp((below + (SMOG_ALBEDO - below) * veil) * calibration.albedo, 0.02, 0.9);
    const absorbed = (starlight * (1 - albedo)) / 4;
    equilibriumKelvin = power(absorbed / STEFAN_BOLTZMANN, 0.25);
    const wet =
      parameters.waterCoverage > 0.05 && surfacePressureBar > 0.05
        ? clamp(parameters.waterCoverage * 1.4, 0, 1)
        : 0;
    const depth =
      infraredDepth(pressures, surfacePressureBar, surfaceKelvin, wet) * calibration.greenhouse;
    // Warmth that smog holds high above the ground reaches it only by the half that glows downward.
    const arrives = absorbed * (1 - swallowedHigh);
    const glow = 0.5 * absorbed * swallowedHigh;
    const target = power(
      ((arrives + heatFromBelow) / STEFAN_BOLTZMANN) * (1 + 0.75 * depth) + glow / STEFAN_BOLTZMANN,
      0.25,
    );
    surfaceKelvin += (target - surfaceKelvin) * 0.35;
  }

  const air = surfacePressureBar > 0 ? normalizeAir(pressures) : mix;
  const hazeOpticalDepth = parameters.hazeOpticalDepth * carriesDust(surfacePressureBar);
  const cloudOpticalDepth = parameters.cloudOpticalDepth * carriesClouds(surfacePressureBar);
  const molarMass = meanMolarMass(air);
  const scaleHeightKilometers =
    (GAS_CONSTANT * surfaceKelvin) / ((molarMass / 1000) * gravity) / 1000;
  const columnGrams = (surfacePressureBar * BAR) / gravity / 10;
  // Dry adiabat. Carbon dioxide stores more heat per mole, and more so when hot. Vapor eases it.
  const heatCapacity = 3.5 + air.co2 * (1 + 1.4 * smoothstep(200, 700, surfaceKelvin));
  const moist = parameters.waterCoverage > 0.3 && surfaceKelvin > 255 ? 0.7 : 1;
  const lapseRate =
    ((moist * (gravity * (molarMass / 1000))) / (heatCapacity * GAS_CONSTANT)) * 1000;

  let relativeScattering = 0;
  for (const gas of GAS_NAMES) relativeScattering += air[gas] * RAYLEIGH_RELATIVE[gas];
  const column = (surfacePressureBar / 1.01325) * (EARTH_GRAVITY / gravity) * (28.97 / molarMass);
  // Earth's values at 650, 550, and 450 nm, from Hansen and Travis 1974.
  const rayleighOpticalDepth = [0.049, 0.097, 0.221].map(
    (depth) => depth * column * relativeScattering,
  ) as [number, number, number];

  const water = deriveWaterState(parameters, surfaceKelvin, surfacePressureBar);
  // Over ground this hot, sulfur stays in the air and turns into acid, as on Venus.
  const clouds: CloudKind = air.co2 > 0.5 && surfaceKelvin > 450 ? 'acid' : 'mild';

  const thickness = clamp(surfacePressureBar / 0.02, 0, 1);
  const dryness = 1 - smoothstep(0.05, 0.5, parameters.waterCoverage);
  const landless = isLandless(water, parameters.waterCoverage);
  const stormsPerYear =
    parameters.siteAltitudeKilometers > 0
      ? 0.9 + parameters.windMetersPerSecond / 30
      : landless
        ? // Over an open sea, a storm is wind and waves and no dust (invented).
          clamp(0.12 * parameters.windMetersPerSecond, 0.1, 2.5)
        : thickness * (0.1 + 0.9 * dryness) * clamp(parameters.windMetersPerSecond / 8, 0.1, 2.5);

  const giant = deriveGiant(parameters, {
    starlight,
    starKelvin: star?.temperatureKelvin ?? null,
    yearDays,
  });
  const site = deriveSite(parameters, {
    star,
    giant,
    starlight,
    hazeOpticalDepth,
    cloudOpticalDepth,
    glowKelvin: power(power(equilibriumKelvin, 4) + heatFromBelow / STEFAN_BOLTZMANN, 0.25),
    surfaceKelvin,
    surfacePressureBar,
    molarMass,
    lapseRate,
    gravity,
    radiusKilometers,
    rayleighGreen: rayleighOpticalDepth[1],
    smog,
    clouds,
    air,
    yearDays,
    landless,
  });

  const iceBedrock = site.kind === 'ground' && isIceBedrock(parameters, surfaceKelvin);
  // Heat flow divided by the conductivity of rock, 2.5 W/m/K.
  const geothermalGradient = (heatFromBelow / 2.5) * 1000;
  return {
    star,
    starlight,
    insolationEarth: starlight / SOLAR_CONSTANT,
    yearDays,
    giant,
    supply: deriveSupply(parameters),
    radiusKilometers,
    gravity,
    escapeVelocityKms,
    densityGramsPerCubicCentimeter,
    air,
    surfacePressureBar,
    hazeOpticalDepth,
    cloudOpticalDepth,
    frozenBar: { ...frozenBar },
    frostBar,
    meanMolarMass: molarMass,
    albedo,
    equilibriumKelvin,
    surfaceKelvin,
    lapseRate,
    scaleHeightKilometers,
    columnGrams,
    rayleighOpticalDepth,
    breathable: site.suit === 'none',
    water,
    landless,
    clouds,
    waterKilowattHoursPerKilogram: deriveWaterEnergy(
      water,
      clouds,
      surfaceKelvin,
      parameters.groundIceShare,
    ),
    tidalHeat: kneading,
    heatFromBelow,
    tideMeters: tideMeters(parameters, radiusKilometers),
    auroraLatitude: auroraLatitude(parameters, star?.radiusSolar ?? null),
    geothermalGradient,
    moltenKilometers: moltenKilometers(surfaceKelvin, geothermalGradient),
    stormsPerYear,
    stormOpticalDepth: clamp(1.5 + parameters.windMetersPerSecond * 0.35, 1.5, 9),
    quakesPerYear: 0.35 * power(heatFromBelow / 0.087, 0.8) * power(parameters.massEarth, 0.3),
    // Air burns up small meteoroids. Even without it, a direct hit is very rare: this is an
    // estimate from the rate of small craters on the Moon, rounded up.
    impactsPerYear: 0.0008 * exp(-columnGrams / 60) * stonesPulledIn(giant),
    smog,
    highWind: deriveHighWind({
      starlight,
      rotationHours: parameters.rotationHours,
      surfaceBar: surfacePressureBar,
      surfaceKelvin,
      equilibriumKelvin,
      lapseRate,
      gravity,
      molarMass,
      floating: site.kind === 'floating',
    }),
    iceBedrock,
    farRock: findFarRock({
      altitudeKilometers: parameters.siteAltitudeKilometers,
      water,
      waterCoverage: parameters.waterCoverage,
      iceBedrock,
      shellKilometers: shellKilometers(
        radiusKilometers,
        parameters.waterShare,
        densityGramsPerCubicCentimeter,
      ),
    }),
    site,
  };
}

interface SiteInputs {
  star: StarFacts | null;
  giant: GiantFacts | null;
  starlight: number;
  hazeOpticalDepth: number;
  cloudOpticalDepth: number;
  /** Warmth at which the planet gives off all that it receives, from its star and from below. */
  glowKelvin: number;
  surfaceKelvin: number;
  surfacePressureBar: number;
  molarMass: number;
  lapseRate: number;
  gravity: number;
  radiusKilometers: number;
  rayleighGreen: number;
  smog: Smog;
  clouds: CloudKind;
  air: AirMix;
  yearDays: number | null;
  landless: boolean;
}

function deriveSite(parameters: PlanetParameters, inputs: SiteInputs): SiteFacts {
  const altitude = parameters.siteAltitudeKilometers;
  const kind: SiteKind = altitude > 0 ? 'floating' : inputs.landless ? 'sea' : 'ground';
  const groundKelvin =
    inputs.surfaceKelvin *
    (inputs.star
      ? localWarmth(
          parameters,
          inputs.surfacePressureBar,
          inputs.gravity,
          cos(parameters.siteAngleDegrees * DEGREES),
        )
      : 1);
  // Air cools upward only until it glows as much as it receives, and keeps that warmth above.
  const highKelvin = Math.min(groundKelvin, inputs.glowKelvin * SKIN);
  const temperatureKelvin = Math.max(groundKelvin - inputs.lapseRate * altitude, highKelvin);
  // Pressure along the same temperatures, so that density, buoyancy, and warmth agree.
  const weight = inputs.gravity * (inputs.molarMass / 1000);
  const exponent = weight / (GAS_CONSTANT * (inputs.lapseRate / 1000));
  const evenKilometers = Math.max(0, altitude - (groundKelvin - highKelvin) / inputs.lapseRate);
  const pressureBar =
    inputs.surfacePressureBar *
    power(temperatureKelvin / groundKelvin, exponent) *
    exp((-weight * evenKilometers * 1000) / (GAS_CONSTANT * highKelvin));
  const share = inputs.surfacePressureBar > 0 ? pressureBar / inputs.surfacePressureBar : 0;
  const airDensity =
    (pressureBar * BAR * (inputs.molarMass / 1000)) / (GAS_CONSTANT * temperatureKelvin);

  // A floating settlement rides in the upper cloud, with an eighth of it overhead.
  const smog = smogAbove(inputs.smog, share);
  const hazeAbove = inputs.hazeOpticalDepth * share + smog;
  const cloudAbove =
    inputs.cloudOpticalDepth * (kind === 'floating' ? 0.12 : cloudShareHere(parameters)) +
    inputs.rayleighGreen * share;

  const { dayHours, nightHours, starSine, meanSine } = deriveDaylight(
    parameters,
    inputs.yearDays,
    inputs.radiusKilometers + altitude,
  );
  const panelLight = inputs.star
    ? inputs.starlight *
      meanSine *
      lightOnPanels(parameters.tidallyLocked, hazeAbove, cloudAbove, starSine) *
      (1 - (inputs.giant?.eclipseLoss ?? 0))
    : 0;

  const columnGrams = (pressureBar * BAR) / inputs.gravity / 10;
  const cutoff = cutoffGigavolts(parameters, inputs.radiusKilometers);
  const belt = inputs.giant ? beltDose(parameters.giantMassJupiter, inputs.giant.distanceRadii) : 0;
  const atWork = beltDoseOutside(belt, columnGrams, HOURS_OUTSIDE);
  const forOthers = beltDoseOutside(belt, columnGrams, HOURS_OUTSIDE_OTHERS);

  const swing = inputs.star
    ? clamp(
        (inputs.starlight / 1361) *
          150 *
          exp(-pressureBar / 0.15) *
          clamp(dayHours / 24, 0.2, 2.5) +
          6 *
            exp(-pressureBar / 4) *
            Math.min(1, inputs.starlight / 300) *
            heavyAir(pressureBar, inputs.gravity),
        0,
        150,
      )
    : 0;

  return {
    kind,
    pressureBar,
    temperatureKelvin,
    temperatureSwingKelvin: parameters.tidallyLocked ? 0 : swing,
    airDensity,
    hazeAbove,
    smogAbove: smog,
    cloudAbove,
    starSine,
    panelLight,
    nightHours,
    dayHours,
    radiationMilliSievertPerYear: cosmicDose(columnGrams, cutoff, inputs.star !== null),
    cutoffGigavolts: cutoff,
    beltMilliSievertPerDay: belt * throughBelt(columnGrams),
    beltAtWorkMilliSievertPerYear: Math.min(atWork, YEARLY_LIMIT),
    beltForOthersMilliSievertPerYear: Math.min(forOthers, YEARLY_LIMIT),
    outsideShare: outsideShare(atWork),
    windMetersPerSecond: kind === 'floating' ? 1.5 : parameters.windMetersPerSecond,
    seasons: deriveSeasons(parameters, {
      yearDays: inputs.yearDays,
      meanKelvin: temperatureKelvin,
      pressureBar,
      evenness: heavyAir(pressureBar, inputs.gravity),
    }),
    suit: suitFor(pressureBar, isBreathable(inputs.air, pressureBar, inputs.clouds)),
  };
}

/**
 * How much warmer or colder a place is than the planet's mean (theoretical).
 *
 * `height` is the sine of the star's greatest height there, and negative on a
 * side that never sees it. Thick air evens out the difference.
 */
function localWarmth(
  parameters: PlanetParameters,
  pressureBar: number,
  gravity: number,
  height: number,
): number {
  const uneven = exp(-pressureBar / 0.3);
  const left = 0.1 * heavyAir(pressureBar, gravity);
  if (!parameters.tidallyLocked) return 1 + (left + 0.15 * uneven) * (height - 0.785);
  const carried = 1 + (left + 0.45 * uneven) * (height - 0.25);
  // Without air, each place keeps the balance of its own starlight, and heat from below is all
  // that is left on the dark side.
  const alone = Math.max(1.41 * power(Math.max(height, 0) + 1e-9, 0.25), 0.2);
  return lerp(alone, carried, smoothstep(0.0003, 0.02, pressureBar));
}

/**
 * Mean temperature of the ground at a place, given the cosine of its latitude,
 * or of its angle from the point below the star on a tidally locked planet.
 */
export function groundKelvinAt(
  parameters: PlanetParameters,
  facts: PlanetFacts,
  height: number,
): number {
  if (!facts.star) return facts.surfaceKelvin;
  const { surfacePressureBar, gravity } = facts;
  return facts.surfaceKelvin * localWarmth(parameters, surfacePressureBar, gravity, height);
}

/**
 * How much of the ground frozen air covers where it is this warm, from 0 to 1. What froze on the
 * dark side of a planet boils off where the star stands high, so it lies only where the gas above it
 * is dense enough to keep it.
 */
export function frostCoverAt(
  { air, surfacePressureBar, frozenBar }: PlanetFacts,
  kelvin: number,
): number {
  let cover = 0;
  for (const gas of GAS_NAMES) {
    if (frozenBar[gas] <= 0 || kelvin > MELTING_KELVIN[gas] + 2) continue;
    const pulls = frostPressureBar(gas, kelvin) / Math.max(air[gas] * surfacePressureBar, 1e-15);
    const lies = smoothstep(0.0002, 0.05, frozenBar[gas]) * smoothstep(3, 1.2, pulls);
    // Above its triple point, it lies there as a liquid.
    cover = Math.max(cover, lies * smoothstep(2, 0, kelvin - MELTING_KELVIN[gas]));
  }
  return cover;
}

/** On a locked planet, clouds gather where the star stands high (Yang et al. 2013, simplified). */
function cloudShareHere(parameters: PlanetParameters): number {
  if (!parameters.tidallyLocked || parameters.starMassSolar <= 0) return 1;
  return 0.35 + 1.1 * Math.max(0, cos(parameters.siteAngleDegrees * DEGREES));
}

/**
 * Share of the starlight on level ground that comes through haze and cloud.
 *
 * Clouds only scatter light, so half of it still arrives under a thick deck
 * (Eddington's solution, with an asymmetry of 0.85). Dust also swallows light.
 * The dust term is set by what Opportunity's panels still got in the storm of
 * 2018, about 3 or 4 percent at an optical depth of 10.8.
 */
export function lightThrough(haze: number, cloud: number, starSine: number): number {
  const sine = clamp(starSine, 0.02, 1);
  const depth = 0.15 * cloud + 0.22 * haze;
  const scattered =
    (2 / 3 + sine + (2 / 3 - sine) * exp(-Math.min(depth / sine, 60))) / (4 / 3 + depth);
  // Low light takes a longer way, but much of it is scattered downward early.
  const swallowed = exp(-0.2 * haze * clamp(0.6 / sine, 0.8, 2.2));
  return clamp(scattered * swallowed, 0.004, 1);
}

/** Share of the starlight above the air that reaches a panel, for its best mounting. */
export function lightOnPanels(
  tidallyLocked: boolean,
  haze: number,
  cloud: number,
  starSine: number,
): number {
  const through = lightThrough(haze, cloud, starSine);
  if (!tidallyLocked) return through;
  // Upright panels face a star that never moves. They get its beam and half of the bright sky.
  const beam = exp(-Math.min((0.5 * haze + 0.28 * cloud) / Math.max(starSine, 0.02), 60));
  return beam + 0.5 * starSine * Math.max(0, through - beam);
}

interface Daylight {
  dayHours: number;
  nightHours: number;
  /** Sine of the star's height that counts for the way of its light through the air. */
  starSine: number;
  /** Mean sine of the star's height on a tilted panel, night included. */
  meanSine: number;
}

/** Speed of the winds high above a planet that hardly turns, as on Venus, in kilometers per hour. */
const HIGH_WIND = 250;

function deriveDaylight(
  parameters: PlanetParameters,
  yearDays: number | null,
  circleKilometers: number,
): Daylight {
  if (yearDays === null) return { dayHours: 0, nightHours: 0, starSine: 0, meanSine: 0 };
  if (parameters.tidallyLocked) {
    const height = 90 - parameters.siteAngleDegrees;
    if (height <= 0) return { dayHours: 0, nightHours: 0, starSine: 0, meanSine: 0 };
    // Hills hide a part of a star that stands on the horizon.
    const seen = 0.92 * smoothstep(-2, 8, height);
    return { dayHours: 0, nightHours: 0, starSine: sin(height * DEGREES), meanSine: seen };
  }
  const yearHours = yearDays * 24;
  // A planet that spins backward turns toward its star's motion, so its days are shorter.
  const sense = parameters.axialTiltDegrees > 90 ? -1 : 1;
  const rate = Math.abs(1 / parameters.rotationHours - sense / yearHours);
  let dayHours = rate > 0 ? 1 / rate : yearHours;
  if (parameters.siteAltitudeKilometers > 0) {
    // Where a planet turns slowly, fast high winds carry a floating settlement around it.
    const latitude = parameters.siteAngleDegrees * DEGREES;
    dayHours = Math.min(dayHours, (2 * PI * circleKilometers * cos(latitude)) / HIGH_WIND);
  }
  const latitude = parameters.siteAngleDegrees * DEGREES;
  // Half of every cycle is dark at an equinox; tilt makes winter nights longer.
  const lean = leanDegrees(parameters);
  const winter = clamp((lean * Math.abs(parameters.siteAngleDegrees)) / (45 * 90), 0, 0.9);
  const meanSine = Math.max(0.05, (cos(latitude * 0.6) / PI) * 1.08);
  const starSine = 0.25 + 0.4 * cos(latitude);
  return { dayHours, nightHours: dayHours * (0.5 + 0.35 * winter), starSine, meanSine };
}

/** How far the axis leans, whichever way the planet turns. */
export function leanDegrees(parameters: PlanetParameters): number {
  const tilt = parameters.axialTiltDegrees;
  return tilt > 90 ? 180 - tilt : tilt;
}

/** Colors a black body, for lamps and stars, as linear red, green, and blue with a peak of 1. */
export function blackBodyColor(temperatureKelvin: number): [number, number, number] {
  const channel = (nanometers: number): number => {
    const x = 1.4387769e7 / (nanometers * temperatureKelvin);
    return 1 / (power(nanometers / 1000, 5) * (exp(x) - 1));
  };
  const sample = (nanometers: number): number => {
    // Relative to the Sun, so that sunlight counts as white.
    const x = 1.4387769e7 / (nanometers * SOLAR_TEMPERATURE);
    return channel(nanometers) * power(nanometers / 1000, 5) * (exp(x) - 1);
  };
  const red = sample(620);
  const green = sample(540);
  const blue = sample(455);
  const peak = Math.max(red, green, blue);
  return [red / peak, green / peak, blue / peak];
}
