/**
 * Draws imaginary planets that agree with themselves.
 *
 * Nothing is drawn alone. The star decides the light, light and mass decide
 * which gases stay, air decides temperature, dust, and water, and the settlers
 * then choose the best place they can find. A draw that breaks a law is thrown
 * away and repeated.
 */

import { DEGREES, clamp, cos, exp, power } from '../math.ts';
import { RandomStream } from '../random.ts';
import {
  airLossPressure,
  checkPlanet,
  gasRetention,
  highestRelief,
  tidalLockYears,
} from './check.ts';
import {
  NO_CALIBRATION,
  type AirMix,
  type ParameterKey,
  type Planet,
  type PlanetParameters,
  type Provenance,
} from './parameters.ts';
import { derivePlanet, groundKelvinAt, type PlanetFacts } from './physics.ts';

const MAXIMUM_ATTEMPTS = 200;
const EARTH_HEAT = 0.087;

const NAME_STARTS = [
  'Ka',
  'Ve',
  'Or',
  'Ta',
  'Il',
  'Su',
  'Ne',
  'Ha',
  'Mo',
  'Ar',
  'Li',
  'Eb',
  'Ro',
  'Ys',
  'Da',
  'Ul',
];
const NAME_MIDDLES = ['la', 'ri', 'no', 've', 'sha', 'mu', 'te', 'go', 'ny', 'du', 'ra', 'li'];
const NAME_ENDS = ['n', 'ra', 's', 'th', 'l', 'ma', 'r', 've', 'ta', 'ne', '', 'sk'];

export function generatePlanet(seed: number): Planet {
  for (let attempt = 0; attempt < MAXIMUM_ATTEMPTS; attempt += 1) {
    const parameters = drawParameters(seed, attempt);
    const facts = derivePlanet(parameters);
    const issues = checkPlanet(parameters, facts);
    if (issues.some((issue) => issue.severity !== 'note')) continue;
    return {
      id: `random-${seed}`,
      name: drawName(seed),
      summary: describePlanet(parameters, facts),
      parameters,
      provenance: inventedProvenance(parameters),
    };
  }
  throw new Error(`No consistent planet found for seed ${seed}.`);
}

function drawName(seed: number): string {
  const random = new RandomStream(seed, 'planet-name');
  const middle = random.chance(0.45) ? random.pick(NAME_MIDDLES) : '';
  return random.pick(NAME_STARTS) + random.pick(NAME_MIDDLES) + middle + random.pick(NAME_ENDS);
}

/** Heat from the decay of long-lived elements, relative to today's Earth. */
function radiogenicHeat(ageGigayears: number): number {
  // Shares and half-lives of uranium 238, uranium 235, thorium 232, and potassium 40.
  const ago = 4.55 - ageGigayears;
  return (
    0.39 * power(2, ago / 4.47) +
    0.017 * power(2, ago / 0.704) +
    0.4 * power(2, ago / 14.05) +
    0.19 * power(2, ago / 1.28)
  );
}

function drawParameters(seed: number, attempt: number): PlanetParameters {
  const random = new RandomStream(seed, 'planet', attempt);
  const starless = random.chance(0.09);
  const starMassSolar = starless ? 0 : drawStarMass(random);
  const systemAgeGigayears = random.between(0.8, 10);
  // Most rocky planets are no heavier than twice Earth, but the tail is interesting.
  const massEarth = random.logBetween(0.08, 6);
  const waterShare = random.chance(0.25) ? random.between(0.05, 0.4) : random.between(0, 0.02);

  const parameters: PlanetParameters = {
    starMassSolar,
    systemAgeGigayears,
    orbitAu: 1,
    eccentricity: starless ? 0 : clamp(Math.abs(random.normal(0, 0.09)), 0, 0.5),
    axialTiltDegrees: starless ? 0 : random.between(0, 50),
    rotationHours: random.chance(0.15) ? random.logBetween(100, 3000) : random.logBetween(8, 80),
    tidallyLocked: false,
    massEarth,
    ironShare: clamp(random.normal(0.3, 0.1), 0.05, 0.65),
    waterShare,
    internalHeat: 0.05,
    magneticField: random.chance(0.4) ? 0 : random.logBetween(0.05, 1),
    pressureBar: 0,
    air: { co2: 1, n2: 0, o2: 0, h2: 0, ch4: 0 },
    hazeOpticalDepth: 0,
    cloudOpticalDepth: 0,
    windMetersPerSecond: 4,
    waterCoverage: 0,
    groundIceShare: 0,
    reliefKilometers: 5,
    siteAltitudeKilometers: 0,
    siteAngleDegrees: 30,
    supplyIntervalYears: random.chance(0.5) ? 0 : random.between(1.2, 6),
    supplyCargoTonnes: random.logBetween(25, 150),
    calibration: NO_CALIBRATION,
  };

  // Distance follows from how much light the planet receives, which is drawn evenly in octaves.
  if (!starless) {
    const luminosity = derivePlanet(parameters).star?.luminositySolar ?? 1;
    // Settlers rarely choose a planet at the far ends, so most draws stay near the middle.
    const insolation = random.chance(0.72)
      ? random.logBetween(0.28, 1.8)
      : random.logBetween(0.04, 2.6);
    parameters.orbitAu = clamp(Math.sqrt(luminosity / insolation), 0.01, 12);
  }

  // Heat from below: radioactive decay in the bulk, and kneading by tides on tight orbits.
  const bare = derivePlanet(parameters);
  const gravity = bare.gravity / 9.81;
  const tides = starless ? 0 : 0.4 * parameters.eccentricity * exp(-parameters.orbitAu / 0.04);
  parameters.internalHeat = clamp(
    EARTH_HEAT * gravity * radiogenicHeat(systemAgeGigayears) * random.logBetween(0.5, 2) + tides,
    0.002,
    3,
  );
  parameters.tidallyLocked =
    !starless && tidalLockYears(parameters, bare) < systemAgeGigayears * 1e9 * 0.6;
  if (parameters.tidallyLocked) {
    parameters.axialTiltDegrees = 0;
    parameters.rotationHours = clamp((bare.yearDays ?? 1) * 24, 5, 6000);
  }

  drawAir(random, parameters, bare);
  drawSurface(random, parameters);
  chooseSite(random, parameters);
  return parameters;
}

function drawStarMass(random: RandomStream): number {
  // Small stars are by far the most common, so brighter ones are favored here for variety.
  const kind = random.weighted([0.4, 0.3, 0.22, 0.08]);
  if (kind === 0) return random.between(0.09, 0.45);
  if (kind === 1) return random.between(0.45, 0.8);
  if (kind === 2) return random.between(0.8, 1.1);
  return random.between(1.1, 1.45);
}

/** Chooses the gases that this planet can hold, and how much of them. */
function drawAir(random: RandomStream, parameters: PlanetParameters, bare: PlanetFacts): void {
  const loss = airLossPressure(bare);
  const holdsHydrogen = gasRetention('h2', bare) > 7;
  const holdsNitrogen = gasRetention('n2', bare) > 7;

  if (!holdsNitrogen && !holdsHydrogen) {
    parameters.pressureBar = random.logBetween(1e-7, 1e-3) * 0.1;
    return;
  }
  const kept = clamp(1 - loss / 1.2, 0, 1);
  if (kept <= 0 || random.chance(0.12)) {
    parameters.pressureBar = random.logBetween(1e-6, 0.004);
    return;
  }

  const kind = random.weighted([
    1, // Carbon dioxide, like Mars and Venus.
    1.1, // Nitrogen with carbon dioxide, like early Earth.
    bare.equilibriumKelvin < 130 && bare.star ? 0.8 : 0.05, // Nitrogen and methane, like Titan.
    holdsHydrogen && bare.insolationEarth < 0.1 ? 1.2 : 0, // Hydrogen that never left.
  ]);
  const volume = power(parameters.massEarth, 0.8) * kept;
  let air: AirMix;
  if (kind === 0) {
    const n2 = random.between(0.01, 0.12);
    air = { co2: 1 - n2, n2, o2: 0, h2: 0, ch4: 0 };
    parameters.pressureBar = random.logBetween(0.004, 60) * volume;
  } else if (kind === 1) {
    const co2 = random.logBetween(0.0005, 0.3);
    air = { co2, n2: 1 - co2, o2: 0, h2: 0, ch4: 0 };
    parameters.pressureBar = random.logBetween(0.08, 6) * volume;
  } else if (kind === 2) {
    const ch4 = random.between(0.01, 0.06);
    air = { co2: 0, n2: 1 - ch4, o2: 0, h2: 0, ch4 };
    parameters.pressureBar = random.logBetween(0.2, 4) * volume;
  } else {
    const n2 = random.between(0.02, 0.3);
    air = { co2: 0, n2, o2: 0, h2: 1 - n2, ch4: 0 };
    parameters.pressureBar = random.logBetween(0.03, 30) * volume;
  }
  parameters.air = air;
  parameters.pressureBar = clamp(parameters.pressureBar, 1e-7, 150);
}

/** Water, clouds, dust, wind, and relief follow from the air and the temperature. */
function drawSurface(random: RandomStream, parameters: PlanetParameters): void {
  let facts = derivePlanet(parameters);
  const pressure = facts.surfacePressureBar;
  const wetPlanet = parameters.waterShare > 0.02 || random.chance(0.32);
  const keepsWater = pressure > 0.02 || facts.surfaceKelvin < 215;

  if (wetPlanet && keepsWater && facts.surfaceKelvin < 360) {
    parameters.waterCoverage = random.between(0.2, 0.98);
  } else if (facts.surfaceKelvin < 270) {
    parameters.waterCoverage = random.between(0, 0.08);
  }
  facts = derivePlanet(parameters);

  const cold = facts.surfaceKelvin < 268;
  parameters.groundIceShare = cold
    ? parameters.waterCoverage > 0.15
      ? random.between(0.5, 0.95)
      : clamp(random.normal(0.3, 0.2), 0, 0.8)
    : 0;

  const airy = clamp(pressure / 0.3, 0, 1);
  if (pressure > 0.01) {
    const moist = facts.water === 'sea' ? 1 : facts.water === 'ice' ? 0.35 : 0.08;
    parameters.cloudOpticalDepth =
      facts.surfaceKelvin > 480
        ? random.between(12, 35)
        : airy * moist * random.between(1, 9) * (parameters.starMassSolar > 0 ? 1 : 0.15);
  }
  const dry = parameters.waterCoverage < 0.15 && pressure > 0.002;
  const heating = clamp(power(facts.insolationEarth + 0.0005, 0.35), 0.05, 1.3);
  parameters.windMetersPerSecond = clamp(
    pressure > 1e-4 ? random.logBetween(3, 16) * heating * power(1 + pressure, -0.35) : 0,
    0,
    35,
  );
  parameters.hazeOpticalDepth =
    pressure < 1e-4
      ? 0
      : dry
        ? random.logBetween(0.15, 1.6) * clamp(parameters.windMetersPerSecond / 6, 0.2, 1.5)
        : parameters.air.ch4 > 0.005
          ? random.between(1, 3)
          : random.logBetween(0.04, 0.4);

  const steep = highestRelief(facts.gravity);
  const worn = facts.water === 'sea' ? 0.7 : 1;
  parameters.reliefKilometers = clamp(steep * random.between(0.25, 0.95) * worn, 0.4, 30);
}

/** Settlers look at several places and heights and take the one that is easiest to live in. */
function chooseSite(random: RandomStream, parameters: PlanetParameters): void {
  let best = { score: -Infinity, altitude: 0, angle: 30 };
  const angles = [0, 1, 2, 3, 4, 5].map(() =>
    random.between(0, parameters.tidallyLocked ? 100 : 65),
  );
  const ground = derivePlanet(parameters);
  const altitudes = [0];
  if (ground.surfacePressureBar > 3) {
    for (let height = 5; height <= 80; height += 2.5) altitudes.push(height);
  }
  for (const angle of angles) {
    for (const altitude of altitudes) {
      const candidate = {
        ...parameters,
        siteAltitudeKilometers: altitude,
        siteAngleDegrees: Math.min(angle, 88),
      };
      const facts = derivePlanet(candidate);
      const score = siteScore(facts) + (altitude > 0 ? -0.8 : 0);
      if (score > best.score) best = { score, altitude, angle: candidate.siteAngleDegrees };
    }
  }
  parameters.siteAltitudeKilometers = best.altitude;
  parameters.siteAngleDegrees = best.angle;
}

/** Higher is easier: mild temperature, a pressure walls can hold, light, and water. */
export function siteScore(facts: PlanetFacts): number {
  const site = facts.site;
  const warmth = -Math.abs(site.temperatureKelvin - 285) / 60;
  const load = -Math.abs(site.pressureBar - 0.7) / (site.pressureBar > 0.7 ? 3 : 2);
  const light = clamp(site.panelLight / 200, 0, 1.2);
  const water = -clamp(facts.waterKilowattHoursPerKilogram / 6, 0, 1.5);
  // A long dark winter needs a second source of power.
  const winter = facts.star ? 0.9 * (Math.min(1, site.seasons.winterLight) - 1) : 0;
  return warmth + load + light + water + winter;
}

/** Dangers and hardships that will decide life on a planet, the worst first. */
function describeTrials(parameters: PlanetParameters, facts: PlanetFacts): string[] {
  const { site, star } = facts;
  const long = !parameters.tidallyLocked && star ? site.nightHours : 0;
  const trials: [string, number][] = [
    ['violent flares', star ? (star.strongFlaresPerYear * star.flareReach) / 2 : 0],
    ['restless ground', (site.kind === 'floating' ? 0 : facts.quakesPerYear) / 0.6],
    [
      'long storms',
      (facts.stormsPerYear / 0.7) * clamp(parameters.windMetersPerSecond / 8, 0.4, 1.5),
    ],
    [`nights of ${Math.round(long / 24)} days`, long / 24 / 4],
    ['little light', star ? 1.6 - site.panelLight / 55 : 0],
    ['hard radiation', site.radiationMilliSievertPerYear / 450],
  ];
  return trials
    .filter(([, weight]) => weight >= 1)
    .sort((a, b) => b[1] - a[1])
    .map(([text]) => text);
}

/** Names what a settler would notice first about a planet, and what will decide life there. */
export function describePlanet(parameters: PlanetParameters, facts: PlanetFacts): string {
  const parts: string[] = [];
  if (!facts.star) parts.push('No star, heat from below');
  else if (parameters.tidallyLocked) {
    const angle = parameters.siteAngleDegrees;
    parts.push(angle > 70 ? 'A star that never leaves the horizon' : 'A star that never sets');
  } else if (facts.star.temperatureKelvin < 3900) parts.push('A small red star');
  else if (facts.star.temperatureKelvin > 6300) parts.push('A white star');
  else parts.push('A yellow star');

  if (facts.site.kind === 'floating') {
    const ground = groundKelvinAt(parameters, facts, cos(parameters.siteAngleDegrees * DEGREES));
    parts.push(
      ground > 340
        ? 'a settlement that floats above ground too hot to stand on'
        : facts.surfacePressureBar > 20
          ? 'a settlement that floats above air that would crush it'
          : 'a settlement carried by the air',
    );
  }
  const pressure = facts.site.pressureBar;
  if (pressure < 0.0005) parts.push('almost no air');
  else if (pressure < 0.05) parts.push('thin air');
  else if (pressure > 4) parts.push('air as heavy as deep water');
  else if (facts.air.h2 > 0.5) parts.push('hydrogen air');

  const celsius = facts.site.temperatureKelvin - 273;
  if (celsius < -150) parts.push('frozen air on the ground');
  else if (celsius < -60) parts.push('deep cold');
  else if (celsius > 45) parts.push('heat');

  if (facts.water === 'sea') parts.push('open water');
  else if (facts.water === 'ice') parts.push('ice to the horizon');
  else if (facts.water === 'scarce') parts.push('hardly any water');
  if (facts.gravity > 13) parts.push('heavy gravity');
  else if (facts.gravity < 3) parts.push('weak gravity');
  const trials = describeTrials(parameters, facts);
  parts.push(...trials.slice(0, Math.max(1, 4 - parts.length)));
  if (parts.length === 1) parts.push('and nothing that stands in the way');
  if (parameters.supplyIntervalYears === 0) parts.push('no help from outside');
  return `${parts.slice(0, 5).join(', ')}.`;
}

function inventedProvenance(
  parameters: PlanetParameters,
): Partial<Record<ParameterKey, Provenance>> {
  const provenance: Partial<Record<ParameterKey, Provenance>> = {};
  const theoretical: readonly ParameterKey[] = [
    'internalHeat',
    'tidallyLocked',
    'reliefKilometers',
  ];
  for (const key of Object.keys(parameters) as (keyof PlanetParameters)[]) {
    if (key === 'calibration') continue;
    provenance[key] = { basis: theoretical.includes(key) ? 'theoretical' : 'invented' };
  }
  return provenance;
}
