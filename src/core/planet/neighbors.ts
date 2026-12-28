/**
 * What the other bodies of a system do to a settled world: the giant that it circles, the
 * planets beside it, and the magnetic fields around both.
 *
 * Every relation is a pure function, so that a test can hold it against a measured moon.
 */

import { DEGREES, PI, acos, clamp, cos, exp, lerp, power, sin, smoothstep } from '../math.ts';
import { moonPeriodHours } from './orbits.ts';
import type { Companion, PlanetParameters } from './parameters.ts';

const STEFAN_BOLTZMANN = 5.670374419e-8;
const GRAVITY_CONSTANT = 6.6743e-11;
const JUPITER_KILOGRAMS = 1.898e27;
const SUN_KILOGRAMS = 1.989e30;
export const EARTH_KILOGRAMS = 5.972e24;
const JUPITER_RADIUS_KM = 69_911;
const EARTH_RADIUS_KM = 6371;
const METERS_PER_AU = 149_597_870_700;
const EARTHS_PER_JUPITER = 317.8;
const EARTHS_PER_SUN = 332_946;
/** The smallest star that shines, as in `physics.ts`. */
const SMALLEST_STAR = 0.075;

/** Below this mass, in Jupiters, there is no giant. */
export const SMALLEST_GIANT = 0.05;
/** Share of the light that a giant sends back when it is full, as Jupiter does (from memory). */
const GIANT_BRIGHTNESS = 0.54;
/** Share of all starlight that Jupiter throws back into space (from memory). */
const GIANT_ALBEDO = 0.34;

/** What the clouds of a giant are made of. It decides their color. */
export type GiantClouds = 'ammonia' | 'water' | 'none';

/** The giant that the settled world circles, as seen and felt from there. */
export interface GiantFacts {
  radiusKilometers: number;
  /** Distance between the two centers, in radii of the giant. */
  distanceRadii: number;
  /** Width in the sky, in degrees. Our Moon has 0.52. */
  widthDegrees: number;
  /** Height of its middle above the horizon, in degrees. Negative where it never rises. */
  heightDegrees: number;
  /** Hours for one turn around it, and so for one turn of the moon on its axis. */
  periodHours: number;
  /** Hours from noon to noon. */
  dayHours: number;
  /** Speed of the moon on its way around the giant, in kilometers per second. */
  speedKms: number;
  /** Length of the longest eclipse of the star, or zero where the shadow never falls. */
  eclipseHours: number;
  /** Share of the year in which each day brings an eclipse. */
  eclipseSeason: number;
  /** Share of the starlight at the settlement that eclipses take, over a whole year. */
  eclipseLoss: number;
  /** Light of the full giant above the air, in lux. Our full Moon gives 0.3. */
  fullLux: number;
  temperatureKelvin: number;
  clouds: GiantClouds;
}

/** Whether this world is the moon of a giant. */
export function hasGiant(parameters: PlanetParameters): boolean {
  return parameters.giantMassJupiter >= SMALLEST_GIANT;
}

/**
 * Lets the giant set the day of its moon. A moon this close always shows its giant the same
 * side, so its distance is also the length of its day. Without a giant, nothing changes.
 */
export function settle(parameters: PlanetParameters): PlanetParameters {
  if (!hasGiant(parameters)) return parameters;
  return {
    ...parameters,
    rotationHours: moonPeriodHours(
      parameters.giantMassJupiter,
      parameters.giantDistanceKm,
      parameters.massEarth,
    ),
    tidallyLocked: false,
  };
}

/**
 * Radius of a giant. Our fit through Jupiter, Saturn and Neptune (3% off), and Uranus (9% too
 * small). Uranus is larger than Neptune and still lighter, so no curve can meet both.
 */
export function giantRadiusKilometers(massJupiter: number): number {
  return JUPITER_RADIUS_KM * 1.045 * power(1 + power(0.33 / massJupiter, 1.75), -0.33);
}

function giantDistanceRadii(parameters: PlanetParameters): number {
  const radius = giantRadiusKilometers(parameters.giantMassJupiter);
  // A slider may put the moon inside its giant. The check says so; the numbers stay finite.
  return Math.max(parameters.giantDistanceKm / radius, 1.05);
}

/**
 * Latitude of the settlement on its own globe, in degrees. On a locked planet, the site is given
 * by its angle from the point below the star. The ring of dusk runs over both poles, and the
 * settlement is taken to stand 30 degrees from the equator there (invented).
 */
export function siteLatitudeDegrees(parameters: PlanetParameters): number {
  if (!parameters.tidallyLocked) return parameters.siteAngleDegrees;
  return arcsine(0.5 * sin(parameters.siteAngleDegrees * DEGREES)) / DEGREES;
}

export interface GiantInputs {
  /** Starlight above the air, in watts per square meter. */
  starlight: number;
  /** Null without a star. */
  starKelvin: number | null;
  yearDays: number | null;
}

/** Everything about the giant that a settler sees, or null without one. */
export function deriveGiant(parameters: PlanetParameters, inputs: GiantInputs): GiantFacts | null {
  if (!hasGiant(parameters)) return null;
  const mass = parameters.giantMassJupiter;
  const x = giantDistanceRadii(parameters);
  const periodHours = moonPeriodHours(mass, parameters.giantDistanceKm, parameters.massEarth);
  const sense = parameters.axialTiltDegrees > 90 ? -1 : 1;
  const turns = 1 / periodHours - (inputs.yearDays ? sense / (inputs.yearDays * 24) : 0);
  const dayHours = 1 / Math.max(Math.abs(turns), 1e-6);
  const height =
    cos(parameters.siteAngleDegrees * DEGREES) * cos(parameters.siteTurnDegrees * DEGREES);

  // What is left of the heat of its birth: Jupiter's 5.4 W/m², more in a heavy or young giant
  // (theoretical, exponents after Burrows et al. 2001, from memory).
  const radiusKilometers = giantRadiusKilometers(mass);
  const radiusShare = radiusKilometers / JUPITER_RADIUS_KM;
  const own =
    (5.4 * power(mass, 2.6) * power(parameters.systemAgeGigayears / 4.6, -1.3)) /
    (radiusShare * radiusShare);
  const absorbed = (inputs.starlight * (1 - GIANT_ALBEDO)) / 4;
  const temperatureKelvin = power((absorbed + own) / STEFAN_BOLTZMANN, 0.25);
  const eclipse = inputs.starKelvin === null ? NO_ECLIPSE : deriveEclipse(parameters, x);
  return {
    radiusKilometers,
    distanceRadii: x,
    widthDegrees: (2 * arcsine(1 / x)) / DEGREES,
    heightDegrees: arcsine(height) / DEGREES,
    periodHours,
    dayHours,
    speedKms: (2 * PI * parameters.giantDistanceKm) / (periodHours * 3600),
    eclipseHours: (dayHours * eclipse.halfTurn) / PI,
    eclipseSeason: eclipse.season,
    eclipseLoss: eclipse.loss,
    fullLux:
      inputs.starKelvin === null
        ? 0
        : ((inputs.starlight * GIANT_BRIGHTNESS) / (x * x)) * lumensPerWatt(inputs.starKelvin),
    temperatureKelvin,
    // After Sudarsky et al. 2000: ammonia far out, water nearer, and no cloud at all where even
    // water stays vapor. The limits are rounded.
    clouds: temperatureKelvin < 150 ? 'ammonia' : temperatureKelvin < 300 ? 'water' : 'none',
  };
}

interface Eclipse {
  /** Half of the turn, in radians, during which the star is hidden in the middle of the season. */
  halfTurn: number;
  season: number;
  loss: number;
}

const NO_ECLIPSE: Eclipse = { halfTurn: 0, season: 0, loss: 0 };

/**
 * How the shadow of the giant falls on its moon. The moon is far smaller than the shadow and the
 * star is far away, so the shadow is a tube as wide as the giant. The axis of the moon leans with
 * its orbit: while the star stands far north or south, the moon passes beside the tube.
 */
function deriveEclipse(parameters: PlanetParameters, x: number): Eclipse {
  const lean = sin(parameters.axialTiltDegrees * DEGREES);
  // The part of a quarter year, counted from the day on which the star stands over the equator,
  // in which the moon still meets the shadow.
  const lastAngle = arcsine(Math.min(1, 1 / (x * Math.max(lean, 1e-9))));
  const turn = parameters.siteTurnDegrees * DEGREES;
  const samples = 16;
  let loss = 0;
  for (let i = 0; i < samples; i += 1) {
    const declinationSine = lean * sin((lastAngle * (i + 0.5)) / samples);
    loss += lightLost(turn, hiddenHalfTurn(x, declinationSine)) / samples;
  }
  const season = lastAngle / (PI / 2);
  return { halfTurn: hiddenHalfTurn(x, 0), season, loss: loss * season };
}

/**
 * Half of the turn of a moon, in radians, in which its giant hides a star. `declinationSine` is
 * the sine of the angle by which the star stands above the plane of the moon's orbit.
 */
export function hiddenHalfTurn(distanceRadii: number, declinationSine: number): number {
  const beside = declinationSine * distanceRadii;
  if (beside * beside >= 1) return 0;
  const along = distanceRadii * Math.sqrt(1 - declinationSine * declinationSine);
  return arcsine(Math.min(1, Math.sqrt(1 - beside * beside) / along));
}

/**
 * Share of a day's light that an eclipse takes. Its middle is the moment at which the star
 * stands where the giant always stands, so a giant at noon costs the most, and one below the
 * horizon costs nothing.
 */
function lightLost(turn: number, half: number): number {
  const from = Math.max(turn - half, -PI / 2);
  const to = Math.min(turn + half, PI / 2);
  return to > from ? (sin(to) - sin(from)) / 2 : 0;
}

/**
 * Light that an eye sees for each watt of a black body, in lumens. The curve of the eye is the
 * usual bell around 559 nm.
 */
function lumensPerWatt(kelvin: number): number {
  let seen = 0;
  const steps = 40;
  for (let i = 0; i < steps; i += 1) {
    const micrometers = 0.38 + (0.4 * (i + 0.5)) / steps;
    const off = micrometers - 0.559;
    const radiance =
      3.741771852e8 / (power(micrometers, 5) * (exp(14387.769 / (micrometers * kelvin)) - 1));
    seen += 1.019 * exp(-285.4 * off * off) * radiance * (0.4 / steps);
  }
  return (683 * seen) / (STEFAN_BOLTZMANN * power(kelvin, 4));
}

interface Kneader {
  kilograms: number;
  meters: number;
  eccentricity: number;
}

/** The body that bends the settled world: its giant, or the star that holds its face. */
export function kneader(parameters: PlanetParameters): Kneader | null {
  if (hasGiant(parameters)) {
    return {
      kilograms: parameters.giantMassJupiter * JUPITER_KILOGRAMS,
      meters: parameters.giantDistanceKm * 1000,
      eccentricity: parameters.moonEccentricity,
    };
  }
  if (!parameters.tidallyLocked || parameters.starMassSolar < SMALLEST_STAR) return null;
  return {
    kilograms: parameters.starMassSolar * SUN_KILOGRAMS,
    meters: parameters.orbitAu * METERS_PER_AU,
    eccentricity: parameters.eccentricity,
  };
}

/** How well rock turns kneading into heat (k₂/Q), chosen so that Io comes out right. */
const ROCK_LOSS = 0.008;
/** Whatever the sliders say, a heat that the climate can still work out. */
const MOST_HEAT = 100;

/**
 * Heat from tides, in watts per square meter of surface. An oval way around a heavy body bends
 * a locked world once in every turn. Half-melted rock gives way more easily, which doubles it.
 *
 * The form is the usual one for a locked moon (derived). Io gives 2.4, against 2.24 ± 0.45
 * measured (https://arxiv.org/abs/2310.12382). Zero where nothing holds one face, because the
 * formula is only true there.
 */
export function tidalHeat(parameters: PlanetParameters, radiusKilometers: number): number {
  const body = kneader(parameters);
  if (!body) return 0;
  const radius = radiusKilometers * 1000;
  // The square of the speed of the turn, so that no number grows out of range on the way.
  const turn = (GRAVITY_CONSTANT * body.kilograms) / (body.meters * body.meters * body.meters);
  const watts =
    ((21 / 2) *
      ROCK_LOSS *
      turn *
      turn *
      Math.sqrt(turn) *
      radius *
      radius *
      radius *
      body.eccentricity *
      body.eccentricity) /
    GRAVITY_CONSTANT /
    (4 * PI);
  return Math.min(watts * (1 + smoothstep(0.1, 1, watts)), MOST_HEAT);
}

/**
 * How far the sea falls and rises on a shore in one turn, in meters. A locked world does not turn
 * through its tide, so only the oval of its way moves the water: nearer and higher, farther and
 * lower, and swaying from side to side. Less where there is little sea to follow (derived form).
 */
export function tideMeters(parameters: PlanetParameters, radiusKilometers: number): number {
  const body = kneader(parameters);
  if (!body) return 0;
  const radius = radiusKilometers * 1000;
  const near = radius / body.meters;
  const heavier = body.kilograms / (parameters.massEarth * EARTH_KILOGRAMS);
  const bulge = 1.5 * heavier * near * near * near * radius;
  return 4.2 * body.eccentricity * bulge * parameters.waterCoverage;
}

/**
 * Magnetic moment of a giant relative to Jupiter's. Saturn has 0.029 of it at 0.3 of the mass,
 * which a third power meets. Above Jupiter, nobody has measured one (invented).
 */
function giantMoment(massJupiter: number): number {
  return massJupiter < 1 ? massJupiter * massJupiter * massJupiter : Math.sqrt(massJupiter);
}

/**
 * Dose on open ground without air in the belts of a giant, in millisieverts a day.
 *
 * The fall with distance fits Io (36,000), Europa (5,400), Ganymede (80), and Callisto (0.1), as
 * reported. How it changes with the mass of the giant is invented; it makes Saturn weak, as it
 * is. Closer in than Io, the belts are taken as no worse than there.
 */
export function beltDose(massJupiter: number, distanceRadii: number): number {
  const reach = 1.6 * Math.sqrt(Math.min(massJupiter, 1));
  const farther = Math.max(0, distanceRadii - 5.9);
  return 36_000 * giantMoment(massJupiter) * exp(-farther / reach);
}

/**
 * Share of the rays of a belt that comes through a cover, given in grams on each square
 * centimeter. Fast electrons stop within a few; the X-rays that they make go deeper
 * (theoretical form, invented shares).
 */
export function throughBelt(columnGrams: number): number {
  return 0.99 * exp(-columnGrams / 3) + 0.01 * exp(-columnGrams / 30);
}

/** Cover of a suit in a shielded cab, beyond the air (invented). */
const CAB_GRAMS = 10;
/** Millisieverts that a worker may get in a year, by the usual rule on Earth (from memory). */
export const YEARLY_LIMIT = 50;
/** Work outside that machines do, steered from below, when nobody can go out (invented). */
const DONE_BY_MACHINES = 0.25;

/**
 * What a year of ordinary days outside adds to someone's dose, in millisieverts, for the rays of
 * the belt above the air, the air above the ground, and the share of all hours spent outside.
 */
export function beltDoseOutside(
  aboveMilliSievertPerDay: number,
  columnGrams: number,
  hoursOutside: number,
): number {
  return 365 * hoursOutside * aboveMilliSievertPerDay * throughBelt(columnGrams + CAB_GRAMS);
}

/**
 * Below this share of the usual time outside, people live below, and nobody goes up without need.
 * The log and the page say so, and the picture shows it (invented).
 */
export const LIFE_BELOW = 0.3;

/** Share of the usual work outside that is left when nobody may get more than the yearly limit. */
export function outsideShare(yearlyMilliSievert: number): number {
  return clamp(YEARLY_LIMIT / Math.max(yearlyMilliSievert, 1e-9), DONE_BY_MACHINES, 1);
}

/**
 * How much more often stones hit a moon because its giant pulls them in: 3.6 times at Europa and
 * 1.9 at Callisto (derived; the 12 km/s of the stones are invented).
 */
export function stonesPulledIn(giant: GiantFacts | null): number {
  if (!giant) return 1;
  const fall = giant.speedKms / 12;
  return 1 + 2 * fall * fall;
}

/** Speed at which a ship comes from another planet, in kilometers per second (invented). */
const ARRIVAL_KMS = 5;
/** Speed at which the hot gas leaves the best engines, twice that of today's (invented). */
const EXHAUST_KMS = 8.8;

/**
 * Share of a ship's cargo that is left after it has climbed down to a moon of a giant. The pull
 * of the giant speeds it up, and so does the moon itself. It has to brake with its engines, unless
 * the moon has air to brake in: 0.47 at Europa and 0.56 at Callisto without any.
 */
export function shareAfterClimb(
  giant: GiantFacts | null,
  escapeKms: number,
  pressureBar: number,
): number {
  if (!giant) return 1;
  const { speedKms } = giant;
  const into = Math.sqrt(ARRIVAL_KMS * ARRIVAL_KMS + 2 * speedKms * speedKms) - speedKms;
  const brake = Math.sqrt(into * into + escapeKms * escapeKms);
  const byEngine = clamp(exp(-brake / EXHAUST_KMS), 0.3, 1);
  return lerp(byEngine, 1, smoothstep(0.0005, 0.01, pressureBar));
}

/** Magnetic moment of Jupiter, in Earths. */
const JUPITER_MOMENT = 20_000;

/**
 * Energy below which magnetic fields turn cosmic rays away, in gigavolts. Earth has 14.9 at the
 * equator, falling with the fourth power of the cosine of the latitude (measured). A giant
 * shields its moons as well, with 27 at Europa.
 */
export function cutoffGigavolts(parameters: PlanetParameters, radiusKilometers: number): number {
  const across = cos(siteLatitudeDegrees(parameters) * DEGREES);
  const own =
    14.9 *
    parameters.magneticField *
    (radiusKilometers / EARTH_RADIUS_KM) *
    (across * across * across * across);
  if (!hasGiant(parameters)) return own;
  const away = parameters.giantDistanceKm / EARTH_RADIUS_KM;
  const giant = (14.9 * JUPITER_MOMENT * giantMoment(parameters.giantMassJupiter)) / (away * away);
  return Math.sqrt(own * own + giant * giant);
}

/**
 * Factor on the dose from cosmic rays below a magnetic field. Air stops the weak rays by itself,
 * so a field helps where the air is thin, and hardly at all below a thick one. The shape fits the
 * difference between low and high orbits around Earth (theoretical). Exactly 1 without a field.
 */
export function fieldShield(columnGrams: number, cutoff: number): number {
  if (cutoff <= 0) return 1;
  const air = 10 * power(columnGrams / 1033, 0.6);
  const both = Math.sqrt(air * air + cutoff * cutoff);
  return (1 + power(air / 2.5, 1.2)) / (1 + power(both / 2.5, 1.2));
}

/**
 * Latitude of the ring in which northern lights stand: where the lines of a world's own field no
 * longer close. Earth has 72 degrees. The wind of a star pushes the ring outward, and so does the
 * field of a giant: 42 degrees at Ganymede. A star is taken to lose mass in proportion to its
 * surface, so a small one blows less (an estimate). Null without a field of its own, or where
 * nothing blows against it.
 */
export function auroraLatitude(
  parameters: PlanetParameters,
  starRadiusSolar: number | null,
): number | null {
  const own = parameters.magneticField;
  const giant = hasGiant(parameters);
  if (own < 0.005 || (starRadiusSolar === null && !giant)) return null;
  // The farthest closed line, in radii of the world. The wind thins with the square of the
  // distance, and a field holds it off up to the sixth root of its own square over that push.
  let farthest =
    starRadiusSolar === null
      ? Infinity
      : 10 * power((own * parameters.orbitAu) / starRadiusSolar, 1 / 3);
  if (giant) {
    // Where the field of the giant is as strong as the world's own (derived).
    const near = EARTH_RADIUS_KM / parameters.giantDistanceKm;
    const outer = JUPITER_MOMENT * giantMoment(parameters.giantMassJupiter) * near * near * near;
    farthest = Math.min(farthest, power(own / outer, 1 / 3));
  }
  return acos(Math.sqrt(1 / Math.max(farthest, 1))) / DEGREES;
}

/**
 * The neighbors that can circle beside a settled world without the two throwing each other out.
 * Their orbits need a gap of four times the reach of their common pull (theoretical; about three
 * and a half is the least for two planets).
 */
export function steadyCompanions(
  parameters: PlanetParameters,
  companions: readonly Companion[] = [],
): readonly Companion[] {
  if (parameters.starMassSolar < SMALLEST_STAR) return [];
  const own =
    parameters.massEarth +
    (hasGiant(parameters) ? parameters.giantMassJupiter * EARTHS_PER_JUPITER : 0);
  return companions.filter(({ massEarth, orbitAu }) => {
    const share = (own + massEarth) / (3 * parameters.starMassSolar * EARTHS_PER_SUN);
    const reach = (power(share, 1 / 3) * (parameters.orbitAu + orbitAu)) / 2;
    return Math.abs(parameters.orbitAu - orbitAu) >= 4 * reach;
  });
}

function arcsine(value: number): number {
  return PI / 2 - acos(value);
}
