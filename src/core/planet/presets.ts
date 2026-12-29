/**
 * Planets to begin with. Measured values keep their source.
 *
 * Mars calibrates the model. Venus asks for a settlement without ground.
 * TRAPPIST-1e never turns away from its star. Titan has air to lean on and a
 * cold that kills. The starless planet has no star at all, and its warmth comes
 * from below. Maren circles a giant, which sets its day, warms its ground, and
 * shakes it.
 */

import { settle } from './neighbors.ts';
import {
  NO_CALIBRATION,
  NO_GIANT,
  type Companion,
  type ParameterKey,
  type Planet,
  type PlanetParameters,
  type Provenance,
} from './parameters.ts';

const MARS_SHEET = 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html';
const VENUS_SHEET = 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/venusfact.html';
const SATURN_SHEET = 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/saturnfact.html';
const SATURNIAN_SHEET = 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/saturniansatfact.html';
const AGOL_2021 = 'https://arxiv.org/abs/2010.01074';

function measured(source: string): Provenance {
  return { basis: 'measured', source };
}
function derived(source: string): Provenance {
  return { basis: 'derived', source };
}
function theoretical(source: string): Provenance {
  return { basis: 'theoretical', source };
}

type Sources = Partial<Record<ParameterKey, Provenance>>;

const MARS_PARAMETERS: PlanetParameters = {
  starMassSolar: 1,
  systemAgeGigayears: 4.6,
  orbitAu: 1.524,
  eccentricity: 0.0935,
  axialTiltDegrees: 25.19,
  rotationHours: 24.6229,
  tidallyLocked: false,
  massEarth: 0.1074,
  ironShare: 0.24,
  waterShare: 0,
  internalHeat: 0.019,
  magneticField: 0,
  pressureBar: 0.0061,
  air: { co2: 0.951, n2: 0.047, o2: 0.002, h2: 0, ch4: 0 },
  hazeOpticalDepth: 0.5,
  cloudOpticalDepth: 0.03,
  windMetersPerSecond: 7,
  waterCoverage: 0.02,
  groundIceShare: 0.45,
  reliefKilometers: 29.4,
  siteAltitudeKilometers: 0,
  siteAngleDegrees: 40,
  ...NO_GIANT,
  homeOrbitAu: 1,
  supplyCargoTonnes: 100,
  calibration: {
    starLuminosity: 1,
    starRadius: 1,
    planetRadius: 1,
    albedo: 1.42,
    greenhouse: 1,
    // Northern midwinter comes about a month after the closest approach.
    winterTurn: 0.045,
  },
};

const MARS_SOURCES: Sources = {
  starMassSolar: measured(MARS_SHEET),
  systemAgeGigayears: measured('https://en.wikipedia.org/wiki/Age_of_Earth'),
  orbitAu: measured(MARS_SHEET),
  eccentricity: measured(MARS_SHEET),
  axialTiltDegrees: measured(MARS_SHEET),
  rotationHours: measured(MARS_SHEET),
  tidallyLocked: measured(MARS_SHEET),
  massEarth: measured(MARS_SHEET),
  ironShare: derived('https://en.wikipedia.org/wiki/Internal_structure_of_Mars'),
  internalHeat: theoretical('https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5377363/'),
  magneticField: measured(MARS_SHEET),
  pressureBar: measured('https://arxiv.org/abs/2511.09743'),
  air: measured(
    'https://eos.org/research-spotlights/curiosity-rover-reveals-oxygen-mystery-in-martian-atmosphere',
  ),
  // Half an optical depth for clear seasons is our own estimate.
  hazeOpticalDepth: { basis: 'theoretical' },
  groundIceShare: derived('https://iopscience.iop.org/article/10.3847/PSJ/ad9b24'),
  reliefKilometers: measured('https://geology.com/articles/highest-point-on-mars.shtml'),
  homeOrbitAu: measured('http://www.heavens-above.com/mars.aspx'),
  supplyCargoTonnes: theoretical('https://www.nature.com/articles/s41598-024-54012-0'),
};

const VENUS_PARAMETERS: PlanetParameters = {
  starMassSolar: 1,
  systemAgeGigayears: 4.6,
  orbitAu: 0.7233,
  eccentricity: 0.0068,
  axialTiltDegrees: 177.36,
  rotationHours: 5832.5,
  tidallyLocked: false,
  massEarth: 0.815,
  ironShare: 0.31,
  waterShare: 0,
  internalHeat: 0.03,
  magneticField: 0,
  pressureBar: 92,
  air: { co2: 0.965, n2: 0.035, o2: 0, h2: 0, ch4: 0 },
  hazeOpticalDepth: 0.6,
  cloudOpticalDepth: 30,
  windMetersPerSecond: 1,
  waterCoverage: 0,
  groundIceShare: 0,
  reliefKilometers: 13,
  siteAltitudeKilometers: 54,
  siteAngleDegrees: 10,
  ...NO_GIANT,
  homeOrbitAu: 1,
  supplyCargoTonnes: 60,
  calibration: {
    starLuminosity: 1,
    starRadius: 1,
    planetRadius: 0.998,
    albedo: 1.025,
    greenhouse: 1.06,
    winterTurn: 0.25,
  },
};

const VENUS_SOURCES: Sources = {
  starMassSolar: measured(VENUS_SHEET),
  systemAgeGigayears: measured('https://en.wikipedia.org/wiki/Age_of_Earth'),
  orbitAu: measured(VENUS_SHEET),
  eccentricity: measured(VENUS_SHEET),
  axialTiltDegrees: measured(VENUS_SHEET),
  rotationHours: measured(VENUS_SHEET),
  tidallyLocked: measured(VENUS_SHEET),
  massEarth: measured(VENUS_SHEET),
  magneticField: measured(VENUS_SHEET),
  pressureBar: measured('https://nssdc.gsfc.nasa.gov/planetary/factsheet/ves.html'),
  air: measured('https://en.wikipedia.org/wiki/Venus'),
  cloudOpticalDepth: measured('https://ntrs.nasa.gov/citations/19780050700'),
  windMetersPerSecond: measured('https://en.wikipedia.org/wiki/Atmosphere_of_Venus'),
  reliefKilometers: measured('https://en.wikipedia.org/wiki/Venus'),
  homeOrbitAu: measured('https://en.wikipedia.org/wiki/Venus'),
};

const TRAPPIST_PARAMETERS: PlanetParameters = {
  starMassSolar: 0.0898,
  systemAgeGigayears: 7.6,
  orbitAu: 0.02925,
  eccentricity: 0.005,
  axialTiltDegrees: 0,
  rotationHours: 146.4,
  tidallyLocked: true,
  massEarth: 0.692,
  ironShare: 0.25,
  waterShare: 0.002,
  // Its own heat. Tides add 0.12 more.
  internalHeat: 0.04,
  magneticField: 0.2,
  pressureBar: 0.9,
  air: { co2: 0.06, n2: 0.94, o2: 0, h2: 0, ch4: 0 },
  hazeOpticalDepth: 0.12,
  cloudOpticalDepth: 2.5,
  windMetersPerSecond: 9,
  waterCoverage: 0.55,
  groundIceShare: 0.5,
  reliefKilometers: 11,
  siteAltitudeKilometers: 0,
  siteAngleDegrees: 81,
  ...NO_GIANT,
  homeOrbitAu: 0,
  supplyCargoTonnes: 60,
  calibration: {
    starLuminosity: 0.694,
    starRadius: 1.043,
    planetRadius: 0.993,
    albedo: 1,
    greenhouse: 1,
    winterTurn: 0.25,
  },
};

const TRAPPIST_SOURCES: Sources = {
  // From the light of the star, and from orbits. About four fifths sure in the second digit.
  starMassSolar: derived(AGOL_2021),
  systemAgeGigayears: derived('https://en.wikipedia.org/wiki/TRAPPIST-1'),
  orbitAu: measured('https://en.wikipedia.org/wiki/TRAPPIST-1e'),
  eccentricity: derived('https://en.wikipedia.org/wiki/TRAPPIST-1e'),
  axialTiltDegrees: theoretical('https://en.wikipedia.org/wiki/Tidal_locking'),
  rotationHours: theoretical('https://en.wikipedia.org/wiki/Tidal_locking'),
  tidallyLocked: theoretical('https://en.wikipedia.org/wiki/Tidal_locking'),
  massEarth: measured(AGOL_2021),
  ironShare: derived(AGOL_2021),
};

const TITAN_PARAMETERS: PlanetParameters = settle({
  starMassSolar: 1,
  systemAgeGigayears: 4.6,
  // The way of Saturn around the Sun. Titan's own way around Saturn is its day.
  orbitAu: 9.58,
  eccentricity: 0.0565,
  axialTiltDegrees: 26.7,
  rotationHours: 382.69,
  tidallyLocked: false,
  massEarth: 0.0225,
  ironShare: 0,
  // This gives about 500 km of ice, as Cassini found.
  waterShare: 0.3,
  internalHeat: 0.005,
  magneticField: 0,
  pressureBar: 1.467,
  air: { co2: 0, n2: 0.9425, o2: 0, h2: 0.001, ch4: 0.0565 },
  // Its orange smog is not typed in here. Starlight makes it out of the methane.
  hazeOpticalDepth: 0,
  cloudOpticalDepth: 0.3,
  windMetersPerSecond: 0.6,
  waterCoverage: 0,
  groundIceShare: 0.9,
  reliefKilometers: 1.5,
  siteAltitudeKilometers: 0,
  siteAngleDegrees: 72,
  // Saturn. Its field holds few rays so far out, and nobody has ever seen it through the smog.
  giantMassJupiter: 0.2994,
  giantDistanceKm: 1_221_870,
  moonEccentricity: 0.0288,
  siteTurnDegrees: -50,
  ringShare: 1,
  homeOrbitAu: 1,
  supplyCargoTonnes: 100,
  calibration: {
    ...NO_CALIBRATION,
    planetRadius: 1.046,
    // Midwinter in the north comes about nine months before the closest approach.
    winterTurn: 0.976,
  },
});

const TITAN_SOURCES: Sources = {
  starMassSolar: measured(SATURN_SHEET),
  systemAgeGigayears: measured('https://en.wikipedia.org/wiki/Age_of_Earth'),
  orbitAu: measured(SATURN_SHEET),
  eccentricity: measured(SATURN_SHEET),
  axialTiltDegrees: measured(SATURN_SHEET),
  rotationHours: measured(SATURNIAN_SHEET),
  tidallyLocked: measured(SATURNIAN_SHEET),
  massEarth: measured(SATURNIAN_SHEET),
  ironShare: theoretical('https://en.wikipedia.org/wiki/Titan_(moon)'),
  waterShare: theoretical('https://en.wikipedia.org/wiki/Titan_(moon)'),
  internalHeat: { basis: 'theoretical' },
  pressureBar: measured('https://doi.org/10.1038/nature04314'),
  air: measured('https://doi.org/10.1029/2010JE003659'),
  windMetersPerSecond: measured('https://doi.org/10.1038/nature04060'),
  hazeOpticalDepth: { basis: 'derived' },
  cloudOpticalDepth: { basis: 'theoretical' },
  waterCoverage: measured('https://en.wikipedia.org/wiki/Titan_(moon)'),
  groundIceShare: { basis: 'theoretical' },
  reliefKilometers: { basis: 'theoretical' },
  giantMassJupiter: measured(SATURN_SHEET),
  giantDistanceKm: measured(SATURNIAN_SHEET),
  moonEccentricity: measured(SATURNIAN_SHEET),
  homeOrbitAu: measured(SATURN_SHEET),
};

const STARLESS_PARAMETERS: PlanetParameters = {
  starMassSolar: 0,
  systemAgeGigayears: 2.1,
  orbitAu: 1,
  eccentricity: 0,
  axialTiltDegrees: 0,
  rotationHours: 31,
  tidallyLocked: false,
  massEarth: 2.4,
  ironShare: 0.35,
  waterShare: 0.002,
  internalHeat: 0.26,
  // Enough to turn half of the rays away under so little air.
  magneticField: 0.25,
  pressureBar: 0.6,
  air: { co2: 0.05, n2: 0.87, o2: 0, h2: 0.08, ch4: 0 },
  hazeOpticalDepth: 0.18,
  cloudOpticalDepth: 0,
  windMetersPerSecond: 2,
  waterCoverage: 0.7,
  groundIceShare: 0.8,
  reliefKilometers: 7,
  siteAltitudeKilometers: 0,
  siteAngleDegrees: 20,
  ...NO_GIANT,
  homeOrbitAu: 0,
  supplyCargoTonnes: 60,
  calibration: NO_CALIBRATION,
};

const STARLESS_SOURCES: Sources = {
  starMassSolar: theoretical('https://arxiv.org/abs/2310.07502'),
  internalHeat: theoretical('https://arxiv.org/abs/1102.1108'),
};

/** Everything here is invented. Giants at this distance from a star are known, moons are not. */
const MAREN_PARAMETERS: PlanetParameters = settle({
  starMassSolar: 0.82,
  systemAgeGigayears: 4,
  orbitAu: 0.62,
  eccentricity: 0.03,
  axialTiltDegrees: 4,
  // The giant sets both of these.
  rotationHours: 60,
  tidallyLocked: false,
  massEarth: 0.22,
  ironShare: 0.28,
  waterShare: 0.002,
  internalHeat: 0.03,
  magneticField: 0.15,
  pressureBar: 0.8,
  air: { co2: 0.02, n2: 0.98, o2: 0, h2: 0, ch4: 0 },
  hazeOpticalDepth: 0.15,
  cloudOpticalDepth: 1.6,
  windMetersPerSecond: 6,
  waterCoverage: 0.45,
  groundIceShare: 0,
  reliefKilometers: 12,
  siteAltitudeKilometers: 0,
  siteAngleDegrees: 22,
  giantMassJupiter: 3,
  giantDistanceKm: 760_000,
  // Half of Io's, for half of its heat. The rock is molten 2 km down. A rounder way of 0.0014
  // would leave 6 km of crust, but then the giant hardly decides who lives.
  moonEccentricity: 0.002,
  // Low over the roofs in the east, so that it is full at sunset.
  siteTurnDegrees: -75,
  ringShare: 0,
  homeOrbitAu: 0,
  supplyCargoTonnes: 60,
  calibration: NO_CALIBRATION,
});

const MAREN_SOURCES: Sources = {
  rotationHours: { basis: 'derived' },
  tidallyLocked: { basis: 'derived' },
};

/**
 * Everything here is invented. Planets with far more water than Earth are thought to be common,
 * and nobody has seen the sea of one. This one has too much for land and too little for a floor
 * of ice, so 60 km down there is rock that nobody can reach.
 */
const UNDINE_PARAMETERS: PlanetParameters = {
  starMassSolar: 0.88,
  systemAgeGigayears: 3.2,
  orbitAu: 0.82,
  eccentricity: 0.02,
  axialTiltDegrees: 12,
  rotationHours: 29,
  tidallyLocked: false,
  massEarth: 0.72,
  ironShare: 0.28,
  waterShare: 0.006,
  internalHeat: 0.06,
  magneticField: 0.4,
  pressureBar: 1.1,
  air: { co2: 0.01, n2: 0.99, o2: 0, h2: 0, ch4: 0 },
  hazeOpticalDepth: 0.05,
  cloudOpticalDepth: 2,
  windMetersPerSecond: 11,
  waterCoverage: 1,
  groundIceShare: 0,
  reliefKilometers: 4,
  siteAltitudeKilometers: 0,
  siteAngleDegrees: 24,
  ...NO_GIANT,
  homeOrbitAu: 0,
  supplyCargoTonnes: 60,
  calibration: NO_CALIBRATION,
};

const JUPITER: Companion = {
  name: 'Jupiter',
  massEarth: 317.8,
  radiusEarth: 10.97,
  orbitAu: 5.203,
  phase: 0.62,
};

/** Masses, sizes, and orbits after Agol et al. 2021, from memory. The phases are invented. */
const TRAPPIST_COMPANIONS: readonly Companion[] = [
  { name: 'TRAPPIST-1b', massEarth: 1.374, radiusEarth: 1.116, orbitAu: 0.01154, phase: 0.31 },
  { name: 'TRAPPIST-1c', massEarth: 1.308, radiusEarth: 1.097, orbitAu: 0.0158, phase: 0.84 },
  { name: 'TRAPPIST-1d', massEarth: 0.388, radiusEarth: 0.788, orbitAu: 0.02227, phase: 0.12 },
  { name: 'TRAPPIST-1f', massEarth: 1.039, radiusEarth: 1.045, orbitAu: 0.03849, phase: 0.97 },
  { name: 'TRAPPIST-1g', massEarth: 1.321, radiusEarth: 1.129, orbitAu: 0.04683, phase: 0.45 },
  { name: 'TRAPPIST-1h', massEarth: 0.326, radiusEarth: 0.755, orbitAu: 0.06189, phase: 0.7 },
];

export const PRESETS: readonly Planet[] = [
  {
    id: 'mars',
    name: 'Mars',
    summary: 'Thin air, dust, and ice, with a supply ship every 26 months.',
    companions: [JUPITER],
    parameters: MARS_PARAMETERS,
    provenance: MARS_SOURCES,
  },
  {
    id: 'venus',
    name: 'Venus, 54 km up',
    summary: 'A floating settlement in acid clouds. There is no ground to stand on.',
    companions: [JUPITER],
    parameters: VENUS_PARAMETERS,
    provenance: VENUS_SOURCES,
  },
  {
    id: 'trappist-1e',
    name: 'TRAPPIST-1e',
    summary: 'The star never sets and never rises. Nobody will ever send help.',
    // A mild world. With 40 people every colony lives, and with 20 almost none does.
    mission: { crew: 28, cargoTonnes: 300 },
    companions: TRAPPIST_COMPANIONS,
    parameters: TRAPPIST_PARAMETERS,
    provenance: TRAPPIST_SOURCES,
  },
  {
    id: 'titan',
    name: 'Titan',
    summary:
      'Orange haze, lakes of methane, and air so thick that nobody needs a pressure suit. The cold is what kills.',
    parameters: TITAN_PARAMETERS,
    provenance: TITAN_SOURCES,
  },
  {
    id: 'starless',
    name: 'The starless planet',
    summary: 'No star at all. Heat comes from below, and the only light is in the windows.',
    mission: { crew: 100, cargoTonnes: 1_000 },
    parameters: STARLESS_PARAMETERS,
    provenance: STARLESS_SOURCES,
  },
  {
    id: 'maren',
    name: 'Maren',
    summary:
      'A striped giant stands over the town and never moves. It warms the ground, and it shakes it.',
    // With 24 people, half of the colonies that build their town themselves die out in a century.
    mission: { crew: 36, cargoTonnes: 260 },
    parameters: MAREN_PARAMETERS,
    provenance: MAREN_SOURCES,
  },
  {
    id: 'undine',
    name: 'Undine',
    summary:
      'A sea without a shore. It gives the town everything but iron, and what sinks is gone.',
    mission: { crew: 60, cargoTonnes: 600 },
    parameters: UNDINE_PARAMETERS,
    provenance: {},
  },
];

/** The world that someone meets who did not choose one. Tests and tools use `PRESETS[0]`. */
export const FIRST_WORLD = 'maren';

export function findPreset(id: string): Planet {
  const planet = PRESETS.find((candidate) => candidate.id === id);
  if (!planet) throw new Error(`Unknown planet: ${id}`);
  return planet;
}
