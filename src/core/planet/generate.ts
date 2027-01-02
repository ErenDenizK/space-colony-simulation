/**
 * Draws imaginary planets that agree with themselves.
 *
 * First comes the kind of world, because chance alone nearly always lands on
 * the same few. The kind narrows the causes: where the planet circles, how
 * heavy it is, what could be left of its air. From there on nothing is drawn
 * alone. The star decides the light, light and mass decide which gases stay,
 * air decides temperature, dust, and water, and the settlers then choose the
 * best place they can find. A draw that breaks a law, or that ends up as
 * another kind of world, is thrown away and repeated.
 */

import { describeBelow } from './below.ts';
import { DEGREES, clamp, cos, lerp, power, smoothstep } from '../math.ts';
import { RandomStream } from '../random.ts';
import {
  GAS_LABELS,
  airLossPressure,
  checkPlanet,
  gasRetention,
  highestRelief,
  tidalLockYears,
} from './check.ts';
import { fallenGases, type FallenGas } from './frost.ts';
import {
  NO_CALIBRATION,
  NO_GIANT,
  type AirMix,
  type Companion,
  type ParameterKey,
  type Planet,
  type PlanetParameters,
  type Provenance,
} from './parameters.ts';
import { giantRadiusKilometers, settle, steadyCompanions, tidalHeat } from './neighbors.ts';
import { landlessShare } from './water.ts';
import { derivePlanet, groundKelvinAt, type PlanetFacts } from './physics.ts';

/** Draws in which a kind of world has to come about. After them, any world will do. */
const ATTEMPTS_FOR_KIND = 220;
const MAXIMUM_ATTEMPTS = 600;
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

type Range = readonly [low: number, high: number];

/** What a kind of world asks of its causes. Everything left out is drawn freely. */
interface Wish {
  starless?: boolean;
  /** Mass of the star, in suns. */
  star?: Range;
  /** Starlight, relative to Earth. */
  light?: Range;
  /** Mass of the planet, in Earths. */
  mass?: Range;
  air?: 'none' | 'co2' | 'n2' | 'ch4' | 'h2' | 'o2';
  /** Pressure in bar. */
  pressure?: Range;
  wet?: boolean;
  /** A close and slightly oval orbit, on which the star kneads the planet. */
  kneaded?: boolean;
  /** The world is the moon of a giant. */
  moon?: boolean;
  /** Angle between the site and the point below the star, on a locked planet. */
  twilight?: Range;
}

interface Kind {
  name: string;
  weight: number;
  wish: (random: RandomStream) => Wish;
  /** Whether the draw became what it was meant to be. */
  came: (facts: PlanetFacts, parameters: PlanetParameters) => boolean;
}

const KINDS: readonly Kind[] = [
  {
    name: 'without a star',
    weight: 8,
    wish: () => ({ starless: true }),
    came: () => true,
  },
  {
    name: 'mild seas',
    weight: 12,
    wish: (random) => ({
      air: random.chance(0.7) ? 'n2' : 'co2',
      light: [0.35, 1],
      mass: [0.3, 4],
      pressure: [0.4, 5],
      wet: true,
    }),
    came: ({ water, surfaceKelvin }) => water === 'sea' && surfaceKelvin < 325,
  },
  {
    name: 'oxygen',
    weight: 6,
    // Life makes it beside a sea. A sea that boiled away leaves it behind.
    wish: (random) =>
      random.chance(0.5)
        ? { air: 'o2', light: [0.6, 1], mass: [0.4, 3], pressure: [0.4, 2], wet: true }
        : { air: 'o2', light: [1.1, 2.2], mass: [0.4, 3], pressure: [0.2, 2.5], wet: false },
    came: ({ air, site }) => air.o2 > 0.12 && site.temperatureKelvin < 350,
  },
  {
    name: 'furnace below the clouds',
    weight: 9,
    wish: () => ({ air: 'co2', light: [1.1, 4], mass: [0.4, 4], pressure: [12, 110], wet: false }),
    came: ({ surfaceKelvin }) => surfaceKelvin > 480,
  },
  {
    name: 'hydrogen',
    weight: 5,
    wish: () => ({ air: 'h2', light: [0.004, 0.12], mass: [1.5, 6], pressure: [0.5, 40] }),
    came: ({ air, surfacePressureBar }) => air.h2 > 0.5 && surfacePressureBar > 0.3,
  },
  {
    name: 'methane rain',
    weight: 6,
    wish: () => ({ air: 'ch4', light: [0.006, 0.03], mass: [0.05, 2], pressure: [0.4, 4] }),
    came: ({ air, surfaceKelvin, surfacePressureBar }) =>
      air.ch4 > 0.004 && surfaceKelvin < 130 && surfacePressureBar > 0.1,
  },
  {
    name: 'kneaded by tides',
    weight: 8,
    wish: (random) => ({
      star: [0.09, 0.4],
      light: [0.05, 1.6],
      mass: [0.05, 2],
      kneaded: true,
      ...(random.chance(0.4) ? ({ air: 'none' } as const) : {}),
    }),
    came: ({ tidalHeat }) => tidalHeat > 0.8,
  },
  {
    name: 'air frozen to the ground',
    weight: 6,
    wish: (random) => ({
      air: random.chance(0.6) ? 'co2' : 'n2',
      light: random.chance(0.5) ? [0.0008, 0.02] : [0.05, 0.35],
      mass: [0.1, 3],
      pressure: [0.05, 1.5],
    }),
    came: ({ frostBar, surfacePressureBar }) => frostBar > surfacePressureBar && frostBar > 0.02,
  },
  {
    name: 'ice below an open sky',
    weight: 8,
    wish: () => ({ light: [0.12, 0.6], mass: [0.2, 3], pressure: [0.05, 2], wet: true }),
    came: ({ water, surfacePressureBar }, { waterCoverage }) =>
      water === 'ice' && waterCoverage > 0.2 && surfacePressureBar > 0.02,
  },
  {
    name: 'ice without air',
    weight: 6,
    wish: () => ({ air: 'none', light: [0.01, 0.2], mass: [0.02, 0.4], wet: true }),
    came: ({ surfacePressureBar }, { waterCoverage }) =>
      surfacePressureBar < 0.001 && waterCoverage > 0.2,
  },
  {
    name: 'bare rock',
    weight: 7,
    wish: () => ({ air: 'none', light: [0.2, 6], mass: [0.02, 1.5], wet: false }),
    came: ({ surfacePressureBar }, { waterCoverage }) =>
      surfacePressureBar < 0.001 && waterCoverage < 0.1,
  },
  {
    name: 'thin air over a desert',
    weight: 7,
    wish: () => ({ light: [0.2, 1.4], mass: [0.05, 1], pressure: [0.004, 0.12], wet: false }),
    came: ({ surfacePressureBar }, { waterCoverage }) =>
      surfacePressureBar > 0.003 && surfacePressureBar < 0.15 && waterCoverage < 0.12,
  },
  {
    name: 'desert below a heavy sky',
    weight: 7,
    wish: () => ({ light: [0.5, 1.6], mass: [0.4, 5], pressure: [0.3, 5], wet: false }),
    came: ({ surfaceKelvin, surfacePressureBar }, { waterCoverage }) =>
      surfacePressureBar > 0.2 &&
      surfaceKelvin > 235 &&
      surfaceKelvin < 345 &&
      waterCoverage < 0.12,
  },
  {
    name: 'ring of dusk',
    weight: 6,
    wish: (random) => ({
      star: [0.09, 0.5],
      light: [0.5, 2],
      mass: [0.9, 5],
      pressure: [0.1, 3],
      wet: random.chance(0.5),
      twilight: [78, 88],
    }),
    came: ({ surfacePressureBar }, { tidallyLocked }) => tidallyLocked && surfacePressureBar > 0.1,
  },
];

/**
 * The world that the settlers come from circles the same star, where the light is about as strong
 * as on Earth. Two planets need room between them, so it moves aside where they come too close.
 */
function placeHome(orbitAu: number, luminosity: number, light: number): number {
  const home = Math.sqrt(luminosity / light);
  if (Math.abs(home / orbitAu - 1) >= 0.25) return home;
  return home < orbitAu ? orbitAu / 1.35 : orbitAu * 1.35;
}

/** How many of the drawn worlds are moons of a giant (invented; nobody knows one yet). */
const SHARE_OF_MOONS = 0.085;
const MOON: Kind = {
  name: 'moon of a giant',
  weight: 0,
  wish: () => ({ star: [0.4, 1.2], light: [0.3, 1.4], moon: true }),
  came: ({ giant }) => giant !== null,
};

function drawKind(seed: number): Kind {
  // Moons are drawn apart, so that the other worlds stay what they were before there were any.
  if (new RandomStream(seed, 'planet-moon').chance(SHARE_OF_MOONS)) return MOON;
  const kinds = new RandomStream(seed, 'planet-kind');
  return KINDS[kinds.weighted(KINDS.map(({ weight }) => weight))]!;
}

export function generatePlanet(seed: number): Planet {
  const kind = drawKind(seed);
  for (let attempt = 0; attempt < MAXIMUM_ATTEMPTS; attempt += 1) {
    const parameters = drawParameters(seed, attempt, attempt < ATTEMPTS_FOR_KIND ? kind : null);
    if (!parameters) continue;
    const facts = derivePlanet(parameters);
    const issues = checkPlanet(parameters, facts);
    if (issues.some((issue) => issue.severity !== 'note')) continue;
    return {
      id: `random-${seed}`,
      name: drawName(seed),
      summary: describePlanet(parameters, facts),
      parameters,
      provenance: inventedProvenance(parameters),
      companions: drawCompanions(seed, parameters, facts),
    };
  }
  throw new Error(`No consistent planet found for seed ${seed}.`);
}

function drawName(seed: number, purpose = 'planet-name'): string {
  const random = new RandomStream(seed, purpose);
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

/** Draws every cause in turn. Returns null when the world became another kind than was asked for. */
function drawParameters(seed: number, attempt: number, kind: Kind | null): PlanetParameters | null {
  const random = new RandomStream(seed, 'planet', attempt);
  const wish = kind?.wish(random) ?? {};
  const starless = wish.starless ?? false;
  const starMassSolar = starless
    ? 0
    : wish.star
      ? random.between(...wish.star)
      : drawStarMass(random);
  const systemAgeGigayears = random.between(0.8, 10);
  // Most rocky planets are no heavier than twice Earth, but the tail is interesting.
  const drawnMass = random.logBetween(...(wish.mass ?? [0.06, 6]));
  const giant = wish.moon ? drawGiant(seed, attempt) : null;
  const massEarth = giant?.massEarth ?? drawnMass;
  const waterShare = random.chance(0.1)
    ? random.between(0.05, 0.4)
    : random.logBetween(0.0001, 0.006);

  const parameters: PlanetParameters = {
    starMassSolar,
    systemAgeGigayears,
    orbitAu: 1,
    // Most orbits are nearly round. Where giants passed by, a few are far from it.
    eccentricity: starless
      ? 0
      : clamp(Math.abs(random.normal(0, random.chance(0.25) ? 0.28 : 0.07)), 0, 0.55),
    axialTiltDegrees: starless ? 0 : drawTilt(random),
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
    ...NO_GIANT,
    ...giant,
    homeOrbitAu: 0,
    supplyCargoTonnes: 60,
    calibration: NO_CALIBRATION,
  };
  // Half of the worlds have a home that still sends ships.
  const homeLight = random.chance(0.5) ? 0 : random.between(0.5, 1.2);
  parameters.supplyCargoTonnes = random.logBetween(25, 150);

  // Distance follows from how much light the planet receives, which is drawn evenly in octaves.
  if (!starless) {
    const luminosity = derivePlanet(parameters).star?.luminositySolar ?? 1;
    const light = random.logBetween(...(wish.light ?? [0.04, 2.6]));
    parameters.orbitAu = clamp(Math.sqrt(luminosity / light), 0.01, 30);
    if (homeLight > 0)
      parameters.homeOrbitAu = placeHome(parameters.orbitAu, luminosity, homeLight);
  }

  // Heat from below: radioactive decay in the bulk, and kneading by tides on tight orbits.
  const bare = derivePlanet(parameters);
  const gravity = bare.gravity / 9.81;
  // A neighbor in step keeps an orbit out of round, and with it the kneading.
  if (wish.kneaded) parameters.eccentricity = random.logBetween(0.001, 0.03);
  parameters.internalHeat = clamp(
    EARTH_HEAT * gravity * radiogenicHeat(systemAgeGigayears) * random.logBetween(0.5, 2),
    0.002,
    3,
  );
  parameters.tidallyLocked =
    !starless && !giant && tidalLockYears(parameters, bare) < systemAgeGigayears * 1e9 * 0.6;
  if (parameters.tidallyLocked) {
    parameters.axialTiltDegrees = 0;
    parameters.rotationHours = clamp((bare.yearDays ?? 1) * 24, 5, 6000);
    parameters.eccentricity = Math.min(parameters.eccentricity, 0.05);
    // Kneading takes its heat from the orbit and rounds it, unless a neighbor pulls against it.
    const heat = tidalHeat(parameters, bare.radiusKilometers);
    if (!wish.kneaded && heat > ROUNDED_HEAT) {
      parameters.eccentricity *= Math.sqrt(ROUNDED_HEAT / heat);
    }
  }
  if (giant) parameters.rotationHours = settle(parameters).rotationHours;

  drawAir(random, parameters, bare, wish);
  drawSurface(random, parameters, wish);
  if (kind && !kind.came(derivePlanet(parameters), parameters)) return null;
  chooseSite(random, parameters, wish.twilight);
  return parameters;
}

/** Heat from tides that is left once they have rounded an orbit, in W/m² (invented). */
const ROUNDED_HEAT = 0.2;

/** Draws a giant and a moon that it could have, before anyone asks whether the two can last. */
function drawGiant(seed: number, attempt: number) {
  const random = new RandomStream(seed, 'planet-giant', attempt);
  const giantMassJupiter = random.logBetween(0.3, 6);
  // Moons together weigh about a ten-thousandth of their giant. Ten times that is a rare find.
  const heaviest = Math.min(0.3, 0.3 * giantMassJupiter);
  return {
    giantMassJupiter,
    giantDistanceKm: random.logBetween(6, 27) * giantRadiusKilometers(giantMassJupiter),
    moonEccentricity: random.logBetween(0.0002, 0.01),
    siteTurnDegrees: random.between(-85, 85),
    ringShare: random.chance(0.25) ? random.between(0.3, 1) : 0,
    massEarth: random.logBetween(0.015, heaviest),
  };
}

/** Size of a planet that nobody settles, from its mass: rock, then deep gas, then a giant. */
function radiusOf(massEarth: number): number {
  if (massEarth < 2.5) return power(massEarth, 0.27);
  if (massEarth < 90) return 0.85 * power(massEarth, 0.55);
  return giantRadiusKilometers(massEarth / 317.8) / 6371;
}

/**
 * The other planets of the star. They keep their distance from the settled world and from home.
 * Where tides warm the ground, one of them circles in step with it, because only a neighbor that
 * pulls again and again at the same place keeps an orbit out of round.
 */
function drawCompanions(
  seed: number,
  parameters: PlanetParameters,
  facts: PlanetFacts,
): readonly Companion[] {
  if (!facts.star) return [];
  const random = new RandomStream(seed, 'companions');
  const { orbitAu, homeOrbitAu } = parameters;
  const orbits: number[] = [];
  const kneaded = !facts.giant && facts.tidalHeat > ROUNDED_HEAT * 1.5;
  const isClear = (orbit: number): boolean =>
    homeOrbitAu === 0 || Math.max(orbit / homeOrbitAu, homeOrbitAu / orbit) > 1.25;
  if (kneaded) {
    // Three turns while the neighbor makes two, or two while it makes one. Where home is in the
    // way, the neighbor circles inside.
    const periods = random.chance(0.5) ? [1.5, 2, 1 / 1.5, 1 / 2] : [2, 1.5, 1 / 2, 1 / 1.5];
    const inStep = periods.map((period) => orbitAu * power(period, 2 / 3));
    orbits.push(inStep.find(isClear) ?? inStep[0]!);
  }
  const more = Math.floor(random.between(0, kneaded ? 4 : 5));
  let inner = Math.min(orbitAu, ...orbits);
  let outer = Math.max(orbitAu, ...orbits);
  for (let i = 0; i < more; i += 1) {
    const step = random.between(1.4, 2.1);
    if (random.chance(0.5)) orbits.push((inner /= step));
    else orbits.push((outer *= step));
  }
  const companions = orbits.map((orbit, i): Companion => {
    const light = random.chance(0.75) || (kneaded && i === 0);
    // Whatever kneads this world from so near has to be light, or it would throw it out.
    const massEarth = light
      ? random.logBetween(0.1, kneaded && i === 0 ? 1.5 : 5)
      : random.logBetween(5, 900);
    return {
      name: drawName(seed, `companion-name-${i}`),
      massEarth,
      radiusEarth: radiusOf(massEarth),
      orbitAu: orbit,
      phase: random.uniform(),
    };
  });
  return steadyCompanions(parameters, companions).filter(({ orbitAu: orbit }) => isClear(orbit));
}

/** Planets end up at any angle after their last great collision, so the axis points anywhere. */
function drawTilt(random: RandomStream): number {
  // Half of the draws stay moderate, because upright planets need no story.
  if (random.chance(0.5)) return random.between(0, 35);
  const toward = random.uniform();
  // The angle whose cosine is evenly spread, without an inverse cosine.
  let [low, high] = [0, 90];
  for (let i = 0; i < 20; i += 1) {
    const middle = (low + high) / 2;
    if (cos(middle * DEGREES) > toward) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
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
function drawAir(
  random: RandomStream,
  parameters: PlanetParameters,
  bare: PlanetFacts,
  wish: Wish,
): void {
  const loss = airLossPressure(bare);
  const holdsHydrogen = gasRetention('h2', bare) > 7;
  const holdsNitrogen = gasRetention('n2', bare) > 7;

  if (!holdsNitrogen && !holdsHydrogen) {
    parameters.pressureBar = random.logBetween(1e-7, 1e-3) * 0.1;
    return;
  }
  const kept = clamp(1 - loss / 1.2, 0, 1);
  if (kept <= 0 || wish.air === 'none' || (!wish.air && !wish.pressure && random.chance(0.12))) {
    parameters.pressureBar = random.logBetween(1e-6, wish.air === 'none' ? 1e-4 : 0.004);
    return;
  }

  const kinds = ['co2', 'n2', 'ch4', 'h2', 'o2'] as const;
  const kind = wish.air
    ? kinds.indexOf(wish.air)
    : random.weighted([
        1, // Carbon dioxide, like Mars and Venus.
        1.1, // Nitrogen with carbon dioxide, like early Earth.
        bare.equilibriumKelvin < 130 && bare.star ? 0.8 : 0.05, // Nitrogen and methane, like Titan.
        holdsHydrogen && bare.insolationEarth < 0.1 ? 1.2 : 0, // Hydrogen that never left.
      ]);
  if (kind === 3 && !holdsHydrogen) return;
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
  } else if (kind === 4) {
    const o2 = wish.wet ? random.between(0.14, 0.32) : random.between(0.2, 0.7);
    const co2 = random.logBetween(0.0003, 0.02);
    air = { co2, n2: 1 - o2 - co2, o2, h2: 0, ch4: 0 };
    parameters.pressureBar = random.logBetween(0.2, 2.5) * volume;
  } else {
    const n2 = random.between(0.02, 0.3);
    air = { co2: 0, n2, o2: 0, h2: 1 - n2, ch4: 0 };
    parameters.pressureBar = random.logBetween(0.03, 30) * volume;
  }
  parameters.air = air;
  if (wish.pressure) parameters.pressureBar = random.logBetween(...wish.pressure);
  parameters.pressureBar = clamp(parameters.pressureBar, 1e-7, 150);
}

/** Water that a planet can hide in its rock and still be dry, as a share of its mass. */
const MOST_HIDDEN = 0.001;

/** Water, clouds, dust, wind, and relief follow from the air and the temperature. */
function drawSurface(random: RandomStream, parameters: PlanetParameters, wish: Wish): void {
  let facts = derivePlanet(parameters);
  const pressure = facts.surfacePressureBar;
  const wetPlanet = wish.wet ?? (parameters.waterShare > 0.02 || random.chance(0.32));
  const keepsWater = pressure > 0.02 || facts.surfaceKelvin < 215;

  // A runaway greenhouse boils a sea away long before the ground itself is that hot.
  const boiled = facts.star !== null && facts.insolationEarth > boilingLight(parameters, facts);
  if (wetPlanet && keepsWater && !boiled && facts.surfaceKelvin < 360) {
    const drawn = random.between(0.2, 0.98);
    parameters.waterCoverage = lerp(drawn, 1, landlessShare(parameters.waterShare));
  } else if (facts.surfaceKelvin < 270) {
    parameters.waterCoverage = random.between(0, 0.08);
  }
  // Where the ground is dry, the planet never had enough water to cover it, or has lost it.
  if (parameters.waterCoverage < 0.15)
    parameters.waterShare = Math.min(parameters.waterShare, MOST_HIDDEN);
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
  // Where the wind can lift grains, the air is full of them. Elsewhere it is clear to the horizon.
  const heating = clamp(power(facts.insolationEarth + 0.0005, 0.35), 0.05, 1.3);
  parameters.windMetersPerSecond = clamp(
    pressure > 1e-4 ? random.logBetween(3, 16) * heating * power(1 + pressure, -0.35) : 0,
    0,
    35,
  );
  parameters.hazeOpticalDepth =
    pressure < 1e-4
      ? 0
      : // Smog from methane is not drawn. It follows from the light and the gases.
        dry
        ? random.logBetween(0.2, 1.7) * (0.05 + 0.95 * dustLifted(parameters, facts))
        : random.logBetween(0.04, 0.4);

  const steep = highestRelief(facts.gravity);
  const worn = facts.water === 'sea' ? 0.7 : 1;
  parameters.reliefKilometers = clamp(steep * random.between(0.25, 0.95) * worn, 0.4, 30);
}

/**
 * How well the wind lifts sand and dust, from 0 to 1. Heavy grains hold on until the push of a
 * gust reaches about 1.8 pascals for each meter per second squared of gravity. That is what
 * 20 km/h do on Earth and what 90 km/h do on Mars. Gusts are taken as three times the mean wind.
 */
function dustLifted(parameters: PlanetParameters, facts: PlanetFacts): number {
  const gust = 3 * parameters.windMetersPerSecond;
  const push = 0.5 * facts.site.airDensity * gust * gust;
  return smoothstep(0.35, 1.6, push / (1.8 * facts.gravity));
}

/**
 * Starlight, relative to Earth, above which a sea boils away. Red light warms the air itself, so
 * less of it is enough. On a locked planet, clouds below the star shade the sea and allow more.
 * After Kopparapu et al. 2013 and Yang et al. 2013, rounded.
 */
function boilingLight(parameters: PlanetParameters, facts: PlanetFacts): number {
  const red = smoothstep(4500, 3000, facts.star?.temperatureKelvin ?? 5772);
  return parameters.tidallyLocked ? 1.6 : 1.06 - 0.14 * red;
}

/** Settlers look at several places and heights and take the one that is easiest to live in. */
function chooseSite(random: RandomStream, parameters: PlanetParameters, twilight?: Range): void {
  let best = { score: -Infinity, altitude: 0, angle: 30 };
  const angles = [0, 1, 2, 3, 4, 5].map(() =>
    twilight ? random.between(...twilight) : random.between(0, parameters.tidallyLocked ? 100 : 65),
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

/** Light for panels, in watts per square meter, below which a dark season takes little away. */
const WORTH_MISSING = 15;

/** The worst that the year does to a town, and how hard that is. At 1, it is worth a word. */
function winterTrial({ site, star, yearDays }: PlanetFacts): [string, number][] {
  const { winterLight, swingKelvin, reason, polarNight } = site.seasons;
  if (!star || yearDays === null || reason === 'none') return [];
  const missed = clamp(site.panelLight / WORTH_MISSING, 0, 1);
  const dark = ((1 - winterLight) / 0.6) * missed;
  const cold = swingKelvin / 40;
  if (polarNight) {
    const days = (polarNight.to - polarNight.from) * yearDays;
    return [[`a winter of ${sunless(days)} without sun`, (days / 60) * missed]];
  }
  if (reason === 'orbit') return [['an orbit that swings far from its star', Math.max(dark, cold)]];
  return [[dark > cold ? 'dark winters' : 'hard winters', Math.max(dark, cold)]];
}

/** A polar night, told in the largest unit that fits at least twice. */
function sunless(days: number): string {
  if (days < 61) return `${Math.round(days)} days`;
  return days < 731 ? `${Math.round(days / 30.44)} months` : `${Math.round(days / 365.25)} years`;
}

/** Dangers and hardships that will decide life on a planet, the worst first. */
function describeTrials(parameters: PlanetParameters, facts: PlanetFacts): string[] {
  const { site, star } = facts;
  const long = !parameters.tidallyLocked && star ? site.nightHours : 0;
  const trials: [string, number][] = [
    ...winterTrial(facts),
    ['violent flares', star ? (star.strongFlaresPerYear * star.flareReach) / 2 : 0],
    ['restless ground', (site.kind === 'ground' ? facts.quakesPerYear : 0) / 0.6],
    [
      'long storms',
      (facts.stormsPerYear / 0.7) * clamp(parameters.windMetersPerSecond / 8, 0.4, 1.5),
    ],
    [`nights of ${Math.round(long / 24)} days`, long / 24 / 4],
    ['rays from the giant', 3 * (1 - site.outsideShare)],
    ['little light', star ? 1.6 - site.panelLight / 55 : 0],
    ['hard radiation', site.radiationMilliSievertPerYear / 450],
  ];
  return trials
    .filter(([, weight]) => weight >= 1)
    .sort((a, b) => b[1] - a[1])
    .map(([text]) => text);
}

/** The air that lies on the ground, if there is enough of it to see. */
function describeFallen([most]: readonly FallenGas[], facts: PlanetFacts): string[] {
  if (!most) return [];
  const isThin = facts.site.pressureBar < 0.05;
  const place = most.isHere ? 'on the ground' : 'on the night side';
  if (most.isLiquid) return [`liquid ${GAS_LABELS[most.gas]} ${place}`];
  // Hydrogen stays a gas where all others freeze, so below such a sky the other one has a name.
  if (!isThin && facts.air.h2 > 0.5) return [`frozen ${GAS_LABELS[most.gas]} ${place}`];
  return [isThin ? `the rest of it frozen ${place}` : `frozen air ${place}`];
}

/** Heat from below, in watts per square meter, that alone keeps the ground at only about 24 K. */
const FAINT_HEAT = 0.02;

/** Names what a settler would notice first about a planet, and what will decide life there. */
export function describePlanet(parameters: PlanetParameters, facts: PlanetFacts): string {
  const parts: string[] = [];
  if (facts.giant)
    parts.push(facts.star ? 'A moon of a giant' : 'A moon of a giant without a star');
  else if (!facts.star)
    parts.push(
      `No star, ${facts.heatFromBelow < FAINT_HEAT ? 'hardly any heat' : 'heat'} from below`,
    );
  else if (parameters.tidallyLocked) {
    const angle = parameters.siteAngleDegrees;
    const red = facts.star.temperatureKelvin < 3900 ? 'red ' : '';
    parts.push(
      angle > 80
        ? `A ${red}star that never leaves the horizon`
        : `A ${angle > 60 ? 'low ' : ''}${red}star that never sets`,
    );
  } else if (facts.star.temperatureKelvin < 3900) parts.push('A small red star');
  // As astronomers name them: K is orange, and G is yellow.
  else if (facts.star.temperatureKelvin < 5300) parts.push('An orange star');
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
  const celsius = facts.site.temperatureKelvin - 273;
  const isHot = celsius > 45;
  if (facts.breathable && isHot) parts.push('air that is too hot to breathe');
  else if (facts.breathable) parts.push('air that people can breathe');
  else if (pressure < 0.0005) parts.push('almost no air');
  else if (pressure < 0.05) parts.push('thin air');
  else if (pressure > 4) parts.push('air as heavy as deep water');
  else if (facts.air.h2 > 0.5) parts.push('hydrogen air');

  const fallen = fallenGases(parameters, facts);
  parts.push(...describeFallen(fallen, facts));
  // Where air lies on the ground, nobody has to be told that it is cold.
  if (!fallen[0]?.isHere) {
    if (celsius < -150) parts.push('cold that makes steel brittle');
    else if (celsius < -60) parts.push('deep cold');
  }
  if (isHot && !facts.breathable) parts.push('heat');

  if (facts.landless) parts.push('a sea without a shore');
  else if (facts.water === 'sea') parts.push('open water');
  else if (facts.water === 'ice') parts.push('ice to the horizon');
  else if (facts.water === 'scarce') parts.push('hardly any water');
  if (facts.gravity > 13) parts.push('heavy gravity');
  else if (facts.gravity < 3) parts.push('weak gravity');
  const trials = describeTrials(parameters, facts);
  parts.push(...trials.slice(0, Math.max(1, 4 - parts.length)));
  if (parts.length === 1) parts.push('and nothing that stands in the way');
  // The hardest fact of all has its place, however much there is to say.
  const said = parts.slice(0, facts.supply ? 5 : 4);
  if (!facts.supply) said.push('no help from outside');
  const below = describeBelow(facts);
  return `${said.join(', ')}.${below ? ` ${below}` : ''}`;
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
